// Negation and optional scope for the deterministic Work Compiler.
// "We do not need Docker or Linux" must never make Docker or Linux a requirement, and "Docker is a plus"
// must not make Docker required. This finds the character spans of the normalised employer text that a
// negation or optional cue governs. A skill is excluded only when every mention of it is inside such a span.
//
// Scope rules (deliberately conservative: an unclear sentence keeps the skill required and the employer can edit it):
//  - A cue before the skill ("do not need", "without", "not looking for", "no … required", ", not") governs the
//    list of short noun phrases that follows it, up to the first phrase that contains a duty verb or the clause end.
//  - A cue after the skill ("is not required", "is a plus", "की ज़रूरत नहीं") governs the list of short noun phrases
//    just before it, back to the first phrase with a duty verb or the clause start.
//  - "without" followed by a verb ending in -ing ("without introducing regressions") is a quality bar, not a negation.
//  - Clauses end at . ; ! ? । line breaks and the words "but" / "however".

export type ScopeKind = 'negated' | 'optional'
export interface Scope { start: number; end: number; kind: ScopeKind; cue: string }

/** Words that start a duty ("deploy the service") end a negated list. Shared with the compiler's task finder. */
export const DUTY_VERB = /\b(investigat|identif|fix|diagnos|writ|build|deploy|reconcil|design|troubleshoot|explain|monitor|resolv|repair|install|configur|maintain|automat|clean|analy[sz]|size|handle|read|ship|catch|calculat|isolat|debug|set up|rotate|follow|check|consume|run|work|manage|support|lead|own|create|develop|implement|use)\w*/i

const CLAUSE_END = /[.;!?।\n]|\s(?:but|however|whereas|though)\s/gu
const LIST_SEP = /,\s*|\s+(?:and|or|nor|और|या)\s+|\s*\/\s*|\s+&\s+/gu
const MAX_WORDS = 6

const NEG_BEFORE: RegExp[] = [
  /\b(?:do|does|did|will|would|shall)\s+not\s+(?:need|require|want|expect|use)\b/gu,
  /\b(?:don't|doesn't|didn't|won't|wouldn't)\s+(?:need|require|want|expect|use)\b/gu,
  /\bnever\s+(?:need|use|require)\b/gu,
  /\bno\s+need\s+(?:for|of|to\s+(?:know|use|learn))\b/gu,
  /\b(?:are|is|am)\s+not\s+looking\s+for\b/gu,
  /\bnot\s+looking\s+for\b/gu,
  /\bwithout\b(?!\s+\p{L}+ing\b)/gu,
  /\bexcluding\b/gu,
  /,\s*not\s+(?!only\b|just\b|merely\b)/gu,
  // "no Docker experience required": "no" counts only when the same clause says required / needed / necessary
  /\bno\s+(?=[^.;!?।\n]*?\b(?:required|needed|necessary|expected)\b)/gu,
]
const NEG_AFTER: RegExp[] = [
  /\s*\b(?:is|are|was|were)\s+not\s+(?:required|needed|necessary|mandatory|essential|expected|a\s+requirement)\b/gu,
  /\s*\b(?:isn't|aren't|wasn't|weren't)\s+(?:required|needed|necessary|mandatory|essential|expected|a\s+requirement)\b/gu,
  /\s*\bnot\s+(?:required|needed|necessary|mandatory)\b/gu,
  /\s*\b(?:is|are)\s+unnecessary\b/gu,
  /\s*की\s+(?:ज़?रूरत|आवश्यकता)\s+नहीं/gu,
  /\s*(?:ज़?रूरी|आवश्यक)\s+नहीं/gu,
  /\s*नहीं\s+चाहिए/gu,
]
const OPT_AFTER: RegExp[] = [
  /\s*\b(?:is|are|would\s+be|will\s+be)\s+(?:a\s+|an\s+)?(?:plus|bonus|optional|preferred|advantage|nice\s+to\s+have|good\s+to\s+have)\b/gu,
  /\s*\b(?:nice|good)\s+to\s+have\b(?!\s*:)/gu,
  /\s*\b(?:a\s+plus|a\s+bonus|optional)\b(?!\s*:)/gu,
]
const OPT_BEFORE: RegExp[] = [
  /\b(?:nice|good)\s+to\s+have\s*:/gu,
  /\b(?:optional|bonus)\s*:/gu,
  /\bbonus\s+(?:points\s+)?(?:if\s+you\s+know|for)\b/gu,
  /\bideally\b/gu,
]

function clauseBounds(t: string): [number, number][] {
  const out: [number, number][] = []
  let start = 0
  for (const m of t.matchAll(CLAUSE_END)) {
    out.push([start, m.index])
    start = m.index + m[0].length
  }
  out.push([start, t.length])
  return out
}

/** Short list items separated by commas, "and", "or", "/" — with their positions in the text. */
function listItems(t: string, from: number, to: number): { start: number; end: number; text: string }[] {
  const items: { start: number; end: number; text: string }[] = []
  let cursor = from
  const slice = t.slice(from, to)
  for (const m of slice.matchAll(LIST_SEP)) {
    items.push({ start: cursor, end: from + m.index, text: t.slice(cursor, from + m.index) })
    cursor = from + m.index + m[0].length
  }
  items.push({ start: cursor, end: to, text: t.slice(cursor, to) })
  return items.filter((i) => i.text.trim().length > 0)
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length
const governable = (item: string) => words(item) <= MAX_WORDS && !DUTY_VERB.test(item)

function forward(t: string, cueEnd: number, clauseEnd: number): [number, number] | null {
  const items = listItems(t, cueEnd, clauseEnd)
  let end = -1
  for (const item of items) {
    if (!governable(item.text)) break
    end = item.end
  }
  return end > cueEnd ? [cueEnd, end] : null
}

function backward(t: string, cueStart: number, clauseStart: number): [number, number] | null {
  const items = listItems(t, clauseStart, cueStart)
  let start = -1
  for (let i = items.length - 1; i >= 0; i--) {
    if (!governable(items[i].text)) break
    start = items[i].start
  }
  return start >= 0 && start < cueStart ? [start, cueStart] : null
}

/** Spans of normalised text governed by a negation or optional cue. */
export function scopes(t: string): Scope[] {
  const out: Scope[] = []
  for (const [cs, ce] of clauseBounds(t)) {
    const clause = t.slice(cs, ce)
    const add = (span: [number, number] | null, kind: ScopeKind, cue: string) => { if (span) out.push({ start: span[0], end: span[1], kind, cue: cue.trim() }) }
    for (const re of NEG_BEFORE) for (const m of clause.matchAll(re)) add(forward(t, cs + m.index + m[0].length, ce), 'negated', m[0])
    for (const re of OPT_BEFORE) for (const m of clause.matchAll(re)) add(forward(t, cs + m.index + m[0].length, ce), 'optional', m[0])
    for (const re of NEG_AFTER) for (const m of clause.matchAll(re)) add(backward(t, cs + m.index, cs), 'negated', m[0])
    for (const re of OPT_AFTER) for (const m of clause.matchAll(re)) add(backward(t, cs + m.index, cs), 'optional', m[0])
  }
  return out
}

/** How one mention at [start, end) is governed: negated wins over optional; otherwise required. */
export function governedBy(spans: Scope[], start: number, end: number): Scope | null {
  const inside = spans.filter((s) => start >= s.start && end <= s.end)
  return inside.find((s) => s.kind === 'negated') ?? inside.find((s) => s.kind === 'optional') ?? null
}
