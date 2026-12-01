import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { buildLesson, duplicateChargeExplainer, LESSON_IDS, refundInvariantExplainer } from './lessons.ts'
import { contentHash, durationInFrames, predictionPauses, toVtt, transcript, validateLesson, type MotionLessonSpec } from './spec.ts'
import { keyScope, refundInvariant, timeoutVsFailed, webhookRetry } from './simulate.ts'
import { sha256Hex } from './sha256.ts'

const clone = (spec: MotionLessonSpec): MotionLessonSpec => structuredClone(spec)
const errorsOf = (spec: unknown) => validateLesson(spec).errors.join('\n')

test('every authored lesson validates, fits its duration window and includes a prediction', () => {
  for (const id of LESSON_IDS) {
    const spec = buildLesson(id)
    assert.deepEqual(validateLesson(spec).errors, [], id)
    const seconds = durationInFrames(spec) / 30
    if (spec.kind === 'explainer') assert.ok(seconds >= 60 && seconds <= 150, `${id} lasts ${seconds}s`)
    else assert.ok(seconds >= 20 && seconds <= 35, `${id} lasts ${seconds}s`)
    assert.ok(predictionPauses(spec).length >= 1)
  }
  assert.equal(LESSON_IDS.filter((id) => buildLesson(id).kind === 'explainer').length, 2)
  assert.equal(LESSON_IDS.filter((id) => buildLesson(id).kind === 'revision-reel').length, 3)
})

test('simulators produce the ledger states narration relies on', () => {
  const pay = webhookRetry()
  assert.equal(pay.facts.amount, '₹499')
  assert.equal(pay.facts.naiveTotal, '₹1,497')
  assert.equal(pay.facts.idempotentTotal, '₹499')
  assert.equal(pay.facts.distinctTotal, '₹998')
  assert.deepEqual(pay.traces.idempotent.steps.map((step) => step.applied), [true, false, false])
  assert.deepEqual(pay.traces.naive.steps.map((step) => step.creditedPaise), [49_900, 99_800, 149_700])
  const refund = refundInvariant()
  assert.equal(refund.facts.remainingAfterFirst, '₹440')
  assert.equal(refund.facts.suggestedStatus, 200)
  assert.equal(refund.facts.fixedStatus, 422)
  assert.equal(refund.facts.overRefund, '₹60')
  assert.ok(refund.tests.filter((item) => !item.authored).every((item) => item.suggested === item.expected), 'the trap passes every visible test')
  assert.ok(refund.tests.some((item) => item.authored && item.suggested !== item.expected), 'the authored regression test exposes the trap')
  assert.equal(timeoutVsFailed().facts.newKeyTotal, '₹998')
  assert.equal(timeoutVsFailed().facts.sameKeyTotal, '₹499')
  assert.equal(keyScope().facts.lostRefund, '₹99')
})

test('learner inputs rebuild a valid lesson with recomputed figures', () => {
  const five = duplicateChargeExplainer({ deliveries: 5 })
  assert.deepEqual(validateLesson(five).errors, [])
  assert.equal(five.facts.pay.naiveTotal, '₹2,495')
  assert.equal(five.facts.pay.idempotentTotal, '₹499')
  const small = refundInvariantExplainer({ capturePaise: 30_000, refunds: [10_000, 15_000] })
  assert.deepEqual(validateLesson(small).errors, [])
  assert.equal(small.facts.refund.fixedStatus, 200)
  assert.equal(small.facts.refund.regressionExposes, false)
  assert.throws(() => webhookRetry({ deliveries: 40 }), /Deliveries/)
})

test('the validator rejects unsafe or inconsistent specs', () => {
  const base = buildLesson('explainer-duplicate-charge')
  const cases: [string, (spec: MotionLessonSpec) => void, RegExp][] = [
    ['unknown component', (spec) => { (spec.scenes[1] as { component: string }).component = 'remote-iframe' }, /not whitelisted/],
    ['unknown prop', (spec) => { spec.scenes[0].props.onClick = 'alert(1)' }, /unknown prop onClick/],
    ['raw money figure', (spec) => { spec.scenes[0].captions[0].text = 'A customer pays ₹499 once.' }, /simulator placeholder/],
    ['URL', (spec) => { spec.scenes[0].props.subtitle = 'See https://example.com' }, /URLs are not allowed/],
    ['markup', (spec) => { spec.scenes[0].props.title = '<img src=x onerror=alert(1)>' }, /Markup/],
    ['executable code line', (spec) => { (spec.scenes[6].props.after as string[])[0] = 'eval(atob(payload))' }, /disallowed call/],
    ['tampered fact', (spec) => { spec.facts.pay.naiveTotal = '₹499' }, /facts differ/],
    ['unknown fact', (spec) => { spec.scenes[0].captions[0].text = 'Pays {{pay.secret}}' }, /Unknown fact/],
    ['overlapping captions', (spec) => { spec.scenes[1].captions[1].from = 10 }, /non-overlapping/],
    ['caption outside scene', (spec) => { spec.scenes[0].captions[1].to = 999 }, /inside the scene/],
    ['too long', (spec) => { spec.scenes[2].durationInFrames = 1200; spec.scenes[4].durationInFrames = 1200; spec.scenes[5].durationInFrames = 1200 }, /must last/],
    ['bad trace', (spec) => { spec.scenes[2].props.trace = 'pay.secretTrace' }, /simulator trace/],
    ['unknown simulator', (spec) => { spec.simulators.pay.id = 'shell.exec/1' }, /not whitelisted/],
    ['wrong aspect', (spec) => { spec.aspect = '9:16' }, /Explainers render at 16:9/],
    ['model draft without provenance', (spec) => { spec.provenance.origin = 'model-draft' }, /records its model/],
    ['approval without reviewer', (spec) => { spec.provenance.reviewStatus = 'approved' }, /names its human reviewer/],
    ['recorded narration without recording', (spec) => { spec.narration.mode = 'recorded' }, /exact script/],
    ['extra top-level field', (spec) => { (spec as unknown as Record<string, unknown>).script = 'console.log(1)' }, /unknown field script/],
    ['bidi control', (spec) => { spec.title = 'Charged ‮twice' }, /bidirectional/],
    ['no prediction', (spec) => { spec.scenes = spec.scenes.filter((scene) => scene.component !== 'prediction'); spec.scenes[0].durationInFrames += 300 }, /prediction moment/],
  ]
  for (const [name, mutate, expected] of cases) {
    const spec = clone(base)
    mutate(spec)
    assert.match(errorsOf(spec), expected, name)
  }
  assert.match(errorsOf('not json'), /JSON object/)
  assert.match(errorsOf({ ...clone(base), scenes: Array.from({ length: 17 }, () => base.scenes[0]) }), /Use 2 to 16 scenes/)
})

test('captions, transcript and content hash are derived from the validated spec', () => {
  const spec = buildLesson('explainer-refund-invariant')
  const vtt = toVtt(spec)
  assert.match(vtt, /^WEBVTT\n\n1\n00:00:00\.300 --> 00:00:02\.600\nAn assistant suggested a refund fix\./)
  assert.ok(!vtt.includes('{{'))
  const text = transcript(spec)
  assert.match(text, /Answer: Reject: only ₹440 is left\./)
  const approved = clone(spec)
  approved.provenance.reviewStatus = 'approved'
  approved.provenance.reviewer = 'Paylane mentor (DEMO)'
  assert.equal(contentHash(approved), contentHash(spec))
  const edited = clone(spec)
  edited.scenes[0].captions[0].text = 'A different caption.'
  assert.notEqual(contentHash(edited), contentHash(spec))
})

test('the shared SHA-256 matches node:crypto', () => {
  for (const sample of ['', 'abc', '₹499 charged twice', 'x'.repeat(1000)]) {
    assert.equal(sha256Hex(sample), createHash('sha256').update(sample).digest('hex'))
  }
})
