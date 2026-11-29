import type { Ev } from '../os/evidence.ts'
import type { Capability } from '../os/taxonomy.ts'

// Assessment integrity, trainer review and account identity are separate claims.
export const PASSPORT_IDENTITY = 'Identity not verified'

export function passportEvidence(proof: Capability['proof']['kind'], evidence?: Ev, practiceOnly = false) {
  if (proof === 'pending') return { tone: 'pending', label: 'Pending assessment' }
  if (proof === 'in_person') return { tone: 'pending', label: 'In-person assessment' }
  if (practiceOnly) return { tone: 'practice', label: 'Practice only' }
  if (evidence?.state === 'evidenced') return { tone: 'verified', label: evidence.level ?? 'System-assessed' }
  if (evidence?.state === 'review') return { tone: 'pending', label: 'Pending trainer review' }
  if (evidence?.state === 'failed') return { tone: 'retake', label: 'Retake required' }
  return { tone: 'pending', label: 'Awaiting graded evidence' }
}

const TOKEN = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i

export async function confirmShare(send: () => Promise<unknown>, requireRegrade = false) {
  const result = await send()
  if (!result || typeof result !== 'object' || !('token' in result) ||
      typeof result.token !== 'string' || !TOKEN.test(result.token) ||
      (requireRegrade && (!('regraded' in result) || result.regraded !== true))) {
    throw new Error('The server did not confirm a usable share link.')
  }
  return result.token
}

export async function confirmRevoke(send: () => Promise<unknown>) {
  const result = await send()
  if (!result || typeof result !== 'object' || !('revoked' in result) || result.revoked !== true) {
    throw new Error('The server did not confirm revocation. The link may still be active.')
  }
}
