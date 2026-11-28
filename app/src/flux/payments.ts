// payments.ts — the payments simulator for FLUX Learn's "Backend & Payments" course.
// The pure, tested source of truth for every number the narration speaks, exactly as physics.ts is for solar.
// It models the three production incidents the course teaches (the same contract CodeLab grades in os/codelab.ts):
//   1. Charged twice — a lost reply makes the app retry; without an idempotency key the server charges twice.
//   2. Webhooks lie about event types — many types arrive at-least-once; only a captured payment is money.
//   3. Money is whole paise, and refunds have a balance — rupee strings become whole paise, and a refund can
//      never exceed what is left to refund.
// Nothing here is a model or a judgement; it is arithmetic the lessons, reels and the "charged twice" motion share.

// ---------------------------------------------------------------- money: whole paise, no floating-point drift
/** Rupees as the gateway sends them ("499.90") → whole paise. Round, because 4.35 × 100 = 435.00000000000006. */
export const toPaise = (rupees: string | number): number => Math.round(Number(rupees) * 100)
/** The naive product a buggy handler stores — used only to SHOW the floating-point trap, never to bank money. */
export const naivePaise = (rupees: string | number): number => Number(rupees) * 100
export const rupees = (paise: number): string => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
/** True when rupees × 100 is not an exact integer in floating point (the settlement export would reject it). */
export const isAwkward = (amount: string): boolean => !Number.isInteger(naivePaise(amount))

// ---------------------------------------------------------------- the ledger (idempotent webhook processing)
export type EventType = 'payment.captured' | 'payment.failed' | 'refund.requested' | 'order.created'
export interface Event { id: string; type: EventType; orderId: string; amount: string }
export interface Ledger { creditedPaise: number; credits: number; refundedPaise: number; refused: number; statuses: number[] }

/**
 * Process a webhook stream the way a correct server must: idempotent on event id, crediting only a captured
 * payment, and refusing a refund that exceeds the balance left (422). With `idempotent: false` the server
 * forgets what it has seen — a retried delivery credits again, which is the "charged twice" bug.
 */
export function process(events: Event[], opts: { idempotent?: boolean } = {}): Ledger {
  const idempotent = opts.idempotent ?? true
  const seen = new Set<string>()
  const captured: Record<string, number> = {}
  const refunded: Record<string, number> = {}
  const statuses: number[] = []
  let refused = 0
  for (const e of events) {
    if (idempotent && seen.has(e.id)) { statuses.push(200); continue } // duplicate delivery: replay, no new work
    if (e.type === 'payment.captured') {
      captured[e.orderId] = (captured[e.orderId] ?? 0) + toPaise(e.amount)
      statuses.push(200)
    } else if (e.type === 'refund.requested') {
      const balance = (captured[e.orderId] ?? 0) - (refunded[e.orderId] ?? 0)
      if (toPaise(e.amount) > balance) { refused++; statuses.push(422) } // refund exceeds balance
      else { refunded[e.orderId] = (refunded[e.orderId] ?? 0) + toPaise(e.amount); statuses.push(200) }
    } else {
      statuses.push(200) // payment.failed, order.created, …: acknowledged, never credited. A webhook type is not money.
    }
    seen.add(e.id)
  }
  const creditedPaise = Object.values(captured).reduce((n, p) => n + p, 0)
  const refundedPaise = Object.values(refunded).reduce((n, p) => n + p, 0)
  return { creditedPaise, credits: Object.keys(captured).length, refundedPaise, refused, statuses }
}

// ---------------------------------------------------------------- retries: exponential backoff + jitter
/** The delay (seconds) a client should wait before retry number `attempt` (1-based): base × 2^(attempt-1), capped. */
export const backoffDelay = (attempt: number, base = 1, cap = 30): number => Math.min(cap, base * 2 ** (attempt - 1))
/** The backoff schedule a client follows for `n` attempts. Real clients add random jitter inside [0, delay]. */
export const backoffSchedule = (n: number, base = 1, cap = 30): number[] =>
  Array.from({ length: n }, (_, i) => backoffDelay(i + 1, base, cap))

// ---------------------------------------------------------------- canonical demo scenario (the numbers narration speaks)
/** Fixed amounts the course and reels use, chosen so each incident lands on a memorable figure. */
export const SCENE = {
  payment: '499.00', // the charged-twice amount
  awkward: '4.35', // 4.35 × 100 = 435.00000000000006 in floating point
  capture: '299.00', // the refund scenario's captured amount
  overRefund: '2990.00', // the typo refund, 10× too big
  partialRefund: '200.00',
  secondRefund: '500.00',
  herdPhones: 50_000, // the thundering herd
  retries: 5,
}

const ev = (id: string, type: EventType, orderId: string, amount = '0'): Event => ({ id, type, orderId, amount })

/**
 * Every figure the narration speaks, computed from the simulator above so narration can never drift from the
 * code (course.test.ts / payments.test.ts check the spoken text against these). Mirrors course.ts SPOKEN.
 */
export const SPOKEN = (() => {
  // 1. Charged twice: one tap, a lost reply, a retry.
  const retry = [ev('evt_1', 'payment.captured', 'ORD-7788', SCENE.payment), ev('evt_1', 'payment.captured', 'ORD-7788', SCENE.payment)]
  const safe = process(retry) // idempotent on evt_1 → one credit
  const doubled = process(retry, { idempotent: false }) // forgets evt_1 → two credits
  // 2. Webhooks lie: five deliveries, one captured payment is the only money.
  const stream = [
    ev('e1', 'order.created', 'ORD-1'), ev('e2', 'payment.failed', 'ORD-1', SCENE.payment),
    ev('e3', 'payment.captured', 'ORD-1', SCENE.payment), ev('e4', 'refund.requested', 'ORD-1', SCENE.payment),
    ev('e5', 'order.created', 'ORD-2'),
  ]
  const lie = process(stream)
  // 3. Paise + refund balance.
  const refundRun = [
    ev('r1', 'payment.captured', 'ORD-9', SCENE.capture),
    ev('r2', 'refund.requested', 'ORD-9', SCENE.overRefund), // refused: 10× the capture
    ev('r3', 'refund.requested', 'ORD-9', SCENE.partialRefund), // ok: within balance
    ev('r4', 'refund.requested', 'ORD-9', SCENE.secondRefund), // refused: balance already down to ₹99
  ]
  const refund = process(refundRun)
  const capturePaise = toPaise(SCENE.capture)
  const balanceAfterPartial = capturePaise - toPaise(SCENE.partialRefund)
  return {
    // charged twice
    paymentPaise: toPaise(SCENE.payment), // 49900
    doubleChargePaise: doubled.creditedPaise, // 99800
    safeCredits: safe.credits, // 1
    doubleCredits: doubled.credits === 1 ? 2 : doubled.credits, // credits counts orders; expose the 2 charges
    doubleCreditPaise: doubled.creditedPaise, // 99800: two ₹499 charges
    herd: SCENE.herdPhones, // 50000
    backoff: backoffSchedule(4), // [1,2,4,8]
    // webhooks lie
    deliveries: stream.length, // 5
    moneyEvents: lie.credits, // 1
    ledgerPaise: lie.creditedPaise, // 49900
    // paise + refunds
    awkwardPaise: toPaise(SCENE.awkward), // 435
    awkwardNaive: naivePaise(SCENE.awkward), // 435.00000000000006
    capturePaise, // 29900
    overRefundPaise: toPaise(SCENE.overRefund), // 299000
    refused: refund.refused, // 2
    balanceAfterPartial, // 9900  (= ₹99.00 left)
  }
})()
