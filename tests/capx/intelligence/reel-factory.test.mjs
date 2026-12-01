import assert from 'node:assert/strict'
import test from 'node:test'
import { createAiClient, createMemoryAiStore } from '../../../scripts/capx/intelligence/ai/client.mjs'
import { loadAiConfig } from '../../../scripts/capx/intelligence/ai/config.mjs'
import { PROMPTS, promptHash, readPromptLock } from '../../../scripts/capx/intelligence/ai/prompts.mjs'
import { exemplarFor, readableScript, REEL_CONTRACTS, specFromReelDraft } from '../../../scripts/capx/intelligence/ai/reel-stages.mjs'
import { factPack, factPackPredictionHash, specPredictionHash } from '../../../app/src/capx/motion/concepts.ts'
import { validateLesson } from '../../../app/src/capx/motion/spec.ts'

const context = { conceptId: 'payments.cumulative-refunds', misconceptionId: 'mc.refund-vs-capture-only', format: 'roast', toneLevel: 1, model: 'fixture:synthetic', promptVersion: 'reel.writer-a:2026-12-01.1' }

test('reel prompts are locked and route to their own model variables; the A9 prompt is unchanged', () => {
  const lock = readPromptLock()
  for (const stage of ['RW1', 'RW2', 'RC1', 'RC2', 'RH']) assert.equal(lock[`${PROMPTS[stage].id}@${PROMPTS[stage].version}`], promptHash(PROMPTS[stage]))
  assert.equal(lock['a9.motion-director@2026-12-02.1'], 'ee6594f1a7daf669ed30000eee40a95937f9822badb88cab101736ffc2aa470f')
  const config = loadAiConfig({ CAPX_AI_MODE: 'live', CAPX_GCP_PROJECT: 'demo-project-1', ANTHROPIC_API_KEY: 'x'.repeat(30), CAPX_ANTHROPIC_BUDGET_MICRODOLLARS: '1000000',
    CAPX_MODEL_REELWRITERB: 'claude-sonnet-5-5', CAPX_PROVIDER_REELWRITERB: 'anthropic' })
  assert.equal(config.stages.RW2.mode, 'live')
  assert.equal(config.stages.RW2.provider, 'anthropic')
  assert.match(config.stages.RW1.reason, /CAPX_MODEL_REELWRITER/)
})

test('the server binds the prediction, branch and identity: a writer cannot change what is taught', () => {
  const draft = exemplarFor('roast')
  const predict = draft.scenes.find((scene) => scene.component === 'prediction')
  // A model tries to change the question and the answer: the server overwrites both from the fact pack.
  predict.propsJson = JSON.stringify({ question: 'Is the ledger fine?', choices: ['Yes', 'No'], answerIndex: 0, explanation: 'Only {{refund.remainingAfterFirst}} is left.', thinkFrames: 120 })
  const spec = specFromReelDraft(draft, { ...context, stage: 'RW1' })
  assert.deepEqual(validateLesson(spec).errors, [])
  assert.equal(specPredictionHash(spec), factPackPredictionHash(factPack(context.conceptId, context.misconceptionId)))
  const bound = spec.scenes.find((scene) => scene.component === 'prediction').props
  assert.equal(bound.branches[0].scene, 'meltdown')
  assert.equal(spec.provenance.origin, 'model-draft')
  assert.deepEqual(REEL_CONTRACTS.RW1.validate(draft, context).errors, [])
})

test('writer output is rejected for literal money, a missing counterfactual, a late hook or an off-concept scene', () => {
  const check = (mutate) => { const draft = exemplarFor('roast'); mutate(draft); return REEL_CONTRACTS.RW1.validate(draft, context).errors.join('\n') }
  assert.match(check((draft) => { draft.scenes[1].propsJson = draft.scenes[1].propsJson.replace('Order 9 just got a second refund approved.', 'Order 9 refunded ₹700.') }), /Money figures/)
  assert.match(check((draft) => { draft.scenes.splice(draft.scenes.findIndex((scene) => scene.component === 'counterfactual'), 1) }), /counterfactual/)
  assert.match(check((draft) => { draft.scenes[0].durationSeconds = 4.5 }), /hook/)
  assert.match(check((draft) => { draft.scenes[2] = { ...draft.scenes[2], component: 'backoff-timeline', propsJson: JSON.stringify({ title: 'x', source: 'refund' }) } }), /does not fit this concept|backoff/)
  assert.match(check((draft) => { draft.scenes[1].propsJson = draft.scenes[1].propsJson.replace('Green tests. Interesting ledger.', 'Bob, you idiot.') }), /tone/)
})

test('critic output is advisory and checked: scores must add up and name real scenes; the blind script hides the writer', async () => {
  const spec = specFromReelDraft(exemplarFor('pov'), { ...context, format: 'pov', stage: 'RW2', model: 'claude-sonnet-5-5' })
  const script = readableScript(spec)
  assert.doesNotMatch(JSON.stringify(script), /claude|gemini|sonnet|argon|RW1|RW2/)
  const ok = { scores: { hook: 10, comedy: 10, clarity: 20, visual: 10, prediction: 10, takeaway: 8, pacing: 4 }, total: 72, verdict: 'Fine.', issues: [{ sceneId: 'hook', problem: 'p', fix: 'f', severity: 'minor' }] }
  assert.equal(REEL_CONTRACTS.RC1.validate(ok, { spec }).ok, true)
  assert.match(REEL_CONTRACTS.RC1.validate({ ...ok, total: 90 }, { spec }).errors.join(), /sum/)
  assert.match(REEL_CONTRACTS.RC1.validate({ ...ok, issues: [{ ...ok.issues[0], sceneId: 'nope' }] }, { spec }).errors.join(), /names no scene/)
  // The full fixture path: writer, then critic, through the real staged client, labelled fixture at zero cost.
  const store = createMemoryAiStore()
  const client = createAiClient({ store, env: { CAPX_AI_MODE: 'fixture' } })
  for (const conceptId of ['payments.cumulative-refunds', 'payments.duplicate-retries', 'payments.capped-backoff']) {
    const misconceptionId = { 'payments.cumulative-refunds': 'mc.refund-vs-capture-only', 'payments.duplicate-retries': 'mc.retry-is-new-payment', 'payments.capped-backoff': 'mc.backoff-uncapped' }[conceptId]
    for (const format of ['clean', 'roast', 'pov']) {
      const written = await client.invoke({ stage: 'RW2', context: { ...context, conceptId, misconceptionId, format, toneLevel: format === 'clean' ? 0 : 1 } })
      assert.equal(written.status, 'succeeded', `${conceptId} ${format}: ${written.errors}`)
      const critic = await client.invoke({ stage: 'RC1', context: { spec: written.semantic.spec } })
      assert.equal(critic.status, 'succeeded')
    }
  }
  assert.ok(store.records.every((record) => record.mode === 'fixture' && !record.usage.estimatedMicrodollars))
})
