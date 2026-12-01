// A11 orchestrator for the AI enrichment stages that run after the deterministic curriculum draft exists.
// Each stage is a durable row in capx_intel.stage_runs: claimed under a lease, invoked with no transaction open,
// then committed only if the role version and job are unchanged. Completed stages are skipped on resume; a failed
// stage retries up to MAX_ATTEMPTS. Outputs are attached to pending review gates as proposals for humans. Nothing is
// applied to the course, published, registered or awarded here.
import { randomUUID } from 'node:crypto'
import { validateCourse } from '../curriculum.mjs'
import { roleDto, roleRow } from '../roles.mjs'
import { audit, fail, hash, json, operationsScope } from '../support.mjs'
import { PROMPTS } from './prompts.mjs'
import { applyOutline } from './review-promotion.mjs'
import { STAGE_CONTRACTS, assembleOutline, planCurriculum, validateOutline } from './stages.mjs'
import { prepareModelPayload } from './guard.mjs'

export const AI_STAGE_ORDER = ['A2', 'A3', 'A8', 'A9', 'A10']
const MAX_ATTEMPTS = 3
const MAX_PARTIAL_MOTION_RETRIES = 1
const LEASE_SECONDS = 180
const GATE_FOR = { A2: 'G2', A3: 'G2', A8: 'G3', A9: 'G4', A10: 'G5' }
const SIMULATOR_FOR = {
  retries: { wait: { id: 'payments.backoff/1', params: { baseSeconds: 1, capSeconds: 8, attempts: 6 } } },
  'payments-idempotency': { pay: { id: 'payments.webhook-retry/1', params: {} } },
  'regression-testing': { refund: { id: 'payments.refund-invariant/1', params: {} } },
  reconciliation: { refund: { id: 'payments.refund-invariant/1', params: {} } },
}
const REVISION_TOPIC = { retries: 'quick.backoff', 'payments-idempotency': 'quick.idempotency' }
const unitsOf = (course) => course.modules.flatMap((module) => module.units)
const successfulMotion = item => item?.status === 'succeeded' && Boolean(item.spec?.kind)

function combineMotionOutput(kinds, previous, generated) {
  const byKind = new Map(previous.map((item, index) => [item.spec?.kind ?? item.motionKind ?? kinds[index], item]))
  for (const item of generated ?? []) {
    if (item.motionKind && !successfulMotion(byKind.get(item.motionKind))) byKind.set(item.motionKind, item)
  }
  return kinds.map(kind => byKind.get(kind)).filter(Boolean)
}

export function createAiOrchestrator({ db, services, client, log, loadCourseVersion }) {
  async function loadJob(jobId) {
    const job = (await db.query('SELECT * FROM capx_intel.jobs WHERE id=$1', [jobId])).rows[0]
    if (!job) fail(404, 'PIPELINE_NOT_FOUND', 'Pipeline not found.')
    return job
  }

  async function stageRows(jobId) {
    return (await db.query('SELECT job_id AS "jobId",stage,role_version AS "roleVersion",status,mode,attempts,invocation_id AS "invocationId",output,detail,version,updated_at AS "updatedAt" FROM capx_intel.stage_runs WHERE job_id=$1 ORDER BY stage', [jobId])).rows
  }

  async function claim(job, stage, kinds, targetedA9) {
    return db.transaction(async (tx) => {
      await tx.query(`INSERT INTO capx_intel.stage_runs (job_id,stage,role_version,status) VALUES ($1,$2,$3,'pending') ON CONFLICT (job_id,stage) DO NOTHING`, [job.id, stage, job.role_version])
      const row = (await tx.query('SELECT * FROM capx_intel.stage_runs WHERE job_id=$1 AND stage=$2 FOR UPDATE', [job.id, stage])).rows[0]
      const previous = (stage === 'A9' || stage === 'A2') && row.role_version === job.role_version && Array.isArray(row.output) ? row.output : []
      const complete = new Set(previous.filter(successfulMotion).map(item => item.spec.kind))
      const remaining = kinds.filter(kind => !complete.has(kind))
      const partialRetry = targetedA9 && complete.size > 0 && remaining.length > 0
      const priorPartialAttempts = previous.reduce((count, item) => Math.max(count, item.partialRetryAttempts ?? 0), 0)
      if (row.status === 'succeeded' && row.role_version === job.role_version && (!targetedA9 || !remaining.length)) return { skip: 'already succeeded' }
      if (row.status === 'running' && row.lease_until > new Date()) return { skip: 'another worker holds the lease' }
      if (partialRetry ? priorPartialAttempts >= MAX_PARTIAL_MOTION_RETRIES :
        (stage === 'A9' || row.status === 'failed') && row.attempts >= MAX_ATTEMPTS) {
        if (partialRetry && row.status === 'running') {
          await tx.query("UPDATE capx_intel.stage_runs SET status='succeeded',lease_token=NULL,lease_until=NULL,version=version+1,updated_at=now() WHERE job_id=$1 AND stage=$2", [job.id, stage])
        }
        return { skip: partialRetry ? 'targeted retry limit reached' : 'retry limit reached' }
      }
      if (stage === 'A9') {
        const gate = (await tx.query("SELECT status FROM capx_intel.gates WHERE role_id=$1 AND role_version=$2 AND kind='G4' FOR UPDATE", [job.role_id, job.role_version])).rows[0]
        if (!gate || !['pending', 'changes_requested'].includes(gate.status)) return { skip: 'G4 is closed for review' }
      }
      const token = randomUUID()
      const partialRetryAttempts = partialRetry ? priorPartialAttempts + 1 : undefined
      const partialOutput = partialRetry ? combineMotionOutput(kinds, previous, remaining.map(kind => {
        const prior = previous.find((item, index) => (item.motionKind ?? kinds[index]) === kind)
        return { ...prior, status: prior?.status ?? 'pending', motionKind: kind, partialRetryAttempts }
      })) : null
      await tx.query(`UPDATE capx_intel.stage_runs SET status='running',role_version=$3,lease_token=$4,lease_until=now()+make_interval(secs=>$5),attempts=attempts+1,version=version+1,updated_at=now(),output=COALESCE($6::jsonb,output)
        WHERE job_id=$1 AND stage=$2`, [job.id, stage, job.role_version, token, LEASE_SECONDS, partialOutput === null ? null : json(partialOutput)])
      return { token, previous: partialOutput ?? previous, complete, partialRetryAttempts }
    })
  }

  async function contextFor(stage, role, course, earlier) {
    const [capabilities, assessments] = await Promise.all([services.getCapabilities(), services.getAssessmentCatalog()])
    const units = unitsOf(course).filter((unit) => unit.capabilityIds.length)
    const misconceptionsFor = (unit) => {
      const proposal = earlier.A2?.units?.find((item) => item.unitId === unit.id)
      return proposal?.misconceptions?.length ? proposal.misconceptions : [{ id: `mc.${unit.capabilityIds[0]}`.slice(0, 53), text: `A plausible ${unit.title.toLowerCase()} answer is accepted without an observable check.` }]
    }
    switch (stage) {
      case 'A2': return [{ role, course, assessments }]
      case 'A3': {
        const checkpoints = (await db.query('SELECT spec FROM capx_intel.checkpoints WHERE course_id=$1 AND course_version=$2', [course.id, course.version])).rows.map((row) => row.spec)
        const candidate = structuredClone(course)
        if (earlier.A2) applyOutline(candidate, earlier.A2)
        return [{ course: candidate, deterministicFindings: validateCourse({ course: candidate, role, capabilities, assessments, checkpoints }).slice(0, 20) }]
      }
      case 'A8': return units.filter((unit) => unit.validation === 'validated').slice(0, 3).map((unit) => ({ unit, misconceptions: misconceptionsFor(unit) }))
      case 'A9': {
        const simulated = units.filter(unit => SIMULATOR_FOR[unit.capabilityIds[0]])
        const focused = simulated.find(unit => unit.capabilityIds[0] === 'retries') ?? simulated.find(unit => REVISION_TOPIC[unit.capabilityIds[0]])
        const explainer = focused ?? simulated[0]
        if (!explainer) return { unavailable: 'No objective in this course has a deterministic simulator, so a motion draft could not carry verified values.' }
        const context = (unit, kind) => {
          const id = unit.capabilityIds[0]
          const misconception = misconceptionsFor(unit)[0]
          const proposedObjective = earlier.A2?.units?.find(item => item.unitId === unit.id)?.objectives[0]?.text
          return {
            objective: proposedObjective ?? unit.objectives[0], misconception: misconception.text, kind, simulators: SIMULATOR_FOR[id],
            binding: { courseId: course.id, unitId: unit.id, objectiveId: unit.objectiveIds[0], capabilityIds: [id] },
            misconceptionIds: [/^mc\.[a-z0-9-]{2,50}$/.test(misconception.id) ? misconception.id : 'mc.' + id],
            reviewTopic: kind === 'revision-reel' ? REVISION_TOPIC[id] : null,
            audience: { level: 'working', prerequisites: unit.prerequisiteIds.slice(0, 4).map(key => key.split('-unit-').pop()) },
          }
        }
        return [...(focused ? [context(focused, 'revision-reel')] : []), context(explainer, 'explainer')]
      }
      case 'A10': {
        const pending = role.requirements.map((requirement) => requirement.capabilityId).filter(Boolean)
          .map((id) => capabilities.find((capability) => capability.id === id))
          .filter((capability) => capability && !assessments.some((item) => item.status === 'approved' && item.tests.some((test) => test.required && test.capabilityId === capability.id)))
        if (!pending.length) return { unavailable: 'Every mapped requirement already has an approved assessment.' }
        return [{ capability: pending[0], roleTitle: role.title, existingFamilies: assessments.filter((item) => item.status === 'approved').map((item) => item.blueprintId) }]
      }
      default: return { unavailable: 'Unknown stage.' }
    }
  }

  async function attachToGate(tx, job, stage, value) {
    const kind = GATE_FOR[stage]
    const gate = (await tx.query("SELECT * FROM capx_intel.gates WHERE role_id=$1 AND role_version=$2 AND kind=$3 FOR UPDATE", [job.role_id, job.role_version, kind])).rows[0]
    if (!gate || !['pending', 'changes_requested'].includes(gate.status)) return
    const previous = gate.review_payload.aiProposals?.[stage]
    const proposal = stage === 'A9' && previous ? { ...value, generatedAt: previous.generatedAt } : value
    const payload = { ...gate.review_payload, aiProposals: { ...(gate.review_payload.aiProposals ?? {}), [stage]: proposal } }
    let subject = hash(payload)
    if (kind === 'G3') {
      const course = await loadCourseVersion(tx, job.role_id, job.role_version)
      const { rows } = await tx.query('SELECT unit_id,spec FROM capx_intel.checkpoints WHERE course_id=$1 AND course_version=$2', [course.id, course.version])
      const byUnit = new Map(rows.map(({ unit_id, spec }) => [unit_id, spec]))
      subject = hash({ payload, checkpoints: unitsOf(course).map((unit) => byUnit.get(unit.id)) })
    }
    const generatedMotion = kind === 'G4' && value.items.some(item => item.status === 'succeeded' && item.spec)
    await tx.query('UPDATE capx_intel.gates SET review_payload=$2::jsonb,subject_hash=$3,applicable=applicable OR $4,summary=$5,version=version+1 WHERE id=$1',
      [gate.id, json(payload), subject, generatedMotion, generatedMotion ? 'Review the interactive motion drafts before selecting them for publication.' : gate.summary])
  }

  // A2 staged compiler. Parts: one A2.1 plan, then one A2.2 entry per batch. A part is reused only when it succeeded
  // for exactly the same guarded input, so a resumed run retries just the failed batches. Parts are written to the
  // stage row as each one finishes, so a crash or timeout keeps every completed batch.
  async function runCurriculum(job, role, course, claimed, signal) {
    const assessments = await services.getAssessmentCatalog()
    const context = { role, course, assessments }
    const prior = Array.isArray(claimed.previous?.[0]?.parts) ? claimed.previous[0].parts : []
    const parts = []
    const inputKey = (stage, ctx) => hash([stage, PROMPTS[stage].id, PROMPTS[stage].version, prepareModelPayload(STAGE_CONTRACTS[stage].buildInput(ctx)).payload])
    const reuse = (key) => prior.find(part => part.inputHash === key && part.status === 'succeeded' && part.output)
    const save = async (status) => {
      await db.query(`UPDATE capx_intel.stage_runs SET output=$3::jsonb,lease_until=now()+make_interval(secs=>$4),updated_at=now()
        WHERE job_id=$1 AND stage='A2' AND lease_token=$2`, [job.id, claimed.token, json([{ status, mode: null, parts }]), LEASE_SECONDS])
    }
    const runPart = async (kind, stage, ctx, refs) => {
      const inputHash = inputKey(stage, ctx)
      const kept = reuse(inputHash)
      if (kept) { parts.push({ ...kept, reused: true }); return kept }
      let part
      try {
        const result = await client.invoke({ stage, context: ctx, courseId: course.id, jobId: job.id, signal })
        const invocation = result.invocationId ? (await db.query('SELECT model,latency_ms,reservations FROM capx_intel.ai_invocations WHERE id=$1', [result.invocationId])).rows[0] : null
        part = { kind, stage, refs, inputHash, status: result.status, mode: result.mode, invocationId: result.invocationId ?? null, model: invocation?.model ?? result.model ?? null,
          promptVersion: `${PROMPTS[stage].id}@${PROMPTS[stage].version}`, latencyMs: invocation?.latency_ms ?? null,
          reservedMicrodollars: (invocation?.reservations ?? []).reduce((total, item) => total + (item.microdollars ?? 0), 0),
          output: result.status === 'succeeded' ? result.output : null, errors: result.errors ?? [], reason: result.reason ?? null }
      } catch (error) {
        part = { kind, stage, refs, inputHash, status: 'failed', mode: error.mode ?? 'unavailable', invocationId: error.invocationId ?? null, model: null,
          promptVersion: `${PROMPTS[stage].id}@${PROMPTS[stage].version}`, output: null, errors: [], reason: ((error.code ? error.code + ': ' : '') + String(error.message)).slice(0, 300), code: error.code ?? null }
        log?.warn?.('A2 part failed', { jobId: job.id, kind, code: error.code ?? 'ERROR' })
      }
      parts.push(part)
      await save('running')
      return part
    }
    const plan = planCurriculum(context)
    const strategy = await runPart('plan', 'A2.1', context, plan.entries.map(entry => entry.ref))
    const stop = part => part.status !== 'succeeded' && (signal?.aborted || ['BUDGET_EXCEEDED', 'PROVIDER_HALTED', 'PROVIDER_UNAVAILABLE', 'VERTEX_IDENTITY', 'ANTHROPIC_IDENTITY'].includes(part.code))
    const batches = []
    if (strategy.status === 'succeeded') {
      for (const batch of plan.batches) {
        const part = await runPart('units', 'A2.2', { role, batch, strategy: strategy.output }, batch.map(entry => entry.ref))
        batches.push(part)
        if (stop(part)) break
      }
    }
    const complete = strategy.status === 'succeeded' && batches.length === plan.batches.length && batches.every(part => part.status === 'succeeded')
    const live = parts.filter(part => part.mode && part.mode !== 'unavailable')
    const mode = live.some(part => part.mode === 'live') ? 'live' : live.some(part => part.mode === 'fixture') ? 'fixture' : live.length ? 'cached' : 'unavailable'
    const summary = { mode, model: [...new Set(parts.map(part => part.model).filter(Boolean))].join(' + ') || null,
      promptVersion: [...new Set(parts.map(part => part.promptVersion))].join(' + '),
      latencyMs: parts.reduce((total, part) => total + (part.reused ? 0 : part.latencyMs ?? 0), 0),
      reservedMicrodollars: parts.reduce((total, part) => total + (part.reused ? 0 : part.reservedMicrodollars ?? 0), 0), parts }
    if (!complete) {
      const failed = parts.find(part => part.status !== 'succeeded')
      const status = parts.some(part => part.status === 'failed') ? 'failed' : 'rejected'
      return [{ ...summary, status, output: null, errors: failed?.errors ?? [], reason: failed ? `${failed.kind === 'plan' ? 'A2.1 plan' : 'A2.2 batch ' + failed.refs.join(',')}: ${failed.reason ?? failed.status}` : 'Incomplete.' }]
    }
    const outline = assembleOutline({ ...context, strategy: strategy.output, batches: batches.map(part => part.output) })
    const checked = validateOutline(outline, context)
    if (!checked.ok) return [{ ...summary, status: 'rejected', output: null, errors: checked.errors.slice(0, 20), reason: 'A2.3 assembly failed the full-course checks.' }]
    return [{ ...summary, status: 'succeeded', output: outline, semantic: { coverage: checked.coverage }, errors: [], reason: null }]
  }

  async function runStage(job, stage, role, course, earlier, signal, targetedA9) {
    const motionContexts = stage === 'A9' ? await contextFor(stage, role, course, earlier) : null
    const kinds = Array.isArray(motionContexts) ? motionContexts.map(context => context.kind) : []
    const claimed = await claim(job, stage, kinds, targetedA9)
    if (claimed.skip) return { stage, skipped: claimed.skip }
    let results
    let detail = null
    const describeFailure = error => {
      const message = (error.code ? error.code + ': ' : '') + String(error.message).slice(0, 240)
      detail ??= message
      log?.warn?.('AI stage failed', { jobId: job.id, stage, code: error.code ?? 'ERROR' })
      return message
    }
    let curriculum = null
    if (stage === 'A2') {
      try { curriculum = await runCurriculum(job, role, course, claimed, signal) } catch (error) { describeFailure(error) }
    }
    if (stage !== 'A2') try {
      const contexts = motionContexts ?? await contextFor(stage, role, course, earlier)
      if (!Array.isArray(contexts)) results = [{ mode: 'unavailable', status: 'unavailable', reason: contexts.unavailable }]
      else {
        results = []
        for (const context of contexts) {
          const motionKind = stage === 'A9' ? context.kind : undefined
          if (motionKind && claimed.complete.has(motionKind)) continue
          const enriched = stage === 'A9' ? { ...context, model: client.configuration().stages.A9.mode === 'fixture' ? 'fixture:synthetic' : client.configuration().stages.A9.model, promptVersion: `${PROMPTS.A9.id}:${PROMPTS.A9.version}` } : context
          try {
            results.push({ ...await client.invoke({ stage, context: enriched, courseId: course.id, jobId: job.id, signal }), motionKind })
          } catch (error) {
            results.push({ mode: error.mode ?? 'unavailable', status: 'failed', reason: describeFailure(error), motionKind, invocationId: error.invocationId })
            if (signal?.aborted || ['BUDGET_EXCEEDED', 'PROVIDER_HALTED', 'PROVIDER_UNAVAILABLE', 'VERTEX_IDENTITY'].includes(error.code)) break
          }
        }
      }
    } catch (error) {
      describeFailure(error)
      results = null
    }
    const ids = (results ?? []).map(item => item.invocationId).filter(Boolean)
    const recorded = ids.length ? (await db.query('SELECT id,model,prompt_version,latency_ms,reservations,created_at FROM capx_intel.ai_invocations WHERE id=ANY($1::text[])', [ids])).rows : []
    const metadata = new Map(recorded.map(row => [row.id, row]))
    const generated = results?.map(item => {
      const invocation = metadata.get(item.invocationId)
      return {
        status: item.status, mode: item.mode, model: invocation?.model ?? item.model ?? null,
        promptVersion: invocation?.prompt_version ?? item.promptVersion ?? null,
        latencyMs: invocation?.latency_ms ?? null,
        reservedMicrodollars: (invocation?.reservations ?? []).reduce((total, reservation) => total + (reservation.microdollars ?? 0), 0),
        ...(stage === 'A9' ? { motionKind: item.motionKind, partialRetryAttempts: claimed.partialRetryAttempts, spec: item.semantic?.spec ?? null,
          generatedAt: invocation?.created_at?.toISOString() ?? new Date().toISOString() } : { output: item.output, semantic: item.semantic ? { ...item.semantic, spec: undefined } : null }),
        errors: item.errors ?? [], reason: item.reason ?? null,
      }
    }) ?? null
    if (stage === 'A2') results = curriculum ? curriculum[0].parts.filter(part => part.invocationId && !part.reused).map(part => ({ invocationId: part.invocationId, reason: part.reason })) : null
    const output = stage === 'A2' ? curriculum : kinds.length ? combineMotionOutput(kinds, claimed.previous, generated) : generated
    if (stage === 'A2' && curriculum?.[0]?.reason) detail ??= curriculum[0].reason.slice(0, 300)
    const successful = output?.find(item => item.status === 'succeeded')
    const status = successful ? 'succeeded' : !results || output?.some(item => item.status === 'failed') ? 'failed'
      : output?.every(item => item.status === 'unavailable') ? 'unavailable' : 'rejected'
    const mode = successful?.mode ?? output?.[0]?.mode ?? null
    return db.transaction(async (tx) => {
      const current = (await tx.query('SELECT lease_token FROM capx_intel.stage_runs WHERE job_id=$1 AND stage=$2 FOR UPDATE', [job.id, stage])).rows[0]
      const latestRole = await roleRow(tx, job.role_id, { lock: true })
      const latestJob = (await tx.query('SELECT status FROM capx_intel.jobs WHERE id=$1', [job.id])).rows[0]
      if (current?.lease_token !== claimed.token) return { stage, skipped: 'lease lost' }
      const stale = !latestRole || latestRole.version !== job.role_version || latestJob?.status !== 'review'
      await tx.query(`UPDATE capx_intel.stage_runs SET status=$3,mode=$4,output=$5::jsonb,invocation_id=COALESCE($6,invocation_id),detail=$7,lease_token=NULL,lease_until=NULL,version=version+1,updated_at=now()
        WHERE job_id=$1 AND stage=$2`, [job.id, stage, stale ? 'stale' : status, mode, json(output), results?.find((item) => item.invocationId)?.invocationId ?? null,
        stale ? 'The role or pipeline changed while this stage ran; the result was not attached.' : detail ?? results?.find((item) => item.reason)?.reason ?? null])
      if (!stale && status === 'succeeded' && (stage === 'A2' || generated?.some(item => item.status === 'succeeded'))) {
        await attachToGate(tx, job, stage, { mode, generatedAt: new Date().toISOString(), items: output })
      }
      await tx.query("INSERT INTO capx_intel.runs (id,job_id,actor,stage,status,prompt_version,input_hash,output_ref,duration_ms,detail) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,0,$9)",
        [randomUUID(), job.id, stage, 'ai:' + stage, stale ? 'stale' : status, mode ?? 'none', hash([job.id, stage, job.role_version]), results?.find((item) => item.invocationId)?.invocationId ?? null, detail])
      return { stage, status: stale ? 'stale' : status, mode, output }
    })
  }

  async function run({ principal, jobId, stages = AI_STAGE_ORDER, signal }) {
    operationsScope(principal)
    if (!Array.isArray(stages) || !stages.length || stages.some((stage) => !AI_STAGE_ORDER.includes(stage))) fail(400, 'INVALID_STAGES', 'Choose stages from ' + AI_STAGE_ORDER.join(', ') + '.')
    const flag = (await db.query("SELECT enabled FROM capx_intel.feature_flags WHERE name='ai_stages'")).rows[0]
    if (flag?.enabled === false) fail(409, 'AI_STAGES_DISABLED', 'AI stages are switched off in settings.')
    const job = await loadJob(jobId)
    if (job.status !== 'review') fail(409, 'PIPELINE_NOT_IN_REVIEW', 'AI stages run on a drafted curriculum before its gates are decided.')
    const targetedA9 = stages.length === 1 && stages[0] === 'A9'
    const decided = (await db.query("SELECT kind FROM capx_intel.gates WHERE role_id=$1 AND role_version=$2 AND kind<>'G1' AND applicable AND status NOT IN ('pending','changes_requested') AND (NOT $3::boolean OR kind='G4')", [job.role_id, job.role_version, targetedA9])).rows
    if (decided.length) fail(409, 'GATES_DECIDED', 'A reviewer has already decided ' + decided.map((row) => row.kind).join(', ') + '; AI proposals can no longer change what was reviewed.')
    const roleRecord = await roleRow(db, job.role_id)
    if (roleRecord?.version !== job.role_version) fail(409, 'PIPELINE_STALE', 'This pipeline belongs to a previous role version.')
    const role = roleDto(roleRecord, true)
    const course = await loadCourseVersion(db, job.role_id, job.role_version)
    if (!course) fail(409, 'CURRICULUM_MISSING', 'Run the curriculum stage first.')
    const earlier = Object.fromEntries((await stageRows(job.id)).filter((row) => row.status === 'succeeded').map((row) => [row.stage, row.output?.[0]?.output ?? null]))
    const outcomes = []
    for (const stage of AI_STAGE_ORDER.filter((item) => stages.includes(item))) {
      const outcome = await runStage(job, stage, role, course, earlier, signal, targetedA9)
      if (outcome.status === 'succeeded') earlier[stage] = outcome.output?.[0]?.output ?? null
      outcomes.push({ stage: outcome.stage, status: outcome.status ?? 'skipped', mode: outcome.mode ?? null, skipped: outcome.skipped ?? null })
    }
    await audit(services, log, { principal, action: 'intel.ai.stages', subjectId: job.id, details: { outcomes: outcomes.map(({ stage, status, mode }) => ({ stage, status, mode })) } })
    return { jobId: job.id, outcomes, stages: await stageRows(job.id) }
  }

  async function reset({ principal, jobId, stage }) {
    operationsScope(principal)
    if (!AI_STAGE_ORDER.includes(stage)) fail(400, 'INVALID_STAGES', 'Unknown stage.')
    const result = await db.query("UPDATE capx_intel.stage_runs SET status='pending',attempts=0,lease_token=NULL,lease_until=NULL,version=version+1,updated_at=now() WHERE job_id=$1 AND stage=$2 AND status IN ('failed','rejected','unavailable','stale') RETURNING stage", [jobId, stage])
    if (!result.rowCount) fail(409, 'STAGE_NOT_RESETTABLE', 'Only failed, rejected, unavailable or stale stages can be reset.')
    await audit(services, log, { principal, action: 'intel.ai.reset', subjectId: jobId, details: { stage } })
    return { jobId, stage, status: 'pending' }
  }

  return { run, reset, stageRows }
}
