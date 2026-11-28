// The payments simulator. Run: npm run test:flux
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SCENE, SPOKEN, backoffDelay, backoffSchedule, isAwkward, naivePaise, process, toPaise, type Event } from './payments.ts'

const ev = (id: string, type: Event['type'], orderId: string, amount = '0'): Event => ({ id, type, orderId, amount })

test('money is whole paise, and the naive product drifts', () => {
  assert.equal(toPaise('499.90'), 49990)
  assert.equal(toPaise('4.35'), 435)
  assert.equal(toPaise(499), 49900)
  assert.notEqual(naivePaise('4.35'), 435) // 435.00000000000006 — why the settlement export rejects it
  assert.ok(isAwkward('4.35'))
  assert.ok(!isAwkward('499.00'))
})

test('charged twice: a retried delivery credits once only when the server is idempotent', () => {
  const retry = [ev('evt_1', 'payment.captured', 'ORD-1', '499.00'), ev('evt_1', 'payment.captured', 'ORD-1', '499.00')]
  const safe = process(retry)
  assert.equal(safe.credits, 1)
  assert.equal(safe.creditedPaise, 49900)
  assert.deepEqual(safe.statuses, [200, 200]) // the duplicate is acknowledged, not re-charged
  const doubled = process(retry, { idempotent: false })
  assert.equal(doubled.creditedPaise, 99800) // two ₹499 charges — the bug
})

test('webhooks lie about event types: only a captured payment is money', () => {
  const stream = [
    ev('e1', 'order.created', 'ORD-1'), ev('e2', 'payment.failed', 'ORD-1', '499.00'),
    ev('e3', 'payment.captured', 'ORD-1', '499.00'), ev('e5', 'order.created', 'ORD-2'),
  ]
  const l = process(stream)
  assert.equal(l.credits, 1)
  assert.equal(l.creditedPaise, 49900)
  assert.deepEqual(l.statuses, [200, 200, 200, 200]) // everything is acknowledged; only one is credited
})

test('refunds have a balance: over-refunds are refused with 422, partials draw it down', () => {
  const run = [
    ev('r1', 'payment.captured', 'ORD-9', '299.00'),
    ev('r2', 'refund.requested', 'ORD-9', '2990.00'), // 10× the capture → refused
    ev('r3', 'refund.requested', 'ORD-9', '200.00'), // within balance → ok
    ev('r4', 'refund.requested', 'ORD-9', '500.00'), // balance is now ₹99 → refused
  ]
  const l = process(run)
  assert.deepEqual(l.statuses, [200, 422, 200, 422])
  assert.equal(l.refused, 2)
  assert.equal(l.refundedPaise, 20000) // only the ₹200 partial went through
})

test('retry backoff doubles and caps', () => {
  assert.deepEqual(backoffSchedule(4), [1, 2, 4, 8])
  assert.equal(backoffDelay(1), 1)
  assert.equal(backoffDelay(6), 30) // 32 capped to 30
  assert.equal(backoffDelay(3, 2, 100), 8) // base 2: 2,4,8
})

test('SPOKEN numbers are exactly what the simulator computes (the course narration cites these)', () => {
  assert.equal(SPOKEN.paymentPaise, toPaise(SCENE.payment))
  assert.equal(SPOKEN.doubleChargePaise, 2 * SPOKEN.paymentPaise) // 99800
  assert.equal(SPOKEN.safeCredits, 1)
  assert.deepEqual(SPOKEN.backoff, [1, 2, 4, 8])
  assert.equal(SPOKEN.herd, 50_000)
  assert.equal(SPOKEN.deliveries, 5)
  assert.equal(SPOKEN.moneyEvents, 1)
  assert.equal(SPOKEN.ledgerPaise, 49900)
  assert.equal(SPOKEN.awkwardPaise, 435)
  assert.notEqual(SPOKEN.awkwardNaive, 435)
  assert.equal(SPOKEN.capturePaise, 29900)
  assert.equal(SPOKEN.overRefundPaise, 299000)
  assert.equal(SPOKEN.refused, 2)
  assert.equal(SPOKEN.balanceAfterPartial, 9900)
})
