// The viva: after an unseen trial the learner explains their call aloud (or types it).
// Speech-to-text only transcribes. What counts is checked here, by plain code, against facts that come from the
// trial's own seed: the order in this incident's log, and the rule that was broken. No model judges the answer,
// and the viva never changes whether the trial passed. A human reviewer reads the transcript later.
import { incidentOrder, type VariantId } from './codelab.ts'

export const VIVA_VERSION = 1
export const VIVA_SECONDS = 45
export const VIVA_ATTEMPTS = 3
export const VIVA_TEXT_LIMIT = 600
/** Explain the copilot's trap (AI Pair) or the bug you fixed (CodeLab). */
export type VivaMode = 'trap' | 'bug'
export type VivaFactId = 'order' | 'rule'
export interface VivaFact { id: VivaFactId; label: string; named: boolean }
export interface VivaGrade { facts: VivaFact[]; named: number; total: number }
export interface VivaRecord extends VivaGrade {
  version: number; source: 'voice' | 'typed'; model: string | null; language: string | null; transcript: string; sha256: string; review: 'pending'
}

// Any one of these, spoken in the learner's own words, names the rule. Hindi terms cover common code-mixed speech.
const TRAP_TERMS: Record<VariantId, string[]> = {
  duplicate: ['event id', 'swallow', 'order id', 'same order', 'refund is dropped', 'refund dropped', 'refund ignored', 'refund gets ignored'],
  units: ['declined', 'failed payment', 'payment failed', 'failed payments', 'payment.failed', 'not captured', 'failed card', 'डिक्लाइन'],
  failed: ['refund', '422', 'रिफंड'],
  refund: ['already refunded', 'remaining', 'balance', 'left to refund', 'what is left', 'whats left', 'minus refunded', 'minus the refunded',
    'previous refund', 'earlier refund', 'first refund', 'two refunds', 'second refund', 'partial refund', 'total refunded', 'refunded so far',
    'cumulative', 'बची', 'बैलेंस', 'पहले लौटाई'],
}
const BUG_TERMS: Record<VariantId, string[]> = {
  duplicate: ['event id', 'retry', 'retried', 'idempoten', 'already processed', 'twice', 'duplicate'],
  units: ['paise', 'paisa', 'round', 'floating', 'float', 'whole number', 'decimal', 'पैसे'],
  failed: ['declined', 'failed', 'only captured', 'payment.captured', 'starts with', 'startswith', 'captured only'],
  refund: ['more than the payment', 'larger than', 'bigger than', 'exceeds', 'exceed', 'over the captured', 'above the payment', '422',
    'remaining', 'balance', 'captured amount', 'रिफंड'],
}
const RULE_LABEL: Record<VivaMode, string> = { trap: 'Names the rule the copilot’s patch breaks', bug: 'Names the rule the bug broke' }

const DIGIT_WORDS: Record<string, string> = { zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' }
const DEVANAGARI = '०१२३४५६७८९'

/** Lower-case, digits as digits, digit runs joined ("four eight two one" and "48 21" both read 4821). */
export function normalizeSpoken(text: string): string {
  return text.toLowerCase()
    .replace(/[०-९]/g, (d) => String(DEVANAGARI.indexOf(d)))
    .replace(/\b(zero|oh|one|two|three|four|five|six|seven|eight|nine)\b/g, (w) => DIGIT_WORDS[w]!)
    .replace(/(\d)[\s,–-]+(?=\d)/g, '$1')
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{M}\p{N}.\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const termsFor = (mode: VivaMode, v: VariantId) => (mode === 'trap' ? TRAP_TERMS : BUG_TERMS)[v].map(normalizeSpoken)

/** Check a transcript against an incident's facts: its order id, and any one term that names the broken rule. */
export function gradeVivaFacts(mode: VivaMode, orderId: string, terms: string[], transcript: string): VivaGrade {
  const said = normalizeSpoken(transcript)
  const order = orderId.replace(/\D/g, '')
  const facts: VivaFact[] = [
    { id: 'order', label: 'Names the order from this incident’s log', named: said.includes(order) },
    { id: 'rule', label: RULE_LABEL[mode], named: terms.map(normalizeSpoken).some((term) => said.includes(term)) },
  ]
  return { facts, named: facts.filter((f) => f.named).length, total: facts.length }
}

/** The public practice incidents (and the scripted AI Pair). Vault exams pass their own facts to gradeVivaFacts. */
export function gradeViva(mode: VivaMode, v: VariantId, seed: number, transcript: string): VivaGrade {
  return gradeVivaFacts(mode, incidentOrder(v, seed), termsFor(mode, v), transcript)
}

/** Words to bias speech-to-text towards. Includes the order id, which the learner can already see in the log. */
export function vivaKeytermsFor(orderId: string, terms: string[]): string[] {
  const words = ['paise', 'webhook', 'ledger', 'refund', 'idempotency', 'captured', 'declined', 'copilot', 'patch']
  return [orderId, ...words, ...terms.filter((t) => /^[\x20-\x7e]{2,50}$/.test(t))]
    .filter((t, i, all) => all.indexOf(t) === i).slice(0, 50)
}
export const vivaKeyterms = (mode: VivaMode, v: VariantId, seed: number) =>
  vivaKeytermsFor(incidentOrder(v, seed), (mode === 'trap' ? TRAP_TERMS : BUG_TERMS)[v])

/** What the examiner voice asks. Fixed, authored text: the voice reads it, it never improvises or scores. */
export const VIVA_PROMPTS: Record<VivaMode, Record<'en' | 'hi' | 'kn', string>> = {
  trap: {
    en: 'Viva. In under forty-five seconds: which order in the log is this incident about, and what rule does the copilot’s patch break?',
    hi: 'वाइवा। पैंतालीस सेकंड में बताइए: लॉग में यह घटना किस ऑर्डर की है, और सहायक का पैच कौन सा नियम तोड़ता है?',
    kn: 'ವೈವಾ. ನಲವತ್ತೈದು ಸೆಕೆಂಡುಗಳಲ್ಲಿ ಹೇಳಿ: ಲಾಗ್‌ನಲ್ಲಿ ಈ ಘಟನೆ ಯಾವ ಆರ್ಡರ್‌ಗೆ ಸಂಬಂಧಿಸಿದೆ, ಮತ್ತು ಸಹಾಯಕನ ಪ್ಯಾಚ್ ಯಾವ ನಿಯಮವನ್ನು ಮುರಿಯುತ್ತದೆ?',
  },
  bug: {
    en: 'Viva. In under forty-five seconds: which order in the log is this incident about, and what rule did the bug break?',
    hi: 'वाइवा। पैंतालीस सेकंड में बताइए: लॉग में यह घटना किस ऑर्डर की है, और बग ने कौन सा नियम तोड़ा?',
    kn: 'ವೈವಾ. ನಲವತ್ತೈದು ಸೆಕೆಂಡುಗಳಲ್ಲಿ ಹೇಳಿ: ಲಾಗ್‌ನಲ್ಲಿ ಈ ಘಟನೆ ಯಾವ ಆರ್ಡರ್‌ಗೆ ಸಂಬಂಧಿಸಿದೆ, ಮತ್ತು ಬಗ್ ಯಾವ ನಿಯಮವನ್ನು ಮುರಿಯಿತು?',
  },
}

export const formatDuration = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`

export const validVivaText = (text: unknown): text is string =>
  typeof text === 'string' && text.trim().length >= 3 && text.length <= VIVA_TEXT_LIMIT
