import assert from 'node:assert/strict'
import { generateKeyPairSync, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { passwordHash } from '../../../scripts/capx/platform/auth.mjs'
import { loadEnvironment } from '../../../scripts/capx/platform/config.mjs'
import { migrate, openDatabase } from '../../../scripts/capx/platform/db.mjs'
import { createPlatform } from '../../../scripts/capx/platform/index.mjs'
import { discoverIntelligence } from '../../../scripts/capx/platform/intelligence.mjs'
import { adminScopes, seedDemo } from '../../../scripts/capx/platform/seed.mjs'
import { createIssuer, verifySigned } from '../../../scripts/capx/platform/signing.mjs'
import { examTasks } from '../../../scripts/capx/platform/assessment.mjs'
import { blueprint } from '../../../scripts/capx/platform/registry.mjs'

loadEnvironment()
const url = process.env.CAPX_TEST_DATABASE_URL
const roleId = 'role-paylane-backend'
const blueprintId = 'test.pay-101'
const password = randomUUID()

function client(origin) {
  const cookies = new Map()
  let csrf
  async function request(path, body, method = body === undefined ? 'GET' : 'POST') {
    const response = await fetch(origin + (path === '/health' ? path : '/api/capx/v1' + path), {
      method,
      headers: { Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json', Origin: origin, 'X-CSRF-Token': csrf }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    for (const value of response.headers.getSetCookie()) {
      const [key, token] = value.split(';')[0].split('=')
      if (token) cookies.set(key, token)
      else cookies.delete(key)
    }
    const json = await response.json()
    return { ...json, status: response.status }
  }
  async function get(path, body) {
    const response = await request(path, body)
    assert.equal(response.ok, true, JSON.stringify(response.error))
    return response.data
  }
  return {
    request, get,
    async login(email) {
      csrf = (await get('/auth/csrf')).csrfToken
      await get('/auth/login', { email, password })
      const session = await get('/session')
      csrf = session.csrfToken
      return session
    },
  }
}

test('Paylane practice, unseen exam, mentor attestation and public proof use real PostgreSQL', { skip: !url && 'Set CAPX_TEST_DATABASE_URL.' }, async (t) => {
  assert.notEqual(url, process.env.DATABASE_URL)
  const db = openDatabase(url)
  await migrate(db)
  const credentials = await passwordHash(password)
  const users = {}
  for (const [label, role] of [['learner', 'learner'], ['other', 'learner'], ['community', 'learner'], ['mentor', 'mentor'], ['employer', 'employer']]) {
    const id = randomUUID()
    const email = `${id}@capable.test`
    await db.query('INSERT INTO capx_core.users (id,email,display_name,password_hash,role,demo) VALUES ($1,$2,$3,$4,$5,true)',
      [id, email, `${label} stress test`, credentials, role])
    users[label] = { id, email }
  }
  await db.query("INSERT INTO capx_core.organizations(id,name,demo) VALUES ('demo-paylane','Paylane',true) ON CONFLICT DO NOTHING")
  await db.query("INSERT INTO capx_core.memberships(user_id,org_id) VALUES ($1,'demo-paylane')", [users.employer.id])
  await db.query('INSERT INTO capx_core.mentor_assignments(mentor_id,learner_id) VALUES ($1,$2)', [users.mentor.id, users.learner.id])

  let platform
  let time = new Date()
  const server = createServer((req, res) => void platform.handle(req, res, new URL(req.url, origin)))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = `http://127.0.0.1:${server.address().port}`
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    await db.query('DELETE FROM capx_core.resource_flag_reviews WHERE reviewer_id=$1', [users.mentor.id])
    await db.query('DELETE FROM capx_core.resource_flags WHERE learner_id=ANY($1)', [[users.learner.id, users.other.id, users.community.id]])
    await db.close()
  })
  platform = await createPlatform({ db, register: null, issuer: createIssuer(generateKeyPairSync('ed25519').privateKey), now: () => time,
    env: { DATABASE_URL: 'test only', SESSION_SECRET: randomUUID(), CAPX_DEMO_MODE: '1', CAPX_FIXTURE_MODE: '1', APP_ORIGIN: origin, NODE_ENV: 'test' } })

  const learner = client(origin)
  const mentor = client(origin)
  const other = client(origin)
  const employer = client(origin)
  const viewer = client(origin)
  const community = client(origin)
  await learner.login(users.learner.email)
  await other.login(users.other.email)
  await mentor.login(users.mentor.email)
  await employer.login(users.employer.email)
  await community.login(users.community.email)
  const courseLocation = { courseId: 'course-pay-101', version: 1, unitId: 'unit-pay-idempotency' }
  const studyQuery = new URLSearchParams({ ...courseLocation, version: '1' })
  const resource = { ...courseLocation, resourceId: 'unit-pay-idempotency-note' }
  const resourceQuery = new URLSearchParams({ ...resource, version: '1' })
  assert.equal((await learner.request('/learner/progress', { ...courseLocation, lane: 'read' })).status, 409)
  await learner.get('/learner/enrollments', { courseId: courseLocation.courseId, version: 1 })
  await learner.get('/learner/progress', { ...courseLocation, lane: 'read', resourceId: 'unit-pay-idempotency-note' })
  const vote = { ...resource, helpful: true, difficulty: 'fits' }
  assert.equal((await learner.request('/learner/community/vote', vote)).status, 422)
  assert.deepEqual((await learner.get('/learner/progress?' + studyQuery)).items[0].openedResourceIds, ['unit-pay-idempotency-note'])
  await learner.get('/learner/notes', { ...courseLocation, note: 'Identify a repeated event before touching the ledger.', expectedVersion: 0 })
  assert.match((await learner.get('/learner/notes?' + studyQuery)).note, /repeated event/)
  assert.equal((await other.get('/learner/notes?' + studyQuery)).note, '')
  const checkpoint = await learner.get('/learner/checkpoints/checkpoint-pay-idempotency?' + studyQuery)
  assert.doesNotMatch(JSON.stringify(checkpoint), /correctOptionId|misconceptionId/)
  const answerKey = randomUUID()
  const attempt = { ...courseLocation, idempotencyKey: answerKey, answers: { 'retry-id': { optionId: 'order', confidence: 'sure' } } }
  for (let count = 0; count < 2; count++) {
    assert.equal((await learner.get('/learner/checkpoints/checkpoint-pay-idempotency/attempts', attempt)).passed, false)
  }
  await learner.get('/learner/community/vote', vote)
  assert.equal((await learner.get('/learner/community/resources?' + resourceQuery)).ownVote.helpful, true)
  const question = await learner.get('/learner/community/questions', { ...resource, body: 'Why is the event identifier unique?', anchorSecond: 12 })
  assert.ok(!(await other.get('/learner/community/resources?' + resourceQuery)).questions.some((item) => item.id === question.id))
  assert.equal((await other.request(`/learner/community/questions/${question.id}`, {}, 'DELETE')).status, 404)
  await db.query("UPDATE capx_core.unit_questions SET at=now()-interval '49 hours' WHERE id=$1", [question.id])
  assert.equal((await mentor.get('/mentor/community')).questions[0].id, question.id)
  const reply = await mentor.get(`/learner/community/questions/${question.id}/answers`, { body: 'The provider reuses it for delivery attempts of the same event.' })
  await learner.get(`/learner/community/questions/${question.id}/accept`, { answerId: reply.id })
  assert.ok((await learner.get('/learner/community/resources?' + resourceQuery)).questions.find((item) => item.id === question.id).answers[0].accepted)
  await other.get('/learner/enrollments', { courseId: courseLocation.courseId, version: 1 })
  await community.get('/learner/enrollments', { courseId: courseLocation.courseId, version: 1 })
  for (const author of [learner, learner, other, community]) await author.get('/learner/community/flag', { ...resource, reason: 'incorrect' })
  assert.equal((await learner.get('/learner/community/resources?' + resourceQuery)).visibility, 'pending_review')
  const pendingFlags = (await mentor.get('/mentor/community')).flags
  assert.equal(pendingFlags.find((flag) => flag.resourceId === resource.resourceId).total, 3)
  await mentor.get('/mentor/community/flags/decision', { ...resource, decision: 'restored' })
  assert.equal((await learner.get('/learner/community/resources?' + resourceQuery)).visibility, 'visible')
  await db.query("UPDATE capx_core.review_cards SET due_at = now() - interval '1 second' WHERE learner_id = $1", [users.learner.id])
  const [card] = (await learner.get('/learner/reviews')).items
  assert.equal(card.title, 'Duplicate deliveries')
  const choice = card.options.findIndex((value) => /event id/i.test(value))
  assert.equal((await learner.get(`/learner/reviews/${card.id}/rate`, { eventId: randomUUID(), rating: 'Good',
    option: choice, expectedVersion: card.expectedVersion })).correct, true)
  assert.deepEqual((await learner.get('/learner/evidence')).provenCapabilityIds, [])

  const diagnostic = await other.get('/trials/start', { blueprintId: 'test.pay-retries', confirmed: true })
  const { rows: [sample] } = await db.query('SELECT private_items FROM capx_core.trials WHERE id=$1', [diagnostic.id])
  const [{ task: retryItem }] = examTasks(blueprint('test.pay-retries'), sample.private_items)
  const diagnosticResult = await other.get(`/trials/${diagnostic.id}/submit`, { idempotencyKey: randomUUID(), answers: {
    [retryItem.assessmentId]: Object.fromEntries(retryItem.asks.map(({ id }) => [id, String(retryItem.key[id])])),
  } })
  assert.deepEqual(diagnosticResult.receipt.capabilityIds, ['retries'])

  const start = { blueprintId, confirmed: true }
  assert.equal((await learner.request('/trials/start', start)).status, 409)
  assert.equal((await learner.request('/trials/start', { blueprintId })).status, 400)
  assert.equal((await mentor.request('/trials/start', start)).status, 403)
  assert.ok(!(await employer.get(`/employer/roles/${roleId}/candidates`)).items.some((item) => item.learnerId === users.learner.id))
  let work = await learner.get(`/workplace/${roleId}`)
  const act = async (action, input = {}) => {
    work = await learner.get(`/workplace/${roleId}/actions`, { action, expectedVersion: work.version, ...input })
  }
  await act('accept')
  await act('pin', { lineId: 'cause' })
  const brief = 'Check the refund condition using a test that simulates sequential partial refunds.'
  const contexts = ['ticket', 'log', 'handler', 'rules']
  const blocked = await learner.request(`/workplace/${roleId}/actions`,
    { action: 'brief', expectedVersion: work.version, contextIds: [...contexts, 'env'], brief })
  assert.equal(blocked.error.code, 'CONTEXT_REDACTION')
  await act('brief', { brief, contextIds: contexts })
  assert.ok(work.ticket.visible.every((test) => test.copilotPassed && test.referencePassed))
  await act('test', { capturePaise: 64000, firstRefundPaise: 20000, secondRefundPaise: 50000, expectedStatus: 422 })
  assert.deepEqual([work.activity.test.copilotStatus, work.activity.test.correctStatus], [200, 422])
  await act('fix', { guard: 'captured' })
  assert.equal(work.stage, 'fix')
  await act('fix', { guard: 'balance' })
  await act('report', { report: 'The guard ignored prior refunds. This test catches the cumulative balance error and the proposed guard uses the remaining balance.' })
  assert.equal(work.stage, 'done')

  const first = await learner.get('/trials/start', start)
  assert.deepEqual(first, await learner.get('/trials/active/test.pay-101'))
  assert.doesNotMatch(JSON.stringify(first), /"seed"|"key"|"working"|"private_items"/)
  assert.equal((await other.request(`/trials/${first.id}`)).status, 404)
  const sameLearnerDifferentSession = client(origin)
  await sameLearnerDifferentSession.login(users.learner.email)
  assert.equal((await sameLearnerDifferentSession.request(`/trials/${first.id}`)).status, 404)
  const draftPath = `/trials/${first.id}/draft`
  const draft = { [first.items[0].id]: { [first.items[0].asks[0].id]: '2' } }
  assert.deepEqual(await learner.get(draftPath, { expectedRevision: 0, answers: draft }), { revision: 1 })
  assert.deepEqual(await learner.get(draftPath, { expectedRevision: 0, answers: draft }), { revision: 1 })
  assert.deepEqual((await learner.get('/trials/active/test.pay-101')).draftAnswers, draft)
  assert.equal((await learner.request(draftPath, { expectedRevision: 0, answers: {} })).status, 409)
  assert.equal((await other.request(draftPath, { expectedRevision: 1, answers: draft })).status, 404)
  async function answer(id) {
    const { rows: [row] } = await db.query('SELECT private_items FROM capx_core.trials WHERE id = $1', [id])
    return Object.fromEntries(examTasks(blueprint(blueprintId), row.private_items).map(({ task }) => [
      task.assessmentId, Object.fromEntries(task.asks.map(({ id }) => [id, String(task.key[id])])),
    ]))
  }
  const give = (id, body) => learner.get(`/trials/${id}/submit`, body)
  const firstAnswers = await answer(first.id)
  firstAnswers['quick.backoff'].late = '0'
  assert.equal((await give(first.id, { idempotencyKey: randomUUID(), answers: firstAnswers })).receipt.passed, false)
  const second = await learner.get('/trials/start', start)
  const secondAnswers = await answer(second.id)
  time = new Date(new Date(second.expiresAt).getTime() + 1)
  assert.equal((await learner.request(`/trials/${second.id}/draft`, { expectedRevision: 0, answers: {} })).status, 409)
  assert.equal((await give(second.id, { idempotencyKey: randomUUID(), answers: secondAnswers })).overtime, true)
  const third = await learner.get('/trials/start', start)
  const viva = await learner.get(`/trials/${third.id}/viva`, { text: 'Deduplicate by event ID before changing the wallet balance.' })
  const body = { idempotencyKey: randomUUID(), answers: await answer(third.id) }
  const results = await Promise.all([give(third.id, body), give(third.id, body)])
  assert.deepEqual(results[0], results[1])
  const receipt = results[0].receipt
  assert.deepEqual(receipt.capabilityIds, ['payments-idempotency', 'retries'])
  assert.equal(receipt.reviewStatus, 'pending')
  const queue = (await mentor.get('/mentor/queue')).items
  assert.equal(queue.length, 1)
  assert.equal(queue[0].viva.digest, viva.digest)
  const decision = { expectedVersion: queue[0].expectedVersion, digest: receipt.digest, decision: 'approved',
    checklist: Object.fromEntries(queue[0].criteria.map(({ id }) => [id, true])), comment: 'The evidence supports the repair.' }
  assert.equal((await learner.request(`/mentor/reports/${third.id}/decision`, decision)).status, 403)
  assert.equal((await mentor.request(`/mentor/reports/${third.id}/decision`, { ...decision, digest: 'stale' })).status, 409)
  assert.equal((await mentor.get(`/mentor/reports/${third.id}/decision`, decision)).reviewStatus, 'approved')
  assert.equal((await learner.get('/learner/evidence')).receipts.find(({ id }) => id === third.id).level, 'reviewer_verified')
  await learner.get('/learner/consents', { roleId, expectedVersion: 0, capabilityIds: ['payments-idempotency', 'retries'] })
  const candidate = (await employer.get(`/employer/roles/${roleId}/candidates`)).items.find((item) => item.learnerId === users.learner.id)
  assert.equal(candidate.learnerId, users.learner.id)
  assert.equal(candidate.readiness, 'simulation_complete')
  const invitation = await employer.get(`/employer/roles/${roleId}/invitations`, { learnerId: users.learner.id,
    proposedAt: new Date(Date.now() + 86_400_000).toISOString(), message: 'DEMO invitation to discuss the work sample.' })
  assert.equal((await learner.get('/learner/invitations')).items[0].id, invitation.id)
  const share = await learner.get(`/evidence/${third.id}/share`, {})
  const publicPath = '/public/receipts/' + share.publicShareUrl.split('/').at(-1)
  const bundle = await viewer.get(publicPath)
  assert.equal(bundle.receipt.signature, receipt.signature)
  assert.equal(bundle.review.record.digest, receipt.digest)
  assert.ok(verifySigned({ ...bundle.review, bytes: JSON.stringify(bundle.review.record) }))
  await learner.get(`/evidence/shares/${share.id}/revoke`, {})
  assert.equal((await viewer.request(publicPath)).status, 410)
  const retry = await learner.get('/trials/start', start)
  assert.notEqual(retry.id, third.id)
  const newReceipt = await give(retry.id, { idempotencyKey: randomUUID(), answers: await answer(retry.id) })
  assert.equal(newReceipt.receipt.passed, true)
  assert.equal(newReceipt.receipt.reviewStatus, 'pending')
  assert.equal((await mentor.get('/mentor/queue')).items[0].id, retry.id)
})

test('the merged app publishes a reviewed course, grades scoped proof and preserves it through role drift',
  { skip: !url && 'Set CAPX_TEST_DATABASE_URL.' }, async (t) => {
    const registration = await discoverIntelligence()
    if (!registration) return t.skip('The Intelligence module is required for the merged workflow.')
    assert.notEqual(url, process.env.DATABASE_URL)
    const target = new URL(url)
    assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname))
    const management = openDatabase(url)
    const name = 'capx_merge_' + randomUUID().replaceAll('-', '')
    t.after(() => management.close())
    await management.query(`CREATE DATABASE ${name}`)
    target.pathname = '/' + name
    const db = openDatabase(target.href)
    let platform
    const server = createServer((req, res) => void (req.url === '/health' ? platform.health(req, res) : platform.handle(req, res, new URL(req.url, origin))))
    t.after(async () => {
      if (server.listening) await new Promise((resolve) => server.close(resolve))
      await db.close()
      const cleanup = openDatabase(url)
      try { await cleanup.query(`DROP DATABASE ${name}`) } finally { await cleanup.close() }
    })
    const applied = await migrate(db)
    assert.ok(applied.indexOf('platform/006_intelligence_review_assignments.sql') < applied.indexOf('intelligence/001_domain.sql'))
    assert.deepEqual(await migrate(db), [])
    const users = await seedDemo(db, password)
    const otherMentor = randomUUID()
    await db.query(`INSERT INTO capx_core.users (id,email,display_name,password_hash,role)
      VALUES ($1,$2,'Unassigned mentor',$3,'mentor')`, [otherMentor, `${otherMentor}@capable.test`, await passwordHash(password)])
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const origin = `http://127.0.0.1:${server.address().port}`
    platform = await createPlatform({ db, issuer: createIssuer(generateKeyPairSync('ed25519').privateKey),
      env: { DATABASE_URL: 'disposable', SESSION_SECRET: randomUUID(), CAPX_DEMO_MODE: '1', CAPX_FIXTURE_MODE: '0', APP_ORIGIN: origin, NODE_ENV: 'test' } })
    const bootstrap = { userId: users.admin, role: 'admin', scopes: adminScopes, orgIds: [], demo: true }
    assert.deepEqual(await platform.intelligence.seedDemo({ principal: bootstrap }), await platform.intelligence.seedDemo({ principal: bootstrap }))
    const admin = client(origin), employer = client(origin), mentor = client(origin), learner = client(origin), unassigned = client(origin), viewer = client(origin)
    await admin.login('demo-admin@capable.test')
    await employer.login('demo-employer@capable.test')
    await mentor.login('demo-mentor@capable.test')
    await learner.login('demo-ananya@capable.test')
    await unassigned.login(`${otherMentor}@capable.test`)
    assert.equal((await viewer.get('/health')).intelligence, 'ready')

    const root = `/employer/roles/${roleId}`
    const courseId = 'course-pay-101'
    assert.equal((await employer.get(root)).status, 'draft')
    assert.equal((await employer.request('/employer/roles/role-kiranacart-backend')).status, 404)
    assert.equal((await learner.request(`/courses/${courseId}`)).status, 404)
    const compiled = await employer.get(root + '/compile', { expectedVersion: 1,
      sourceText: (await employer.get(root)).sourceText + '\nOptional: operate a Temporal cluster. Contact demo.invalid@example.test.' })
    assert.ok(compiled.awaitingValidation.some(({ label }) => /temporal/i.test(label)))
    assert.doesNotMatch(JSON.stringify(compiled), /demo\.invalid@example\.test/)

    async function publish(version) {
      assert.equal((await employer.get(root + '/confirm', { expectedVersion: version })).status, 'confirmed')
      const { pipeline } = await employer.get(root + '/generate', { expectedVersion: version })
      const path = `/admin/pipelines/${pipeline.id}/action`
      const review = await admin.get(path, { action: 'run', expectedVersion: pipeline.version })
      assert.equal(review.status, 'review')
      assert.equal((await admin.request(path, { action: 'publish', expectedVersion: review.version })).error.code, 'GATES_REQUIRED')
      const gates = (await mentor.get('/mentor/gates')).items
      assert.deepEqual(gates.map(({ kind }) => kind).sort(), ['G2', 'G3', 'G4', 'G5'])
      assert.deepEqual((await unassigned.get('/mentor/gates')).items, [])
      for (const gate of gates) {
        const decisionPath = `/mentor/gates/${encodeURIComponent(gate.id)}/decision`
        const decision = { expectedVersion: gate.version, decision: 'approved', comment: 'Synthetic integration review.' }
        assert.equal((await unassigned.request(decisionPath, decision)).status, 404)
        assert.equal((await mentor.get(decisionPath, decision)).status, 'approved')
        assert.equal((await mentor.request(decisionPath, decision)).status, 409)
      }
      assert.equal((await admin.get(path, { action: 'publish', expectedVersion: review.version })).status, 'published')
    }

    await publish(compiled.version)
    const first = await learner.get(`/courses/${courseId}`)
    assert.doesNotMatch(JSON.stringify(first), /"answers"|"variants"|"correctOptionId"/)
    assert.equal((await learner.get('/roles')).items.length, 3)
    const unit = first.modules.flatMap(({ units }) => units).find(({ capabilityIds }) => capabilityIds.includes('payments-idempotency'))
    assert.ok(unit?.checkpointId)
    const placement = { courseId, version: first.version, unitId: unit.id }
    const query = new URLSearchParams(placement)
    await learner.get('/learner/enrollments', { courseId, version: first.version })
    await learner.get('/learner/progress', { ...placement, lane: 'practice' })
    const checkpointPath = `/learner/checkpoints/${unit.checkpointId}`
    const checkpoint = await learner.get(`${checkpointPath}?${query}`)
    assert.doesNotMatch(JSON.stringify(checkpoint), /"answers"|"variants"|"correctOptionId"|"expectedText"/)
    const authored = await platform.intelligence.getUnitCheckpoint(unit.id, first.version)
    const checkpointAnswers = Object.fromEntries(checkpoint.items.map(({ id, options }) => [id, {
      confidence: 'sure', ...(options.length ? { optionId: authored.answers[id] } : { text: authored.answers[id] }),
    }]))
    assert.equal((await learner.get(`${checkpointPath}/attempts`, { ...placement, answers: checkpointAnswers, idempotencyKey: randomUUID() })).passed, true)
    assert.deepEqual((await learner.get('/learner/evidence')).provenCapabilityIds, [])

    const workPath = `/workplace/${roleId}`
    let work = await learner.get(workPath)
    for (const [action, details] of [
      ['accept', {}], ['pin', { lineId: 'cause' }], ['brief', { contextIds: ['ticket', 'log', 'handler', 'rules'], brief: 'Test sequential refunds against the remaining balance.' }],
      ['test', { capturePaise: 64000, firstRefundPaise: 20000, secondRefundPaise: 50000, expectedStatus: 422 }], ['fix', { guard: 'balance' }],
      ['report', { report: 'The guard ignored earlier refunds. The cumulative case distinguishes the handlers and the corrected guard checks the remaining balance.' }],
    ]) work = await learner.get(workPath + '/actions', { action, expectedVersion: work.version, ...details })
    assert.equal(work.stage, 'done')
    const trial = await learner.get('/trials/start', { blueprintId, confirmed: true })
    const { rows: [secretTrial] } = await db.query('SELECT private_items FROM capx_core.trials WHERE id=$1', [trial.id])
    const answers = Object.fromEntries(examTasks(blueprint(blueprintId), secretTrial.private_items).map(({ task }) => [task.assessmentId,
      Object.fromEntries(task.asks.map(({ id }) => [id, String(task.key[id])]))]))
    await learner.get(`/trials/${trial.id}/viva`, { text: 'Deduplicate by event ID before crediting the wallet.' })
    const { receipt } = await learner.get(`/trials/${trial.id}/submit`, { answers, idempotencyKey: randomUUID() })
    assert.deepEqual(receipt.capabilityIds, ['payments-idempotency', 'retries'])
    const record = (await mentor.get('/mentor/queue')).items[0]
    await mentor.get(`/mentor/reports/${trial.id}/decision`, { digest: receipt.digest, expectedVersion: record.expectedVersion,
      decision: 'approved', checklist: Object.fromEntries(record.criteria.map(({ id }) => [id, true])), comment: 'Synthetic review of the regression.' })
    assert.deepEqual((await employer.get(root + '/candidates')).items, [])
    await learner.get('/learner/consents', { roleId, expectedVersion: 0, capabilityIds: receipt.capabilityIds })
    const [candidate] = (await employer.get(root + '/candidates')).items
    assert.deepEqual(candidate.coveredCapabilityIds.sort(), [...receipt.capabilityIds].sort())
    const invitation = await employer.get(root + '/invitations', { learnerId: candidate.learnerId,
      proposedAt: new Date(Date.now() + 86_400_000).toISOString(), message: 'Synthetic interview invitation.' })
    assert.equal((await learner.get('/learner/invitations')).items[0].id, invitation.id)
    const share = await learner.get(`/evidence/${trial.id}/share`, {})
    const publicPath = '/public/receipts/' + share.publicShareUrl.split('/').at(-1)
    assert.equal((await viewer.get(publicPath)).receipt.signature, receipt.signature)

    const drift = await employer.get(root + '/update', { expectedVersion: first.version, appendDockerCi: true })
    assert.ok(drift.diff.addedIds.includes('containers'))
    assert.equal((await learner.get(`/courses/${courseId}`)).version, first.version)
    await publish(drift.version)
    assert.equal((await learner.get(`/courses/${courseId}?version=${first.version}`)).status, 'stale')
    assert.equal((await learner.get(`/learner/progress?${query}`)).items[0].lane, 'practice')
    assert.equal((await learner.get(`${checkpointPath}?${query}`)).id, checkpoint.id)
    await learner.get('/learner/enrollments', { courseId, version: drift.version, expectedVersion: first.version })
    assert.equal((await learner.get(`/learner/progress?${new URLSearchParams({ ...placement, version: drift.version })}`)).items[0].lane, 'practice')
    const gaps = await learner.get(`/learner/roles/${roleId}/gaps`)
    assert.ok(gaps.requirements.some(({ capabilityId, evidenceStatus }) => capabilityId === 'containers' && evidenceStatus !== 'proven'))
    assert.ok(gaps.requirements.some(({ capabilityId, evidenceStatus }) => capabilityId === 'payments-idempotency' && evidenceStatus === 'proven'))
    assert.equal((await viewer.get(publicPath)).receipt.signature, receipt.signature)
    await learner.get(`/evidence/shares/${share.id}/revoke`, {})
    assert.equal((await viewer.request(publicPath)).status, 410)
    await admin.get('/demo/reset', { confirmation: 'reset demo' })
    assert.equal((await employer.request(root)).status, 401)
  })
