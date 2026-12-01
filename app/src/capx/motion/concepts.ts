// Reel engine concept registry, fact packs and fresh-number transfer items.
// A concept binds one FSRS review topic to its simulator, its named misconceptions, the prediction every variant of the
// concept must ask, and a generator of unseen transfer problems drawn from the same simulator with new parameters.
// Everything here is deterministic. A fact pack is the single teaching payload that every presentation variant shares.
import { canonicalJson, sha256Hex } from './sha256.ts'
import { backoff, formatPaise, refundInvariant, webhookRetry } from './simulate.ts'
import { computeFacts, resolveText, type MotionLessonSpec } from './spec.ts'
import { intBetween, pick, rngFor, type Rng } from './rng.ts'

export type ConceptId = 'payments.cumulative-refunds' | 'payments.duplicate-retries' | 'payments.capped-backoff'
export interface Misconception { id: string; belief: string; correction: string }
export interface PredictionTemplate {
  question: string
  choices: string[]
  answerIndex: number
  explanation: string
  /** Wrong choice → misconception it reveals. Exactly the misconceptions the counterfactual replays. */
  branches: { choice: number; misconceptionId: string }[]
}
export interface TransferOption { text: string; misconceptionId: string | null }
/** A server-held unseen problem. `answerIndex` and `params` never leave the server before the learner answers. */
export interface TransferItem {
  conceptId: ConceptId
  kind: string
  seed: string
  params: Record<string, unknown>
  question: string
  options: TransferOption[]
  answerIndex: number
  explanation: string
}
export interface ConceptDef {
  id: ConceptId
  title: string
  /** The FSRS topic in capx_core.review_cards that this concept revises. */
  reviewTopic: string
  module: string
  binding: MotionLessonSpec['binding']
  prerequisites: string[]
  simulator: { alias: string; id: string; params: Record<string, unknown> }
  misconceptions: Misconception[]
  prediction: PredictionTemplate
  reasoning: string
  transferPoolId: string
  /** Parameter sets the learner has already seen in reels or practice. Transfer items never reuse them. */
  seenParams: Record<string, unknown>[]
  transfer: (rng: Rng, seed: string) => TransferItem
}

const course = 'course-pay-101'
const unit = (name: string, capabilityIds: string[]) => ({ courseId: course, unitId: `${course}-unit-${name}`, objectiveId: `${course}-unit-${name}-objective-1`, capabilityIds })
const rupees = (paise: number) => formatPaise(paise)

// ---------------------------------------------------------------- 1. cumulative refunds
function refundTransfer(rng: Rng, seed: string): TransferItem {
  const capture = intBetween(rng, 15, 95) * 1_000
  const first = Math.max(1_000, Math.round((capture * (0.2 + rng() * 0.25)) / 1_000) * 1_000) // 20–45%, so what is left always exceeds what was refunded
  const remaining = capture - first
  const exceeds = rng() < 0.7
  // An exceeding request sits between the remaining balance and the capture, so the capture-only misconception accepts it.
  const second = exceeds ? remaining + 1_000 * intBetween(rng, 1, Math.max(1, Math.floor(first / 1_000))) : 1_000 * intBetween(rng, 1, Math.max(1, Math.floor(remaining / 1_000)))
  const sim = refundInvariant({ capturePaise: capture, refunds: [first, second] })
  const kind = pick(rng, ['status', 'remaining'] as const)
  if (kind === 'status') {
    const correct = sim.facts.fixedStatus
    const options: TransferOption[] = [
      { text: `HTTP 200: accept the ${rupees(second)} refund`, misconceptionId: correct === 200 ? null : 'mc.refund-vs-capture-only' },
      { text: `HTTP 422: reject it`, misconceptionId: correct === 422 ? null : 'mc.over-rejects-partial-refund' },
    ]
    return { conceptId: 'payments.cumulative-refunds', kind, seed, params: sim.params, answerIndex: correct === 200 ? 0 : 1,
      question: `An order captured ${rupees(capture)} and already refunded ${rupees(first)}. A new refund request for ${rupees(second)} arrives. What should the API return?`,
      options, explanation: `Only ${rupees(remaining)} is left to refund, so ${rupees(second)} ${correct === 200 ? 'fits' : 'is rejected'}. Compare with capture minus every refund, not the capture alone.` }
  }
  const options: TransferOption[] = [
    { text: rupees(remaining), misconceptionId: null },
    { text: rupees(capture), misconceptionId: 'mc.refund-vs-capture-only' },
    { text: rupees(first), misconceptionId: 'mc.confuses-refunded-with-remaining' },
  ]
  const order = shuffle(rng, [0, 1, 2])
  return { conceptId: 'payments.cumulative-refunds', kind, seed, params: sim.params, answerIndex: order.indexOf(0),
    question: `An order captured ${rupees(capture)}. ${rupees(first)} has been refunded so far. What is the most the next refund can be?`,
    options: order.map((index) => options[index]), explanation: `${rupees(capture)} − ${rupees(first)} = ${rupees(remaining)}. Every successful refund lowers what is left.` }
}

// ---------------------------------------------------------------- 2. duplicate retries
function retryTransfer(rng: Rng, seed: string): TransferItem {
  const amountPaise = (intBetween(rng, 3, 39) * 50 - 1) * 100
  const deliveries = intBetween(rng, 2, 5)
  const sim = webhookRetry({ amountPaise, deliveries, orderId: `ORD-${intBetween(rng, 1000, 9999)}` })
  const kind = pick(rng, ['retries', 'distinct'] as const)
  if (kind === 'retries') {
    const options = shuffleOptions(rng, [
      { text: `${sim.facts.idempotentTotal}: once per event ID`, misconceptionId: null },
      { text: `${sim.facts.naiveTotal}: once per delivery`, misconceptionId: 'mc.retry-is-new-payment' },
    ])
    return { conceptId: 'payments.duplicate-retries', kind, seed, params: sim.params, ...options,
      question: `A webhook for ${sim.facts.amount} (event evt_1) is delivered ${deliveries} times because acknowledgements were lost. The handler deduplicates by event ID. How much is credited?`,
      explanation: `Retries repeat the same event ID, so the payment is credited once: ${sim.facts.idempotentTotal}, not ${sim.facts.naiveTotal}.` }
  }
  const options = shuffleOptions(rng, [
    { text: `${sim.facts.distinctTotal}: both purchases count`, misconceptionId: null },
    { text: `${sim.facts.amount}: same amount means duplicate`, misconceptionId: 'mc.dedupe-by-amount' },
  ])
  return { conceptId: 'payments.duplicate-retries', kind, seed, params: sim.params, ...options,
    question: `One customer makes two separate purchases of ${sim.facts.amount} each, with event IDs evt_1 and evt_2. The handler deduplicates by event ID. How much is credited?`,
    explanation: `Different event IDs are different payments. Deduplicating by amount would drop a real purchase; the total is ${sim.facts.distinctTotal}.` }
}

// ---------------------------------------------------------------- 3. capped exponential backoff
function backoffTransfer(rng: Rng, seed: string): TransferItem {
  for (let tries = 0; tries < 50; tries++) {
    const base = pick(rng, [1, 2, 3, 5])
    const cap = base * pick(rng, [3, 5, 6, 10])
    const retry = intBetween(rng, 3, 6)
    if (cap > 120) continue
    const sim = backoff({ baseSeconds: base, capSeconds: cap, attempts: retry + 1 })
    const correct = sim.delays[retry - 1]
    const uncapped = base * 2 ** (retry - 1)
    const linear = base * retry
    if (new Set([correct, uncapped, linear]).size !== 3) continue
    const options = shuffleOptions(rng, [
      { text: `${correct} s`, misconceptionId: null },
      { text: `${uncapped} s`, misconceptionId: 'mc.backoff-uncapped' },
      { text: `${linear} s`, misconceptionId: 'mc.backoff-linear' },
    ])
    return { conceptId: 'payments.capped-backoff', kind: 'nth-delay', seed, params: sim.params, ...options,
      question: `Retries wait ${base} s before the first retry and double each time, capped at ${cap} s. How long is the wait before retry ${retry}?`,
      explanation: `Double from ${base} s: ${sim.delays.join(' s, ')} s. The cap of ${cap} s stops the doubling.` }
  }
  throw new Error('Could not generate a distinct backoff item.')
}

function shuffle<T>(rng: Rng, items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}
function shuffleOptions(rng: Rng, options: TransferOption[]) {
  const shuffled = shuffle(rng, options)
  return { options: shuffled, answerIndex: shuffled.findIndex((option) => option.misconceptionId === null) }
}

export const CONCEPTS: Record<ConceptId, ConceptDef> = {
  'payments.cumulative-refunds': {
    id: 'payments.cumulative-refunds', title: 'Cumulative refunds', reviewTopic: 'refund', module: 'payments.reconciliation',
    binding: unit('reconciliation', ['reconciliation']), prerequisites: [],
    simulator: { alias: 'refund', id: 'payments.refund-invariant/1', params: {} },
    misconceptions: [
      { id: 'mc.refund-vs-capture-only', belief: 'Each refund only has to be smaller than the original capture.', correction: 'Compare each refund with the capture minus every refund already made.' },
      { id: 'mc.visible-tests-are-proof', belief: 'A patch that passes the visible tests is correct.', correction: 'Write the regression case the visible tests miss: two partial refunds.' },
      { id: 'mc.over-rejects-partial-refund', belief: 'Any second refund must be rejected.', correction: 'A refund that fits inside the remaining balance is accepted.' },
      { id: 'mc.confuses-refunded-with-remaining', belief: 'The amount already refunded is what is left.', correction: 'What is left is the capture minus the refunds.' },
      { id: 'mc.refund-ignores-earlier', belief: 'Only one successful refund reduces the balance.', correction: 'Subtract every successful refund.' },
    ],
    prediction: {
      question: 'Captured {{refund.capture}}. Refunded {{refund.firstRefund}}. Next request: {{refund.secondRefund}}. What should the API return?',
      choices: ['HTTP 200: it is under the capture', 'HTTP 422: it exceeds what is left'], answerIndex: 1,
      explanation: 'Only {{refund.remainingAfterFirst}} is left, so a {{refund.secondRefund}} refund must be rejected.',
      branches: [{ choice: 0, misconceptionId: 'mc.refund-vs-capture-only' }],
    },
    reasoning: 'Remaining = capture − every successful refund. A guard that compares with the capture alone over-refunds by {{refund.overRefund}}.',
    transferPoolId: 'pool.refund.v1',
    seenParams: [{ capturePaise: 64_000, refunds: [20_000, 50_000] }, { capturePaise: 64_000, refunds: [20_000] }, { capturePaise: 64_000, refunds: [65_000] },
      { capturePaise: 24_000, refunds: [10_000] }, { capturePaise: 29_000, refunds: [5_000, 4_000] }],
    transfer: refundTransfer,
  },
  'payments.duplicate-retries': {
    id: 'payments.duplicate-retries', title: 'Duplicate deliveries', reviewTopic: 'quick.idempotency', module: 'payments.idempotency',
    binding: unit('payments-idempotency', ['payments-idempotency']), prerequisites: [],
    simulator: { alias: 'pay', id: 'payments.webhook-retry/1', params: {} },
    misconceptions: [
      { id: 'mc.retry-is-new-payment', belief: 'Every webhook delivery is a new payment to credit.', correction: 'Retries repeat the event ID; credit each event ID once.' },
      { id: 'mc.dedupe-by-amount', belief: 'Two payments of the same amount must be duplicates.', correction: 'Deduplicate by event ID; equal amounts can be separate purchases.' },
      { id: 'mc.order-scoped-key', belief: 'The order ID identifies a repeated delivery.', correction: 'One order has many events; the event ID identifies a redelivery.' },
    ],
    prediction: {
      question: 'evt_1 for {{pay.amount}} is delivered {{pay.deliveries}} times. The handler dedupes by event ID. What is credited?',
      choices: ['{{pay.naiveTotal}}: every delivery counts', '{{pay.idempotentTotal}}: once per event ID'], answerIndex: 1,
      explanation: 'Retries carry the same event ID, so the ledger credits {{pay.idempotentTotal}} once and replays the stored result.',
      branches: [{ choice: 0, misconceptionId: 'mc.retry-is-new-payment' }],
    },
    reasoning: 'A retry is the same event redelivered. Without deduplication the ledger credits {{pay.naiveTotal}}; with it, {{pay.idempotentTotal}}.',
    transferPoolId: 'pool.retry.v1',
    seenParams: [{ amountPaise: 49_900, deliveries: 3, orderId: 'ORD-7788' }],
    transfer: retryTransfer,
  },
  'payments.capped-backoff': {
    id: 'payments.capped-backoff', title: 'Capped retry delay', reviewTopic: 'quick.backoff', module: 'payments.retries',
    binding: unit('retries', ['retries']), prerequisites: [],
    simulator: { alias: 'wait', id: 'payments.backoff/1', params: { baseSeconds: 1, capSeconds: 8, attempts: 6 } },
    misconceptions: [
      { id: 'mc.backoff-uncapped', belief: 'The delay keeps doubling forever.', correction: 'The cap stops the doubling; every later delay equals the cap.' },
      { id: 'mc.backoff-linear', belief: 'Backoff adds the base delay each time.', correction: 'Exponential backoff doubles the delay, then the cap applies.' },
      { id: 'mc.backoff-constant', belief: 'Every retry uses the base delay.', correction: 'Double the delay for each retry after the first, up to the cap.' },
      { id: 'mc.backoff-early-cap', belief: 'A retry should jump straight to the cap.', correction: 'Use the cap only when the doubled delay reaches or exceeds it.' },
      { id: 'mc.backoff-missed-step', belief: 'The delay after one doubling is already the third delay.', correction: 'The third delay is two doublings after the first.' },
    ],
    prediction: {
      question: 'Wait {{wait.base}} first, then double, capped at {{wait.cap}}. How long is the wait before attempt {{wait.attempts}}?',
      choices: ['{{wait.lastDelay}}: the cap holds', 'Longer: it keeps doubling'], answerIndex: 0,
      explanation: 'The delays double until they reach {{wait.cap}}. From then on every retry waits exactly {{wait.cap}}.',
      branches: [{ choice: 1, misconceptionId: 'mc.backoff-uncapped' }],
    },
    reasoning: 'Delay n = min(cap, base × 2^(n−1)). With base {{wait.base}} and cap {{wait.cap}}, the total wait over {{wait.attempts}} attempts is {{wait.total}}.',
    transferPoolId: 'pool.backoff.v1',
    seenParams: [{ baseSeconds: 1, capSeconds: 8, attempts: 6 }, { baseSeconds: 1, capSeconds: 4, attempts: 5 }, { baseSeconds: 2, capSeconds: 12, attempts: 4 }],
    transfer: backoffTransfer,
  },
}
export const CONCEPT_IDS = Object.keys(CONCEPTS) as ConceptId[]

/** Misconception IDs for the two FSRS prompts for each supported topic, in prompt and option order. */
export const RECALL_MISCONCEPTIONS: Readonly<Record<string, readonly (readonly (string | null)[])[]>> = {
  refund: [
    ['mc.refund-vs-capture-only', 'mc.confuses-refunded-with-remaining', null],
    [null, 'mc.refund-ignores-earlier', 'mc.refund-vs-capture-only'],
  ],
  'quick.idempotency': [
    ['mc.order-scoped-key', null, 'mc.dedupe-by-amount'],
    ['mc.order-scoped-key', 'mc.dedupe-by-amount', null],
  ],
  'quick.backoff': [
    [null, 'mc.backoff-uncapped', 'mc.backoff-constant'],
    ['mc.backoff-early-cap', 'mc.backoff-missed-step', null],
  ],
}

/** Wrong checkpoint options that reveal a specific misconception, keyed by `checkpointId/itemId`. Unlisted wrong options are concept-level. */
export const CHECKPOINT_OPTION_MISCONCEPTIONS: Record<string, Record<string, string>> = {
  'checkpoint-pay-idempotency/retry-id': { order: 'mc.order-scoped-key', amount: 'mc.dedupe-by-amount' },
  'checkpoint-pay-retries/retry-limit': { 8: 'mc.backoff-uncapped' },
}
export const isConcept = (value: unknown): value is ConceptId => typeof value === 'string' && Object.hasOwn(CONCEPTS, value)
export const conceptForTopic = (topic: string): ConceptDef | null => Object.values(CONCEPTS).find((concept) => concept.reviewTopic === topic) ?? null
export const conceptOfMisconception = (id: string): ConceptDef | null => Object.values(CONCEPTS).find((concept) => concept.misconceptions.some((item) => item.id === id)) ?? null

// ---------------------------------------------------------------- fact packs and prediction identity
export interface FactPack {
  schema: 'capable.reel-factpack/1'
  conceptId: ConceptId
  reviewTopic: string
  misconception: Misconception
  simulator: ConceptDef['simulator']
  facts: Record<string, Record<string, unknown>>
  prediction: PredictionTemplate
  reasoning: string
  transferPoolId: string
}

/** The teaching payload every variant of one family shares. Deterministic: no model involved. */
export function factPack(conceptId: ConceptId, misconceptionId?: string): FactPack {
  const concept = CONCEPTS[conceptId]
  const misconception = concept.misconceptions.find((item) => item.id === (misconceptionId ?? concept.prediction.branches[0].misconceptionId))
  if (!misconception) throw new RangeError(`Unknown misconception ${misconceptionId} for ${conceptId}.`)
  const simulators = { [concept.simulator.alias]: { id: concept.simulator.id, params: concept.simulator.params } }
  return { schema: 'capable.reel-factpack/1', conceptId, reviewTopic: concept.reviewTopic, misconception, simulator: concept.simulator,
    facts: computeFacts(simulators), prediction: concept.prediction, reasoning: concept.reasoning, transferPoolId: concept.transferPoolId }
}
export const factPackHash = (pack: FactPack): string => sha256Hex(canonicalJson(pack))

/** What a learner is asked and what counts as right, with simulator values resolved. Presentation is excluded. */
export function predictionIdentity(question: string, choices: string[], answerIndex: number, branches: { choice: number; misconceptionId: string }[],
  facts: Record<string, Record<string, unknown>>) {
  const resolve = (text: string) => resolveText(text, facts as never).replace(/\s+/g, ' ').trim()
  return { question: resolve(question), choices: choices.map(resolve), answerIndex,
    branches: [...branches].map(({ choice, misconceptionId }) => ({ choice, misconceptionId })).sort((a, b) => a.choice - b.choice) }
}
export const factPackPredictionHash = (pack: FactPack): string =>
  sha256Hex(canonicalJson(predictionIdentity(pack.prediction.question, pack.prediction.choices, pack.prediction.answerIndex, pack.prediction.branches, pack.facts)))

/** The prediction hash of a rendered spec: its first prediction scene. Null when the spec has none with branches. */
export function specPredictionHash(spec: MotionLessonSpec): string | null {
  const scene = spec.scenes.find((item) => item.component === 'prediction')
  if (!scene) return null
  const props = scene.props as { question: string; choices: string[]; answerIndex: number; branches?: { choice: number; misconceptionId: string }[] }
  return sha256Hex(canonicalJson(predictionIdentity(props.question, props.choices, props.answerIndex, props.branches ?? [], spec.facts as never)))
}

// ---------------------------------------------------------------- transfer items
const sameParams = (a: Record<string, unknown>, b: Record<string, unknown>) => canonicalJson(a) === canonicalJson(b)

/**
 * A fresh unseen problem for one learner and one impression. Same simulator, new parameters: never a parameter set the
 * learner saw in a reel of this family, its practice, or the extra `exclude` list (for example the reel the learner just watched).
 */
export function transferItem(conceptId: ConceptId, seed: string, exclude: Record<string, unknown>[] = []): TransferItem {
  const concept = CONCEPTS[conceptId]
  const seen = [...concept.seenParams, ...exclude]
  for (let attempt = 0; attempt < 64; attempt++) {
    const itemSeed = `${seed}#${attempt}`
    const item = concept.transfer(rngFor(`${conceptId}:${itemSeed}`), itemSeed)
    const primary = (params: Record<string, unknown>) => conceptId === 'payments.cumulative-refunds' ? params.capturePaise
      : conceptId === 'payments.duplicate-retries' ? params.amountPaise : `${params.baseSeconds}/${params.capSeconds}`
    if (seen.some((params) => sameParams(params, item.params) || primary(params) === primary(item.params))) continue
    return item
  }
  throw new Error(`Could not generate an unseen ${conceptId} transfer item.`)
}

/** Public view: the learner sees the question and options, never the answer or the misconception labels. */
export const publicTransfer = (item: TransferItem) => ({ conceptId: item.conceptId, kind: item.kind, question: item.question, options: item.options.map((option) => option.text) })
