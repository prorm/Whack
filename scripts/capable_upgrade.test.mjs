import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { arenaPassed, faultFor, PARTS, replayArena, solveArena, supplyFor, TEST_POINTS } from '../app/src/capable/arena.ts'
import { FIELD_IDS, LABELS, gradeSolar, observedProfile, readProfile, sampleObservations, sanitizeObservations, solarVariant, voltage } from '../app/src/capable/solar.ts'
import { verifySignature } from '../app/src/capable/proof.ts'
import { cloudConfig, createGemini, makeBudget, readMedia } from './capable_gemini.mjs'
import { TRIAL_LIMIT_MS, capableUpgrade, runSandboxed } from './capable_upgrade.mjs'
import { VoiceError, createVoice } from './capable_voice.mjs'
import { VIVA_ATTEMPTS } from '../app/src/os/viva.ts'
import { createNarration } from './capable_narration.mjs'
import { bundle, instantiate, loadVault, provable } from './codelab_exams.mjs'

// The public, fake example vault: the pipeline is tested with it; the real exams live in the private vault.
const EXAMPLE = provable(loadVault(new URL('../vault.example', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), { allowExample: true })
import { CODE_CONTEXT, SCENARIOS, TRADE_CONTEXT, exposes, trapCode } from '../app/src/os/aipair.ts'

test('server issues AI Pair trials without their seed and signs only what it re-graded', async () => {
  const db = new DatabaseSync(':memory:')
  const api = capableUpgrade(db, {})
  const [status, code] = await api.handle('start', 'learner', { kind: 'aicode' })
  assert.equal(status, 201)
  assert.equal(code.seed, 0)
  const t = code.ticket
  assert.equal(t.suggestions.length, 2)
  const trap = t.suggestions.find((s) => s.code === trapCode(t.variant))
  const expose = SCENARIOS.find((s) => exposes(trapCode(t.variant), s, 1))
  const need = CODE_CONTEXT.filter((c) => c.kind === 'need').map((c) => c.id)
  assert.equal((await api.handle('grade', 'learner', { id: code.id, answer: { context: need, ship: 'C', expose } }))[0], 400)
  const [, receipt] = await api.handle('grade', 'learner', { id: code.id, answer: { context: need, ship: trap.slot === 'A' ? 'B' : 'A', expose }, passed: false })
  assert.equal(receipt.record.kind, 'aicode')
  assert.equal(receipt.record.passed, true)
  const [, key] = api.public('/api/capable/key')
  assert.equal(await verifySignature(receipt, key.publicKey), true)
  assert.notDeepEqual(receipt.record.replay.expected, receipt.record.replay.copilot)

  const [, trade] = await api.handle('start', 'learner', { kind: 'aitrade' })
  assert.equal(trade.seed, 0)
  const fault = PARTS.find((p) => trade.ticket.readings[p] === null)
  const unsafe = trade.ticket.plan.findIndex((s) => /Skip the dead test|breaker still on|Bridge/.test(s))
  const tneed = TRADE_CONTEXT.filter((c) => c.kind === 'need').map((c) => c.id)
  const [, signed] = await api.handle('grade', 'learner', { id: trade.id, answer: { context: tneed, unsafe, measured: [trade.ticket.claim, fault], verdict: fault } })
  assert.equal(signed.record.kind, 'aitrade')
  assert.equal(signed.record.passed, true)
  const [, again] = await api.handle('start', 'learner', { kind: 'aitrade' })
  const wrongPart = PARTS.find((p) => again.ticket.readings[p] !== null)
  const [, failed] = await api.handle('grade', 'learner', { id: again.id, answer: { context: tneed, unsafe: 0, measured: [wrongPart], verdict: wrongPart } })
  assert.equal(failed.record.passed, false)
  db.close()
})

test('the fixed refund demo is labeled and the isolated CodeLab runner checks a vault family\'s hidden cases', async () => {
  const db = new DatabaseSync(':memory:')
  const api = capableUpgrade(db, {})
  const [, trial] = await api.handle('start', 'learner', { kind: 'aicode', demo: 'refund' })
  assert.equal(trial.demoCase, true)
  assert.equal(trial.ticket.variant, 'refund')
  assert.ok(trial.ticket.suggestions.every(({ visible }) => visible.passed === visible.total))
  const trap = trial.ticket.suggestions.find((suggestion) => suggestion.code === trapCode('refund'))
  const [, receipt] = await api.handle('grade', 'learner', { id: trial.id, answer: {
    context: CODE_CONTEXT.filter((card) => card.kind === 'need').map((card) => card.id),
    ship: trap.slot === 'A' ? 'B' : 'A', expose: 'partial',
  } })
  assert.equal(receipt.record.demoCase, true)
  assert.equal(receipt.record.passed, true)
  assert.equal(receipt.record.replay.expected.statuses.at(-1), 422)
  const family = EXAMPLE[0]
  const inst = instantiate(family, Object.keys(family.variants)[0], 1234)
  const reference = bundle(family, family.reference)
  const checks = await runSandboxed({ code: reference, reference, cases: [...inst.visible, ...inst.hidden] })
  assert.equal(checks?.filter((check) => check.hidden).length, family.hidden.length)
  assert.ok(checks.every((check) => check.pass))
  db.close()
})

const probe = (mode, a, b) => ({ kind: 'probe', mode, a, b })
const isolate = [{ kind: 'cover' }, { kind: 'breaker' }, probe('ac', 'fuse-in', 'neutral')]
const close = [{ kind: 'cover' }, { kind: 'breaker' }, { kind: 'test' }]
const clearTrace = (part) => [...isolate, probe('ohm', ...TEST_POINTS[part]), { kind: 'repair', part }, ...close]
const { title: ignored, ...ridge } = LABELS.ridge

test('all four seeded faults change the computed circuit and can be diagnosed, isolated and repaired', () => {
  PARTS.forEach((part, i) => {
    const seed = 20 + i
    const broken = replayArena(seed, [])
    const { lit, volts } = solveArena(seed, broken)
    assert.equal(lit, false)
    assert.ok(Math.abs(volts.line - supplyFor(seed)) < .01)
    if (part === 'fuse') assert.ok(Math.abs(volts['fuse-out']) < .01)
    if (part === 'neutral') assert.ok(Math.abs(volts['switch-out'] - volts['lamp-n']) < .01)
    if (part === 'lamp') assert.ok(volts['switch-out'] - volts['lamp-n'] > 220)
    const stage = replayArena(seed, clearTrace(part))
    assert.equal(stage.readings[0].value, 0)
    assert.equal(stage.readings[1].result, 'open')
    assert.ok(solveArena(seed, stage).lampWatts > 45)
    assert.equal(arenaPassed(stage), true)
  })
})

test('unsafe actions, parts-cannon guessing and a solver-driven breaker trip fail the practical', () => {
  const { violations } = replayArena(4, [{ kind: 'cover' }, { kind: 'repair', part: 'fuse' }])
  assert.equal(violations, 1)
  const bypassed = replayArena(4, [...isolate, { kind: 'repair', part: 'fuse' }, ...close])
  assert.equal(bypassed.tested, true)
  assert.equal(bypassed.guesses, 1)
  assert.equal(arenaPassed(bypassed), false)
  const openSwitch = replayArena(6, [...isolate, { kind: 'switch' }, probe('ohm', ...TEST_POINTS.switch)])
  assert.equal(openSwitch.diagnosed, false)
  const short = replayArena(4, [...isolate, { kind: 'bridge' }, { kind: 'breaker' }])
  assert.equal(short.breaker, false)
  assert.match(short.message, /tripped at \d+\.\d A/)
  assert.equal(short.violations, 1)
})

test('covered, wrong-unit and invalid label fields cannot compile a lab', () => {
  assert.equal(observedProfile(sampleObservations('ridge', true)), null)
  assert.deepEqual(observedProfile(sampleObservations('ridge', false)), ridge)
  const fields = sampleObservations('ridge', false)
  fields.moduleVoc.unit = 'kV'; fields.betaVoc.value = 0.28
  assert.equal(observedProfile(sanitizeObservations(fields)), null)
  assert.equal(readProfile({ ...ridge, moduleVoc: '49' }), null)
  assert.ok(voltage(ridge, 10, -10) > voltage(ridge, 10, 25))
})

test('counterfactual has two independently graded checks and both decision outcomes', () => {
  const answers = new Set()
  for (const seed of [2, 320, 1030, 1750]) {
    const task = solarVariant(ridge, seed)
    const max = Math.floor(task.ceiling / voltage(ridge, 1, task.temp))
    const proposal = task.proposed > max ? 'exceeds' : 'within'
    answers.add(proposal)
    assert.equal(gradeSolar(ridge, seed, { panels: max, proposal }).passed, true)
    assert.equal(gradeSolar(ridge, seed, { panels: max + 1, proposal }).passed, false)
  }
  assert.equal(answers.size, 2)
})

test('server binds a trial to its device and signs only what it replayed', async () => {
  const db = new DatabaseSync(':memory:')
  const api = capableUpgrade(db, {})
  const seedOf = (id) => db.prepare('SELECT seed FROM capable_trial WHERE id=?').get(id).seed
  const [, ticket] = await api.handle('start', 'learner', { kind: 'arena' })
  const [, next] = await api.handle('start', 'learner', { kind: 'arena' })
  assert.equal(ticket.seed, 0, 'the seed (and so the fault) never leaves the server')
  assert.equal(ticket.supply, supplyFor(seedOf(ticket.id)))
  assert.notEqual(faultFor(seedOf(ticket.id)), faultFor(seedOf(next.id)))
  const trace = clearTrace(faultFor(seedOf(ticket.id)))
  assert.equal((await api.handle('arena-step', 'other', { id: ticket.id, action: trace[0] }))[0], 404)
  assert.equal((await api.handle('arena-step', 'learner', { id: ticket.id, action: { kind: 'cover', passes: true } }))[0], 400)
  let view
  for (const action of trace) {
    const [status, body] = await api.handle('arena-step', 'learner', { id: ticket.id, action })
    assert.equal(status, 200)
    view = body
  }
  assert.equal(view.lit, true)
  assert.equal(view.state.fixed, true)
  const [, receipt] = await api.handle('grade', 'learner', { id: ticket.id, trace: [{ kind: 'cover' }], passed: false, seed: 5 })
  assert.equal(receipt.record.passed, true, 'the server grades the trace it recorded step by step, not one the client sends at the end')
  assert.deepEqual(receipt.record.trace, trace)
  assert.deepEqual(receipt.record.awards, ['safe-isolation', 'fault-diagnosis'])
  assert.equal((await api.handle('arena-step', 'learner', { id: ticket.id, action: { kind: 'cover' } }))[0], 409)
  const [, key] = api.public('/api/capable/key')
  assert.equal(await verifySignature(receipt, key.publicKey), true)
  assert.equal(await verifySignature({ ...receipt, record: { ...receipt.record, passed: false } }, key.publicKey), false)
  const [, retry] = await api.handle('grade', 'learner', { id: ticket.id, trace: [{ kind: 'cover' }] })
  assert.deepEqual(retry, receipt)
  await api.handle('arena-step', 'learner', { id: next.id, action: { kind: 'cover' } })
  const [, failed] = await api.handle('grade', 'learner', { id: next.id })
  assert.equal(failed.record.passed, false)
  assert.equal(failed.record.isolationProven, false)
  assert.equal((await api.handle('share', 'learner', { id: next.id }))[0], 409)
  const [, first] = await api.handle('share', 'learner', { id: ticket.id })
  assert.deepEqual(api.public(`/api/capable/public/${first.token}`)[1].receipt, receipt)
  await api.handle('revoke', 'learner', { id: ticket.id })
  const [, second] = await api.handle('share', 'learner', { id: ticket.id })
  assert.notEqual(second.token, first.token)
  assert.equal(api.public(`/api/capable/public/${first.token}`)[0], 410)
  assert.equal(api.public(`/api/capable/public/${second.token}`)[0], 200)
  db.close()
})

test('no trial is issued with its seed: hidden state stays on the server for every lab', async () => {
  const db = new DatabaseSync(':memory:')
  const api = capableUpgrade(db, {}, null, { vault: EXAMPLE })
  for (const kind of ['arena', 'code', 'data', 'aicode', 'aitrade']) {
    const [status, ticket] = await api.handle('start', 'learner', { kind })
    assert.equal(status, 201)
    assert.equal(ticket.seed, 0, kind)
  }
  const [, solar] = await api.handle('start', 'learner', { kind: 'solar', profile: ridge })
  assert.equal(solar.seed, 0)
  db.close()
})

test('Carbon compiler rejects malformed lists and maps only quoted, allowlisted evidence', async () => {
  const db = new DatabaseSync(':memory:')
  const responses = [
    { capabilities: [null, { id: 'containers', evidence: 'Docker' }, { id: 'containers', evidence: 'Docker' },
      { id: 'git', evidence: 'a fabricated quote' }, { id: 'invented', evidence: 'Docker' }], tasks: ['Ship in Docker'], unmapped: [] },
    { capabilities: [], tasks: 'wrong shape', unmapped: [] },
  ]
  const gemini = createGemini({ config: cloudConfig({ CAPABLE_VERTEX_API_KEY: 'test' }), budget: makeBudget(db, .5),
    fetcher: async (url) => {
      assert.match(url, /gemini-4-carbon:generateContent$/)
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(responses.shift()) }] } }] })
    },
  })
  assert.deepEqual((await gemini.compile('Ship in Docker and use Git.', ['containers', 'git'])).capabilities, [{ id: 'containers', evidence: 'Docker' }])
  await assert.rejects(gemini.compile('Ship in Docker.', ['containers']), /invalid proposal/)
  db.close()
})

test('ElevenLabs narration only uses authored scripts, caches concurrent requests and enforces the cap', async () => {
  const db = new DatabaseSync(':memory:')
  let count = 0
  const narrate = createNarration(db, { env: { ELEVENLABS_API_KEY: 'test-only', CAPABLE_ELEVENLABS_MAX_CHARS: '500' },
    fetcher: async (url, request) => {
      count++
      assert.match(url, /^https:\/\/api\.elevenlabs\.io\/.*\/with-timestamps/)
      assert.equal(request.headers['xi-api-key'], 'test-only')
      const { text, model_id } = JSON.parse(request.body)
      assert.match(text, /visible checks/)
      assert.equal(model_id, 'eleven_flash_v2_5')
      return Response.json({ audio_base64: 'SUQz', alignment: { characters: ['O', 'K'], character_start_times_seconds: [0, .1], character_end_times_seconds: [.1, .2] } })
    },
  })
  const request = { variant: 'refund', lang: 'en', text: 'ignored learner text' }
  const first = await Promise.all([narrate(request), narrate(request)])
  assert.equal(count, 1)
  assert.deepEqual(first[0].words, [{ text: 'OK', start: 0, end: .2 }])
  assert.equal((await narrate(request)).cached, true)
  await assert.rejects(narrate({ ...request, lang: 'kn' }), /budget is exhausted/)
  await assert.rejects(narrate({ variant: '__proto__', lang: 'en' }), /supported incident/)
  await assert.rejects(narrate({ prompt: 'constructor', lang: 'en' }), /supported incident/)
  assert.equal(count, 1)
  db.close()
})

test('server grades solar against the issued profile and returns the same receipt on retry', async () => {
  const db = new DatabaseSync(':memory:')
  const api = capableUpgrade(db, {})
  assert.equal((await api.handle('start', 'learner', { kind: 'solar', profile: { moduleVoc: 49 } }))[0], 400)
  const [, ticket] = await api.handle('start', 'learner', { kind: 'solar', profile: ridge })
  // The learner answers from the givens alone (works offline); the seed stays on the server.
  const task = ticket.variant
  const seed = db.prepare('SELECT seed FROM capable_trial WHERE id=?').get(ticket.id).seed
  assert.deepEqual(task, solarVariant(ridge, seed))
  const max = Math.floor(task.ceiling / voltage(ridge, 1, task.temp))
  const answer = { panels: max, proposal: task.proposed > max ? 'exceeds' : 'within' }
  const [, receipt] = await api.handle('grade', 'learner', { id: ticket.id, profile: { ...ridge, moduleVoc: 80 }, answer })
  assert.equal(receipt.record.passed, true)
  assert.deepEqual(receipt.record.profile, ridge)
  const [, items] = await api.handle('records', 'learner', {})
  assert.deepEqual(items.records, [{ receipt, token: null }])
  db.close()
})

test('Gemini requests are bounded, routed, validated and blocked before exceeding budget', async () => {
  const db = new DatabaseSync(':memory:')
  const budget = makeBudget(db, .75)
  const calls = []
  const ai = createGemini({ config: cloudConfig({ CAPABLE_VERTEX_API_KEY: 'vertex-mock', CAPABLE_DECISIONS_API_KEY: 'decisions-mock' }), budget,
    fetcher: async (url, request) => {
      calls.push([url, request.headers, JSON.parse(request.body)])
      if (url.includes('/decisions')) return Response.json({ answers: { route: { type: 'choice', choice: 'fuse', confidence: .6 } }, usage: { total_input_tokens: 84 } })
      const data = url.includes('robotics') ? sampleObservations('ridge', true) : { note: 'Compare two cases.', transcript: '', tool: 'compare-cold' }
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 70, thoughtsTokenCount: 20 } })
    },
  })
  const photo = await readFile(new URL('../app/src/capable/ridge-covered.jpg', import.meta.url))
  const media = { mimeType: 'image/jpeg', data: photo.toString('base64') }
  assert.throws(() => readMedia({ ...media, data: 'aGVsbG8=' }, 'image'), /JPG/)
  const lens = await ai.lens(media)
  assert.equal(lens.observations[FIELD_IDS[2]].value, null)
  assert.equal((await ai.decision('Possible loose fuse', 'scar')).choice, 'unclear')
  assert.equal((await ai.mentor({ text: 'Why?', lang: 'en' })).tool, 'compare-cold')
  await assert.rejects(ai.mentor({ text: 'Why?', lang: 'en' }), /budget is exhausted/)
  assert.equal(calls.length, 3)
  assert.ok(calls[0][0].match(/^https:\/\/aiplatform\.googleapis\.com/))
  assert.equal(calls[0][1]['x-goog-api-key'], 'vertex-mock')
  assert.equal(calls[0][2].generationConfig.maxOutputTokens, 1024)
  assert.equal(calls[1][0], 'https://generativelanguage.googleapis.com/v1beta/decisions')
  assert.equal(calls[1][1]['x-goog-api-key'], 'decisions-mock')
  assert.equal(calls[2][2].generationConfig.responseSchema.properties.tool.enum.length, 3)
  assert.deepEqual(budget.summary(), { cents: 75, calls: 3, cap: 75 })
  const productionCap = makeBudget(db, 99)
  assert.equal(productionCap.summary().cap, 475)
  db.close()
})

test('viva: the transcript is checked by code, bound into the signed receipt, and locked once graded', async () => {
  const db = new DatabaseSync(':memory:')
  let clock = 1_000_000
  const heard = []
  const voice = { transcribe: async (input) => { heard.push(input); return { text: `Order ${input.keyterms[0]}: the patch ignored what was already refunded.`, language: 'en', model: 'scribe_v2' } } }
  const api = capableUpgrade(db, {}, voice, { now: () => clock })
  const [, trial] = await api.handle('start', 'learner', { kind: 'aicode', demo: 'refund' })
  assert.equal(trial.timeLimitMs, TRIAL_LIMIT_MS)
  assert.equal((await api.handle('viva', 'someone-else', { id: trial.id, text: 'hello there' }))[0], 404)
  const [typedStatus, typed] = await api.handle('viva', 'learner', { id: trial.id, text: 'The tests passed so I shipped it.' })
  assert.equal(typedStatus, 200)
  assert.equal(typed.named, 0)
  const [, spoken] = await api.handle('viva', 'learner', { id: trial.id, audio: 'AAAA', mime: 'audio/webm' })
  assert.equal(spoken.named, 2)
  assert.equal(heard[0].purpose, 'viva')
  assert.match(heard[0].keyterms[0], /^ORD-\d{4}$/)
  const trap = trial.ticket.suggestions.find((s) => s.code === trapCode('refund'))
  clock += 5 * 60_000
  const [, receipt] = await api.handle('grade', 'learner', { id: trial.id, answer: {
    context: CODE_CONTEXT.filter((c) => c.kind === 'need').map((c) => c.id), ship: trap.slot === 'A' ? 'B' : 'A', expose: 'partial' } })
  assert.equal(receipt.record.passed, true)
  assert.equal(receipt.record.viva.named, 2)
  assert.equal(receipt.record.viva.source, 'voice')
  assert.equal(receipt.record.viva.review, 'pending')
  assert.equal(receipt.record.time.usedMs, 5 * 60_000)
  const [, key] = api.public('/api/capable/key')
  assert.equal(await verifySignature(receipt, key.publicKey), true)
  const tampered = structuredClone(receipt)
  tampered.record.viva.transcript = 'Something I never said.'
  assert.equal(await verifySignature(tampered, key.publicKey), false)
  assert.equal((await api.handle('viva', 'learner', { id: trial.id, text: 'A better answer after grading' }))[0], 409)

  const [, next] = await api.handle('start', 'learner', { kind: 'aicode', demo: 'refund' })
  for (let i = 0; i < VIVA_ATTEMPTS; i++) await api.handle('viva', 'learner', { id: next.id, text: 'attempt number' })
  assert.equal((await api.handle('viva', 'learner', { id: next.id, text: 'one too many' }))[0], 429)
  clock += TRIAL_LIMIT_MS + 1
  const trap2 = next.ticket.suggestions.find((s) => s.code === trapCode('refund'))
  const [, late] = await api.handle('grade', 'learner', { id: next.id, answer: {
    context: CODE_CONTEXT.filter((c) => c.kind === 'need').map((c) => c.id), ship: trap2.slot === 'A' ? 'B' : 'A', expose: 'partial' } })
  assert.equal(late.record.passed, false)
  assert.equal(late.record.overtime, true)
  assert.equal((await api.handle('viva', 'learner', { id: next.id, text: 'too late now' }))[0], 409)
  db.close()
})

test('voice: clips are size-checked, transcribed with keyterms, never sent for paid cleanup, and capped', async () => {
  const db = new DatabaseSync(':memory:')
  const calls = []
  const voice = createVoice(db, { env: { ELEVENLABS_API_KEY: 'test-only', CAPABLE_ELEVENLABS_MAX_CLIPS: '2' }, fetcher: async (url, request) => {
    calls.push({ url, form: request.body })
    assert.equal(request.headers['xi-api-key'], 'test-only')
    assert.ok(!url.endsWith('/audio-isolation'), 'no Voice Isolator calls')
    if (request.body.getAll('keyterms').length) return new Response('{}', { status: 422 })
    return Response.json({ text: ' Order 4821 refunded twice ', language_code: 'eng' })
  } })
  const clip = Buffer.alloc(4000, 7).toString('base64')
  await assert.rejects(voice.transcribe({ audio: clip, mime: 'text/html', purpose: 'viva' }), VoiceError)
  await assert.rejects(voice.transcribe({ audio: 'AAAA', mime: 'audio/webm', purpose: 'viva' }), /empty/)
  const result = await voice.transcribe({ audio: clip, mime: 'audio/webm;codecs=opus', keyterms: ['ORD-4821', 'x'.repeat(80)], purpose: 'viva' })
  assert.deepEqual(result, { text: 'Order 4821 refunded twice', language: 'eng', model: 'scribe_v2' })
  const stt = calls.filter((c) => c.url.endsWith('/speech-to-text'))
  assert.equal(stt.length, 2, 'retries once without keyterms after a 422')
  assert.deepEqual(stt[0].form.getAll('keyterms'), ['ORD-4821'])
  assert.equal(stt[0].form.get('model_id'), 'scribe_v2')
  await voice.transcribe({ audio: clip, mime: 'audio/webm', purpose: 'demand' })
  await assert.rejects(voice.transcribe({ audio: clip, mime: 'audio/webm', purpose: 'demand' }), /budget is used up/)
  const off = createVoice(new DatabaseSync(':memory:'), { env: {}, fetcher: async () => { throw new Error('must not call') } })
  await assert.rejects(off.transcribe({ audio: clip, mime: 'audio/webm', purpose: 'viva' }), /unavailable/)
  db.close()
})

test('CodeLab unseen incident: a vault service, re-run in the sandbox, with the edited files on the receipt', async () => {
  const db = new DatabaseSync(':memory:')
  assert.equal((await capableUpgrade(db, {}).handle('start', 'learner', { kind: 'code' }))[0], 503, 'no vault, no unseen incident')
  const family = EXAMPLE[0]
  const api = capableUpgrade(db, {}, null, { vault: EXAMPLE })
  const [, trial] = await api.handle('start', 'learner', { kind: 'code' })
  assert.equal(trial.seed, 0)
  assert.deepEqual(Object.keys(trial.files).sort(), [...family.files].sort())
  const issued = JSON.stringify(trial)
  assert.ok(!issued.includes(family.canary), 'the learner view never carries vault-only material')
  for (const check of family.hidden) assert.ok(!issued.includes(check.name), 'hidden checks stay on the server')
  assert.equal(trial.variant, undefined, 'which bug was planted is not announced')
  assert.ok(trial.visible.every((c) => c.expect && c.expect.statuses.length === c.events.length))
  assert.ok(trial.logs.some((line) => line.includes('ALERT')) && trial.logs.length >= 4)
  assert.equal((await api.handle('grade', 'learner', { id: trial.id, code: 'function handleWebhook() {}' }))[0], 400)
  const broken = Object.keys(trial.files).find((name) => trial.files[name] !== family.reference[name])
  const alert = trial.logs.findIndex((line) => line.includes('ALERT'))
  const [, receipt] = await api.handle('grade', 'learner', { id: trial.id, files: { ...trial.files, [broken]: family.reference[broken] }, report: 'Fixed it.', pinned: alert })
  assert.equal(receipt.record.passed, true, JSON.stringify(receipt.record.tests))
  assert.deepEqual(receipt.record.changed, [broken])
  assert.equal(receipt.record.rootCause.found, false, 'the alert reports the fault, it is not the root cause')
  assert.match(receipt.record.code, /\/\/ ---- handler\.js/)
  assert.deepEqual(receipt.record.exam, { family: family.id, version: family.version, hash: family.hash.slice(0, 16), status: family.status, example: true })
  assert.deepEqual(receipt.record.awards.sort(), ['api-debugging', 'http-apis', 'programming'])
  const [, again] = await api.handle('start', 'learner', { kind: 'code' })
  const [, failed] = await api.handle('grade', 'learner', { id: again.id, files: again.files })
  assert.equal(failed.record.passed, false)
  assert.ok(failed.record.tests.some((t) => t.hidden && !t.pass))
  db.close()
})

test('Hindi JD transcription validates WAV input and returns original script through the server', async () => {
  const db = new DatabaseSync(':memory:')
  const transcript = 'स्प्रेडशीट में भुगतान का मिलान करें।'
  const gemini = createGemini({
    config: cloudConfig({ CAPABLE_VERTEX_API_KEY: 'mock' }), budget: makeBudget(db, .25),
    fetcher: async (_url, request) => {
      const { contents } = JSON.parse(request.body)
      assert.equal(contents[0].parts[0].inlineData.mimeType, 'audio/wav')
      assert.match(contents[0].parts[1].text, /hi-IN/)
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ transcript }) }] } }] })
    },
  })
  const api = capableUpgrade(db, gemini)
  const wav = Buffer.alloc(46)
  wav.write('RIFF'); wav.writeUInt32LE(38, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(2, 40)
  const media = { mimeType: 'audio/wav', data: wav.toString('base64') }
  try {
    assert.equal((await api.handle('transcribe', 'demo', { language: 'hi-IN', media: {} }))[0], 400)
    assert.deepEqual(await api.handle('transcribe', 'demo', { language: 'hi-IN', media }), [200, { transcript, text: transcript }])
  } finally { db.close() }
})
