import assert from 'node:assert/strict'
import test from 'node:test'
import { contentHash, validateLesson } from '../../../app/src/capx/motion/spec.ts'
import { compileWorkProfile } from '../../../scripts/capx/intelligence/compiler.mjs'
import { buildCourse, validateCourse } from '../../../scripts/capx/intelligence/curriculum.mjs'
import { DEMO_ROLES } from '../../../scripts/capx/intelligence/demo-fixtures.mjs'
import { SYNTHETIC } from '../../../scripts/capx/intelligence/ai/fixtures.mjs'
import { aiReviewHash, promoteAiArtifacts, selectAiArtifacts } from '../../../scripts/capx/intelligence/ai/review-promotion.mjs'
import { STAGE_CONTRACTS, validateOutline } from '../../../scripts/capx/intelligence/ai/stages.mjs'
import { syntheticOutline } from './outline-fixture.mjs'
import { getFixtureAssessments, getFixtureCapabilities } from '../../../scripts/capx/intelligence/registry-fixture.mjs'

const capabilities = getFixtureCapabilities()
const assessments = getFixtureAssessments()
const role = { ...DEMO_ROLES[0], ...compileWorkProfile(DEMO_ROLES[0], capabilities), version: 1 }
const unitsOf = course => course.modules.flatMap(module => module.units)
const draft = () => buildCourse({ role, capabilities, assessments })
const retries = course => unitsOf(course).find(unit => unit.capabilityIds.includes('retries'))
const group = items => ({ generatedAt: '2026-12-01T12:00:00.000Z', mode: 'fixture', items })
const item = fields => ({ status: 'succeeded', mode: 'fixture', model: 'fixture:synthetic', promptVersion: '1', latencyMs: 0, reservedMicrodollars: 0, ...fields })

function approvedGate(kind, stage, items, indices, baseline) {
  const gate = { id: 'gate-' + kind, kind, status: 'approved', review_payload: { aiProposals: { [stage]: group(items) } } }
  gate.review_payload.acceptedAi = selectAiArtifacts(kind, gate.review_payload, indices.map(index => ({ stage, index })), baseline.course, assessments)
  gate.subject_hash = aiReviewHash(kind, gate.review_payload, baseline.checkpoints)
  return gate
}

function publication(baseline, gates) {
  return promoteAiArtifacts({ ...baseline, assessments, gates, decisionHashes: new Map(gates.map(gate => [gate.id, gate.subject_hash])) })
}

// A complete assembled outline (every content unit), with the retries unit rewritten so assertions can find it.
function outline(unit, course) {
  return syntheticOutline({ role, course, assessments }, (assembled) => {
    const entry = assembled.units.find(item => item.unitId === unit.id)
    entry.objectives = [{ objectiveId: unit.id + '-objective-1', verb: 'trace', text: 'Trace a capped retry in a synthetic incident and name the observable stopping condition.', evidence: entry.objectives[0].evidence }]
    entry.misconceptions = [{ id: 'mc.retries', text: 'A retry delay keeps growing after the cap.', correction: 'The cap bounds every later delay.' }]
    entry.applicationTask = 'Compare the timed requests in a sanitized trace.'
    entry.effortMinutes = 18
    return assembled
  })
}

function checkpoint(unit) {
  return { items: [
    { unitId: unit.id, kind: 'retrieval', prompt: 'What stops the next delay from doubling again?', choices: ['Maximum delay', 'First response'], answerIndex: 0,
      misconceptionId: 'mc.retries', feedback: 'The cap bounds delay even if enough attempts remain.' },
    { unitId: unit.id, kind: 'self_explanation', prompt: 'Explain how the observed schedule changes as you lower the cap.', choices: [], answerIndex: -1,
      misconceptionId: 'mc.retries', feedback: 'Compare two schedules and describe the shortened delays.' },
  ] }
}

function motion(unit, kind) {
  const context = {
    binding: { courseId: 'course-pay-101', unitId: unit.id, objectiveId: unit.objectiveIds[0], capabilityIds: ['retries'] },
    kind, objective: unit.objectives[0], misconception: 'Doubling continues beyond its cap.',
    misconceptionIds: ['mc.retries'], reviewTopic: kind === 'revision-reel' ? 'quick.backoff' : null,
    audience: { level: 'working', prerequisites: [] },
    simulators: { wait: { id: 'payments.backoff/1', params: { baseSeconds: 1, capSeconds: 8, attempts: 6 } } },
    model: 'fixture:synthetic', promptVersion: '1',
  }
  const artifact = STAGE_CONTRACTS.A9.validate(SYNTHETIC.A9({ kind }), context)
  assert.equal(artifact.ok, true, artifact.errors.join('\n'))
  return artifact.spec
}

test('explicit gate selections promote only the reviewed learning artifacts and keep private practice answers out of the course', () => {
  const baseline = draft()
  const unit = retries(baseline.course)
  const g2 = approvedGate('G2', 'A2', [item({ output: outline(unit, baseline.course) })], [0], baseline)
  const g3 = approvedGate('G3', 'A8', [item({ output: checkpoint(unit) })], [0], baseline)
  const reel = motion(unit, 'revision-reel')
  const video = motion(unit, 'explainer')
  const g4 = approvedGate('G4', 'A9', [item({ spec: reel }), item({ spec: video })], [1], baseline)
  const published = publication(baseline, [g2, g3, g4])
  const revised = retries(published.course)

  assert.deepEqual(validateCourse({ ...published, role, capabilities, assessments }), [])
  assert.equal(unit.reviewedAi, undefined)
  assert.equal(revised.id, unit.id)
  assert.deepEqual(revised.capabilityIds, unit.capabilityIds)
  assert.deepEqual(revised.assessmentBlueprintIds, unit.assessmentBlueprintIds)
  assert.equal(revised.effortMinutes, 18, 'the reviewed effort estimate survives promotion')
  assert.equal(published.course.estimatedMinutes, unitsOf(published.course).reduce((sum, item) => sum + item.effortMinutes, 0))
  assert.match(revised.lesson.explanation, /Synthetic fixture explanation/)
  assert.equal(revised.lesson.misconceptions[0].correction, 'The cap bounds every later delay.')
  assert.ok(revised.lesson.predictionQuestions.length >= 1 && revised.lesson.successCriteria.length >= 2)
  assert.ok(published.course.aiPlan.modules.length > 0 && published.course.aiPlan.provenance.approval === 'human_approved')
  assert.match(revised.objectives[0], /observable stopping condition/)
  assert.deepEqual(revised.misconceptions, ['A retry delay keeps growing after the cap.'])
  assert.equal(revised.reviewedAi.outline.mode, 'fixture')
  assert.equal(revised.reviewedAi.checkpoint.stage, 'A8')
  assert.equal(revised.reviewedAi.motion.length, 1)
  assert.equal(revised.reviewedAi.motion[0].spec.kind, 'explainer')
  assert.equal(revised.reviewedAi.motion[0].spec.provenance.reviewStatus, 'approved')
  assert.equal(validateLesson(revised.reviewedAi.motion[0].spec).ok, true)
  assert.equal(revised.reviewedAi.motion[0].contentHash, contentHash(video))
  assert.equal(published.promotedCheckpoints.length, 1)
  const promoted = published.promotedCheckpoints[0]
  assert.equal(promoted.id, unit.checkpointId)
  assert.equal(promoted.items.length, 3)
  assert.equal(promoted.answers[promoted.items[0].id], promoted.items[0].options[0].id)
  assert.ok(!JSON.stringify(published.course).includes('Maximum delay'))
  assert.ok(!JSON.stringify(published.course).includes('Backoff doubles, then stops'))
})

test('review state, artifact content, private checkpoint base, and the exact approval hash are checked again at publication', () => {
  const baseline = draft()
  const unit = retries(baseline.course)
  const gate = approvedGate('G3', 'A8', [item({ output: checkpoint(unit) })], [0], baseline)
  const tampered = structuredClone(gate)
  tampered.review_payload.aiProposals.A8.items[0].output.items[0].answerIndex = 1
  assert.throws(() => publication(baseline, [tampered]), { code: 'AI_PROMOTION_INVALID' })
  const altered = structuredClone(baseline)
  altered.checkpoints.find(item => item.unitId === unit.id).answers.feedback = 'A later change to the original practice feedback.'
  assert.throws(() => publication(altered, [gate]), { code: 'AI_PROMOTION_INVALID' })
  assert.throws(() => publication(baseline, [{ ...gate, status: 'pending' }]), { code: 'AI_PROMOTION_INVALID' })
  assert.throws(() => promoteAiArtifacts({ ...baseline, assessments, gates: [gate], decisionHashes: new Map() }), { code: 'AI_PROMOTION_INVALID' })
  const unselected = { ...gate, review_payload: { aiProposals: gate.review_payload.aiProposals } }
  assert.deepEqual(publication(baseline, [unselected]).course, baseline.course)
})

test('unknown selections, advisory stages, unbound motion, duplicate artifacts and unsafe checkpoint options cannot be selected', () => {
  const baseline = draft()
  const unit = retries(baseline.course)
  const select = (kind, payload, accepted) => selectAiArtifacts(kind, { aiProposals: payload }, accepted, baseline.course, assessments)
  assert.throws(() => select('G5', { A10: group([item({ output: {} })]) }, [{ stage: 'A10', index: 0 }]), { code: 'INVALID_AI_SELECTION' })
  assert.throws(() => select('G3', { A8: group([item({ output: checkpoint(unit) })]) }, [{ stage: 'A8', index: 0 }, { stage: 'A8', index: 0 }]), { code: 'INVALID_AI_SELECTION' })
  assert.throws(() => select('G2', { A2: group([item({ output: outline(unit, baseline.course) })]) }, [{ stage: 'A2', index: 9 }]), { code: 'AI_PROPOSAL_UNAVAILABLE' })
  const partial = outline(unit, baseline.course)
  partial.units.pop()
  assert.throws(() => select('G2', { A2: group([item({ output: partial })]) }, [{ stage: 'A2', index: 0 }]), { code: 'AI_PROPOSAL_UNAVAILABLE' }, 'a partial outline cannot be selected')
  const legacy = { units: [{ unitId: unit.id, objectives: [{ text: 'Trace a capped retry and name the stopping condition.', verb: 'trace', evidence: 'learning-only' }], misconceptions: [], applicationTask: 'x', effortMinutes: 35 }],
    capstone: { title: 't', brief: 'b' }, rationale: 'r' }
  assert.throws(() => select('G2', { A2: group([item({ output: legacy })]) }, [{ stage: 'A2', index: 0 }]), { code: 'AI_PROPOSAL_UNAVAILABLE' }, 'single-shot outlines are no longer promotable')
  const unrelated = motion(unit, 'revision-reel')
  unrelated.binding.unitId = 'another-unit'
  assert.throws(() => select('G4', { A9: group([item({ spec: unrelated })]) }, [{ stage: 'A9', index: 0 }]), { code: 'AI_PROPOSAL_UNAVAILABLE' })
  const contaminated = checkpoint(unit)
  contaminated.items[0].choices[0] = 'See https://example.invalid'
  assert.throws(() => select('G3', { A8: group([item({ output: contaminated })]) }, [{ stage: 'A8', index: 0 }]), { code: 'AI_PROPOSAL_UNAVAILABLE' })
})


const databaseUrl = process.env.CAPX_INTEL_TEST_DATABASE_URL
test('PostgreSQL promotes selected gates transactionally into a learner course and server-only practice', { skip: !databaseUrl && 'Set CAPX_INTEL_TEST_DATABASE_URL' }, async t => {
  const { disposableDatabase } = await import('./database-fixture.mjs')
  const { migratePreview } = await import('../../../scripts/capx/intelligence/preview/database.mjs')
  const { demoPrincipal, fixtureServices, routeTable } = await import('../../../scripts/capx/intelligence/preview/transport.mjs')
  const { registerIntelligence } = await import('../../../scripts/capx/intelligence/index.mjs')
  const db = await disposableDatabase(t, databaseUrl)
  await migratePreview(db)
  const admin = demoPrincipal('admin')
  const employer = demoPrincipal('employer')
  const mentor = demoPrincipal('mentor')
  const learner = demoPrincipal('learner')
  const table = routeTable()
  const intel = await registerIntelligence({
    route: table.route, db, services: fixtureServices({ getMentorAssignments: principal => principal.userId === mentor.userId ? ['role-paylane-backend'] : [] }),
    env: { CAPX_AI_MODE: 'fixture' }, log: { warn() {} },
  })
  await intel.seedDemo({ principal: admin })
  const role = '/employer/roles/role-paylane-backend'
  const send = (method, path, principal, body = {}) => table.execute(method, path, { principal, body })
  const post = (...args) => send('POST', ...args)
  const get = (...args) => send('GET', ...args)
  const decided = (gate, acceptedAi) => ({ expectedVersion: gate.version, decision: 'approved', comment: 'Reviewed the exact synthetic artifact.', ...(acceptedAi === undefined ? {} : { acceptedAi }) })
  assert.ok((await post(role + '/confirm', employer, { expectedVersion: 1, comment: 'Fictional work profile confirmed.' })).data)
  const { data: { pipeline } } = await post(role + '/generate', employer, { expectedVersion: 1 })
  const job = '/admin/pipelines/' + pipeline.id
  const ready = await post(job + '/action', admin, { action: 'run', expectedVersion: pipeline.version })
  assert.equal(ready.data.status, 'review')
  const run = await post(job + '/ai-stages', admin, {})
  assert.ok(run.data, JSON.stringify(run))
  const { data: { items: gates } } = await get('/admin/gates', admin)
  const byKind = kind => gates.find(gate => gate.subjectId === 'role-paylane-backend' && gate.kind === kind)
  const g2 = byKind('G2')
  const g3 = byKind('G3')
  const g4 = byKind('G4')
  const g5 = byKind('G5')
  const retryChoice = g3.reviewPayload.aiProposals.A8.items.findIndex(item => item.output?.items?.[0]?.unitId.endsWith('-unit-retries'))
  assert.ok(retryChoice >= 0)
  assert.equal(g4.applicable, true)
  assert.deepEqual(g4.reviewPayload.aiProposals.A9.items.map(item => item.spec.kind), ['revision-reel', 'explainer'])
  assert.equal((await get('/courses/course-pay-101', learner)).status, 404)
  const unitId = g3.reviewPayload.aiProposals.A8.items[retryChoice].output.items[0].unitId
  assert.equal(await intel.getUnitCheckpoint(unitId, 1), null)
  await assert.rejects(intel.decideGate({ principal: { ...mentor, userId: 'unassigned-reviewer' }, gateId: g2.id,
    ...decided(g2, [{ stage: 'A2', index: 0 }]) }), { code: 'GATE_NOT_FOUND' })
  await assert.rejects(intel.decideGate({ principal: mentor, gateId: g2.id, ...decided({ ...g2, version: g2.version - 1 }, [{ stage: 'A2', index: 0 }]) }), { code: 'VERSION_CONFLICT' })
  const selected = await intel.decideGate({ principal: mentor, gateId: g2.id, ...decided(g2, [{ stage: 'A2', index: 0 }]) })
  assert.match(selected.reviewPayload.acceptedAi[0].artifactHash, /^[a-f0-9]{64}$/)
  assert.equal((await get('/courses/course-pay-101', learner)).status, 404)

  const decide = (gate, selection) => post('/admin/gates/' + gate.id + '/decision', admin, decided(gate, selection))
  assert.equal((await decide(g5, [{ stage: 'A10', index: 0 }])).error.code, 'INVALID_AI_SELECTION')
  assert.ok((await decide(g3, [{ stage: 'A8', index: retryChoice }])).data)
  assert.ok((await decide(g4, [{ stage: 'A9', index: 0 }, { stage: 'A9', index: 1 }])).data)
  assert.ok((await decide(g5)).data)
  const result = await post(job + '/action', admin, { action: 'publish', expectedVersion: ready.data.version })
  assert.equal(result.data?.status, 'published', JSON.stringify(result))

  const { data: published } = await get('/courses/course-pay-101', learner)
  const unit = retries(published)
  assert.equal(unit.reviewedAi.outline.approval, 'human_approved')
  assert.equal(unit.reviewedAi.checkpoint.mode, 'fixture')
  assert.deepEqual(unit.reviewedAi.motion.map(item => item.spec.kind), ['revision-reel', 'explainer'])
  assert.ok(unit.reviewedAi.motion.every(item => item.spec.provenance.reviewStatus === 'approved'))
  const stored = await intel.getUnitCheckpoint(unit.id, published.version)
  assert.ok(stored.answers[stored.items[0].id])
  assert.equal(unit.checkpointId, stored.id)
  assert.ok(!JSON.stringify(published).includes(stored.answers[stored.items[0].id]))
  const latest = (await db.query('SELECT actor_id,subject_hash FROM capx_intel.gate_decisions WHERE gate_id=$1 ORDER BY gate_version DESC LIMIT 1', [g2.id])).rows[0]
  assert.equal(latest.actor_id, mentor.userId)
  assert.match(latest.subject_hash, /^[a-f0-9]{64}$/)
  assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM capx_intel.cost_ledger')).rows[0].count, 0)
})

test('targeted A9 retries only an unfinished kind, preserves a previously accepted provider result and stops at G4', { skip: !databaseUrl && 'Set CAPX_INTEL_TEST_DATABASE_URL' }, async t => {
  const { disposableDatabase } = await import('./database-fixture.mjs')
  const { migratePreview } = await import('../../../scripts/capx/intelligence/preview/database.mjs')
  const { demoPrincipal, fixtureServices, routeTable } = await import('../../../scripts/capx/intelligence/preview/transport.mjs')
  const { registerIntelligence } = await import('../../../scripts/capx/intelligence/index.mjs')
  const { loadCourseVersion } = await import('../../../scripts/capx/intelligence/pipeline.mjs')
  const { createAiOrchestrator } = await import('../../../scripts/capx/intelligence/ai/orchestrator.mjs')
  const db = await disposableDatabase(t, databaseUrl)
  await migratePreview(db)
  const admin = demoPrincipal('admin')
  const employer = demoPrincipal('employer')
  const services = fixtureServices()
  const table = routeTable()
  const intel = await registerIntelligence({ route: table.route, db, services, env: { CAPX_AI_MODE: 'fixture' }, log: { warn() {} } })
  await intel.seedDemo({ principal: admin })
  const role = '/employer/roles/role-paylane-backend'
  const post = (path, principal, body = {}) => table.execute('POST', path, { principal, body })
  assert.ok((await post(role + '/confirm', employer, { expectedVersion: 1, comment: 'Fictional requirements approved.' })).data)
  const { data: { pipeline } } = await post(role + '/generate', employer, { expectedVersion: 1 })
  assert.equal((await post('/admin/pipelines/' + pipeline.id + '/action', admin, { action: 'run', expectedVersion: pipeline.version })).data.status, 'review')
  const requests = []
  const started = Promise.withResolvers()
  const release = Promise.withResolvers()
  const orchestrator = createAiOrchestrator({ db, services, loadCourseVersion, client: {
    configuration: () => ({ stages: { A9: { mode: 'fixture' } } }),
    async invoke({ context }) {
      requests.push(context.kind)
      if (requests.length === 2) return { status: 'rejected', mode: 'fixture', errors: ['Scene caption exceeded the local limit.'] }
      if (requests.length === 3) {
        started.resolve()
        await release.promise
      }
      return { status: 'succeeded', mode: 'fixture', semantic: STAGE_CONTRACTS.A9.validate(SYNTHETIC.A9({ kind: context.kind }), context) }
    },
  } })
  const run = () => orchestrator.run({ principal: admin, jobId: pipeline.id, stages: ['A9'] })
  const before = await run()
  assert.deepEqual(requests, ['revision-reel', 'explainer'])
  assert.deepEqual(before.stages[0].output.map(item => item.status), ['succeeded', 'rejected'])
  assert.equal(before.stages[0].status, 'succeeded')
  const gateFor = async kind => (await table.execute('GET', '/admin/gates', { principal: admin })).data.items.find(gate => gate.kind === kind)
  const initialG4 = await gateFor('G4')
  const legacy = before.stages[0].output.map(({ motionKind, generatedAt, ...item }) => item)
  await db.query("UPDATE capx_intel.stage_runs SET output=$2::jsonb,attempts=3 WHERE job_id=$1 AND stage='A9'", [pipeline.id, JSON.stringify(legacy)])
  const g2 = await gateFor('G2')
  const close = gate => post('/admin/gates/' + gate.id + '/decision', admin,
    { expectedVersion: gate.version, decision: 'approved', comment: 'Reviewed fixture materials.' })
  assert.ok((await close(g2)).data)

  const pending = run()
  await Promise.race([started.promise, pending.then(() => assert.fail('Missing-sibling invocation did not start.'))])
  try {
    assert.equal((await close(initialG4)).error.code, 'MOTION_REVIEW_RUNNING')
  } finally {
    release.resolve()
  }
  const retried = await pending
  assert.deepEqual(requests, ['revision-reel', 'explainer', 'explainer'])
  assert.equal(retried.stages[0].attempts, 4)
  assert.deepEqual(retried.stages[0].output[0], legacy[0])
  assert.deepEqual(retried.stages[0].output.map(item => item.spec.kind), ['revision-reel', 'explainer'])
  const updatedG4 = await gateFor('G4')
  assert.equal(updatedG4.version, initialG4.version + 1)
  assert.deepEqual(updatedG4.reviewPayload.aiProposals.A9.items[0], legacy[0])
  assert.equal((await run()).outcomes[0].skipped, 'already succeeded')
  assert.ok((await close(updatedG4)).data)
  await assert.rejects(run, { code: 'GATES_DECIDED' })
  assert.equal(requests.length, 3)
})
