import assert from 'node:assert/strict'
import { test } from 'node:test'
import { confirmRevoke, confirmShare, PASSPORT_IDENTITY, passportEvidence } from './passportPresentation.ts'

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
