import assert from 'node:assert/strict'
import { generateKeyPairSync, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { passwordHash } from '../../../scripts/capx/platform/auth.mjs'
import { loadEnvironment } from '../../../scripts/capx/platform/config.mjs'
import { migrate, openDatabase } from '../../../scripts/capx/platform/db.mjs'
import { createPlatform } from '../../../scripts/capx/platform/index.mjs'
import { createIssuer } from '../../../scripts/capx/platform/signing.mjs'
import { consumeMisconception, decideVariant, ensureGoldenCatalog, registerVariant } from '../../../scripts/capx/experience/reels.mjs'
import { refundCleanReel } from '../../../app/src/capx/motion/reels.ts'
import { contentHash } from '../../../app/src/capx/motion/spec.ts'

loadEnvironment()
const url = process.env.CAPX_TEST_DATABASE_URL
const password = randomUUID()

function client(origin) {
  const cookies = new Map()
  let csrf
  async function request(path, body, method = body === undefined ? 'GET' : 'POST') {
    const response = await fetch(origin + '/api/capx/v1' + path, {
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
    return { ...(await response.json()), status: response.status }
  }
  async function get(path, body) {
    const response = await request(path, body)
    assert.equal(response.ok, true, `${path}: ${JSON.stringify(response.error)}`)
    return response.data
  }
  return { request, get, async login(email) {
    csrf = (await get('/auth/csrf')).csrfToken
    await get('/auth/login', { email, password })
    csrf = (await get('/session')).csrfToken
  } }
}

test('reel feed: misconception events, human-approved variants, counterfactual prediction, one FSRS event, fresh transfer', { skip: !url && 'Set CAPX_TEST_DATABASE_URL.' }, async (t) => {
  assert.notEqual(url, process.env.DATABASE_URL)
  const db = openDatabase(url)
  await migrate(db)
  // The variant catalogue is global: start every run from pending review so approvals below are this run's own.
  await db.query('DELETE FROM capx_core.reel_transfer_items')
  await db.query('DELETE FROM capx_core.reel_impressions')
  await db.query('DELETE FROM capx_core.reel_variant_reviews')
  await db.query("UPDATE capx_core.reel_variants SET status = 'pending_review'")
  await db.query("DELETE FROM capx_core.reel_variants WHERE lesson_id = 'reel-refunds-clean-edition-two'")
  const credentials = await passwordHash(password)
  const users = {}
  for (const [label, role] of [['learner', 'learner'], ['other', 'learner'], ['mentor', 'mentor'], ['admin', 'admin']]) {
    const id = randomUUID()
    await db.query('INSERT INTO capx_core.users (id,email,display_name,password_hash,role,demo) VALUES ($1,$2,$3,$4,$5,true)', [id, `${id}@capable.test`, `${label} reels`, credentials, role])
    users[label] = { id, email: `${id}@capable.test` }
  }
  let platform
  const server = createServer((req, res) => void platform.handle(req, res, new URL(req.url, origin)))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = `http://127.0.0.1:${server.address().port}`
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); await db.close() })
  platform = await createPlatform({ db, register: null, issuer: createIssuer(generateKeyPairSync('ed25519').privateKey),
    env: { DATABASE_URL: 'test only', SESSION_SECRET: randomUUID(), CAPX_DEMO_MODE: '1', CAPX_FIXTURE_MODE: '1', APP_ORIGIN: origin, NODE_ENV: 'test' } })
  const learner = client(origin)
  const other = client(origin)
  const mentor = client(origin)
  const admin = client(origin)
  await learner.login(users.learner.email)
  await other.login(users.other.email)
  await mentor.login(users.mentor.email)
  await admin.login(users.admin.email)
  await learner.get('/learner/enrollments', { courseId: 'course-pay-101', version: 1 })
  const fsrsEvents = async (id = users.learner.id) => (await db.query('SELECT count(*)::int AS n FROM capx_core.review_events WHERE learner_id = $1', [id])).rows[0].n
  const key = () => `session-${randomUUID()}`

  // Unstudied: an honest empty state, nothing invented.
  const empty = await learner.get('/learner/reels/session', { sessionKey: key() })
  assert.deepEqual(empty.items, [])
  assert.match(empty.empty, /after you practise/)

  // A wrong checkpoint option fires a misconception event with the specific misconception; a replay does not duplicate it.
  const attempt = { courseId: 'course-pay-101', version: 1, unitId: 'unit-pay-idempotency', idempotencyKey: randomUUID(), answers: { 'retry-id': { optionId: 'amount', confidence: 'sure' } } }
  for (let i = 0; i < 2; i++) await learner.get('/learner/checkpoints/checkpoint-pay-idempotency/attempts', attempt)
  const { rows: checkpointEvents } = await db.query('SELECT * FROM capx_core.reel_misconception_events WHERE learner_id = $1', [users.learner.id])
  assert.equal(checkpointEvents.length, 1)
  assert.equal(checkpointEvents[0].misconception_id, 'mc.dedupe-by-amount')
  assert.equal(checkpointEvents[0].producer, 'checkpoint')

  // The Live AI Workplace contract: a mock producer, consumed idempotently per sourceAttemptId.
  const event = { learnerId: users.learner.id, conceptId: 'payments.cumulative-refunds', misconceptionId: 'mc.refund-vs-capture-only', evidenceRef: 'mock:pr-review', sourceAttemptId: 'mock-attempt-1' }
  assert.deepEqual(await db.transaction((tx) => consumeMisconception(tx, event, { producer: 'mock' })), { recorded: true })
  assert.deepEqual(await db.transaction((tx) => consumeMisconception(tx, event, { producer: 'mock' })), { recorded: false })
  await assert.rejects(db.transaction((tx) => consumeMisconception(tx, { ...event, misconceptionId: 'mc.dedupe-by-amount' })), /does not belong/)
  await assert.rejects(db.transaction((tx) => consumeMisconception(tx, { ...event, conceptId: 'payments.made-up' })), /malformed/)
  const mistakeEvents = await fsrsEvents()

  // No approved reel yet: due cards fall back to the existing text recall card.
  await db.query("UPDATE capx_core.review_cards SET due_at = now() - interval '1 minute' WHERE learner_id = $1", [users.learner.id])
  const fallback = await learner.get('/learner/reels/session', { sessionKey: key() })
  assert.deepEqual(fallback.items.map((item) => item.kind), ['text-card', 'text-card'])
  assert.ok(fallback.items.every((item) => item.card && !item.variant))
  assert.match(fallback.items.find((item) => item.conceptId === 'payments.cumulative-refunds').reason, /You missed this/)

  // Only a mentor or admin decides, on the exact hash, with a reason. Learners cannot.
  const catalogue = await mentor.get('/mentor/reels/variants')
  const byLesson = Object.fromEntries(catalogue.items.map((item) => [item.lessonId, item]))
  assert.deepEqual(byLesson['reel-refunds-clean'].checks, [])
  assert.equal(byLesson['reel-refunds-clean'].status, 'pending_review')
  assert.equal((await learner.request(`/mentor/reels/variants/${byLesson['reel-refunds-clean'].artifactHash}/decision`, { decision: 'approved', reason: 'Looks fine to me.' })).status, 403)
  assert.equal((await mentor.request(`/mentor/reels/variants/${byLesson['reel-refunds-clean'].artifactHash}/decision`, { decision: 'approved', reason: 'short' })).status, 400)
  for (const lesson of ['reel-refunds-clean', 'reel-refunds-roast']) {
    await mentor.get(`/mentor/reels/variants/${byLesson[lesson].artifactHash}/decision`, { decision: 'approved', reason: 'Watched every scene and branch; facts match the simulator.' })
  }
  const { rows: [review] } = await db.query('SELECT actor_kind, reviewer_id FROM capx_core.reel_variant_reviews WHERE artifact_hash = $1', [byLesson['reel-refunds-clean'].artifactHash])
  assert.deepEqual(review, { actor_kind: 'human', reviewer_id: users.mentor.id })

  // An approved variant bound to another course edition is filtered with a stated reason.
  const editionTwo = { ...refundCleanReel(), id: 'reel-refunds-clean-edition-two' }
  const editionHash = await registerVariant(db, editionTwo, { conceptId: 'payments.cumulative-refunds', misconceptionId: 'mc.refund-vs-capture-only', format: 'clean', toneLevel: 0, courseVersion: 2 })
  await decideVariant(db, { artifactHash: editionHash, reviewerId: users.admin.id, decision: 'approved', reason: 'Scripted rehearsal approval for the edition test.', actorKind: 'rehearsal' })

  // Default tone is clean: the roast variant is filtered by the tone hard filter; the clean one targets the exact mistake.
  const sessionKey = key()
  const feed = await learner.get('/learner/reels/session', { sessionKey })
  const refund = feed.items.find((item) => item.conceptId === 'payments.cumulative-refunds')
  assert.equal(refund.kind, 'reel')
  assert.equal(refund.variant.lessonId, 'reel-refunds-clean')
  assert.equal(refund.variant.artifactHash, contentHash(refund.variant.spec))
  assert.match(refund.variant.reason, /exact mistake you made/)
  assert.deepEqual(Object.fromEntries(refund.variant.filtered.map((item) => [item.artifactHash, item.reason]))[byLesson['reel-refunds-roast'].artifactHash], 'tone above your setting')
  assert.ok(refund.variant.filtered.some((item) => item.artifactHash === editionHash && item.reason === 'bound to a different course edition'))
  assert.ok(!refund.variant.filtered.some((item) => item.artifactHash === byLesson['reel-refunds-pov'].artifactHash && item.reason !== 'not approved by a human reviewer'))
  assert.equal(refund.variant.arm, 'no-consent')
  assert.ok(refund.card && refund.due)
  assert.equal(feed.items.find((item) => item.conceptId === 'payments.duplicate-retries').kind, 'text-card')
  assert.deepEqual((await learner.get('/learner/reels/session', { sessionKey })).items.map((item) => item.impressionId), feed.items.map((item) => item.impressionId), 'replaying a session key is idempotent')
  const { rows: [stored] } = await db.query('SELECT propensity, policy_version, variant_breakdown FROM capx_core.reel_impressions WHERE id = $1', [refund.impressionId])
  assert.ok(stored.propensity > 0 && stored.policy_version.startsWith('reel-recommender/') && stored.variant_breakdown.score > 0)

  // Passive playback and the prediction never touch FSRS. The wrong choice binds the counterfactual branch server-side.
  await learner.get(`/learner/reels/impressions/${refund.impressionId}/progress`, { watchMs: 9000 })
  const wrong = await learner.get(`/learner/reels/impressions/${refund.impressionId}/prediction`, { choice: 0 })
  assert.deepEqual(wrong, { choice: 0, correct: false, branchScene: 'what-if', misconceptionId: 'mc.refund-vs-capture-only', replayed: false })
  const replay = await learner.get(`/learner/reels/impressions/${refund.impressionId}/prediction`, { choice: 1 })
  assert.equal(replay.choice, 0)
  assert.equal(replay.replayed, true)
  assert.equal((await learner.request(`/learner/reels/impressions/${refund.impressionId}/transfer`, {})).status, 409)
  await learner.get(`/learner/reels/impressions/${refund.impressionId}/progress`, { completed: true, watchMs: 31000 })
  assert.equal(await fsrsEvents(), mistakeEvents, 'watching, predicting and finishing create no FSRS event')
  const { rows: predictionMisses } = await db.query("SELECT misconception_id FROM capx_core.reel_misconception_events WHERE learner_id=$1 AND producer='prediction'", [users.learner.id])
  assert.deepEqual(predictionMisses, [{ misconception_id: 'mc.refund-vs-capture-only' }])
  const { rows: evidence } = await db.query('SELECT count(*)::int AS n FROM capx_core.receipts r JOIN capx_core.trials t ON t.id = r.id WHERE t.learner_id = $1', [users.learner.id])
  assert.equal(evidence[0].n, 0, 'reels award no evidence')

  // Explicit recall: rate through the existing FSRS route exactly once, then link it.
  assert.equal((await learner.request(`/learner/reels/impressions/${refund.impressionId}/recall`, { eventId: randomUUID() })).status, 409)
  const eventId = refund.impressionId
  const rating = { eventId, reelImpressionId: refund.impressionId, rating: 'Good', option: 0, expectedVersion: refund.card.expectedVersion }
  assert.equal((await learner.request(`/learner/reviews/${refund.card.id}/rate`, { ...rating, reelImpressionId: randomUUID() })).status, 404)
  assert.equal(await fsrsEvents(), mistakeEvents, 'a failed reel link rolls back the rating')
  await learner.get(`/learner/reviews/${refund.card.id}/rate`, rating)
  const { rows: [linked] } = await db.query('SELECT recall_event_id FROM capx_core.reel_outcomes WHERE impression_id = $1', [refund.impressionId])
  assert.equal(linked.recall_event_id, `review:${eventId}`)
  assert.equal((await learner.request(`/learner/reviews/${refund.card.id}/rate`, rating)).ok, true, 'a replayed rating is idempotent')
  await learner.get(`/learner/reels/impressions/${refund.impressionId}/recall`, { eventId })
  await learner.get(`/learner/reels/impressions/${refund.impressionId}/recall`, { eventId })
  assert.equal(await fsrsEvents(), mistakeEvents + 1, 'exactly one FSRS event')

  // Fresh-parameter transfer: answer stays on the server, first answer wins, never the reel's numbers.
  const [item, retryItem] = await Promise.all([1, 2].map(() => learner.get(`/learner/reels/impressions/${refund.impressionId}/transfer`, {})))
  assert.equal(item.id, retryItem.id)
  assert.doesNotMatch(JSON.stringify(item), /answerIndex|misconception|capturePaise/)
  assert.doesNotMatch(item.question, /₹640\b/)
  assert.equal((await learner.get(`/learner/reels/impressions/${refund.impressionId}/transfer`, {})).id, item.id)
  const { rows: [held] } = await db.query('SELECT answer_index, item FROM capx_core.reel_transfer_items WHERE id = $1', [item.id])
  assert.notEqual(held.item.params.capturePaise, 64_000)
  const graded = await learner.get(`/learner/reels/transfer/${item.id}/answer`, { choice: held.answer_index })
  assert.equal(graded.correct, true)
  const again = await learner.get(`/learner/reels/transfer/${item.id}/answer`, { choice: (held.answer_index + 1) % item.options.length })
  assert.equal(again.correct, true)
  assert.equal(again.replayed, true)
  const restored = await learner.get(`/learner/reels/impressions/${refund.impressionId}/transfer`, {})
  assert.equal(restored.result.correct, true)
  assert.deepEqual((await learner.get('/learner/reels/follow-ups')).items, [])
  assert.equal((await learner.request(`/learner/reels/impressions/${refund.impressionId}/transfer`, { delayed: true })).status, 409)
  // Use a synthetic old answer in this test database to exercise the elapsed-time boundary.
  await db.query("UPDATE capx_core.reel_transfer_items SET answered_at=now()-interval '25 hours' WHERE id=$1", [item.id])
  assert.deepEqual((await learner.get('/learner/reels/follow-ups')).items.map(row => row.impressionId), [refund.impressionId])
  const delayed = await learner.get(`/learner/reels/impressions/${refund.impressionId}/transfer`, { delayed: true })
  assert.notEqual(delayed.id, item.id)
  const { rows: [heldDelayed] } = await db.query('SELECT item FROM capx_core.reel_transfer_items WHERE id=$1', [delayed.id])
  assert.notDeepEqual(heldDelayed.item.params, held.item.params)

  // Cross-learner access is denied everywhere.
  assert.equal((await other.request(`/learner/reels/impressions/${refund.impressionId}/prediction`, { choice: 1 })).status, 404)
  assert.equal((await other.request(`/learner/reels/impressions/${refund.impressionId}/transfer`, {})).status, 404)
  assert.equal((await other.request(`/learner/reels/transfer/${item.id}/answer`, { choice: 0 })).status, 404)
  assert.equal((await other.request(`/learner/reels/impressions/${refund.impressionId}/recall`, { eventId })).status, 404)
  assert.equal((await learner.request('/admin/reels/outcomes')).status, 403)

  // Preferences: profanity needs an explicit opt-in, stale writes are refused, and tone opt-in changes what is eligible.
  const prefs = await learner.get('/learner/reels/prefs')
  assert.deepEqual(prefs, { toneMax: 0, preferredFormat: 'any', experimentConsent: false, profanityOptIn: false, version: 0 })
  assert.equal((await learner.request('/learner/reels/prefs', { toneMax: 2, preferredFormat: 'any', experimentConsent: false, profanityOptIn: false, expectedVersion: 0 })).status, 400)
  const saved = await learner.get('/learner/reels/prefs', { toneMax: 1, preferredFormat: 'roast', experimentConsent: false, profanityOptIn: false, expectedVersion: 0 })
  assert.equal(saved.version, 1)
  assert.equal((await learner.request('/learner/reels/prefs', { toneMax: 0, preferredFormat: 'any', experimentConsent: false, profanityOptIn: false, expectedVersion: 0 })).status, 409)
  await db.transaction((tx) => consumeMisconception(tx, { ...event, sourceAttemptId: 'mock-attempt-2' }, { producer: 'mock' }))
  const spicyKey = key()
  const spicy = (await learner.get('/learner/reels/session', { sessionKey: spicyKey, includeExtras: true })).items.find((entry) => entry.conceptId === 'payments.cumulative-refunds')
  assert.equal(spicy.variant.lessonId, 'reel-refunds-roast')
  assert.match(spicy.variant.reason, /the style you chose/)
  // One tap back to clean: tone 0 filters the roast again.
  await learner.get('/learner/reels/prefs', { toneMax: 0, preferredFormat: 'clean', experimentConsent: false, profanityOptIn: false, expectedVersion: 1 })
  const calm = (await learner.get('/learner/reels/session', { sessionKey: key() })).items.find((entry) => entry.conceptId === 'payments.cumulative-refunds')
  assert.ok(!calm || calm.variant?.lessonId !== 'reel-refunds-roast')
  const replayAfterOptOut = await learner.get('/learner/reels/session', { sessionKey: spicyKey })
  assert.ok(replayAfterOptOut.items.every((entry) => entry.variant?.lessonId !== 'reel-refunds-roast'))
  assert.equal((await learner.request(`/learner/reels/impressions/${spicy.impressionId}/transfer`, {})).status, 404)

  // Layer C statistics: honest n, an interval, and "insufficient data" below the minimum.
  const stats = await admin.get('/admin/reels/outcomes')
  const clean = stats.items.find((row) => row.lessonId === 'reel-refunds-clean')
  assert.equal(clean.transfer.n, 1)
  assert.equal(clean.transfer.insufficient, true)
  assert.ok(clean.transfer.interval.low < clean.transfer.interval.high)
  assert.match(clean.delayedTransfer.note, /real elapsed time/)
  assert.equal(clean.correctPerMinute, null)

  const draft = refundCleanReel()
  draft.id = 'reel-fixture-model-preview-pending'
  draft.provenance = { ...draft.provenance, origin: 'model-draft', model: 'fixture:synthetic', promptVersion: 'test-v1' }
  const draftHash = await registerVariant(db, draft, { conceptId: 'payments.cumulative-refunds', misconceptionId: 'mc.refund-vs-capture-only', format: 'clean', toneLevel: 0 })
  const decision = await mentor.request(`/mentor/reels/variants/${draftHash}/decision`, { decision: 'approved', reason: 'A missing media report must block this fixture.' })
  assert.equal(decision.status, 409, 'model preview media QA is required for H3')

  await mentor.get(`/mentor/reels/variants/${refund.variant.artifactHash}/decision`, { decision: 'retired', reason: 'Retire this exact artifact in the test database.' })
  const retired = await learner.get('/learner/reels/session', { sessionKey })
  assert.ok(retired.items.every(item => item.variant?.artifactHash !== refund.variant.artifactHash))
  // Golden catalogue registration is idempotent, and nothing became approved without a decision row.
  await ensureGoldenCatalog(db)
  const { rows: unreviewed } = await db.query(`SELECT count(*)::int AS n FROM capx_core.reel_variants v WHERE status = 'approved'
    AND NOT EXISTS (SELECT 1 FROM capx_core.reel_variant_reviews r WHERE r.artifact_hash = v.artifact_hash AND r.decision = 'approved')`)
  assert.equal(unreviewed[0].n, 0)
})
