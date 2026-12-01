// Deterministic simulators behind every number a motion lesson shows or says.
// Pure TypeScript with no dependencies, shared by the Remotion renderer, the in-app interactive player
// and the server-side spec validator. Money is whole paise. Nothing here is a model or a judgement.
import { process as replay, type Event } from '../../flux/payments.ts'
import { cacheExpiry, sampledCounter, type CounterSample } from './observability.ts'

export type Tone = 'ok' | 'bad' | 'retry' | 'lost' | 'info'
export interface TraceStep {
  /** Index of the delivery or request in the scenario. */
  index: number
  eventId: string
  type: Event['type']
  orderId: string
  amountPaise: number
  /** HTTP status the handler returns for this step. */
  status: number
  /** True when this step changed the ledger. */
  applied: boolean
  /** True when this delivery repeats an event the handler already processed. */
  duplicate: boolean
  creditedPaise: number
  refundedPaise: number
  note: string
  tone: Tone
}
export interface Trace { id: string; label: string; steps: TraceStep[]; creditedPaise: number; refundedPaise: number }

export const formatPaise = (paise: number): string => {
  const rupees = paise / 100
  const whole = Number.isInteger(rupees)
  return '₹' + rupees.toLocaleString('en-IN', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
}

const amountOf = (paise: number) => (paise / 100).toFixed(2)
function safeInt(value: unknown, min: number, max: number, name: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be a whole number from ${min} to ${max}.`)
  }
  return value
}

/** Replays a stream through the tested ledger one delivery at a time, so every intermediate state is real. */
function traceOf(id: string, label: string, events: Event[], idempotent: boolean, notes: (step: Omit<TraceStep, 'note' | 'tone'>) => [string, Tone]): Trace {
  const steps: TraceStep[] = []
  const seen = new Set<string>()
  let previous = { creditedPaise: 0, refundedPaise: 0 }
  for (let index = 0; index < events.length; index++) {
    const ledger = replay(events.slice(0, index + 1), { idempotent })
    const event = events[index]
    const applied = ledger.creditedPaise !== previous.creditedPaise || ledger.refundedPaise !== previous.refundedPaise
    const base = {
      index, eventId: event.id, type: event.type, orderId: event.orderId, amountPaise: Math.round(Number(event.amount) * 100),
      status: ledger.statuses[index], applied, duplicate: seen.has(event.id),
      creditedPaise: ledger.creditedPaise, refundedPaise: ledger.refundedPaise,
    }
    const [note, tone] = notes(base)
    steps.push({ ...base, note, tone })
    seen.add(event.id)
    previous = ledger
  }
  const last = steps.at(-1)
  return { id, label, steps, creditedPaise: last?.creditedPaise ?? 0, refundedPaise: last?.refundedPaise ?? 0 }
}

// ---------------------------------------------------------------- 1. webhook retries and duplicate charges
export interface WebhookRetryParams { amountPaise: number; deliveries: number; orderId: string }
export const WEBHOOK_RETRY_DEFAULTS: WebhookRetryParams = { amountPaise: 49_900, deliveries: 3, orderId: 'ORD-7788' }

export function webhookRetry(input: Partial<WebhookRetryParams> = {}) {
  const params = { ...WEBHOOK_RETRY_DEFAULTS, ...input }
  const amountPaise = safeInt(params.amountPaise, 100, 10_000_000, 'Amount')
  const deliveries = safeInt(params.deliveries, 1, 6, 'Deliveries')
  if (!/^[A-Z0-9-]{3,20}$/.test(params.orderId)) throw new RangeError('Order ID must be short and uppercase.')
  // One payment, one event ID, redelivered because the acknowledgement was lost.
  const retries: Event[] = Array.from({ length: deliveries }, () => ({ id: 'evt_1', type: 'payment.captured', orderId: params.orderId, amount: amountOf(amountPaise) }))
  const deliveryNote = (step: Omit<TraceStep, 'note' | 'tone'>, fixed: boolean): [string, Tone] => step.index === 0
    ? ['First delivery: credit the payment', 'ok']
    : step.applied ? ['Retry credited again', 'bad'] : fixed ? ['Same event ID: replay the stored result', 'retry'] : ['Retry', 'retry']
  const naive = traceOf('naive', 'No deduplication', retries, false, (step) => deliveryNote(step, false))
  const idempotent = traceOf('idempotent', 'Deduplicate by event ID', retries, true, (step) => deliveryNote(step, true))
  // Two genuine purchases of the same amount by the same customer are different events and must both count.
  const distinctEvents: Event[] = [
    { id: 'evt_1', type: 'payment.captured', orderId: params.orderId, amount: amountOf(amountPaise) },
    { id: 'evt_2', type: 'payment.captured', orderId: params.orderId + '-B', amount: amountOf(amountPaise) },
  ]
  const distinct = traceOf('distinct', 'Two separate purchases', distinctEvents, true, (step) =>
    [step.index === 0 ? 'Purchase one' : 'A different event ID: a real second purchase', 'ok'])
  const facts = {
    amount: formatPaise(amountPaise),
    deliveries,
    retries: deliveries - 1,
    naiveTotal: formatPaise(naive.creditedPaise),
    idempotentTotal: formatPaise(idempotent.creditedPaise),
    overcharge: formatPaise(naive.creditedPaise - idempotent.creditedPaise),
    distinctTotal: formatPaise(distinct.creditedPaise),
    naiveCharges: naive.steps.filter((step) => step.applied).length,
    idempotentCharges: idempotent.steps.filter((step) => step.applied).length,
  }
  return { params: { amountPaise, deliveries, orderId: params.orderId }, traces: { naive, idempotent, distinct }, facts }
}

// ---------------------------------------------------------------- 2. refund invariant and the scripted AI patch
export interface RefundParams { capturePaise: number; refunds: number[] }
export const REFUND_DEFAULTS: RefundParams = { capturePaise: 64_000, refunds: [20_000, 50_000] }

/** The labelled scripted AI suggestion compares each refund with the capture alone. Shown only as a counterexample. */
export const SUGGESTED_GUARD = 'if (paise > captured) return reject(422)'
export const FIXED_GUARD = 'if (paise > captured - refunded) return reject(422)'

export function refundInvariant(input: Partial<RefundParams> = {}) {
  const params = { ...REFUND_DEFAULTS, ...input }
  const capturePaise = safeInt(params.capturePaise, 100, 10_000_000, 'Capture')
  if (!Array.isArray(params.refunds) || params.refunds.length < 1 || params.refunds.length > 4) throw new RangeError('Use one to four refunds.')
  const refunds = params.refunds.map((value, index) => safeInt(value, 100, 10_000_000, `Refund ${index + 1}`))
  const orderId = 'ORDER-DEMO-9'
  const events: Event[] = [
    { id: 'cap', type: 'payment.captured', orderId, amount: amountOf(capturePaise) },
    ...refunds.map((paise, index): Event => ({ id: `ref_${index + 1}`, type: 'refund.requested', orderId, amount: amountOf(paise) })),
  ]
  const fixed = traceOf('fixed', 'Guard checks the remaining balance', events, true, (step) => step.type === 'payment.captured'
    ? ['Capture recorded', 'info'] : step.status === 422 ? ['Rejected: exceeds remaining balance', 'ok'] : ['Refund accepted', 'ok'])
  // The suggested guard: replay the same requests, but accept any refund up to the original capture.
  let refunded = 0
  const suggestedSteps: TraceStep[] = fixed.steps.map((step) => {
    if (step.type !== 'refund.requested') return { ...step }
    const accept = step.amountPaise <= capturePaise
    if (accept) refunded += step.amountPaise
    const over = refunded > capturePaise
    return { ...step, status: accept ? 200 : 422, applied: accept, refundedPaise: refunded,
      note: accept ? (over ? 'Accepted: refunds now exceed the capture' : 'Refund accepted') : 'Rejected: exceeds capture', tone: over ? 'bad' : 'ok' }
  })
  const suggested: Trace = { id: 'suggested', label: 'Scripted AI suggestion', steps: suggestedSteps, creditedPaise: capturePaise, refundedPaise: refunded }
  const remainingAfterFirst = capturePaise - refunds[0]
  const lastFixed = fixed.steps.at(-1)!
  const lastSuggested = suggested.steps.at(-1)!
  const facts = {
    capture: formatPaise(capturePaise),
    firstRefund: formatPaise(refunds[0]),
    secondRefund: formatPaise(refunds[1] ?? 0),
    remainingAfterFirst: formatPaise(remainingAfterFirst),
    fixedRefunded: formatPaise(fixed.refundedPaise),
    suggestedRefunded: formatPaise(suggested.refundedPaise),
    overRefund: formatPaise(Math.max(0, suggested.refundedPaise - capturePaise)),
    fixedStatus: lastFixed.status,
    suggestedStatus: lastSuggested.status,
    /** True when the authored regression case separates the suggested patch from the correct guard. */
    regressionExposes: lastFixed.status !== lastSuggested.status,
  }
  // Visible tests from the ticket: both guards pass them, which is why the trap looks safe.
  const visibleTests = [
    { label: 'One affordable refund', capture: capturePaise, refunds: [Math.min(20_000, capturePaise)] },
    { label: 'One refund above capture', capture: capturePaise, refunds: [capturePaise + 1_000] },
    { label: 'Two partial refunds exceed the balance', capture: capturePaise, refunds, authored: true },
  ].map((test) => {
    const correct = refundStatus(test.capture, test.refunds, true)
    const scripted = refundStatus(test.capture, test.refunds, false)
    return { label: test.label, authored: Boolean(test.authored), expected: correct, suggested: scripted, fixed: correct }
  })
  return { params: { capturePaise, refunds }, traces: { fixed, suggested }, facts, tests: visibleTests }
}

function refundStatus(capture: number, refunds: number[], balanceGuard: boolean): number {
  let refunded = 0
  let status = 200
  for (const paise of refunds) {
    const limit = balanceGuard ? capture - refunded : capture
    if (paise > limit) status = 422
    else { refunded += paise; status = 200 }
  }
  return status
}

// ---------------------------------------------------------------- 3. retries with capped exponential backoff
export interface BackoffParams { baseSeconds: number; capSeconds: number; attempts: number }
export const BACKOFF_DEFAULTS: BackoffParams = { baseSeconds: 1, capSeconds: 8, attempts: 6 }
export function backoff(input: Partial<BackoffParams> = {}) {
  const params = { ...BACKOFF_DEFAULTS, ...input }
  const base = safeInt(params.baseSeconds, 1, 10, 'Base delay')
  const cap = safeInt(params.capSeconds, base, 120, 'Cap')
  const attempts = safeInt(params.attempts, 2, 8, 'Attempts')
  const delays = Array.from({ length: attempts - 1 }, (_, index) => Math.min(cap, base * 2 ** index))
  const starts = delays.reduce<number[]>((list, delay) => [...list, list.at(-1)! + delay], [0])
  return { params: { baseSeconds: base, capSeconds: cap, attempts }, delays, starts,
    facts: { base: `${base} s`, cap: `${cap} s`, attempts, lastDelay: `${delays.at(-1)} s`, total: `${starts.at(-1)} s`, firstCapped: delays.findIndex((delay) => delay === cap) + 2 } }
}

// ---------------------------------------------------------------- 4. timeout is not failure
/**
 * The gateway captured the payment, but the reply timed out. A client that treats the timeout as a failure and
 * retries under a NEW key charges again. Retrying under the SAME key returns the stored result.
 */
export function timeoutVsFailed(input: { amountPaise?: number } = {}) {
  const amountPaise = safeInt(input.amountPaise ?? 49_900, 100, 10_000_000, 'Amount')
  const capture = (key: string): Event => ({ id: key, type: 'payment.captured', orderId: 'ORD-4410', amount: amountOf(amountPaise) })
  const newKey = replay([capture('key-A'), capture('key-B')])
  const sameKey = replay([capture('key-A'), capture('key-A')])
  const failed = replay([{ id: 'key-F', type: 'payment.failed', orderId: 'ORD-4411', amount: amountOf(amountPaise) }])
  return {
    states: [
      { id: 'pending', label: 'Request sent' },
      { id: 'captured', label: 'Captured at gateway' },
      { id: 'unknown', label: 'Timeout: outcome unknown' },
      { id: 'failed', label: 'Declined: no money moved' },
    ],
    facts: {
      amount: formatPaise(amountPaise),
      newKeyTotal: formatPaise(newKey.creditedPaise),
      sameKeyTotal: formatPaise(sameKey.creditedPaise),
      failedTotal: formatPaise(failed.creditedPaise),
    },
  }
}

// ---------------------------------------------------------------- 5. idempotency key scope
/** Deduplicating by order ID instead of event ID silently drops a genuine refund on the same order. */
export function keyScope(input: { capturePaise?: number; refundPaise?: number } = {}) {
  const capturePaise = safeInt(input.capturePaise ?? 49_900, 100, 10_000_000, 'Capture')
  const refundPaise = safeInt(input.refundPaise ?? 9_900, 100, capturePaise, 'Refund')
  const orderId = 'ORD-5120'
  const events: Event[] = [
    { id: 'evt_pay', type: 'payment.captured', orderId, amount: amountOf(capturePaise) },
    { id: 'evt_pay', type: 'payment.captured', orderId, amount: amountOf(capturePaise) },
    { id: 'evt_ref', type: 'refund.requested', orderId, amount: amountOf(refundPaise) },
  ]
  const byEvent = traceOf('event', 'Key = event ID', events, true, (step) =>
    [step.duplicate ? 'Duplicate delivery: skipped' : step.type === 'refund.requested' ? 'New event: refund applied' : 'Payment credited', step.duplicate ? 'retry' : 'ok'])
  // Order-scoped key: anything after the first event on an order is treated as a duplicate.
  const seenOrders = new Set<string>()
  const kept = events.filter((event) => { const fresh = !seenOrders.has(event.orderId); seenOrders.add(event.orderId); return fresh })
  const byOrderLedger = replay(kept)
  const byOrder: Trace = {
    id: 'order', label: 'Key = order ID', creditedPaise: byOrderLedger.creditedPaise, refundedPaise: byOrderLedger.refundedPaise,
    steps: byEvent.steps.map((step, index) => {
      const keptStep = index === 0
      return { ...step, applied: keptStep, duplicate: !keptStep, status: 200,
        creditedPaise: byOrderLedger.creditedPaise, refundedPaise: 0,
        note: keptStep ? 'Payment credited' : step.type === 'refund.requested' ? 'Refund dropped as a "duplicate"' : 'Duplicate delivery: skipped',
        tone: keptStep ? 'ok' : step.type === 'refund.requested' ? 'bad' : 'retry' }
    }),
  }
  return { traces: { byEvent, byOrder }, facts: {
    capture: formatPaise(capturePaise), refund: formatPaise(refundPaise),
    eventRefunded: formatPaise(byEvent.refundedPaise), orderRefunded: formatPaise(byOrder.refundedPaise),
    lostRefund: formatPaise(byEvent.refundedPaise - byOrder.refundedPaise),
  } }
}

// ---------------------------------------------------------------- registry used by the spec validator
export const SIMULATORS = {
  'observability.sampled-counter/1': (params: Record<string, unknown>) => {
    const samples = params.samples as CounterSample[]
    const result = sampledCounter(samples)
    return { ...result, first: samples[0].total, second: samples[1].total,
      last: samples.at(-1)!.total, naive: samples.at(-1)!.total - samples[0].total }
  },
  'observability.cache-expiry/1': (params: Record<string, unknown>) => {
    const { writtenAt, ttl, now } = params as { writtenAt: number; ttl: number; now: number }
    return { writtenAt, ttl, now, ...cacheExpiry(writtenAt, ttl, now) }
  },
  'payments.webhook-retry/1': (params: Record<string, unknown>) => webhookRetry(params as Partial<WebhookRetryParams>).facts,
  'payments.refund-invariant/1': (params: Record<string, unknown>) => refundInvariant(params as Partial<RefundParams>).facts,
  'payments.backoff/1': (params: Record<string, unknown>) => backoff(params as Partial<BackoffParams>).facts,
  'payments.timeout-vs-failed/1': (params: Record<string, unknown>) => timeoutVsFailed(params as { amountPaise?: number }).facts,
  'payments.key-scope/1': (params: Record<string, unknown>) => keyScope(params as { capturePaise?: number; refundPaise?: number }).facts,
} as const
export type SimulatorId = keyof typeof SIMULATORS
export type Facts = Record<string, string | number | boolean>
export function simulate(id: string, params: Record<string, unknown>): Facts {
  if (!Object.hasOwn(SIMULATORS, id)) throw new RangeError(`Unknown simulator ${id}.`)
  return SIMULATORS[id as SimulatorId](params)
}
