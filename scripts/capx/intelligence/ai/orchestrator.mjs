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

export const AI_STAGE_ORDER = ['A2', 'A3', 'A8', 'A9', 'A10']
const MAX_ATTEMPTS = 3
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

export function createAiOrchestrator({ db, services, client, log, loadCourseVersion }) {
  async function loadJob(jobId) {
    const job = (await db.query('SELECT * FROM capx_intel.jobs WHERE id=$1', [jobId])).rows[0]
    if (!job) fail(404, 'PIPELINE_NOT_FOUND', 'Pipeline not found.')
    return job
  }

  async function stageRows(jobId) {
    return (await db.query('SELECT job_id AS "jobId",stage,role_version AS "roleVersion",status,mode,attempts,invocation_id AS "invocationId",output,detail,version,updated_at AS "updatedAt" FROM capx_intel.stage_runs WHERE job_id=$1 ORDER BY stage', [jobId])).rows
  }

  async function claim(job, stage) {
    return db.transaction(async (tx) => {
      await tx.query(`INSERT INTO capx_intel.stage_runs (job_id,stage,role_version,status) VALUES ($1,$2,$3,'pending') ON CONFLICT (job_id,stage) DO NOTHING`, [job.id, stage, job.role_version])
      const row = (await tx.query('SELECT * FROM capx_intel.stage_runs WHERE job_id=$1 AND stage=$2 FOR UPDATE', [job.id, stage])).rows[0]
      if (row.status === 'succeeded' && row.role_version === job.role_version) return { skip: 'already succeeded' }
      if (row.status === 'running' && row.lease_until > new Date()) return { skip: 'another worker holds the lease' }
      if (row.status === 'failed' && row.attempts >= MAX_ATTEMPTS) return { skip: 'retry limit reached; reset the stage to try again' }
      const token = randomUUID()
      await tx.query(`UPDATE capx_intel.stage_runs SET status='running',role_version=$3,lease_token=$4,lease_until=now()+make_interval(secs=>$5),attempts=attempts+1,version=version+1,updated_at=now()
        WHERE job_id=$1 AND stage=$2`, [job.id, stage, job.role_version, token, LEASE_SECONDS])
      return { token }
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
    const payload = { ...gate.review_payload, aiProposals: { ...(gate.review_payload.aiProposals ?? {}), [stage]: value } }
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

  async function runStage(job, stage, role, course, earlier, signal) {
    const claimed = await claim(job, stage)
    if (claimed.skip) return { stage, skipped: claimed.skip }
    let results
    let detail = null
    const describeFailure = error => {
      const message = (error.code ? error.code + ': ' : '') + String(error.message).slice(0, 240)
      detail ??= message
      log?.warn?.('AI stage failed', { jobId: job.id, stage, code: error.code ?? 'ERROR' })
      return message
    }
    try {
      const contexts = await contextFor(stage, role, course, earlier)
      if (!Array.isArray(contexts)) results = [{ mode: 'unavailable', status: 'unavailable', reason: contexts.unavailable }]
      else {
        results = []
        for (const context of contexts) {
          const enriched = stage === 'A9' ? { ...context, model: client.configuration().stages.A9.mode === 'fixture' ? 'fixture:synthetic' : client.configuration().stages.A9.model, promptVersion: `${PROMPTS.A9.id}:${PROMPTS.A9.version}` } : context
          try {
            results.push(await client.invoke({ stage, context: enriched, courseId: course.id, jobId: job.id, signal }))
          } catch (error) {
            results.push({ mode: 'unavailable', status: 'failed', reason: describeFailure(error) })
            if (signal?.aborted || ['BUDGET_EXCEEDED', 'PROVIDER_HALTED', 'PROVIDER_UNAVAILABLE', 'VERTEX_IDENTITY'].includes(error.code)) break
          }
        }
      }
    } catch (error) {
      describeFailure(error)
      results = null
    }
    const status = !results ? 'failed' : results.some(item => item.status === 'succeeded') ? 'succeeded'
      : results.some(item => item.status === 'failed') ? 'failed'
      : results.every(item => item.status === 'unavailable') ? 'unavailable' : 'rejected'
    const mode = results?.find((item) => item.status === 'succeeded')?.mode ?? results?.[0]?.mode ?? null
    const ids = (results ?? []).map(item => item.invocationId).filter(Boolean)
    const recorded = ids.length ? (await db.query('SELECT id,model,prompt_version,latency_ms,reservations FROM capx_intel.ai_invocations WHERE id=ANY($1::text[])', [ids])).rows : []
    const metadata = new Map(recorded.map(row => [row.id, row]))
    const output = results?.map(item => {
      const invocation = metadata.get(item.invocationId)
      return {
        status: item.status, mode: item.mode, model: invocation?.model ?? item.model ?? null,
        promptVersion: invocation?.prompt_version ?? item.promptVersion ?? null,
        latencyMs: invocation?.latency_ms ?? null,
        reservedMicrodollars: (invocation?.reservations ?? []).reduce((total, reservation) => total + (reservation.microdollars ?? 0), 0),
        ...(stage === 'A9' ? { spec: item.semantic?.spec ?? null } : { output: item.output, semantic: item.semantic ? { ...item.semantic, spec: undefined } : null }),
        errors: item.errors ?? [], reason: item.reason ?? null,
      }
    }) ?? null
    return db.transaction(async (tx) => {
      const current = (await tx.query('SELECT lease_token FROM capx_intel.stage_runs WHERE job_id=$1 AND stage=$2 FOR UPDATE', [job.id, stage])).rows[0]
      const latestRole = await roleRow(tx, job.role_id, { lock: true })
      const latestJob = (await tx.query('SELECT status FROM capx_intel.jobs WHERE id=$1', [job.id])).rows[0]
      if (current?.lease_token !== claimed.token) return { stage, skipped: 'lease lost' }
      const stale = !latestRole || latestRole.version !== job.role_version || latestJob?.status !== 'review'
      await tx.query(`UPDATE capx_intel.stage_runs SET status=$3,mode=$4,output=$5::jsonb,invocation_id=$6,detail=$7,lease_token=NULL,lease_until=NULL,version=version+1,updated_at=now()
        WHERE job_id=$1 AND stage=$2`, [job.id, stage, stale ? 'stale' : status, mode, json(output), results?.find((item) => item.invocationId)?.invocationId ?? null,
        stale ? 'The role or pipeline changed while this stage ran; the result was not attached.' : detail ?? results?.find((item) => item.reason)?.reason ?? null])
      if (!stale && status === 'succeeded') await attachToGate(tx, job, stage, { mode, generatedAt: new Date().toISOString(), items: output })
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
    const decided = (await db.query("SELECT kind FROM capx_intel.gates WHERE role_id=$1 AND role_version=$2 AND kind<>'G1' AND applicable AND status NOT IN ('pending','changes_requested')", [job.role_id, job.role_version])).rows
    if (decided.length) fail(409, 'GATES_DECIDED', 'A reviewer has already decided ' + decided.map((row) => row.kind).join(', ') + '; AI proposals can no longer change what was reviewed.')
    const roleRecord = await roleRow(db, job.role_id)
    const role = roleDto(roleRecord, true)
    const course = await loadCourseVersion(db, job.role_id, job.role_version)
    if (!course) fail(409, 'CURRICULUM_MISSING', 'Run the curriculum stage first.')
    const earlier = Object.fromEntries((await stageRows(job.id)).filter((row) => row.status === 'succeeded').map((row) => [row.stage, row.output?.[0]?.output ?? null]))
    const outcomes = []
    for (const stage of AI_STAGE_ORDER.filter((item) => stages.includes(item))) {
      const outcome = await runStage(job, stage, role, course, earlier, signal)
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
