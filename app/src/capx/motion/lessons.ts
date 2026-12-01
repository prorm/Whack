// Authored baseline lessons. Each builder takes simulator inputs and returns a complete MotionLessonSpec, so the
// interactive player can rebuild the same lesson when a learner changes the inputs. All figures are placeholders
// filled from the simulators. These specs are human-authored (origin: authored); a model draft uses the same schema.
import { computeFacts, FPS, MOTION_SCHEMA, type MotionLessonSpec, type SceneSpec } from './spec.ts'
import { FIXED_GUARD, SUGGESTED_GUARD, type RefundParams, type WebhookRetryParams } from './simulate.ts'

const course = 'course-pay-101'
const unit = (name: string) => ({ courseId: course, unitId: `${course}-unit-${name}`, objectiveId: `${course}-unit-${name}-objective-1` })
const s = (seconds: number) => Math.round(seconds * FPS)
const cap = (from: number, to: number, text: string) => ({ from: s(from), to: s(to), text })

function lesson(base: Omit<MotionLessonSpec, 'schema' | 'fps' | 'facts' | 'locale' | 'narration' | 'version'> & { version?: number }): MotionLessonSpec {
  return { schema: MOTION_SCHEMA, version: base.version ?? 1, locale: 'en-IN', fps: FPS, narration: { mode: 'silent-captions', voice: null },
    ...base, facts: computeFacts(base.simulators) }
}

const authored = (sources: string[]): MotionLessonSpec['provenance'] => ({ origin: 'authored', model: null, promptVersion: null, sources, reviewer: null, reviewStatus: 'draft' })

// ---------------------------------------------------------------- explainer 1: duplicate ₹499 under webhook retries
export function duplicateChargeExplainer(params: Partial<WebhookRetryParams> = {}): MotionLessonSpec {
  const scenes: SceneSpec[] = [
    { id: 'hook', component: 'title-card', durationInFrames: s(5), description: 'Title card: one tap, charged twice.',
      props: { kicker: 'Payments · Idempotency', title: 'Charged twice for one tap', subtitle: 'How a lost reply becomes a duplicate charge, and the one check that stops it.' },
      captions: [cap(0.3, 2.6, 'A customer pays {{pay.amount}} once.'), cap(2.6, 5, 'Then their bank shows two charges.')] },
    { id: 'tour', component: 'architecture', durationInFrames: s(12), description: 'A camera tour from the phone to the payment gateway, the webhook handler and the ledger.',
      props: { title: 'Follow one payment', stops: [
        { label: 'Phone app', kind: 'client', detail: 'The customer taps Pay once.' },
        { label: 'Payment gateway', kind: 'gateway', detail: 'Captures {{pay.amount}} from the bank.' },
        { label: 'Webhook handler', kind: 'service', detail: 'Receives payment.captured with event ID evt_1.' },
        { label: 'Ledger', kind: 'database', detail: 'Credits the order, then acknowledges the event.' },
      ] },
      captions: [cap(0.4, 3.4, 'Follow one payment from the tap to the ledger.'), cap(3.4, 6.6, 'The gateway captures the money and calls our webhook.'),
        cap(6.6, 9.4, 'The handler credits the order in the ledger.'), cap(9.4, 12, 'Then it must say OK. That reply is where things break.')] },
    { id: 'broken', component: 'packet-flow', durationInFrames: s(18), description: 'Animated deliveries: each retry of evt_1 reaches a handler with no memory, and the ledger total climbs with every delivery.',
      props: { title: 'Without deduplication', trace: 'pay.naive', route: 'payment' },
      captions: [cap(0.4, 3.6, 'Our OK is lost on the way back.'), cap(3.6, 7.2, 'The gateway cannot tell, so it sends the same event again.'),
        cap(7.2, 11, 'A handler with no memory treats each delivery as a new payment.'), cap(11, 14.6, 'Every delivery is another credit.'),
        cap(14.6, 18, '{{pay.deliveries}} deliveries, {{pay.naiveCharges}} credits: {{pay.naiveTotal}} for one tap.')] },
    { id: 'predict', component: 'prediction', durationInFrames: s(10), description: 'Prediction pause: the learner chooses what the ledger should show before the answer is revealed.',
      props: { question: 'The same event evt_1 arrives {{pay.deliveries}} times. What should the ledger show?',
        choices: ['{{pay.naiveTotal}}: one credit per delivery', '{{pay.idempotentTotal}}: one credit for one event', 'Nothing until the retries stop'],
        answerIndex: 1, explanation: 'A retry repeats the same event ID. Record the ID once, and every repeat replays the stored result.', thinkFrames: s(5) },
      captions: [cap(0.3, 5, 'Pause and predict.'), cap(5.2, 10, 'One event, one credit: {{pay.idempotentTotal}}.')] },
    { id: 'fixed', component: 'packet-flow', durationInFrames: s(16), description: 'The same deliveries, now checked against stored event IDs. Repeats are replayed and the ledger total stays fixed.',
      props: { title: 'Deduplicate by event ID', trace: 'pay.idempotent', route: 'payment' },
      captions: [cap(0.4, 4, 'Now store the event ID with the credit, in one transaction.'), cap(4, 8, 'A repeat finds the ID already recorded.'),
        cap(8, 12, 'It replays the stored result instead of crediting again.'), cap(12, 16, '{{pay.deliveries}} deliveries, {{pay.idempotentCharges}} credit: {{pay.idempotentTotal}}.')] },
    { id: 'compare', component: 'split-compare', durationInFrames: s(14), description: 'Side by side ledgers: the broken handler credited every delivery, the idempotent one credited once.',
      props: { title: 'Same deliveries, different ledgers', left: 'pay.naive', right: 'pay.idempotent', metric: 'credited',
        leftVerdict: 'Overcharged {{pay.overcharge}}', rightVerdict: 'One tap, one credit' },
      captions: [cap(0.4, 4.4, 'Same network, same retries.'), cap(4.4, 9, 'Without the check, the customer is overcharged {{pay.overcharge}}.'),
        cap(9, 14, 'With it, the ledger matches what they actually paid.')] },
    { id: 'code', component: 'code-diff', durationInFrames: s(14), description: 'Code diff: the handler checks a processed-events table before crediting, inside the same transaction.',
      props: { title: 'The fix is one check', file: 'webhook.js',
        before: ['async function onEvent(event) {', '  await ledger.credit(event.orderId, event.amount)', "  return reply(200, 'ok')", '}'],
        after: ['async function onEvent(event) {', '  return db.transaction(async (tx) => {', '    const seen = await tx.processed(event.id)', '    if (seen) return reply(200, seen.result)',
          '    await tx.credit(event.orderId, event.amount)', '    await tx.markProcessed(event.id, "ok")', "    return reply(200, 'ok')", '  })', '}'],
        note: 'The check and the credit commit together, so two racing deliveries cannot both credit.' },
      captions: [cap(0.4, 4.6, 'Look up the event ID before crediting.'), cap(4.6, 9.4, 'Credit and record the ID in the same transaction.'),
        cap(9.4, 14, 'Then a racing duplicate cannot slip between the check and the write.')] },
    { id: 'distinct', component: 'ledger', durationInFrames: s(12), description: 'A ledger with two different event IDs for the same amount: both are credited because they are separate purchases.',
      props: { title: 'Not every repeat is a duplicate', trace: 'pay.distinct', highlight: 'duplicates' },
      captions: [cap(0.4, 4, 'Careful: the same amount twice is not always a retry.'), cap(4, 8, 'Two purchases arrive with two different event IDs.'),
        cap(8, 12, 'Both are real, so both count: {{pay.distinctTotal}}.')] },
    { id: 'recap', component: 'summary', durationInFrames: s(10), description: 'Summary of the three rules.',
      props: { title: 'What to remember', points: ['Retries are normal. Webhooks arrive at least once.', 'Deduplicate by event ID, never by amount or order.',
        'Check and credit in one transaction.', 'Practise it on the Paylane ticket, then prove it unseen.'] },
      captions: [cap(0.4, 5, 'Retries are normal. Deduplicate by event ID.'), cap(5, 10, 'Next: practise it on a real ticket.')] },
  ]
  return lesson({ id: 'explainer-duplicate-charge', kind: 'explainer', title: 'Charged twice for one tap: idempotent webhooks',
    summary: 'Why a lost acknowledgement makes a gateway redeliver an event, how deduplicating by event ID keeps one credit, and why separate purchases still count.',
    binding: { ...unit('payments-idempotency'), capabilityIds: ['payments-idempotency'] },
    misconceptionIds: ['mc.retry-is-new-payment', 'mc.dedupe-by-amount'], reviewTopic: 'quick.idempotency',
    audience: { level: 'working', prerequisites: ['http-apis'] }, aspect: '16:9',
    simulators: { pay: { id: 'payments.webhook-retry/1', params: { ...params } } }, scenes,
    provenance: authored(['FLUX payments simulator (app/src/flux/payments.ts)', 'Course objective: idempotent payment handling']) })
}

// ---------------------------------------------------------------- explainer 2: refund invariant vs the AI patch
export function refundInvariantExplainer(params: Partial<RefundParams> = {}): MotionLessonSpec {
  const scenes: SceneSpec[] = [
    { id: 'hook', component: 'title-card', durationInFrames: s(5), description: 'Title card: a patch that passed every visible test.',
      props: { kicker: 'Refunds · AI-assisted patch', title: 'The patch that passed every test', subtitle: 'A counterexample, a regression test and the invariant the suggestion missed.' },
      captions: [cap(0.3, 2.6, 'An assistant suggested a refund fix.'), cap(2.6, 5, 'Every visible test passed. Finance still lost money.')] },
    { id: 'incident', component: 'incident-trace', durationInFrames: s(12), description: 'Production log lines for one order, with the comparison line pinned as the cause.',
      props: { title: 'Read the incident', pin: 2, lines: [
        { time: '09:04:11', text: 'payment.captured ORDER-DEMO-9 {{refund.capture}}', tone: 'info' },
        { time: '09:05:08', text: 'refund applied ORDER-DEMO-9 {{refund.firstRefund}}', tone: 'ok' },
        { time: '09:06:31', text: 'handler compared {{refund.secondRefund}} with captured {{refund.capture}}', tone: 'bad' },
        { time: '09:06:33', text: 'alert: refund total exceeds captured funds', tone: 'bad' },
      ] },
      captions: [cap(0.4, 4, 'Start with the logs for one order.'), cap(4, 8, 'A capture, then a partial refund.'),
        cap(8, 12, 'The second check compared against the capture, not what was left.')] },
    { id: 'invariant', component: 'number-line', durationInFrames: s(15), description: 'A number line: the capture, minus the first refund, leaves a remaining balance; the second request overshoots it.',
      props: { title: 'The invariant: refunds never exceed the capture', source: 'refund' },
      captions: [cap(0.4, 3.8, 'The order captured {{refund.capture}}.'), cap(3.8, 7.6, 'A refund of {{refund.firstRefund}} already went through.'),
        cap(7.6, 11.4, 'So only {{refund.remainingAfterFirst}} can still be refunded.'), cap(11.4, 15, 'A {{refund.secondRefund}} request goes past the line.')] },
    { id: 'suggestion', component: 'code-diff', durationInFrames: s(12), description: 'The labelled scripted AI suggestion replaces the guard with a comparison against the capture only.',
      props: { title: 'Scripted AI suggestion (labelled)', file: 'refunds.js',
        before: ['function refund(order, paise) {', '  // TODO guard', '  order.refunded += paise', '  return reply(200)', '}'],
        after: ['function refund(order, paise) {', `  ${SUGGESTED_GUARD}`, '  order.refunded += paise', '  return reply(200)', '}'],
        note: 'It reads well and blocks one huge refund. It forgets refunds already made.' },
      captions: [cap(0.4, 4, 'The suggestion adds a guard.'), cap(4, 8, 'It compares each refund with the capture.'), cap(8, 12, 'One refund at a time looks safe. Two do not.')] },
    { id: 'tests', component: 'test-console', durationInFrames: s(15), description: 'A test console: both visible tests pass for the suggestion; the learner-authored two-refund regression test fails it and passes the fix.',
      props: { title: 'Visible tests, then your regression test', source: 'refund' },
      captions: [cap(0.4, 4.6, 'The visible tests check one refund at a time.'), cap(4.6, 9.4, 'The suggestion passes both.'),
        cap(9.4, 15, 'Your test sends two partial refunds. The suggestion returns {{refund.suggestedStatus}}.')] },
    { id: 'predict', component: 'prediction', durationInFrames: s(10), description: 'Prediction pause about the second refund.',
      props: { question: 'Captured {{refund.capture}}, refunded {{refund.firstRefund}}. Now {{refund.secondRefund}} is requested. What should happen?',
        choices: ['Accept: it is below the capture', 'Reject: only {{refund.remainingAfterFirst}} is left', 'Accept, then reconcile later'],
        answerIndex: 1, explanation: 'Compare each request with the remaining balance: the capture minus every successful refund.', thinkFrames: s(5) },
      captions: [cap(0.3, 5, 'Pause and predict.'), cap(5.2, 10, 'Only {{refund.remainingAfterFirst}} is left, so the handler must refuse.')] },
    { id: 'compare', component: 'split-compare', durationInFrames: s(14), description: 'Side by side ledgers: the suggestion refunds more than was captured; the fixed guard stops at the balance.',
      props: { title: 'Replay both guards', left: 'refund.suggested', right: 'refund.fixed', metric: 'refunded',
        leftVerdict: '{{refund.overRefund}} more than captured', rightVerdict: 'Never exceeds the capture' },
      captions: [cap(0.4, 4.6, 'Replay the same requests through both guards.'), cap(4.6, 9.4, 'The suggestion refunds {{refund.suggestedRefunded}}: {{refund.overRefund}} too much.'),
        cap(9.4, 14, 'The balance guard stops at {{refund.fixedRefunded}}.')] },
    { id: 'fix', component: 'code-diff', durationInFrames: s(12), description: 'The verified fix subtracts prior refunds before comparing.',
      props: { title: 'The verified fix', file: 'refunds.js',
        before: ['function refund(order, paise) {', `  ${SUGGESTED_GUARD}`, '  order.refunded += paise', '  return reply(200)', '}'],
        after: ['function refund(order, paise) {', '  const left = order.captured - order.refunded', `  ${FIXED_GUARD.replace('captured - refunded', 'left')}`, '  order.refunded += paise', '  return reply(200)', '}'],
        note: 'Keep the regression test. It fails the old guard and protects the invariant.' },
      captions: [cap(0.4, 4.4, 'Subtract every successful refund first.'), cap(4.4, 8.4, 'Compare the request with what is left.'), cap(8.4, 12, 'Keep the regression test that caught it.')] },
    { id: 'recap', component: 'summary', durationInFrames: s(10), description: 'Summary of how to verify an AI-assisted patch.',
      props: { title: 'Verify, then own it', points: ['Name the invariant before reading the patch.', 'Write the test that would break it: two partial refunds.',
        'Passing visible tests is not proof.', 'Keep amounts in whole paise.'] },
      captions: [cap(0.4, 5, 'Name the invariant. Write the test that would break it.'), cap(5, 10, 'Passing visible tests is not proof.')] },
  ]
  return lesson({ id: 'explainer-refund-invariant', kind: 'explainer', title: 'The patch that passed every test: refund balance',
    summary: 'A scripted AI suggestion compares each refund with the capture alone. A two-refund regression test exposes it, and the fix compares with the remaining balance.',
    binding: { ...unit('regression-testing'), capabilityIds: ['regression-testing', 'api-debugging'] },
    misconceptionIds: ['mc.refund-vs-capture-only', 'mc.visible-tests-are-proof'], reviewTopic: 'refund',
    audience: { level: 'applied', prerequisites: ['payments-idempotency'] }, aspect: '16:9',
    simulators: { refund: { id: 'payments.refund-invariant/1', params: { ...params } } }, scenes,
    provenance: authored(['FLUX payments simulator (app/src/flux/payments.ts)', 'Paylane Week 1 ticket PAY-212 (synthetic)']) })
}

// ---------------------------------------------------------------- revision reels (9:16)
export function timeoutReel(): MotionLessonSpec {
  const scenes: SceneSpec[] = [
    { id: 'hook', component: 'title-card', durationInFrames: s(3), description: 'Title: a timeout is not a failure.',
      props: { kicker: 'Revise · Retries', title: 'Timeout ≠ failed', subtitle: 'The money may already have moved.' },
      captions: [cap(0.2, 3, 'Your request timed out. Did the payment fail?')] },
    { id: 'states', component: 'state-machine', durationInFrames: s(10), description: 'State diagram: a request can be captured, declined, or end in an unknown timeout state.',
      props: { title: 'Three different outcomes', source: 'tvf' },
      captions: [cap(0.3, 3.4, 'Declined means no money moved.'), cap(3.4, 6.8, 'A timeout means you do not know yet.'),
        cap(6.8, 10, 'Retry with a new key and you may pay twice: {{tvf.newKeyTotal}}.')] },
    { id: 'schedule', component: 'backoff-timeline', durationInFrames: s(7), description: 'A timeline of retries whose delays double until they reach a cap.',
      props: { title: 'Retry the same key, with backoff', source: 'wait' },
      captions: [cap(0.3, 3.5, 'Retry with the same key, waiting longer each time.'), cap(3.5, 7, 'Delays double from {{wait.base}} up to the {{wait.cap}} cap.')] },
    { id: 'predict', component: 'prediction', durationInFrames: s(8), description: 'Prediction: what a same-key retry after a timeout returns.',
      props: { question: 'The gateway captured {{tvf.amount}}, then your request timed out. You retry with the same key. Total charged?',
        choices: ['{{tvf.sameKeyTotal}}', '{{tvf.newKeyTotal}}'], answerIndex: 0,
        explanation: 'The same key returns the stored result of the first attempt. Only a new key creates a second charge.', thinkFrames: s(4) },
      captions: [cap(0.2, 4, 'Predict before the reveal.'), cap(4.2, 8, 'Same key, same result: {{tvf.sameKeyTotal}}.')] },
    { id: 'recap', component: 'summary', durationInFrames: s(4), description: 'Two rules to remember.',
      props: { title: 'Remember', points: ['Timeout means unknown, not failed.', 'Retry with the same key and backoff.'] },
      captions: [cap(0.2, 4, 'Unknown is not failed. Same key, with backoff.')] },
  ]
  return lesson({ id: 'reel-timeout-not-failure', kind: 'revision-reel', title: 'Timeout is not failure',
    summary: 'A timed-out payment may already be captured. Retry with the same idempotency key and capped backoff.',
    binding: { ...unit('retries'), capabilityIds: ['retries'] }, misconceptionIds: ['mc.timeout-is-failure'], reviewTopic: 'quick.backoff',
    audience: { level: 'working', prerequisites: ['payments-idempotency'] }, aspect: '9:16',
    simulators: { tvf: { id: 'payments.timeout-vs-failed/1', params: {} }, wait: { id: 'payments.backoff/1', params: { baseSeconds: 1, capSeconds: 8, attempts: 6 } } },
    scenes, provenance: authored(['FLUX payments simulator', 'Course objective: retries, timeouts and backoff']) })
}

export function keyScopeReel(): MotionLessonSpec {
  const scenes: SceneSpec[] = [
    { id: 'hook', component: 'title-card', durationInFrames: s(3), description: 'Title: which identifier is the key?',
      props: { kicker: 'Revise · Idempotency', title: 'Key the event, not the order', subtitle: 'The wrong scope drops real money.' },
      captions: [cap(0.2, 3, 'You deduplicate webhooks. By which ID?')] },
    { id: 'compare', component: 'split-compare', durationInFrames: s(12), description: 'Two ledgers process the same three deliveries: keyed by order, the refund is dropped; keyed by event, it is applied.',
      props: { title: 'Same deliveries, two key scopes', left: 'scope.byOrder', right: 'scope.byEvent', metric: 'refunded',
        leftVerdict: 'Refund lost: {{scope.lostRefund}}', rightVerdict: 'Refund applied' },
      captions: [cap(0.3, 4, 'A payment, its retry, then a refund on the same order.'), cap(4, 8, 'Key by order and the refund looks like a duplicate.'),
        cap(8, 12, 'Key by event and only the true repeat is skipped.')] },
    { id: 'predict', component: 'prediction', durationInFrames: s(8), description: 'Prediction: which identifier must match before skipping.',
      props: { question: 'A refund event arrives for an order you already credited. Which ID decides if it is a duplicate?',
        choices: ['Order ID', 'Event ID', 'Amount'], answerIndex: 1,
        explanation: 'Retries repeat the event ID. A refund is a different event on the same order and must be processed.', thinkFrames: s(4) },
      captions: [cap(0.2, 4, 'Predict before the reveal.'), cap(4.2, 8, 'The event ID. The refund is a new event.')] },
    { id: 'recap', component: 'summary', durationInFrames: s(4), description: 'Rule to remember.',
      props: { title: 'Remember', points: ['Scope the key to the event.', 'Same order can carry many real events.'] },
      captions: [cap(0.2, 4, 'Scope the key to the event, not the order.')] },
  ]
  return lesson({ id: 'reel-key-scope', kind: 'revision-reel', title: 'Idempotency key scope',
    summary: 'Deduplicating by order ID drops a genuine refund. Deduplicate by event ID.',
    binding: { ...unit('payments-idempotency'), capabilityIds: ['payments-idempotency'] }, misconceptionIds: ['mc.order-scoped-key'], reviewTopic: 'quick.idempotency',
    audience: { level: 'working', prerequisites: ['http-apis'] }, aspect: '9:16',
    simulators: { scope: { id: 'payments.key-scope/1', params: {} } }, scenes, provenance: authored(['FLUX payments simulator']) })
}

export function cumulativeRefundReel(): MotionLessonSpec {
  const scenes: SceneSpec[] = [
    { id: 'hook', component: 'title-card', durationInFrames: s(3), description: 'Title: refunds add up.',
      props: { kicker: 'Revise · Refunds', title: 'Refunds add up', subtitle: 'Check the balance, not the capture.' },
      captions: [cap(0.2, 3, 'Two refunds. Each one is smaller than the capture.')] },
    { id: 'line', component: 'number-line', durationInFrames: s(12), description: 'Number line of a capture, a first refund, the remaining balance and a second request that overshoots.',
      props: { title: 'Capture minus every refund', source: 'refund' },
      captions: [cap(0.3, 4, 'Captured {{refund.capture}}. Refunded {{refund.firstRefund}}.'), cap(4, 8, 'Only {{refund.remainingAfterFirst}} is left.'),
        cap(8, 12, 'A {{refund.secondRefund}} request goes past it.')] },
    { id: 'predict', component: 'prediction', durationInFrames: s(8), description: 'Prediction: the correct response to the second refund.',
      props: { question: 'Captured {{refund.capture}}, refunded {{refund.firstRefund}}. Next request: {{refund.secondRefund}}. Response?',
        choices: ['HTTP 200', 'HTTP 422'], answerIndex: 1, explanation: 'It exceeds the remaining {{refund.remainingAfterFirst}}, so the handler refuses it.', thinkFrames: s(4) },
      captions: [cap(0.2, 4, 'Predict before the reveal.'), cap(4.2, 8, 'HTTP 422. It exceeds what is left.')] },
    { id: 'recap', component: 'summary', durationInFrames: s(4), description: 'Rule to remember.',
      props: { title: 'Remember', points: ['Remaining = capture − refunds.', 'Test two partial refunds.'] },
      captions: [cap(0.2, 4, 'Remaining is the capture minus every refund.')] },
  ]
  return lesson({ id: 'reel-cumulative-refunds', kind: 'revision-reel', title: 'Cumulative refunds',
    summary: 'Each refund must fit the remaining balance, not the original capture.',
    binding: { ...unit('reconciliation'), capabilityIds: ['reconciliation'] }, misconceptionIds: ['mc.refund-vs-capture-only'], reviewTopic: 'refund',
    audience: { level: 'working', prerequisites: ['payments-idempotency'] }, aspect: '9:16',
    simulators: { refund: { id: 'payments.refund-invariant/1', params: {} } }, scenes, provenance: authored(['FLUX payments simulator', 'Paylane Week 1 ticket PAY-212 (synthetic)']) })
}

export const LESSON_BUILDERS = {
  'explainer-duplicate-charge': duplicateChargeExplainer,
  'explainer-refund-invariant': refundInvariantExplainer,
  'reel-timeout-not-failure': timeoutReel,
  'reel-key-scope': keyScopeReel,
  'reel-cumulative-refunds': cumulativeRefundReel,
} as const
export type LessonId = keyof typeof LESSON_BUILDERS
export const LESSON_IDS = Object.keys(LESSON_BUILDERS) as LessonId[]
export const buildLesson = (id: LessonId) => LESSON_BUILDERS[id]()
