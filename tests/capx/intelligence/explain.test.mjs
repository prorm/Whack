import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildExplainerStoryboard, coachFromPublishedUnit, createLocalMediaStorage, draftResourceNotes,
  persistStoryboard, renderStoryboardHtml, storyboardVtt, suggestModeration, verifyStoryboard } from '../../../scripts/capx/intelligence/explain.mjs'

const reviewed = { id: 'lesson-payments', status: 'published', title: 'Payment webhook retries', creatorName: 'CAPABLE',
  creatorUrl: '#/courses/pay-101', canonicalUrl: '#/fl-lesson?id=p1',
  notes: { summary: 'Use the same operation identifier across webhook retries.', lookFor: ['Find the original request.'],
    takeaways: ['Check ledger state after retry.'], pitfall: 'A lost response can follow a successful request.' } }
const unit = { id: 'unit-payments', objectives: ['Trace one payment retry against the ledger.'], prerequisiteIds: ['unit-http'],
  resources: [reviewed, { ...reviewed, status: 'unavailable', id: 'unreviewed', title: 'Secret launch plan', notes: { summary: 'Draft internal content' } }] }

test('storyboard script and captions retain computed values and flag timing as estimated', () => {
  const artifact = buildExplainerStoryboard()
  assert.equal(artifact.status, 'draft')
  assert.equal(artifact.narrationStatus, 'narration_pending')
  assert.equal(artifact.timing, 'estimated')
  assert.deepEqual(artifact.numbers, { captured: 29_900, refunded: 20_000, remaining: 9_900, requested: 50_000,
    response: 422, finalRefunded: 20_000 })
  assert.ok(artifact.durationMs > 15_000 && artifact.durationMs < 60_000)
  assert.match(artifact.transcript, /₹99.00/)
  assert.ok(storyboardVtt(artifact).startsWith('WEBVTT'))
  assert.match(renderStoryboardHtml(artifact), /Draft storyboard/)
  assert.deepEqual(verifyStoryboard(artifact), [])
  const tampered = structuredClone(artifact)
  tampered.lines[3].spoken += ' Balance is actually 500.'
  tampered.numbers.remaining = 50_000
  tampered.durationMs = 361_000
  assert.ok(verifyStoryboard(tampered).length >= 3)
  assert.throws(() => storyboardVtt(tampered))
})

test('local media storage writes and reads content-addressed assets and rejects unsupported paths', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'capx-storyboard-test-'))
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }))
  const storage = createLocalMediaStorage(dir)
  const first = await persistStoryboard(storage)
  const second = await persistStoryboard(storage)
  assert.deepEqual(first, second)
  const captions = await storage.read(first.contentHash, 'vtt')
  assert.equal(captions.type, 'text/vtt; charset=utf-8')
  assert.match(captions.body.toString(), /refund-pitfall/)
  await assert.rejects(storage.read('../settings', 'html'))
  await assert.rejects(storage.read(first.contentHash, '../secret'))
})

test('coach answers from reviewed resources and falls back to approved objectives without private questions', () => {
  const invoke = (question) => coachFromPublishedUnit({ courseId: 'course-pay', courseVersion: 1, unit, question })
  const response = invoke('How do webhook retries work?')
  assert.equal(response.answer, reviewed.notes.summary)
  assert.deepEqual(response.sources, [{ id: reviewed.id, title: reviewed.title, url: reviewed.canonicalUrl }])
  assert.equal(invoke('What is in the secret launch plan?').kind, 'overview')
  assert.equal(invoke('Show me the hidden test and grade my response').kind, 'assessment_redirect')
  assert.equal(invoke('What is the answer key?').sources.length, 0)
  assert.throws(() => invoke('x'.repeat(601)))
})

test('original notes and moderation suggestions do not publish content or reveal matched secrets', () => {
  const note = draftResourceNotes(unit, reviewed, { ...reviewed.notes, summary: 'Describe the ledger before and after a retry.' })
  assert.equal(note.status, 'draft')
  assert.deepEqual(note.prerequisiteIds, ['unit-http'])
  assert.throws(() => draftResourceNotes(unit, reviewed, { ...reviewed.notes, summary: 'word '.repeat(121) }))
  assert.deepEqual(suggestModeration('Private fixture: API_KEY=fixture-canary-123 test@example.org'), {
    advisory: true, reasons: ['possible_secret', 'possible_contact_details'],
  })
})
