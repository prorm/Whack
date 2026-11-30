import { intact, stale, statusOf, type EvidenceRecord } from '../flux/passport.ts'
import { byId, type CompetencyId } from '../flux/skills.ts'
import type { Ev } from '../os/evidence.ts'
import type { Capability } from '../os/taxonomy.ts'

// Assessment integrity, trainer review and account identity are separate claims.
export const PASSPORT_IDENTITY = 'Identity not verified'

export const passportFluxStatus = (records: EvidenceRecord[], id: CompetencyId): ReturnType<typeof statusOf> =>
  byId(id).assessment?.unseen ? statusOf(records, id) : { state: 'not_started' }

export function passportAttemptDetails(record: EvidenceRecord, records: EvidenceRecord[]) {
  const ids = Object.keys(record.outcomes) as CompetencyId[]
  const obsolete = ids.some((id) => stale(record, id))
  const outcomes = ids.map((id) => {
    const attempt = passportFluxStatus(records, id)
    const latest = attempt.recordId === record.id
    const currentProof = !obsolete && latest && attempt.state === 'evidenced'
    return { id, latest, currentProof, level: currentProof ? attempt.level : undefined, practice: byId(id).assessment?.unseen === false }
  })
  const status = obsolete ? 'Obsolete assessment. Retake the current version.'
    : !intact(record) ? 'Record was edited after grading. Retake the assessment.'
    : outcomes.every(({ practice }) => practice) ? 'Practice only'
    : outcomes.every(({ latest }) => latest) ? 'Current attempt for its skills' : 'Superseded by a newer attempt: no longer counts for matching'
  // Only a check the server issued and graded can become a public link; anything graded on this device is practice.
  const serverGraded = record.source === 'server'
  return { status, obsolete, outcomes, serverGraded, canShare: serverGraded && outcomes.some(({ currentProof }) => currentProof) }
}

export function demoTrainerReviewLabel(attempt: EvidenceRecord | undefined) {
  const review = attempt?.review
  if (!attempt || !review?.demo || review.attemptId !== attempt.id || review.fingerprint !== attempt.fingerprint || !intact(attempt)) return undefined
  return review.decision === 'approved' ? 'DEMO trainer review: approved' : 'DEMO trainer review: needs another attempt'
}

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
