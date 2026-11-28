// FLUX Learn course 2 (Backend & Payments): narration speaks the numbers payments.ts computes, experiment
// goals are reachable, training is seeded and solvable, and every lesson teaches before it tests. Run: npm run test:flux
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { COURSE_PAY, GOALS_PAY, LESSONS_PAY, LINES_PAY, SPOKEN_PAY, trainSetPay } from './course2.ts'
import { near } from './course.ts'

const VO = JSON.parse(readFileSync(new URL('./vo_pay.json', import.meta.url), 'utf8')) as { durations: Record<string, number> }

test('every payments line exists, has a caption duration, and every lesson teaches before it tests', () => {
  for (const l of LESSONS_PAY) {
    for (const s of l.steps) {
      const lines = s.kind === 'play' ? [s.line, s.success] : s.kind === 'say' || s.kind === 'predict' ? [s.line] : []
      for (const id of lines) { assert.ok(LINES_PAY[id], `${l.id}: line ${id} exists`); assert.ok(VO.durations[id] > 1, `${id} has a caption duration`) }
    }
    assert.equal(l.steps[0].kind, 'say', `${l.id} opens by teaching`)
    const firstTest = l.steps.findIndex((s) => ['check', 'choice', 'train', 'guided'].includes(s.kind))
    if (firstTest >= 0) assert.ok(firstTest > 0, `${l.id} teaches before testing`)
    // full loop: predict → experiment (play) → test → train
    const kinds = new Set(l.steps.map((s) => s.kind))
    for (const k of ['predict', 'play', 'train'] as const) assert.ok(kinds.has(k), `${l.id} has a ${k} step`)
  }
  assert.equal(COURSE_PAY.job, 'job-payments-support')
})

test('the payments narration speaks the numbers payments.ts computes', () => {
  const said = (id: string, ...words: string[]) => words.forEach((w) => assert.match(LINES_PAY[id].toLowerCase(), new RegExp(w), `${id} says "${w}"`))
  // charged twice
  assert.equal(SPOKEN_PAY.paymentPaise, 49900); said('p1_01', 'four hundred and ninety-nine')
  assert.equal(SPOKEN_PAY.doubleChargePaise, 99800); said('p1_01', 'nine hundred and ninety-eight')
  said('p1_05', 'three') // 1 tap + 2 retries = three charges
  assert.deepEqual(SPOKEN_PAY.backoff, [1, 2, 4, 8]); said('p1_06', 'one, two, four and eight')
  assert.equal(SPOKEN_PAY.herd, 50_000); said('p1_06', 'fifty thousand')
  // whole paise + refund balance
  assert.equal(SPOKEN_PAY.awkwardPaise, 435); said('p3_01', 'four hundred and thirty-five')
  assert.equal(SPOKEN_PAY.capturePaise, 29900); said('p3_05', 'two hundred and ninety-nine')
  assert.equal(SPOKEN_PAY.overRefundPaise, 299000); said('p3_05', 'two thousand nine hundred and ninety')
})

test('payments experiment goals are reachable from the slider, and not met at the start', () => {
  for (const l of LESSONS_PAY) for (const s of l.steps) {
    if (s.kind !== 'play' || s.control.kind !== 'sliders') continue
    const goal = GOALS_PAY[s.control.goal as keyof typeof GOALS_PAY]
    assert.ok(goal, `${s.line} names a known goal`)
    const [a] = s.control.sliders
    assert.equal(goal({ [a.id]: a.start }), false, `${s.line} is not solved at the start`)
    let ok = false
    for (let x = a.min; x <= a.max + 1e-9 && !ok; x += a.step) ok = goal({ [a.id]: x })
    assert.ok(ok, `${s.line} goal is reachable`)
  }
})

test('payments training is seeded, fresh across seeds, and its own answers pass', () => {
  for (const g of ['paise', 'refund', 'charge', 'ledger'] as const) {
    assert.deepEqual(trainSetPay(g, 5, 3), trainSetPay(g, 5, 3))
    const qs = new Set(Array.from({ length: 10 }, (_, i) => trainSetPay(g, 1000 + i * 977, 3).map((p) => p.q).join('|')))
    assert.ok(qs.size > 6, `${g} sets vary across seeds`)
    for (const p of trainSetPay(g, 42, 3)) { assert.ok(near(String(p.answer), p.answer, p.tol), `${g} answer passes`); assert.ok(!near('0', p.answer, p.tol), `${g} answer is non-zero`) }
  }
})
