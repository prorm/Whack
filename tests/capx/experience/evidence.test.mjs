import assert from 'node:assert/strict'
import { generateKeyPairSync, randomUUID } from 'node:crypto'
import test from 'node:test'
import { assess, examTasks, issueItems, publicTrial } from '../../../scripts/capx/platform/assessment.mjs'
import { loadEnvironment } from '../../../scripts/capx/platform/config.mjs'
import { migrate, openDatabase } from '../../../scripts/capx/platform/db.mjs'
import { createEvidence, storeReceipt } from '../../../scripts/capx/platform/evidence.mjs'
import { blueprint, canonicalCapability, currentAwards, getAssessmentCatalog, getCapabilities } from '../../../scripts/capx/platform/registry.mjs'
import { createIssuer, openReceipt } from '../../../scripts/capx/platform/signing.mjs'

loadEnvironment()
const databaseUrl = process.env.CAPX_TEST_DATABASE_URL
const entry = blueprint('test.pay-101')
const issuer = createIssuer(generateKeyPairSync('ed25519').privateKey)

function trial() {
  const issued_at = new Date()
  return {
    id: randomUUID(), blueprint_id: entry.id, blueprint_version: entry.version, private_items: issueItems(entry),
    issued_at, expires_at: new Date(issued_at.getTime() + 4 * 60_000), submitted_at: null, demo: true,
  }
}

function correct(row) {
  return Object.fromEntries(examTasks(entry, row.private_items).map(({ task }) => [task.assessmentId, Object.fromEntries(
    task.asks.map(({ id }) => [id, String(task.key[id])]),
  )]))
}

test('canonical awards are exact, approved, versioned, and exclude practice and hazardous skills', () => {
  const approved = getAssessmentCatalog().flatMap((family) => family.tests.map((item) => item.capabilityId))
  assert.equal(canonicalCapability('solar.series'), 'series-parallel')
  assert.equal(canonicalCapability('pay.idempotency'), 'payments-idempotency')
  assert.equal(canonicalCapability('unknown capability'), undefined)
  assert.ok(approved.every((id) => getCapabilities().find((capability) => capability.id === id)?.validation === 'validated'))
  assert.ok(!approved.some((id) => ['programming', 'http-apis', 'electrical-basics', 'rooftop-design', 'site-safety'].includes(id)))
  const row = trial()
  const right = assess(row, correct(row), row.issued_at).record
  assert.deepEqual(right.awards, ['payments-idempotency', 'retries'])
  assert.deepEqual(currentAwards({ ...right, awards: [...right.awards, 'http-apis', 'site-safety'] }), right.awards)
  assert.deepEqual(currentAwards({ ...right, version: 999 }), [])
  const wrong = correct(row)
  wrong['quick.backoff'].late = '0'
  assert.deepEqual(assess(row, wrong, row.issued_at).record.awards, [])
  assert.deepEqual(assess(row, correct(row), new Date(row.expires_at.getTime() + 10)).record.awards, [])
  assert.throws(() => assess(row, { ...correct(row), seed: 123 }, row.issued_at), /Answer each/)
  assert.deepEqual(Object.keys(publicTrial(row).items[0]), ['id', 'title', 'difficulty', 'story', 'givens', 'asks'])
})

test('Ed25519 envelope rejects a one-byte modification and keeps exact stored bytes', () => {
  const row = trial()
  const { record } = assess(row, correct(row), row.issued_at)
  const signed = issuer.sign(record)
  const stored = { id: row.id, public_key: issuer.publicKey, key_id: issuer.keyId, signature: signed.signature, signed_record: signed.bytes }
  assert.deepEqual(openReceipt(stored), record)
  assert.equal(openReceipt({ ...stored, signed_record: signed.bytes.replace('"version":1', '"version":2') }), null)
})

test('PostgreSQL evidence projection, scoped consent, share regrading and revocation', { skip: !databaseUrl && 'Set CAPX_TEST_DATABASE_URL.' }, async (t) => {
  assert.notEqual(databaseUrl, process.env.DATABASE_URL)
  const db = openDatabase(databaseUrl)
  t.after(() => db.close())
  await migrate(db)
  const orgId = 'evidence-' + randomUUID()
  const learnerId = randomUUID()
  const session = randomUUID()
  const roleId = 'role-' + orgId
  const learners = { userId: learnerId, role: 'learner', orgIds: [], scopes: [], demo: true }
  const employer = { userId: randomUUID(), role: 'employer', orgIds: [orgId], scopes: [], demo: true }
  const capabilityIds = ['payments-idempotency', 'retries']
  const evidence = createEvidence({
    db, config: { publicOrigin: 'http://127.0.0.1:4173' },
    roleFor: (id) => id === roleId ? { id, orgId, status: 'published', capabilityIds } : null, audit: () => {},
  })
  const row = trial()
  const result = assess(row, correct(row), row.issued_at)
  await db.transaction(async (tx) => {
    await tx.query('INSERT INTO capx_core.organizations (id, name) VALUES ($1, $1)', [orgId])
    await tx.query(`INSERT INTO capx_core.users (id, email, display_name, password_hash, role, demo)
      VALUES ($1, $2, 'Test learner', 'test-only fixture', 'learner', true)`, [learnerId, `${learnerId}@capable.test`])
    await tx.query("INSERT INTO capx_core.sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [session, learnerId])
    await tx.query(`INSERT INTO capx_core.trials
      (id, learner_id, session_hash, blueprint_id, blueprint_version, private_items, issued_at, expires_at, answers, submitted_at, submit_key)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $7, 'test-submit')`,
    [row.id, learnerId, session, entry.id, entry.version, JSON.stringify(row.private_items), row.issued_at, row.expires_at, JSON.stringify(result.answers)])
    await storeReceipt(tx, issuer, result.record, row.issued_at)
  })
  const summary = await evidence.getLearnerEvidence({ principal: learners, learnerId })
  assert.deepEqual(summary.provenCapabilityIds, capabilityIds)
  assert.equal(summary.receipts[0].level, 'system_assessed')
  await assert.rejects(evidence.getLearnerEvidence({ principal: { ...learners, userId: randomUUID() }, learnerId }), { status: 404 })
  await assert.rejects(evidence.getLearnerEvidence({ principal: employer, learnerId, roleId }), { status: 404 })
  await assert.rejects(evidence.getCandidateCoverage({ principal: { ...employer, orgIds: [] }, roleId }), { status: 403 })
  assert.deepEqual(await evidence.getCandidateCoverage({ principal: employer, roleId }), [])
  await evidence.changeConsent(learners, { roleId, expectedVersion: 0, capabilityIds: ['retries'] })
  const [candidate] = await evidence.getCandidateCoverage({ principal: employer, roleId })
  assert.deepEqual(candidate.coveredCapabilityIds, ['retries'])
  assert.deepEqual(candidate.missingCapabilityIds, ['payments-idempotency'])
  await evidence.changeConsent(learners, { roleId, expectedVersion: 1, revoke: true })
  assert.deepEqual(await evidence.getCandidateCoverage({ principal: employer, roleId }), [])
  const share = await evidence.share(learners, row.id)
  const token = share.publicShareUrl.split('/').pop()
  assert.equal((await evidence.publicReceipt(token)).receipt.signature, summary.receipts[0].signature)
  await assert.rejects(evidence.revoke({ ...learners, userId: randomUUID() }, share.id), { status: 404 })
  await evidence.revoke(learners, share.id)
  await assert.rejects(evidence.publicReceipt(token), { status: 410 })
})
