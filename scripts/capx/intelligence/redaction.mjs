// Match known credential and contact patterns without retaining their original values.
// This module is shared with the browser and never needs a network or environment.
const PATTERNS = [
  ['private_key', /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[^]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g],
  ['credential_url', /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|https?):\/\/[^/\s:@]+:[^/\s@]+@[^\s"'<>]+/gi],
  ['bearer_token', /\b(?:Bearer|Basic)\s+[A-Za-z0-9+/_.=-]{8,}/gi],
  ['jwt', /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g],
  ['provider_key', /\b(?:AKIA[A-Z0-9]{16}|ASIA[A-Z0-9]{16}|AIza[A-Za-z0-9_-]{35}|(?:sk_(?:live|test)_|sk-(?:proj-)?|gh[pousr]_|github_pat_|xox[baprs]-)[A-Za-z0-9_-]{12,})\b/g],
  ['credential_assignment', /(?:"|'|^|(?<=[\s,{;]))(?:export\s+)?[\w.-]*(?:PASSWORD|PASSWD|PRIVATE[_-]?KEY|API[_-]?KEY|ACCESS[_-]?KEY|CLIENT[_-]?SECRET|TOKEN|CREDENTIALS|SECRET|DATABASE[_-]?URL|DB[_-]?URL)[\w.-]*(?:"|')?[ \t]*[:=][ \t]*(?:"[^"\r\n]+"|'[^'\r\n]+'|[^\s,"\r\n{}]+)/gim],
  ['contact_email', /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi],
]
const CATEGORY = new Set(PATTERNS.map(([category]) => category))

export function redactKnownPatterns(text) {
  if (typeof text !== 'string') throw new TypeError('Redaction expects text.')
  const hits = PATTERNS.flatMap(([category, pattern]) =>
    [...text.matchAll(pattern)].map(match => ({
      category, start: match.index, end: match.index + match[0].length,
    })))
  // Recognize our own masks so a browser-redacted profile keeps its spans when checked server-side.
  for (const match of text.matchAll(/\[REDACTED:([a-z_]+)\]/g)) {
    if (CATEGORY.has(match[1])) hits.push({ category: match[1], start: match.index, end: match.index + match[0].length })
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end)
  const merged = []
  for (const hit of hits) {
    const previous = merged.at(-1)
    if (previous && hit.start < previous.end) {
      previous.end = Math.max(previous.end, hit.end)
      continue
    }
    merged.push(hit)
  }

  const redactions = []
  let sourceText = ''
  let offset = 0
  for (const hit of merged) {
    sourceText += text.slice(offset, hit.start)
    const start = sourceText.length
    sourceText += '[REDACTED:' + hit.category + ']'
    redactions.push({ category: hit.category, start, end: sourceText.length })
    offset = hit.end
  }
  return { sourceText: sourceText + text.slice(offset), redactions }
}
