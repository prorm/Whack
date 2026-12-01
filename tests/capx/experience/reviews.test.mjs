import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { scheduleCard } from '../../../scripts/capx/experience/reviews.mjs'

const { createEmptyCard, Rating } = createRequire(new URL('../../../app/package.json', import.meta.url))('ts-fsrs')

test('FSRS schedules are reproducible and distinct across the four ratings', () => {
  const at = new Date('2026-12-01T10:00:00Z')
  const card = createEmptyCard(at)
  const outcomes = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy].map((rating) => scheduleCard(card, rating, at))
  assert.ok(outcomes.every((item) => item.due > at && item.stability > 0 && item.difficulty > 0))
  assert.deepEqual(outcomes.map((item) => item.due.getTime()), outcomes.map((item) => item.due.getTime()).sort((a, b) => a - b))
  assert.deepEqual(scheduleCard(card, Rating.Good, at), outcomes[2])
  const later = new Date(at.getTime() + 7 * 86_400_000)
  assert.ok(scheduleCard(outcomes[3], Rating.Good, later, 0.95).due <= scheduleCard(outcomes[3], Rating.Good, later, 0.80).due)
})
