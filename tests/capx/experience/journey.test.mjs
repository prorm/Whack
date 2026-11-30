import assert from 'node:assert/strict'
import { generateKeyPairSync, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { passwordHash } from '../../../scripts/capx/platform/auth.mjs'
import { loadEnvironment } from '../../../scripts/capx/platform/config.mjs'
import { migrate, openDatabase } from '../../../scripts/capx/platform/db.mjs'
import { createPlatform } from '../../../scripts/capx/platform/index.mjs'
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
  async function request(path, body) {
    const response = await fetch(origin + (path === '/health' ? path : '/api/capx/v1' + path), {
      method: body === undefined ? 'GET' : 'POST',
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
  for (const [label, role] of [['learner', 'learner'], ['other', 'learner'], ['mentor', 'mentor'], ['employer', 'employer']]) {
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
    await db.close()
  })
  platform = await createPlatform({ db, issuer: createIssuer(generateKeyPairSync('ed25519').privateKey), now: () => time,
    env: { DATABASE_URL: 'test only', SESSION_SECRET: randomUUID(), CAPX_DEMO_MODE: '1', CAPX_FIXTURE_MODE: '1', APP_ORIGIN: origin, NODE_ENV: 'test' } })

  const learner = client(origin)
  const mentor = client(origin)
  const other = client(origin)
  const employer = client(origin)
  const viewer = client(origin)
  await learner.login(users.learner.email)
  await other.login(users.other.email)
  await mentor.login(users.mentor.email)
  await employer.login(users.employer.email)
  const courseLocation = { courseId: 'course-pay-101', version: 1, unitId: 'unit-pay-idempotency' }
  const studyQuery = new URLSearchParams({ ...courseLocation, version: '1' })
  assert.equal((await learner.request('/learner/progress', { ...courseLocation, lane: 'read' })).status, 409)
  await learner.get('/learner/enrollments', { courseId: courseLocation.courseId, version: 1 })
  await learner.get('/learner/progress', { ...courseLocation, lane: 'read', resourceId: 'unit-pay-idempotency-note' })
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
  await db.query("UPDATE capx_core.review_cards SET due_at = now() - interval '1 second' WHERE learner_id = $1", [users.learner.id])
  const [card] = (await learner.get('/learner/reviews')).items
  assert.equal(card.title, 'Duplicate deliveries')
  const choice = card.options.findIndex((value) => /event id/i.test(value))
  assert.equal((await learner.get(`/learner/reviews/${card.id}/rate`, { eventId: randomUUID(), rating: 'Good',
    option: choice, expectedVersion: card.expectedVersion })).correct, true)
  assert.deepEqual((await learner.get('/learner/evidence')).provenCapabilityIds, [])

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
})
