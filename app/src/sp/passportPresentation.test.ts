import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeTask } from '../flux/assess.ts'
import { attachReview, makeRecord } from '../flux/passport.ts'
import { confirmRevoke, confirmShare, demoTrainerReviewLabel, PASSPORT_IDENTITY, passportAttemptDetails, passportEvidence, passportFluxStatus } from './passportPresentation.ts'

function seriesAttempt(obsolete = false) {
  const task = makeTask('quick.series', 514)
  const answers = Object.fromEntries(task.asks.map(({ id }) => [id, String(task.key[id])]))
  return makeRecord(obsolete ? { ...task, version: task.version - 1 } : task, answers, 1, 'series-attempt')
}

const demoReview = {
  demo: true, reviewer: 'Demo trainer', at: 2,
  checklist: { version: true, response: true, working: true, conditions: true },
}

test('obsolete passing assessments require a retake and keep the historical result without current proof', () => {
  const record = attachReview(seriesAttempt(true), { ...demoReview, decision: 'approved' })
  const details = passportAttemptDetails(record, [record])
  assert.equal(passportFluxStatus([record], 'solar.series').state, 'failed')
  assert.equal(details.status, 'Obsolete assessment. Retake the current version.')
  assert.equal(details.canShare, false)
  assert.equal(details.outcomes[0]?.currentProof, false)
  assert.equal(details.outcomes[0]?.level, undefined)
  assert.equal(record.outcomes['solar.series']?.pass, true)
})

test('DEMO trainer labels preserve both decisions independently of eligibility', () => {
  const current = seriesAttempt()
  const approved = attachReview(current, { ...demoReview, decision: 'approved' })
  const rejected = attachReview(current, { ...demoReview, decision: 'needs_another_attempt', reason: 'Check the working again.' })
  assert.equal(demoTrainerReviewLabel(current), undefined)
  assert.equal(demoTrainerReviewLabel(approved), 'DEMO trainer review: approved')
  assert.equal(demoTrainerReviewLabel(rejected), 'DEMO trainer review: needs another attempt')
  assert.equal(passportFluxStatus([approved], 'solar.series').state, 'evidenced')
  assert.equal(passportFluxStatus([rejected], 'solar.series').state, 'evidenced')
  assert.equal(demoTrainerReviewLabel({ ...approved, review: { ...approved.review!, attemptId: 'other' } }), undefined)
})

test('Passport labels distinguish assessed evidence, practice, and pending work', () => {
  const assessed = { state: 'evidenced', level: 'System-assessed' } as const
  assert.deepEqual(passportEvidence('flux', assessed), { tone: 'verified', label: 'System-assessed' })
  assert.deepEqual(passportEvidence('flux', assessed, true), { tone: 'practice', label: 'Practice only' })
  assert.deepEqual(passportEvidence('pending', assessed), { tone: 'pending', label: 'Pending assessment' })
  assert.deepEqual(passportEvidence('in_person', assessed), { tone: 'pending', label: 'In-person assessment' })
  assert.equal(passportEvidence('human', { state: 'review' }).label, 'Pending trainer review')
  assert.equal(passportEvidence('flux', { state: 'failed' }).label, 'Retake required')
  assert.equal(passportEvidence('flux').label, 'Awaiting graded evidence')
})

test('assessment and trainer review do not change the displayed identity level', () => {
  assert.equal(passportEvidence('flux', { state: 'evidenced', level: 'Trainer-reviewed' }).label, 'Trainer-reviewed')
  assert.equal(PASSPORT_IDENTITY, 'Identity not verified')
})

test('sharing requires a real link token and FLUX regrading confirmation', async () => {
  const token = '11111111-2222-4333-8444-555555555555'
  assert.equal(await confirmShare(async () => ({ token })), token)
  assert.equal(await confirmShare(async () => ({ token, regraded: true }), true), token)
  await assert.rejects(confirmShare(async () => ({ token }), true), /did not confirm/)
  await assert.rejects(confirmShare(async () => ({ token: 'fake' })), /did not confirm/)
  await assert.rejects(confirmShare(async () => { throw new Error('Offline') }), /Offline/)
})

test('only explicit successful revocation can clear an active link', async () => {
  let active = true
  const revoke = async (response: () => Promise<unknown>) => {
    await confirmRevoke(response)
    active = false
  }
  await assert.rejects(revoke(async () => ({ revoked: false })), /may still be active/)
  assert.equal(active, true)
  await assert.rejects(revoke(async () => { throw new Error('Forbidden') }), /Forbidden/)
  assert.equal(active, true)
  await revoke(async () => ({ revoked: true }))
  assert.equal(active, false)
})
