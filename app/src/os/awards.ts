// Which capabilities a graded receipt demonstrates: only what its checks actually test (GP-1).
// The server computes this list with the code below and signs it into the record as `awards`. The browser
// recomputes it only for receipts signed before awards existed, using the same rules.
//
// Rules
//  - Nothing is awarded by a failed trial.
//  - CodeLab: a capability needs at least MIN_CHECKS *hidden* checks tagged with it, all passing. Visible tests
//    never award (the learner can see and overfit them). Reading the log and troubleshooting the incident are
//    awarded only when the learner pinned the right root-cause line, which is checked against the seed.
//  - Other labs award the capabilities their grader actually scores. Nothing else.

export const MIN_CHECKS = 2

export interface GradedCheck { name: string; hidden: boolean; pass: boolean; capabilities?: string[] }
export interface AwardInput {
  kind: string
  passed: boolean
  awards?: string[]
  tests?: GradedCheck[]
  rootCause?: { found: boolean } | null
  isolationProven?: boolean
}

/** Tags for CodeLab receipts signed before checks carried their own tags. */
const LEGACY_FIX_CHECKS = ['programming', 'http-apis', 'api-debugging']

const FIXED: Record<string, string[]> = {
  solar: ['cold-string'],
  // DataLab flags duplicate and reversed payout rows: reconciliation and data cleaning, not spreadsheet skills.
  data: ['reconciliation', 'data-cleaning'],
  aicode: ['ai-assisted-debugging', 'ai-data-hygiene'],
  aitrade: ['ai-fault-triage', 'ai-data-hygiene'],
}

/** What a passed trial of this kind could demonstrate; used to mark capabilities "failed" after a failed trial. */
export function potentialAwards(kind: string): string[] {
  if (kind === 'code') return [...LEGACY_FIX_CHECKS]
  if (kind === 'arena') return ['safe-isolation', 'fault-diagnosis']
  return FIXED[kind] ?? []
}

export function awardsFor(r: AwardInput): string[] {
  if (!r.passed) return []
  if (r.kind === 'code') {
    const hidden = (r.tests ?? []).filter((t) => t.hidden)
    const counts = new Map<string, number>()
    for (const t of hidden) {
      if (!t.pass) return []
      for (const id of t.capabilities ?? LEGACY_FIX_CHECKS) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    const out = [...counts].filter(([, n]) => n >= MIN_CHECKS).map(([id]) => id)
    if (r.rootCause?.found) out.push('log-analysis', 'incident-response')
    return out
  }
  // Safe isolation is awarded only when the trace proved the circuit dead before it was touched.
  if (r.kind === 'arena') return r.isolationProven ? ['safe-isolation', 'fault-diagnosis'] : ['fault-diagnosis']
  return [...(FIXED[r.kind] ?? [])]
}
