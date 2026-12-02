import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PAYLANE_EXPLAINER_MODULES, paylaneExplainer, paylaneNarration } from './paylane-explainers.ts'
import { durationInFrames, FPS, validateLesson } from './spec.ts'

const timing = JSON.parse(readFileSync(new URL('./paylane-explainers.timing.json', import.meta.url), 'utf8')) as Record<string, number>

test('every Paylane module explainer validates, with and without recorded timing', () => {
  assert.equal(PAYLANE_EXPLAINER_MODULES.length, 11)
  for (const module of PAYLANE_EXPLAINER_MODULES) {
    for (const spec of [paylaneExplainer(module), paylaneExplainer(module, timing)]) {
      const result = validateLesson(spec)
      assert.ok(result.ok, `${module}: ${result.errors.join('; ')}`)
      const seconds = durationInFrames(spec) / FPS
      assert.ok(seconds >= 60 && seconds <= 150, `${module} lasts ${seconds}s`)
    }
  }
})

test('the recorded voice covers every spoken line, and each line fits its caption', () => {
  for (const module of PAYLANE_EXPLAINER_MODULES) {
    for (const line of paylaneNarration(module)) assert.ok(timing[line] > 0, `${module}: no recording for "${line}"`)
    const spec = paylaneExplainer(module, timing)
    const lines = paylaneNarration(module)
    let i = 0
    for (const scene of spec.scenes) for (const caption of scene.captions) {
      assert.ok((caption.to - caption.from) / FPS >= timing[lines[i]], `${module}: "${lines[i]}" overruns its caption`)
      i++
    }
  }
})
