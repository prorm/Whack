// FLUX Learn, course 2: Backend & Payments. Pure data + generators, like course.ts, so the curriculum is testable.
// Teach → Predict → Experiment → Trace → Test → Train → (CodeLab proof). Every number comes from payments.ts,
// and course2.test.ts checks the narration text against it. The three lessons are the three AI Pair incidents:
//   p1 Charged twice (idempotency + retries) · p2 Webhooks lie about event types · p3 Whole paise + refund balance.
import { SCENE, SPOKEN, toPaise } from '../payments.ts'
import type { Lesson, Problem } from './course.ts'
import SCRIPT from './script_pay.json' with { type: 'json' }

export const LINES_PAY: Record<string, string> = Object.fromEntries(SCRIPT.lines.map((l) => [l.id, l.text]))

export const COURSE_PAY = {
  id: 'pay-101',
  title: 'Backend & Payments',
  subtitle: 'From “why was I charged twice?” to a webhook handler that never loses or doubles money, in 3 lessons',
  job: 'job-payments-support',
}

// ---------------------------------------------------------------- experiment goals (pure, tested)
export const GOALS_PAY = {
  // Drag retries until the broken (non-idempotent) server has charged past ₹1,900.
  doubleCharge: (s: Record<string, number>) => toPaise(SCENE.payment) * (1 + (s.retries ?? 0)) > 190_000,
  // Add declined payments until a buggy `payment.*` filter over-credits by more than ₹1,000 over the truth.
  overCredit: (s: Record<string, number>) => toPaise(SCENE.payment) * (s.declined ?? 0) > 100_000,
  // Drag the refund above the captured balance so the server must answer 422.
  overRefund: (s: Record<string, number>) => toPaise(s.rupees ?? 0) > toPaise(SCENE.capture),
}
export type PayGoalId = keyof typeof GOALS_PAY

export const LESSONS_PAY: Lesson[] = [
  { id: 'p1', n: 1, title: 'Charged twice', kicker: 'Idempotency & retries', mood: '#5ce1ff', minutes: 6, concepts: ['ambiguous', 'idem', 'retry'],
    steps: [
      { kind: 'say', line: 'p1_01', view: { scene: 'pay-hook' }, chapter: 'The double charge' },
      { kind: 'say', line: 'p1_02', view: { scene: 'charge', retries: 0 }, chapter: 'The lost reply' },
      { kind: 'predict', line: 'p1_03', view: { scene: 'charge', retries: 2 }, q: 'One tap. The reply was lost and the app retried. How many times was the customer charged?',
        options: [{ t: 'Once — a tap is a tap', why: 'Without an idempotency key the server cannot tell a retry from a new payment.' }, { t: 'Once per delivery', ok: true, why: 'Every retry is a brand-new charge to a server with no memory of the first one.' }, { t: 'The bank blocks the retry', why: 'The bank sees independent, valid charge requests. Nothing is blocked.' }] },
      { kind: 'play', line: 'p1_04', view: { scene: 'charge' }, prompt: 'Drag the retries until the broken server has charged more than ₹1,900', success: 'p1_05',
        control: { kind: 'sliders', goal: 'doubleCharge', sliders: [{ id: 'retries', label: 'Retries after a lost reply', min: 0, max: 6, step: 1, start: 0, unit: '' }] } },
      { kind: 'say', line: 'p1_06', view: { scene: 'charge', retries: 2 }, chapter: 'The fix: one key, one charge' },
      { kind: 'check', view: { scene: 'charge', retries: 2 }, q: 'One tap, ₹499. The reply is lost and the app retries twice, with no idempotency key. How many times is the customer charged?',
        answer: 3, tol: 0, unit: 'times', hint: 'One first attempt plus two retries, and the server charges on every delivery.', explain: '1 original + 2 retries = 3 charges = ₹1,497. An idempotency key would make it 1.', concept: 'idem' },
      { kind: 'train', view: { scene: 'charge' }, gen: 'charge', count: 3, concept: 'retry' },
    ] },
  { id: 'p2', n: 2, title: 'Webhooks lie about event types', kicker: 'Only a capture is money', mood: '#16c47f', minutes: 5, concepts: ['idem'],
    steps: [
      { kind: 'say', line: 'p2_01', view: { scene: 'ledger', declined: 0 }, chapter: 'Everything sends a webhook' },
      { kind: 'predict', line: 'p2_02', view: { scene: 'ledger', declined: 1 }, q: 'Four webhooks arrived for one order. Which single one is money in the ledger?',
        options: [{ t: 'order.created', why: 'An order existing is not a payment.' }, { t: 'payment.failed', why: 'A failed payment is the opposite of money.' }, { t: 'payment.captured', ok: true, why: 'Only a captured payment moved money. That is the one you credit.' }] },
      { kind: 'play', line: 'p2_03', view: { scene: 'ledger' }, prompt: 'Add declined payments until a buggy “payment.*” filter over-credits by more than ₹1,000', success: 'p2_04',
        control: { kind: 'sliders', goal: 'overCredit', sliders: [{ id: 'declined', label: 'Declined payments in the batch', min: 0, max: 6, step: 1, start: 0, unit: '' }] } },
      { kind: 'say', line: 'p2_05', view: { scene: 'ledger', declined: 3 }, chapter: 'Match the exact type' },
      { kind: 'choice', view: { scene: 'ledger', declined: 3 }, q: 'A handler credits every event whose type starts with “payment.”. What breaks?',
        options: [{ t: 'Declined payments get credited as income', ok: true }, { t: 'Nothing — only captures start with payment.' }, { t: 'Refunds are credited twice' }],
        explain: 'payment.failed also starts with “payment.”, so a declined card is booked as money. Match the exact type, payment.captured.', concept: 'idem' },
      { kind: 'train', view: { scene: 'ledger' }, gen: 'ledger', count: 3, concept: 'idem' },
    ] },
  { id: 'p3', n: 3, title: 'Whole paise, and a refund balance', kicker: 'Money is integers', mood: '#9b6bff', minutes: 6, concepts: ['paise', 'refund'],
    steps: [
      { kind: 'say', line: 'p3_01', view: { scene: 'paise', amount: SCENE.awkward }, chapter: 'Money is whole paise' },
      { kind: 'predict', line: 'p3_02', view: { scene: 'paise', amount: SCENE.awkward }, q: 'In plain floating point, what is Number("4.35") × 100?',
        options: [{ t: 'Exactly 435', why: 'That is what you want, but not what floating point gives.' }, { t: '435.00000000000006', ok: true, why: 'Binary floating point cannot store 4.35 exactly, so the product drifts. Round it.' }, { t: '434', why: 'It is slightly over 435, never under.' }] },
      { kind: 'play', line: 'p3_03', view: { scene: 'refund' }, prompt: 'Drag the refund up until the server must refuse it (above the ₹299 balance)', success: 'p3_04',
        control: { kind: 'sliders', goal: 'overRefund', sliders: [{ id: 'rupees', label: 'Refund requested', min: 0, max: 3500, step: 100, start: 0, unit: '₹' }] } },
      { kind: 'say', line: 'p3_05', view: { scene: 'refund', rupees: 2990 }, chapter: 'Two rules' },
      { kind: 'check', view: { scene: 'refund', rupees: 200 }, q: 'This order captured ₹299 and has already been refunded ₹200. In paise, the largest refund the server may still accept?',
        answer: 9900, tol: 0, unit: 'paise', hint: 'Balance left = captured − already refunded, in whole paise.', explain: '29900 − 20000 = 9900 paise, i.e. ₹99.00. Anything larger must return 422.', concept: 'refund' },
      { kind: 'train', view: { scene: 'paise' }, gen: 'paise', count: 3, concept: 'paise' },
    ] },
]

// ---------------------------------------------------------------- training problems (seeded, fresh each set)
function rng(seed: number) {
  let x = (Math.imul(seed >>> 0 ^ 0x9e3779b9, 0x85ebca6b) >>> 0) || 1
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296 }
}
// rupee strings whose × 100 is awkward in floating point, so rounding matters
const AWKWARD = ['4.35', '0.29', '19.99', '1.15', '8.20', '0.57', '16.08', '2.05', '9.95', '7.10']

export function trainSetPay(gen: 'paise' | 'refund' | 'charge' | 'ledger', seed: number, count: number): Problem[] {
  const r = rng(seed)
  const out: Problem[] = []
  for (let k = 0; k < count; k++) {
    if (gen === 'paise') {
      const amt = AWKWARD[Math.floor(r() * AWKWARD.length)]
      out.push({ q: `The gateway sent “${amt}” rupees as text. Store it as whole paise.`, answer: toPaise(amt), tol: 0, unit: 'paise',
        hint: 'Multiply by 100 and round — the raw product is not a whole number.', explain: `round(${amt} × 100) = ${toPaise(amt)} paise.` })
    } else if (gen === 'refund') {
      const cap = 100 + Math.floor(r() * 900), done = Math.floor(r() * cap)
      out.push({ q: `An order captured ₹${cap} and has been refunded ₹${done}. Largest refund still allowed, in paise?`, answer: (cap - done) * 100, tol: 0, unit: 'paise',
        hint: 'Balance = captured − already refunded, then to paise.', explain: `(${cap} − ${done}) × 100 = ${(cap - done) * 100} paise.` })
    } else if (gen === 'charge') {
      const retries = 1 + Math.floor(r() * 4)
      out.push({ q: `No idempotency key. One tap, then ${retries} retr${retries === 1 ? 'y' : 'ies'} after lost replies. How many times is the customer charged?`, answer: 1 + retries, tol: 0, unit: 'times',
        hint: 'The server charges on every delivery: the first attempt plus each retry.', explain: `1 + ${retries} = ${1 + retries} charges. An idempotency key makes it 1.` })
    } else { // ledger
      const captured = 1 + Math.floor(r() * 4), failed = Math.floor(r() * 4), amt = [499, 299, 150, 999][Math.floor(r() * 4)]
      out.push({ q: `A batch has ${captured} captured and ${failed} failed payment${failed === 1 ? '' : 's'} of ₹${amt} each. How many rupees should the ledger show?`, answer: captured * amt, tol: 0, unit: '₹',
        hint: 'Only a captured payment is money; a failed one is never credited.', explain: `${captured} × ₹${amt} = ₹${captured * amt}. The ${failed} failed payment${failed === 1 ? '' : 's'} add nothing.` })
    }
  }
  return out
}

export { SPOKEN as SPOKEN_PAY }

export const lessonOfPay = (id: string) => LESSONS_PAY.find((l) => l.id === id)
