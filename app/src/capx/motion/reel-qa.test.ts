import assert from 'node:assert/strict'
import test from 'node:test'
import { alignmentGate, audioGates, layoutGates, staticGates, type QaBox } from './qa.ts'
import { GOLDEN_CONCEPT, GOLDEN_MISCONCEPTION, GOLDEN_REELS, GOLDEN_REEL_IDS, refundPovReel } from './reels.ts'
import { captionCues } from './spec.ts'
import { sidecarFor } from './variants.ts'

const meta = (id: typeof GOLDEN_REEL_IDS[number]) => ({ conceptId: GOLDEN_CONCEPT, misconceptionId: GOLDEN_MISCONCEPTION, format: GOLDEN_REELS[id].format, toneLevel: GOLDEN_REELS[id].toneLevel })
const box = (over: Partial<QaBox>): QaBox => ({ text: 'Caption', x: 100, y: 400, w: 300, h: 50, fontSize: 40, opacity: 1, clipped: false, caption: false, ...over })

test('Layer A static gates pass the golden reels and name what fails', () => {
  for (const id of GOLDEN_REEL_IDS) {
    const spec = GOLDEN_REELS[id].build()
    const gates = staticGates(spec, sidecarFor(spec, meta(id)))
    assert.deepEqual(gates.filter((gate) => !gate.ok), [], id)
  }
  const spec = refundPovReel()
  const late = structuredClone(spec)
  late.scenes[0].durationInFrames = 120
  late.scenes.at(-1)!.durationInFrames -= 30
  assert.equal(staticGates(late, sidecarFor(late, meta('reel-refunds-pov'))).find((gate) => gate.id === 'hook-within-3s')?.ok, false)
  const rude = structuredClone(spec)
  ;(rude.scenes[1].props as { messages: { text: string }[] }).messages[3].text = 'You idiot, the tests did?'
  assert.equal(staticGates(rude, sidecarFor(rude, meta('reel-refunds-pov'))).find((gate) => gate.id === 'tone-lint')?.ok, false)
  assert.equal(staticGates(spec, null).find((gate) => gate.id === 'concept-and-misconception')?.ok, false)
  const broken = structuredClone(spec)
  broken.scenes[0].component = 'video-embed' as never
  assert.deepEqual(staticGates(broken, null).map((gate) => [gate.id, gate.ok]), [['validator', false]])
})

test('Layer A layout gates catch off-screen, clipped, overlapping and tiny text from the render', () => {
  const frame = (boxes: QaBox[]) => [{ frame: 10, width: 1080, height: 1920, boxes }]
  assert.ok(layoutGates(frame([box({}), box({ y: 600 })])).every((gate) => gate.ok))
  const failed = (boxes: QaBox[]) => layoutGates(frame(boxes)).filter((gate) => !gate.ok).map((gate) => gate.id)
  assert.deepEqual(failed([box({ x: 900, w: 400 })]), ['layout-safe-area'])
  assert.deepEqual(failed([box({ clipped: true })]), ['layout-no-clipping'])
  assert.deepEqual(failed([box({}), box({ x: 120, y: 410 })]), ['layout-no-overlap'])
  assert.deepEqual(failed([box({ fontSize: 12 })]), ['layout-min-font'])
  assert.deepEqual(failed([box({ x: 900, w: 400, opacity: 0.2 })]), [], 'invisible text is not judged')
})

test('Layer A audio and alignment gates: silent is fine unless narration is required', () => {
  assert.equal(audioGates({ hasAudio: false, integratedLufs: null, truePeakDb: null }, false)[0].ok, true)
  const silent = audioGates({ hasAudio: false, integratedLufs: null, truePeakDb: null }, true)
  assert.deepEqual(silent.filter((gate) => !gate.ok).map((gate) => gate.id), ['audio-present', 'audio-loudness', 'audio-true-peak'])
  assert.ok(audioGates({ hasAudio: true, integratedLufs: -16.4, truePeakDb: -1.6 }, true).every((gate) => gate.ok))
  assert.equal(audioGates({ hasAudio: true, integratedLufs: -9, truePeakDb: 0.2 }, true).filter((gate) => !gate.ok).length, 2)
  const cues = captionCues(refundPovReel())
  assert.equal(alignmentGate(cues, null).applicable, false)
  assert.equal(alignmentGate(cues, cues.map((cue) => ({ start: cue.start / 30 + 0.1 }))).ok, true)
  assert.equal(alignmentGate(cues, cues.map((cue) => ({ start: cue.start / 30 + 0.4 }))).ok, false)
})
