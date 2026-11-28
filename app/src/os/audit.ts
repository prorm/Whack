export type Decision = 'Shortlisted' | 'Invited to practical'
export interface AuditEntry { opportunity: string; candidate: string; decision: Decision; at: number; previous: string; hash: string }
async function digest(entry: Omit<AuditEntry, 'hash'>) {
  const bytes = new TextEncoder().encode(JSON.stringify([entry.previous, entry.at, entry.opportunity, entry.candidate, entry.decision]))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}
export async function verifyAudit(entries: AuditEntry[]) {
  let previous = 'genesis'
  for (const entry of entries) {
    if (entry.previous !== previous || await digest(entry) !== entry.hash) return false
    previous = entry.hash
  }
  return true
}
export async function recordDecision(entries: AuditEntry[], opportunity: string, decision: Decision) {
  if (!await verifyAudit(entries)) throw Error('Audit history failed verification.')
  const entry = { opportunity, candidate: '7F3A', decision, at: Date.now(), previous: entries.at(-1)?.hash ?? 'genesis' }
  return [...entries, { ...entry, hash: await digest(entry) }]
}
