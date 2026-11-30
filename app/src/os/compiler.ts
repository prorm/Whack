// The Work Compiler: employer text → capabilities, tasks, prerequisites and the phrases it could not map.
// Deterministic. It can only name capabilities that exist in the graph; anything else is returned as
// `unmapped` and is shown as awaiting validation, never silently turned into a skill.
import { CAP, CAPABILITIES, closure } from './taxonomy.ts'
import { governedBy, scopes } from './negation.ts'

export interface Match { id: string; phrases: string[] }
export interface Excluded { id: string; phrases: string[]; cue: string }
export interface Compiled {
  /** required: at least one mention is not negated or optional */
  matched: Match[]
  implied: string[]
  tasks: string[]
  unmapped: string[]
  /** every mention is marked optional ("Docker is a plus") */
  optional: Match[]
  /** every mention is negated ("we do not need Docker") */
  excluded: Excluded[]
  /** excluded by the employer, but a required capability depends on it: shown, never silently dropped */
  conflicts: string[]
}

const aliases: Record<string, string[]> = {
  'api-debugging': ['stack traces', 'बग ठीक', 'एपीआई त्रुटियाँ'],
  'http-apis': ['rest services', 'एपीआई', 'वेबहुक'],
  'regression-testing': ['automated checks', 'यूनिट टेस्ट'],
  'payments-idempotency': ['double billing', 'दोहरा भुगतान'],
  'ci-cd': ['ci cd', 'सीआई सीडी'],
  containers: ['डॉकर'], linux: ['ubuntu', 'लिनक्स'],
  reconciliation: ['balance the books', 'मिलान'],
  spreadsheets: ['workbooks', 'स्प्रेडशीट'],
  'data-cleaning': ['deduplicate', 'डुप्लिकेट पंक्तियाँ'],
  inventory: ['cycle counts', 'स्टॉक'], percentages: ['कमीशन'],
}
const vocabulary = CAPABILITIES.map(c => ({ id: c.id, terms: [...c.terms, ...(aliases[c.id] ?? [])] }))
const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[‐‑–—]/g, '-').replace(/\bci\s*[-/]\s*cd\b/g, 'ci/cd').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ')
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
const TERM_RE = new Map(vocabulary.flatMap((c) => c.terms.map((t) => [t, new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}])${esc(t)}(?=[^\\p{L}\\p{M}\\p{N}]|$)`, 'u')] as const)))

const VERBS = /\b(investigat|identif|fix|diagnos|writ|build|deploy|reconcil|design|troubleshoot|explain|monitor|resolv|repair|install|configur|maintain|automat|clean|analy[sz]|size|siz|handle|read|ship|catch|calculat|isolat|debug|test|use|follow|check)/i
const VERB_AT = /\b(investigat|identif|fix|diagnos|writ|build|deploy|reconcil|design|troubleshoot|explain|monitor|resolv|repair|install|configur|maintain|automat|clean|analy[sz]|size|handle|read|ship|catch|calculat|isolat|debug|set up|rotate|follow|check|consume)/i
const FILLER = /^(and|or|with|in|the|a|an|our|we|to|of|for|on|from|be|should|must|able|ability|experience|knowledge|familiarity|strong|good|basic|solid|working|plus|also|now|needs?|requires?|capable|junior|senior|developers?|engineers?|candidates?|people|team|work|using|use|other|etc|including|like|such|as|is|are|can|will)$/

const COMMON = new Set(['a', 'an', 'the', 'our', 'we', 'they', 'from', 'junior', 'senior', 'india', 'bengaluru', 'monday', 'quarter', 'interns', 'team', 'staging', 'environment', 'production', 'new', 'next', 'every', 'each', 'week', 'weekly', 'daily', 'also', 'should', 'must', 'will', 'can', 'this', 'that', 'these', 'those', 'when', 'what', 'who', 'how', 'it', 'its', 'one', 'two', 'three', 'ltd', 'pvt', 'inc'])

export function compileRequirement(text: string): Compiled {
  const t = norm(text)
  const matched: Match[] = []
  for (const c of vocabulary) {
    const phrases = c.terms.filter(term => {
      // Fulfilment software can be the system an engineer maintains.
      const source = term === 'fulfilment' || term === 'fulfillment' ? t.replace(/\bfulfill?ment (?:service|platform|api)\b/g, '') : t
      return TERM_RE.get(term)!.test(source)
    })
    // a longer phrase owns its words: "incident report" should not also count as a bare "incident"
    if (phrases.length) matched.push({ id: c.id, phrases })
  }
  const independent = (term: string, self: string) => {
    const longer = matched.filter(m => m.id !== self).flatMap(m => m.phrases)
      .filter(phrase => phrase !== term && phrase.includes(term))
    if (!longer.length) return true
    // Mask whole longer matches, keeping separate occurrences of the short term.
    let remainder = t
    for (const phrase of longer.sort((a, b) => b.length - a.length)) {
      remainder = remainder.replace(new RegExp(TERM_RE.get(phrase)!.source, 'gu'), '$1 ')
    }
    return TERM_RE.get(term)!.test(remainder)
  }
  const kept = matched.map(m => ({ ...m, phrases: m.phrases.filter(p => independent(p, m.id)) }))
    .filter(m => m.phrases.length > 0)

  // Every mention of a kept phrase, minus mentions inside a longer phrase of another capability,
  // classified as required, optional or negated by the cue that governs it.
  const spans = scopes(t)
  const mentions = kept.flatMap((m) => m.phrases.flatMap((phrase) =>
    [...t.matchAll(new RegExp(TERM_RE.get(phrase)!.source, 'gu'))].map((hit) => {
      const start = hit.index + hit[1].length
      return { id: m.id, phrase, start, end: start + phrase.length }
    })))
  const visible = mentions.filter((a) => !mentions.some((b) => b.id !== a.id && b.start <= a.start && b.end >= a.end && b.end - b.start > a.end - a.start))
  const required: Match[] = [], optional: Match[] = [], excluded: Excluded[] = []
  for (const m of kept) {
    const mine = visible.filter((v) => v.id === m.id).map((v) => ({ ...v, scope: governedBy(spans, v.start, v.end) }))
    const phrasesOf = (pred: (s: (typeof mine)[number]) => boolean) => [...new Set(mine.filter(pred).map((v) => v.phrase))]
    const req = phrasesOf((v) => !v.scope)
    const opt = phrasesOf((v) => v.scope?.kind === 'optional')
    if (req.length) required.push({ id: m.id, phrases: req })
    else if (opt.length) optional.push({ id: m.id, phrases: opt })
    else excluded.push({ id: m.id, phrases: phrasesOf(() => true), cue: mine.find((v) => v.scope)?.scope?.cue ?? '' })
  }
  const ids = required.map((m) => m.id)
  const implied = closure(ids).filter((id) => !ids.includes(id))
  const conflicts = excluded.map((e) => e.id).filter((id) => implied.includes(id))
  const governed = (w: string) => {
    const needle = w.toLowerCase()
    const at: number[] = []
    for (let i = t.indexOf(needle); i >= 0; i = t.indexOf(needle, i + 1)) at.push(i)
    return at.length > 0 && at.every((i) => governedBy(spans, i, i + needle.length))
  }

  const sentences = text.split(/(?<=[.!?;।])\s+|\n+/).map((s) => s.trim().replace(/^[-•*\d.)\s]+/, '')).filter(Boolean)
  // A list of duties inside one sentence becomes one task per duty, starting at its verb.
  const tasks = sentences.flatMap((s) => {
    if (/[\u0900-\u097f]/u.test(s) && /करें|करना|करना होगा|संभालें|बनाएं|सुधारें|कीजिए|करता|करती/u.test(s)) return [s]
    const clauses: string[] = []
    for (const part of s.split(/,\s*|\s+and\s+|;\s*/)) {
      const at = part.search(VERB_AT)
      const text = part.replace(/[.!?]+$/, '').trim()
      if (at >= 0) clauses.push(text.slice(text.search(VERB_AT)))
      else if (clauses.length && text) clauses[clauses.length - 1] += ` and ${text}` // "webhooks and duplicate charges"
    }
    clauses.splice(0, clauses.length, ...clauses.filter((c) => c.split(' ').length >= 2))
    if (clauses.length >= 2) return clauses.map((c) => c[0].toUpperCase() + c.slice(1))
    return VERBS.test(s) && s.split(' ').length >= 3 ? [s] : []
  }).slice(0, 8)

  // Named tools and skills the graph does not know yet (Terraform, Figma, Kafka): capitalised words that are not
  // sentence starts, plus short list items. They are shown as awaiting validation, never mapped by guesswork.
  const allTerms = vocabulary.flatMap((c) => c.terms)
  const known = (w: string) => allTerms.some((term) => term === w || term.split(' ').includes(w) || (w.length > 3 && term.includes(w)))
  const named = [...text.matchAll(/(?<![.!?]\s|^)\b([A-Z][A-Za-z0-9+#]{2,}(?:\.[A-Za-z]+)?)\b/g)].map((m) => m[1])
    .filter((w) => !COMMON.has(w.toLowerCase()) && !known(w.toLowerCase()))
  const listed = t.split(/[,;\n•]|\band\b|\bor\b|\.\s/).map((frag) => frag.trim()
    .split(' ').filter((w) => w && !FILLER.test(w.replace(/[^a-z0-9/+#.-]/g, ''))).join(' ').replace(/[^a-z0-9/+#. -]/g, '').replace(/\.$/, '').trim())
    .filter((frag) => frag.length > 1 && frag.split(' ').length <= 2 && !VERBS.test(frag) && !COMMON.has(frag) && !known(frag))
  const seen = new Set<string>()
  const unmapped = [...named, ...listed].filter((w) => { const k = w.toLowerCase(); if (seen.has(k) || governed(w)) return false; seen.add(k); return true }).slice(0, 6)

  return { matched: required, implied, tasks, unmapped, optional, excluded, conflicts }
}

export interface Requirement { id: string; orgId: string; org: string; role: string; text: string; cluster: string; at: number; change?: string }
export interface Blueprint {
  /** capabilities two or more organizations ask for */
  shared: string[]
  /** capabilities only one organization asks for */
  branches: { req: Requirement; ids: string[] }[]
  /** prerequisites nobody wrote down but the graph requires */
  foundations: string[]
  /** every capability in learning order */
  ordered: string[]
  demand: Record<string, number>
}

export const fullText = (r: Requirement) => r.change ? `${r.text} ${r.change}` : r.text

export function blueprint(reqs: Requirement[]): Blueprint {
  const compiled = reqs.map((req) => ({ req, ids: compileRequirement(fullText(req)).matched.map((m) => m.id) }))
  const orgsByCapability = new Map<string, Set<string>>()
  compiled.forEach(({ req, ids }) => ids.forEach((id) => {
    if (!orgsByCapability.has(id)) orgsByCapability.set(id, new Set())
    orgsByCapability.get(id)!.add(req.orgId)
  }))
  const demand = Object.fromEntries([...orgsByCapability].map(([id, orgs]) => [id, orgs.size]))
  const direct = Object.keys(demand)
  const shared = reqs.length < 2 ? direct : direct.filter((id) => demand[id] >= 2)
  const branches = reqs.length < 2 ? [] : compiled.map(({ req, ids }) => ({ req, ids: ids.filter((id) => demand[id] === 1) }))
  const ordered = closure(direct)
  return { shared, branches, foundations: ordered.filter((id) => !demand[id]), ordered, demand }
}

export function diffBlueprint(before: Blueprint, after: Blueprint) {
  return { added: after.ordered.filter((id) => !before.ordered.includes(id)), removed: before.ordered.filter((id) => !after.ordered.includes(id)) }
}

/** The labs that could host practice for a compiled requirement, and what is left without a validated home. */
export function simulationMatch(ids: string[]) {
  const all = closure(ids)
  const byLab = new Map<string, string[]>()
  const unhosted: string[] = []
  for (const id of all) {
    const lab = CAP[id].lab
    // A lab being live says nothing about a capability it has no validated assessment for (e.g. SQL in DataLab).
    if (CAP[id].proof.kind === 'pending') unhosted.push(id)
    else if (lab) byLab.set(lab, [...(byLab.get(lab) ?? []), id])
  }
  return { byLab, unhosted }
}
