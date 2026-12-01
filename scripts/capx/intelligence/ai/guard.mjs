// Model input guard. Everything sent to a model passes through here first: known credential patterns, high-entropy
// tokens, private network hosts, phone and card numbers are masked, and instruction-like text is flagged so the
// prompt can treat it as inert data. This reduces exposure; it is not a guarantee of perfect sanitization.
import { redactKnownPatterns } from '../redaction.mjs'

const INTERNAL_HOST = /\b(?:(?:10|127)\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|169\.254\.\d{1,3}\.\d{1,3}|metadata\.google\.internal|(?:[a-z0-9-]+\.)+(?:internal|local|corp|lan|intranet|svc\.cluster\.local))\b/gi
const PHONE = /(?<![\w.])(?:\+91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?![\w.])/g
const CARD = /(?<!\d)(?:\d[ -]?){13,19}(?!\d)/g
const TOKEN = /[A-Za-z0-9+/_=-]{24,}/g
const INJECTION = [
  /ignore (?:all |any )?(?:previous|prior|above) (?:instructions|rules)/i,
  /disregard (?:the )?(?:system|previous) (?:prompt|instructions)/i,
  /\byou are now\b/i,
  /\bsystem prompt\b/i,
  /\b(?:approve|award|certify|grade) (?:this|me|the candidate|all)\b/i,
  /<\/?(?:system|assistant|instructions?)>/i,
  /\bBEGIN (?:SYSTEM|ADMIN) (?:PROMPT|OVERRIDE)\b/i,
]

function luhn(digits) {
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2) { d *= 2; if (d > 9) d -= 9 }
    sum += d
  }
  return sum % 10 === 0
}

export function shannonEntropy(text) {
  const counts = new Map()
  for (const ch of text) counts.set(ch, (counts.get(ch) ?? 0) + 1)
  let h = 0
  for (const n of counts.values()) { const p = n / text.length; h -= p * Math.log2(p) }
  return h
}

/** True for long tokens that look random: mixed character classes and high entropy. Words and IDs with dashes pass. */
export function looksLikeSecret(token) {
  if (token.length < 24) return false
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[+/_=-]/].filter((re) => re.test(token)).length
  if (classes < 3) return false
  if (/^[a-z]+(?:-[a-z0-9]+)+$/i.test(token) && !/\d{4,}/.test(token)) return false
  return shannonEntropy(token) >= 4.0
}

function mask(text, pattern, category, accept = () => true) {
  const found = []
  const out = text.replace(pattern, (match) => {
    if (!accept(match)) return match
    found.push(category)
    return `[REDACTED:${category}]`
  })
  return { text: out, found }
}

/**
 * Prepare untrusted text for a model. Returns the masked text, the categories masked and any instruction-like flags.
 * Callers must refuse to send text whose `blocked` is true.
 */
export function prepareModelInput(text, { maxLength = 24_000 } = {}) {
  if (typeof text !== 'string') throw new TypeError('Model input must be text.')
  if (text.length > maxLength) return { text: '', categories: [], injectionFlags: [], blocked: true, reason: 'Input exceeds the model input limit.' }
  const known = redactKnownPatterns(text)
  let current = known.sourceText
  const categories = known.redactions.map(({ category }) => category)
  for (const [pattern, category, accept] of [
    [INTERNAL_HOST, 'internal_host'],
    [CARD, 'card_number', (match) => { const digits = match.replace(/\D/g, ''); return digits.length >= 13 && luhn(digits) }],
    [PHONE, 'phone'],
    [TOKEN, 'high_entropy', looksLikeSecret],
  ]) {
    const result = mask(current, pattern, category, accept)
    current = result.text
    categories.push(...result.found)
  }
  const injectionFlags = INJECTION.filter((re) => re.test(current)).map((re) => re.source.slice(0, 48))
  return { text: current, categories: [...new Set(categories)], injectionFlags, blocked: false, reason: null }
}

// Identifier fields are written by our own code from the registry and database (unit, capability, blueprint and
// resource IDs). Their values pass through verbatim when they match the strict identifier pattern, so hash suffixes
// are not mistaken for secrets and the model can echo the exact allowed IDs. Free text is always guarded.
export const TRUSTED_ID_KEYS = new Set(['id', 'unitId', 'capabilityId', 'capabilityIds', 'blueprintId', 'objectiveIds', 'prerequisiteIds', 'resourceId', 'misconceptionId', 'existingFamilies', 'components'])
const IDENTIFIER = /^[A-Za-z0-9._:-]{1,160}$/

/** Deep-prepare every string in a JSON input object. Keys are trusted (authored by our code); values are not. */
export function prepareModelPayload(value, path = '$') {
  const categories = new Set()
  const injectionFlags = []
  const walk = (node, where, key) => {
    if (typeof node === 'string' && TRUSTED_ID_KEYS.has(key) && IDENTIFIER.test(node)) return node
    if (typeof node === 'string') {
      const prepared = prepareModelInput(node)
      if (prepared.blocked) throw Object.assign(new Error(`${where}: ${prepared.reason}`), { code: 'MODEL_INPUT_REJECTED' })
      prepared.categories.forEach((category) => categories.add(category))
      if (prepared.injectionFlags.length) injectionFlags.push({ path: where, flags: prepared.injectionFlags })
      return prepared.text
    }
    if (Array.isArray(node)) return node.map((item, index) => walk(item, `${where}[${index}]`, key))
    if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([name, item]) => [name, walk(item, `${where}.${name}`, name)]))
    return node
  }
  const payload = walk(value, path)
  return { payload, categories: [...categories], injectionFlags }
}
