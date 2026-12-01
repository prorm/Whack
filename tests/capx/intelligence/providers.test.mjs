import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout } from 'node:timers/promises'
import { createBudgetLedger, createNarrator, createTranscriber, createVertexProposer, loadProviderConfig,
  SESSION_CAP_MICRODOLLARS, validateVertexProposals } from '../../../scripts/capx/intelligence/providers.mjs'
import { redactKnownPatterns } from '../../../scripts/capx/intelligence/redaction.mjs'

const source = '🚀 Implement stable idempotency keys.'
const capabilities = [{ id: 'payments-idempotency', title: 'Payment idempotency' }]
const quote = 'idempotency keys'
const item = { capabilityId: capabilities[0].id, quote, start: source.indexOf(quote),
  end: source.indexOf(quote) + quote.length, confidence: 0.9 }
const providerEnv = (overrides = {}) => {
  const day = new Date().toISOString().slice(0, 10)
  return { CAPX_VERTEX_LIVE: '1', CAPX_VERTEX_MODEL: 'fixture-text', CAPX_VERTEX_PROJECT: 'fixture-project',
    CAPX_VERTEX_PRICE_JSON: JSON.stringify({ model: 'fixture-text', location: 'global', inputUsdPerMillion: 1,
      outputUsdPerMillion: 5, maxInputTokens: 20_000, maxOutputTokens: 512, maxReasoningTokens: 8_192,
      requestAllowanceMicrodollars: 1_000, source: 'https://cloud.google.com/model-garden/pricing',
      thinkingLevel: 'LOW', verifiedOn: day, validThrough: day }), ...overrides }
}

function cloudResponse(proposals, usageMetadata = { promptTokenCount: 14, candidatesTokenCount: 25, thoughtsTokenCount: 9 }) {
  return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ proposals }) }] } }], usageMetadata })
}

test('default and missing price disable Vertex and ElevenLabs routes only recorded data', async () => {
  let accessed = 0
  const proposer = createVertexProposer({ db: null, env: { CAPX_ELEVENLABS_LIVE: '1', ELEVENLABS_API_KEY: 'fixture' },
    getAccessToken: () => ++accessed, fetchImpl: () => ++accessed, sanitize: () => ++accessed })
  assert.equal((await proposer.propose({ courseId: 'role-fixture', source, capabilities })).mode, 'deterministic')
  assert.equal(loadProviderConfig(providerEnv({ CAPX_VERTEX_PRICE_JSON: '{}' })).enabled, false)
  assert.equal(loadProviderConfig(providerEnv({ CAPX_BUDGET_MICRODOLLARS: '25000000' })).globalCap, SESSION_CAP_MICRODOLLARS)
  assert.deepEqual(await createNarrator().narrate({ contentHash: 'anything' }), { mode: 'disabled', status: 'narration_pending' })
  assert.deepEqual(await createTranscriber({ recordings: new Map([['a', { text: 'Recording fixture' }]]) }).transcribe({ contentHash: 'a' }),
    { mode: 'cached', text: 'Recording fixture' })
  assert.equal(accessed, 0)
})

test('proposal validation requires canonical IDs, exact UTF-16 spans, strict keys and sufficient confidence', () => {
  const ids = new Set([item.capabilityId])
  assert.deepEqual(validateVertexProposals({ proposals: [item, item, { ...item, confidence: 0.5 }] }, source, ids), [item])
  const splitBefore = source.slice(0, item.start).match(/./gu).length
  for (const invalid of [{ ...item, start: splitBefore }, { ...item, quote: quote.toUpperCase() },
    { ...item, capabilityId: 'unknown-field' }, { ...item, action: 'approve' }, { ...item, confidence: '1' }]) {
    assert.throws(() => validateVertexProposals({ proposals: [invalid] }, source, ids), { code: 'PROPOSAL_INVALID' })
  }
  assert.throws(() => validateVertexProposals({ proposals: 'not an array' }, source, ids), { code: 'PROPOSAL_INVALID' })
})

test('only sanitized source is submitted, each retry reserves, cache stores offsets without source quotes', async () => {
  const writes = []
  const stored = new Map()
  const db = { async query(sql, args) {
    if (sql.includes('SELECT')) return { rows: stored.has(args[0]) ? [{ proposals: stored.get(args[0]) }] : [] }
    stored.set(args[0], JSON.parse(args[1]))
    return { rows: [] }
  } }
  const ledger = { async reserve(data) {
    writes.push(['reserve', data])
    return { id: String(writes.length) }
  }, async settle(...args) { writes.push(['settle', ...args]); return true } }
  const proposer = createVertexProposer({ db, env: providerEnv(), ledger, sleep: async () => {},
    getAccessToken: async () => 'fixture-token-local', sanitize: (value) => redactKnownPatterns(value).sourceText,
    fetchImpl: async (url, options) => {
      assert.equal(url, 'https://aiplatform.googleapis.com/v1/projects/fixture-project/locations/global/publishers/google/models/fixture-text:generateContent')
      assert.equal(options.redirect, 'error')
      const payload = JSON.parse(options.body)
      assert.equal(payload.tools, undefined)
      assert.equal(JSON.parse(payload.contents[0].parts[0].text).source, source)
      writes.push(['outbound'])
      return writes.length === 2 ? new Response('retry', { status: 503 }) : cloudResponse([item])
    } })
  await assert.rejects(proposer.propose({ courseId: 'role-fixture', source: 'API_KEY=fixturesecret123456789', capabilities }),
    { code: 'SOURCE_REDACTION_REQUIRED' })
  assert.equal(writes.length, 0)
  const live = await proposer.propose({ courseId: 'role-fixture', source, capabilities })
  assert.equal(live.mode, 'live')
  assert.deepEqual(live.proposals, [item])
  assert.deepEqual(writes.map(([type]) => type), ['reserve', 'outbound', 'settle', 'reserve', 'outbound', 'settle'])
  assert.equal(writes[2][2].estimatedMicrodollars, undefined)
  assert.equal(writes[5][2].estimatedMicrodollars, 184)
  assert.equal(writes[0][1].microdollars, 64_520)
  assert.equal([...stored.values()][0][0].quote, undefined)
  assert.deepEqual((await proposer.propose({ courseId: 'role-fixture', source, capabilities })).proposals, [item])
  assert.equal(writes.length, 6)
})

test('a timeout keeps its reservation and a denied retry makes no second outbound call', async () => {
  let calls = 0
  let reserves = 0
  let settled = false
  const db = { query: async () => ({ rows: [] }) }
  const ledger = { async reserve() {
    if (++reserves > 1) throw Object.assign(new Error('budget reached'), { code: 'BUDGET_EXCEEDED' })
    return { id: 'reservation' }
  }, async settle(id, usage) { settled = id === 'reservation' && usage.estimatedMicrodollars === undefined; return true } }
  const proposer = createVertexProposer({ db, ledger, env: providerEnv(), timeoutMs: 2, sleep: async () => {},
    sanitize: (value) => value, getAccessToken: async () => 'fixture-token-local',
    fetchImpl: async (_, { signal }) => { calls++; await setTimeout(30, null, { signal }); throw new Error('unexpected') } })
  await assert.rejects(proposer.propose({ courseId: 'role-fixture', source, capabilities }), { code: 'BUDGET_EXCEEDED' })
  assert.equal(calls, 1)
  assert.equal(reserves, 2)
  assert.equal(settled, true)
})

test('PostgreSQL ledger locks concurrent reservations and retains charges across restart',
  { skip: !process.env.CAPX_INTEL_TEST_DATABASE_URL }, async (t) => {
    const { migratePreview } = await import('../../../scripts/capx/intelligence/preview/database.mjs')
    const { disposableDatabase } = await import('./database-fixture.mjs')
    const db = await disposableDatabase(t, process.env.CAPX_INTEL_TEST_DATABASE_URL)
    await migratePreview(db)
    assert.deepEqual(await migratePreview(db), [])
    const config = { globalCap: 100, dailyCap: 100, courseCap: 80 }
    const ledger = createBudgetLedger(db, config)
    assert.equal((await ledger.summary()).committedMicrodollars, 0, 'use an empty disposable ledger')
    const options = { courseId: 'demo-course-a', model: 'fixture-model', promptVersion: 'v1', priceBasis: 'fixture pricing' }
    await assert.rejects(ledger.reserve({ ...options, microdollars: null }), { code: 'UNKNOWN_COST' })
    const attempts = await Promise.allSettled([
      ledger.reserve({ ...options, microdollars: 50, exclusive: false }),
      ledger.reserve({ ...options, microdollars: 50, exclusive: false }),
    ])
    assert.equal(attempts.filter(({ status }) => status === 'fulfilled').length, 1)
    const held = attempts.find(({ status }) => status === 'fulfilled').value
    assert.equal(await ledger.settle(held.id), true)
    const restarted = createBudgetLedger(db, config)
    assert.equal((await restarted.summary(options.courseId)).courseCommittedMicrodollars, 50)
    assert.equal((await restarted.summary()).uncertainReservations, 1)
    await assert.rejects(restarted.reserve({ ...options, microdollars: 31 }), { code: 'BUDGET_EXCEEDED' })
    const exclusive = await restarted.reserve({ ...options, microdollars: 30 })
    await assert.rejects(restarted.reserve({ ...options, courseId: 'demo-course-b', microdollars: 10 }), { code: 'PROVIDER_BUSY' })
    assert.equal(await restarted.settle(exclusive.id, { estimatedMicrodollars: 15 }), true)
    const last = await restarted.reserve({ ...options, courseId: 'demo-course-b', microdollars: 20 })
    assert.equal((await restarted.summary()).committedMicrodollars, 100)
    await assert.rejects(ledger.reserve({ ...options, courseId: 'demo-course-c', microdollars: 1, exclusive: false }), { code: 'BUDGET_EXCEEDED' })
    assert.equal(await ledger.settle(last.id, { estimatedMicrodollars: 21 }), false)
    assert.equal((await restarted.summary()).haltedReason, 'USAGE_CEILING_EXCEEDED')
    await assert.rejects(ledger.reserve({ ...options, courseId: 'demo-course-c', microdollars: 1 }), { code: 'PROVIDER_HALTED' })
  })
