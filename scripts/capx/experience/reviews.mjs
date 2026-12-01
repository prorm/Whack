import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { ApiError, invalid, notFound, requireRole, uuid } from '../platform/errors.mjs'

const { createEmptyCard, fsrs, generatorParameters, Rating } = createRequire(new URL('../../../app/package.json', import.meta.url))('ts-fsrs')
const defaults = { desiredRetention: 0.90, dailyLimit: 12 }
const topics = {
  'obs.counter-reset': {
    title: 'Counter resets', variants: [
      ['The samples are 8, 13, 2, 5. What increase does the reset-adjusted estimator report?', ['10', '5', '−3'], 0],
      ['A cumulative counter drops after a rollout. Which evidence best corroborates a reset?', ['A different service became idle', 'The same instance restarted at the drop', 'The dashboard changed colors'], 1],
    ],
    explanation: 'Add the first observed value of the new counter at the drop, then continue measuring positive differences.',
  },
  'obs.cache-expiry': {
    title: 'Cache expiry', variants: [
      ['A value was written at t=10 with TTL=30. What happens at t=40?', ['Hit', 'Miss', 'TTL automatically doubles'], 1],
      ['A read makes an entry most recently used. What happens to its fixed expiry?', ['It stays unchanged', 'It resets to the read time', 'It never expires'], 0],
    ],
    explanation: 'Expiry follows the write time and TTL. Recency determines eviction order when capacity is full.',
  },
  'quick.idempotency': {
    title: 'Duplicate deliveries', variants: [
      ['A repeated delivery arrives for a payment you already recorded. Which identifier must match before you skip another credit?', ['Order status', 'Event ID', 'Amount'], 1],
      ['One order has a capture and a separate refund event. Which policy preserves both?', ['Accept only one event per order', 'Compare only amounts', 'Deduplicate by event ID'], 2],
    ],
    explanation: 'Retries repeat the event ID. Different events on the same order still need their own processing.',
  },
  'quick.backoff': {
    title: 'Capped retry delay', variants: [
      ['A retry starts at 1 second and doubles. The cap is 4 seconds. What is the fourth delay?', ['4 seconds', '8 seconds', '1 second'], 0],
      ['A retry starts at 2 seconds and doubles. The cap is 12 seconds. What is the third delay?', ['12 seconds', '4 seconds', '8 seconds'], 2],
    ],
    explanation: 'Double the base once per retry after the first, then apply the cap.',
  },
  'quick.series': {
    title: 'Series and parallel', variants: [
      ['Two identical panels are in series. What adds?', ['Voltage', 'Current', 'Neither'], 0],
      ['Two identical strings are in parallel. What adds?', ['Voltage', 'Current', 'Neither'], 1],
    ],
    explanation: 'Voltage adds in series. Current adds in parallel.',
  },
  'wo.solar-string': {
    title: 'Inverter voltage window', variants: [
      ['Which panel reading belongs in the cold maximum check?', ['Hot Vmp', 'Cold Voc', 'Rated watts'], 1],
      ['Which value determines the hot minimum string length?', ['Cold Voc', 'Rated current', 'Hot Vmp'], 2],
    ],
    explanation: 'Cold open-circuit voltage checks the maximum. Hot operating voltage checks the minimum.',
  },
  'wo.ev-load': {
    title: 'Simultaneous electrical loads', variants: [
      ['Which loads belong in the worst-case total?', ['Only the largest appliance', 'The loads that can draw at the same time', 'Only loads already measured at noon'], 1],
      ['What reduces the chance that a charger overloads a circuit?', ['Use a different time estimate', 'Ignore the existing load', 'Limit charger current based on the capacity left'], 2],
    ],
    explanation: 'The circuit sees simultaneous demand. Leave headroom for the other loads before adding charging.',
  },
  refund: {
    title: 'Remaining refund balance', variants: [
      ['A capture of ₹240 has already been refunded ₹100. How much can still be refunded?', ['₹240', '₹100', '₹140'], 2],
      ['An order captured ₹290 and has refund entries of ₹50 and ₹40. What is left?', ['₹200', '₹240', '₹290'], 0],
    ],
    explanation: 'Subtract every successful refund from the captured amount before deciding whether to accept the next one.',
  },
}

async function settingsFor(db, learnerId) {
  const { rows: [row] } = await db.query(`SELECT desired_retention AS "desiredRetention", daily_limit AS "dailyLimit"
    FROM capx_core.review_settings WHERE learner_id = $1`, [learnerId])
  return row ?? defaults
}

export function scheduleCard(state, rating, at, retention = defaults.desiredRetention) {
  const scheduler = fsrs(generatorParameters({ request_retention: retention, enable_fuzz: false }))
  return scheduler.next(state, at, rating).card
}

async function saveRating(tx, row, learnerId, rating, correct, eventId, at, retention) {
  const card = scheduleCard(row.state, rating, at, retention)
  const state = JSON.stringify(card)
  const insert = await tx.query(`INSERT INTO capx_core.review_events (learner_id, card_id, event_id, rating, answer_correct, state, at)
    VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`, [learnerId, row.id, eventId, rating, correct, state, at])
  if (!insert.rowCount) return null
  await tx.query('UPDATE capx_core.review_cards SET state = $1, due_at = $2, version = version + 1 WHERE id = $3', [state, card.due, row.id])
  return card
}

export async function queueMistake(tx, learnerId, topic, eventId, at = new Date()) {
  if (!Object.hasOwn(topics, topic)) return
  const seed = createEmptyCard(at)
  await tx.query(`INSERT INTO capx_core.review_cards (id, learner_id, concept_id, state, due_at)
    VALUES ($1, $2, $3, $4, $5) ON CONFLICT (learner_id, concept_id) DO NOTHING`,
  [randomUUID(), learnerId, topic, JSON.stringify(seed), seed.due])
  if (topic.startsWith('obs.')) return
  const { rows: [row] } = await tx.query('SELECT id, state FROM capx_core.review_cards WHERE learner_id = $1 AND concept_id = $2 FOR UPDATE', [learnerId, topic])
  await saveRating(tx, row, learnerId, Rating.Again, false, `mistake:${eventId}:${topic}`, at, (await settingsFor(tx, learnerId)).desiredRetention)
}

const question = (row) => topics[row.concept_id]?.variants[row.version % 2]

/** The learner-facing recall card for a review_cards row (no answer index). Shared with the reel feed. */
export function cardView(row) {
  const quiz = question(row)
  return quiz ? { id: row.id, conceptId: row.concept_id, title: topics[row.concept_id].title, question: quiz[0], options: quiz[1],
    expectedVersion: row.version, dueAt: new Date(row.due_at).toISOString() } : null
}

/** FSRS retrievability now, from the installed ts-fsrs, or null for a card without review history. */
export function retrievabilityOf(state, at = new Date(), retention = defaults.desiredRetention) {
  try {
    if (!state || !state.last_review) return null
    const value = fsrs(generatorParameters({ request_retention: retention, enable_fuzz: false })).get_retrievability({ ...state, due: new Date(state.due), last_review: new Date(state.last_review) }, at, false)
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null
  } catch { return null }
}

export { settingsFor as reviewSettingsFor }

export async function linkReelRecall(tx, { learnerId, cardId, impressionId, eventId, rating }) {
  const linked = await tx.query(`INSERT INTO capx_core.reel_outcomes (impression_id, learner_id, recall_event_id, recall_rating, recall_linked_at)
    SELECT i.id, i.learner_id, $4, $5, now() FROM capx_core.reel_impressions i
      WHERE i.id = $1 AND i.learner_id = $2 AND i.card_id = $3
    ON CONFLICT (impression_id) DO UPDATE SET recall_event_id = EXCLUDED.recall_event_id, recall_rating = EXCLUDED.recall_rating,
      recall_linked_at = coalesce(capx_core.reel_outcomes.recall_linked_at, now()), updated_at = now()
    WHERE capx_core.reel_outcomes.recall_event_id IS NULL OR capx_core.reel_outcomes.recall_event_id = EXCLUDED.recall_event_id`,
  [impressionId, learnerId, cardId, eventId, rating])
  if (!linked.rowCount) throw notFound()
}

export function registerReviews({ route, db, onWrongRecall }) {
  route('GET', '/learner/reviews', async ({ principal }) => {
    requireRole(principal, ['learner'])
    const config = await settingsFor(db, principal.userId)
    const { rows } = await db.query(`SELECT id, concept_id, version, due_at FROM capx_core.review_cards
      WHERE learner_id = $1 AND due_at <= now() ORDER BY due_at, id LIMIT $2`, [principal.userId, config.dailyLimit])
    const { rows: workload } = await db.query(`SELECT to_char(due_at, 'YYYY-MM-DD') AS date, count(*)::int AS count FROM capx_core.review_cards
      WHERE learner_id = $1 AND due_at >= date_trunc('day', now()) AND due_at < date_trunc('day', now()) + interval '7 days'
      GROUP BY date ORDER BY date`, [principal.userId])
    const { rows: [today] } = await db.query(`SELECT count(*)::int AS done FROM capx_core.review_events
      WHERE learner_id = $1 AND event_id LIKE 'review:%' AND at >= date_trunc('day', now())`, [principal.userId])
    const remaining = Math.max(0, config.dailyLimit - today.done)
    const items = rows.slice(0, remaining).flatMap((row) => {
      const quiz = question(row)
      return quiz ? [{ id: row.id, conceptId: row.concept_id, title: topics[row.concept_id].title, question: quiz[0], options: quiz[1],
        expectedVersion: row.version, dueAt: row.due_at.toISOString() }] : []
    })
    // Concepts the learner has already met in practice or assessment. Revision reels are offered only for these.
    const { rows: learned } = await db.query('SELECT DISTINCT concept_id FROM capx_core.review_cards WHERE learner_id = $1 ORDER BY concept_id', [principal.userId])
    return { data: { items, nextCursor: null, settings: config, reviewedToday: today.done, workload, algorithm: 'FSRS-6 · ts-fsrs 5.4.2',
      learnedConcepts: learned.map((row) => row.concept_id) } }
  })

  route('POST', '/learner/reviews/settings', async ({ principal, body }) => {
    requireRole(principal, ['learner'])
    const { desiredRetention, dailyLimit } = body
    if (typeof desiredRetention !== 'number' || desiredRetention < .8 || desiredRetention > .95
      || !Number.isInteger(dailyLimit) || dailyLimit < 10 || dailyLimit > 15) throw invalid('Choose retention from .80 to .95 and 10 to 15 reviews per day.')
    await db.query(`INSERT INTO capx_core.review_settings (learner_id, desired_retention, daily_limit) VALUES ($1, $2, $3)
      ON CONFLICT (learner_id) DO UPDATE SET desired_retention = EXCLUDED.desired_retention, daily_limit = EXCLUDED.daily_limit`,
    [principal.userId, desiredRetention, dailyLimit])
    return { data: { desiredRetention, dailyLimit } }
  })

  route('POST', '/learner/reviews/:id/rate', async ({ principal, params, body }) => {
    requireRole(principal, ['learner'])
    const id = params.id
    const impressionId = body.reelImpressionId
    if (!uuid(id) || !uuid(body.eventId) || (impressionId !== undefined && !uuid(impressionId)) || !['Again', 'Hard', 'Good', 'Easy'].includes(body.rating)
      || !Number.isInteger(body.option)) throw invalid('Answer the question and choose a rating.')
    return db.transaction(async (tx) => {
      await tx.query('SELECT id FROM capx_core.users WHERE id = $1 FOR UPDATE', [principal.userId])
      const { rows: [row] } = await tx.query('SELECT * FROM capx_core.review_cards WHERE id = $1 AND learner_id = $2 FOR UPDATE', [id, principal.userId])
      if (!row) throw notFound()
      const eventId = `review:${body.eventId}`
      const { rows: [saved] } = await tx.query('SELECT state, answer_correct, rating FROM capx_core.review_events WHERE learner_id = $1 AND card_id = $2 AND event_id = $3',
        [principal.userId, id, eventId])
      const link = (rating) => impressionId && linkReelRecall(tx, { learnerId: principal.userId, cardId: id, impressionId, eventId, rating })
      const explanation = topics[row.concept_id]?.explanation
      if (saved) {
        await link(saved.rating)
        return { data: { correct: saved.answer_correct, dueAt: saved.state.due, explanation } }
      }
      const quiz = question(row)
      if (!quiz || row.version !== body.expectedVersion || row.due_at > new Date()) throw new ApiError(409, 'STALE_REVIEW', 'This card is no longer due. Refresh the queue.')
      if (body.option < 0 || body.option >= quiz[1].length) throw invalid('Choose an available answer.')
      const config = await settingsFor(tx, principal.userId)
      const { rows: [today] } = await tx.query(`SELECT count(*)::int AS done FROM capx_core.review_events
        WHERE learner_id = $1 AND event_id LIKE 'review:%' AND at >= date_trunc('day', now())`, [principal.userId])
      if (today.done >= config.dailyLimit) throw new ApiError(429, 'DAILY_LIMIT', 'You finished today’s review limit.')
      const correct = body.option === quiz[2]
      const rating = correct ? Rating[body.rating] : Rating.Again
      const card = await saveRating(tx, row, principal.userId, rating, correct, eventId, new Date(), config.desiredRetention)
      if (!card) throw new ApiError(409, 'REVIEW_CONFLICT', 'This review event has already been used.')
      await link(rating)
      if (!correct) await onWrongRecall?.(tx, { learnerId: principal.userId, topic: row.concept_id, version: row.version, option: body.option, eventId })
      return { data: { correct, dueAt: card.due.toISOString(), explanation, stability: card.stability, difficulty: card.difficulty } }
    })
  })
}
