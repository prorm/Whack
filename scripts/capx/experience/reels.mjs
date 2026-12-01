// Reel engine service: misconception events, the recommended revision feed, reel telemetry, fresh-parameter transfer
// items, learner media preferences, human review of exact reel artifacts and outcome statistics.
// Reels never schedule or award anything. The only scheduling write is the existing FSRS rating route; this service
// merely links an impression to a review event the learner already created there.
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { CONCEPTS, conceptForTopic, isConcept, publicTransfer, RECALL_MISCONCEPTIONS, transferItem } from '../../../app/src/capx/motion/concepts.ts'
import { buildSession, chooseVariant } from '../../../app/src/capx/motion/recommender.ts'
import { GOLDEN_CONCEPT, GOLDEN_MISCONCEPTION, GOLDEN_REELS } from '../../../app/src/capx/motion/reels.ts'
import { rngFor, wilson } from '../../../app/src/capx/motion/rng.ts'
import { readableScript } from '../intelligence/ai/reel-stages.mjs'
import { contentHash, validateLesson } from '../../../app/src/capx/motion/spec.ts'
import { checkVariant, sidecarFor } from '../../../app/src/capx/motion/variants.ts'
import { ApiError, invalid, notFound, requireRole, uuid } from '../platform/errors.mjs'
import { cardView, linkReelRecall, queueMistake, retrievabilityOf, reviewSettingsFor } from './reviews.mjs'
import { reelRender } from '../reel_media.mjs'

export const REEL_POLICY = JSON.parse(readFileSync(new URL('../../../config/reel_recommender.json', import.meta.url), 'utf8'))
const PRODUCERS = new Set(['checkpoint', 'practice', 'workplace', 'trial', 'mock', 'prediction', 'recall'])
const FORMATS = ['any', 'clean', 'roast', 'pov']
const DEFAULT_PREFS = { toneMax: 0, preferredFormat: 'any', experimentConsent: false, profanityOptIn: false, version: 0 }

// ---------------------------------------------------------------- misconception_detected consumer
/**
 * Consumes `misconception_detected {learnerId, conceptId, misconceptionId, evidenceRef, sourceAttemptId}`.
 * Idempotent per learner, source attempt and concept. Also makes sure the learner has an FSRS card for the concept's
 * topic through the existing `queueMistake` path (itself idempotent per event). Returns whether this call recorded it.
 * `fsrsEventId` lets an existing producer keep its original FSRS mistake key.
 */
export async function consumeMisconception(tx, event, { producer = 'mock', fsrsEventId } = {}) {
  const { learnerId, conceptId, misconceptionId = null, evidenceRef, sourceAttemptId } = event ?? {}
  if (!uuid(learnerId) || !isConcept(conceptId) || typeof sourceAttemptId !== 'string' || !sourceAttemptId || sourceAttemptId.length > 200
    || typeof evidenceRef !== 'string' || evidenceRef.length > 200 || !PRODUCERS.has(producer)) throw invalid('The misconception event is malformed.')
  const concept = CONCEPTS[conceptId]
  if (misconceptionId !== null && !concept.misconceptions.some((item) => item.id === misconceptionId)) throw invalid('The misconception does not belong to this concept.')
  const inserted = await tx.query(`INSERT INTO capx_core.reel_misconception_events (id, learner_id, concept_id, misconception_id, evidence_ref, source_attempt_id, producer)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (learner_id, source_attempt_id, concept_id) DO NOTHING`,
  [randomUUID(), learnerId, conceptId, misconceptionId, evidenceRef, sourceAttemptId, producer])
  if (inserted.rowCount && producer !== 'prediction' && producer !== 'recall') {
    await queueMistake(tx, learnerId, concept.reviewTopic, fsrsEventId ?? sourceAttemptId)
  }
  return { recorded: inserted.rowCount === 1 }
}

export async function recordRecallMistake(tx, { learnerId, topic, version, option, eventId }) {
  const misconceptionId = RECALL_MISCONCEPTIONS[topic]?.[version % 2]?.[option]
  const concept = conceptForTopic(topic)
  if (!misconceptionId || !concept) return
  await consumeMisconception(tx, { learnerId, conceptId: concept.id, misconceptionId,
    evidenceRef: `recall:${topic}`, sourceAttemptId: eventId }, { producer: 'recall' })
}

/** For existing producers that know only a review topic: map it to a concept (or keep the plain FSRS path). */
export async function reportMistake(tx, { learnerId, topic, misconceptionId = null, evidenceRef, sourceAttemptId, producer, fsrsEventId }) {
  const concept = conceptForTopic(topic)
  if (!concept) return queueMistake(tx, learnerId, topic, fsrsEventId ?? sourceAttemptId)
  return consumeMisconception(tx, { learnerId, conceptId: concept.id, misconceptionId, evidenceRef, sourceAttemptId }, { producer, fsrsEventId })
}

// ---------------------------------------------------------------- catalogue
/** Registers a validated variant as pending human review. Never approves anything. Returns the artifact hash. */
export async function registerVariant(db, spec, meta) {
  const sidecar = sidecarFor(spec, meta)
  const errors = checkVariant(spec, sidecar)
  if (errors.length) throw invalid(`The reel variant failed its checks: ${errors.slice(0, 5).join(' ')}`)
  await db.query(`INSERT INTO capx_core.reel_variants (artifact_hash, lesson_id, family_id, concept_id, misconception_id, format, tone_level, characters,
      fact_pack_hash, prediction_hash, transfer_pool_id, editorial_prior, course_id, course_version, spec, origin, model, prompt_version)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) ON CONFLICT (artifact_hash) DO NOTHING`,
  [sidecar.artifactHash, sidecar.lessonId, sidecar.familyId, sidecar.conceptId, sidecar.misconceptionId, sidecar.format, sidecar.toneLevel,
    JSON.stringify(sidecar.characters), sidecar.factPackHash, sidecar.predictionHash, sidecar.transferPoolId, sidecar.editorialPrior,
    spec.binding.courseId, meta.courseVersion ?? null, JSON.stringify(spec), spec.provenance.origin === 'model-draft' ? 'model-draft' : 'authored',
    spec.provenance.model, spec.provenance.promptVersion])
  return sidecar.artifactHash
}

const catalogs = new WeakMap()
/** Golden authored reels are catalogued once per database handle, pending review. */
export function ensureGoldenCatalog(db) {
  if (!catalogs.has(db)) {
    catalogs.set(db, (async () => {
      for (const { build, format, toneLevel } of Object.values(GOLDEN_REELS)) {
        await registerVariant(db, build(), { conceptId: GOLDEN_CONCEPT, misconceptionId: GOLDEN_MISCONCEPTION, format, toneLevel, editorialPrior: 0.7 })
      }
    })().catch((error) => { catalogs.delete(db); throw error }))
  }
  return catalogs.get(db)
}

/** Records a reviewer's decision on one exact artifact. actorKind 'rehearsal' is for scripted test runs only. */
export async function decideVariant(db, { artifactHash, reviewerId, decision, reason, actorKind = 'human', editorialOverride = false }) {
  if (!/^[a-f0-9]{64}$/.test(artifactHash ?? '') || !['approved', 'changes_requested', 'retired'].includes(decision)
    || !['human', 'rehearsal'].includes(actorKind)
    || typeof reason !== 'string' || reason.trim().length < 10 || reason.length > 1000) throw invalid('Choose a decision and give a reason of at least ten characters.')
  return db.transaction(async (tx) => {
    const { rows: [row] } = await tx.query('SELECT * FROM capx_core.reel_variants WHERE artifact_hash = $1 FOR UPDATE', [artifactHash])
    if (!row) throw notFound()
    if (decision === 'approved') {
      // Re-check the exact stored artifact against today's validator, tone lint and fact pack before approving.
      const spec = row.spec
      if (contentHash(spec) !== artifactHash) throw new ApiError(409, 'ARTIFACT_DRIFT', 'The stored spec no longer matches its hash.')
      const errors = checkVariant(spec, rowSidecar(row))
      if (errors.length) throw new ApiError(422, 'VARIANT_CHECKS', `This reel fails its checks: ${errors.slice(0, 3).join(' ')}`)
      if (row.origin === 'model-draft' && (actorKind !== 'human' || !(await reelRender(row.lesson_id, artifactHash, { requireQa: true })))) {
        throw new ApiError(409, 'REEL_PREVIEW_QA', 'Render this exact candidate and pass Layer A preview checks before H3 approval.')
      }
      if (row.origin === 'model-draft' && row.editorial_prior < 0.8) {
        if (editorialOverride !== true) throw new ApiError(409, 'REEL_EDITORIAL_REVIEW', 'Confirm the editorial exception and explain your decision for this score below 80.')
        reason = `Editorial exception below 80/100. ${reason.trim()}`
        if (reason.length > 1000) throw invalid('Keep the editorial exception reason under 965 characters.')
      }
    }
    await tx.query(`INSERT INTO capx_core.reel_variant_reviews (id, artifact_hash, reviewer_id, decision, reason, actor_kind) VALUES ($1,$2,$3,$4,$5,$6)`,
      [randomUUID(), artifactHash, reviewerId, decision, reason.trim(), actorKind])
    await tx.query('UPDATE capx_core.reel_variants SET status = $2 WHERE artifact_hash = $1', [artifactHash, decision === 'retired' ? 'retired' : decision])
    return { artifactHash, status: decision, actorKind }
  })
}

const rowSidecar = (row) => ({ schema: 'capable.reel-variant/1', artifactHash: row.artifact_hash, lessonId: row.lesson_id, familyId: row.family_id, conceptId: row.concept_id,
  misconceptionId: row.misconception_id, format: row.format, toneLevel: row.tone_level, characters: row.characters, factPackHash: row.fact_pack_hash,
  predictionHash: row.prediction_hash, transferPoolId: row.transfer_pool_id, editorialPrior: row.editorial_prior })

// ---------------------------------------------------------------- preferences
async function prefsFor(db, learnerId) {
  const { rows: [row] } = await db.query('SELECT * FROM capx_core.learner_media_prefs WHERE learner_id = $1', [learnerId])
  return row ? { toneMax: row.tone_max, preferredFormat: row.preferred_format, experimentConsent: row.experiment_consent,
    profanityOptIn: Boolean(row.profanity_opt_in_at), version: row.version } : DEFAULT_PREFS
}

// ---------------------------------------------------------------- session
async function variantsFor(db, learnerId, conceptId) {
  const { rows } = await db.query(`SELECT v.artifact_hash, v.lesson_id, v.concept_id, v.misconception_id, v.format, v.tone_level, v.editorial_prior, v.status,
      v.course_id, v.course_version, v.spec, v.origin, e.course_version AS enrolled_version,
      count(t.id) FILTER (WHERE t.answered_at IS NOT NULL AND NOT t.delayed)::int AS trials,
      count(t.id) FILTER (WHERE t.correct AND NOT t.delayed)::int AS successes
    FROM capx_core.reel_variants v
    LEFT JOIN capx_core.enrollments e ON e.learner_id = $1 AND e.course_id = v.course_id
    LEFT JOIN capx_core.reel_transfer_items t ON t.artifact_hash = v.artifact_hash
    WHERE v.concept_id = $2 AND v.status <> 'retired'
    GROUP BY v.artifact_hash, e.course_version`, [learnerId, conceptId])
  return Promise.all(rows.map(async (row) => ({ artifactHash: row.artifact_hash, lessonId: row.lesson_id, conceptId: row.concept_id, misconceptionId: row.misconception_id,
    format: row.format, toneLevel: row.tone_level, editorialPrior: row.editorial_prior, approved: row.status === 'approved',
    editionCompatible: row.course_version === null || row.course_version === row.enrolled_version,
    playable: row.status === 'approved' && validateLesson(row.spec).ok && contentHash(row.spec) === row.artifact_hash &&
      (row.origin !== 'model-draft' || Boolean(await reelRender(row.lesson_id, row.artifact_hash, { narrated: true }))),
    successes: row.successes, trials: row.trials, spec: row.spec })))
}

async function buildFeed(tx, learnerId, sessionKey, includeExtras) {
  const now = new Date()
  const settings = await reviewSettingsFor(tx, learnerId)
  const { rows: [today] } = await tx.query(`SELECT count(*)::int AS done FROM capx_core.review_events
    WHERE learner_id = $1 AND event_id LIKE 'review:%' AND at >= date_trunc('day', now())`, [learnerId])
  const remaining = Math.max(0, settings.dailyLimit - today.done)
  const topics = Object.values(CONCEPTS).map((concept) => concept.reviewTopic)
  const { rows: cards } = await tx.query('SELECT * FROM capx_core.review_cards WHERE learner_id = $1 AND concept_id = ANY($2)', [learnerId, topics])
  const { rows: misses } = await tx.query(`SELECT DISTINCT ON (m.concept_id) m.concept_id, m.misconception_id, extract(epoch FROM now() - m.created_at) / 3600 AS age
    FROM capx_core.reel_misconception_events m WHERE m.learner_id = $1 AND m.created_at > now() - interval '30 days'
    AND NOT EXISTS (SELECT 1 FROM capx_core.reel_transfer_items t JOIN capx_core.reel_impressions i ON i.id=t.impression_id
      WHERE t.learner_id=m.learner_id AND t.concept_id=m.concept_id AND t.correct AND NOT t.delayed AND t.answered_at >= m.created_at
        AND i.shown_misconception_id IS NOT DISTINCT FROM m.misconception_id)
    ORDER BY m.concept_id, m.created_at DESC, m.id DESC`, [learnerId])
  const { rows: exposures } = await tx.query(`SELECT concept_id, artifact_hash, extract(epoch FROM now() - created_at) / 3600 AS age FROM capx_core.reel_impressions
    WHERE learner_id = $1 AND item_kind = 'reel' AND created_at > now() - interval '7 days' ORDER BY created_at DESC LIMIT 60`, [learnerId])
  const { rows: enrolled } = await tx.query('SELECT course_id FROM capx_core.enrollments WHERE learner_id = $1', [learnerId])
  const courses = new Set(enrolled.map((row) => row.course_id))
  const candidates = Object.values(CONCEPTS).map((concept) => {
    const card = cards.find((row) => row.concept_id === concept.reviewTopic)
    const miss = misses.find((row) => row.concept_id === concept.id)
    return { conceptId: concept.id, title: concept.title, module: concept.module, reviewTopic: concept.reviewTopic, studied: Boolean(card),
      cardId: card?.id ?? null, due: Boolean(card && card.due_at <= now), retrievability: card ? retrievabilityOf(card.state, now, settings.desiredRetention) : null,
      misconception: miss ? { id: miss.misconception_id, ageHours: Number(miss.age) } : null,
      roleRelevance: courses.has(concept.binding.courseId) ? 1 : 0.5,
      exposureAgesHours: exposures.filter((row) => row.concept_id === concept.id).map((row) => Number(row.age)) }
  })
  const session = buildSession(candidates, { remaining, includeExtras }, REEL_POLICY)
  const prefs = await prefsFor(tx, learnerId)
  const recentHashes = exposures.map((row) => row.artifact_hash).filter(Boolean)
  let stored = 0
  for (const [position, { ranked, extra }] of session.entries()) {
    const candidate = ranked.candidate
    const card = cards.find((row) => row.id === candidate.cardId)
    const variants = await variantsFor(tx, learnerId, candidate.conceptId)
    const choice = chooseVariant(variants, { shownMisconception: candidate.misconception?.id ?? null, recentHashes, seed: `${learnerId}:${sessionKey}:${position}` },
      { toneMax: prefs.toneMax, preferredFormat: prefs.preferredFormat, experimentConsent: prefs.experimentConsent }, REEL_POLICY)
    const kind = choice.chosen ? 'reel' : 'text-card'
    // Without an approved reel and without a due card there is nothing honest to show for this concept.
    if (kind === 'text-card' && !(candidate.due && card)) continue
    const id = randomUUID()
    const chosen = choice.chosen
    const rest = choice
    await tx.query(`INSERT INTO capx_core.reel_impressions (id, learner_id, session_key, position, concept_id, card_id, artifact_hash, item_kind, due, extra,
        reason, variant_reason, concept_breakdown, variant_breakdown, filtered, propensity, arm, policy_version, shown_misconception_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
    [id, learnerId, sessionKey, stored++, candidate.conceptId, candidate.due ? candidate.cardId : null, chosen?.variant.artifactHash ?? null, kind, candidate.due, extra,
      ranked.reason, chosen ? rest.reason : null, JSON.stringify(ranked.breakdown), chosen ? JSON.stringify(chosen.breakdown) : null, JSON.stringify(rest.filtered),
      chosen ? rest.propensity : null, chosen ? rest.arm : null, REEL_POLICY.version, candidate.misconception?.id ?? null])
    if (chosen) recentHashes.unshift(chosen.variant.artifactHash)
  }
  return { remaining }
}

// Recheck eligibility when a saved impression is replayed after a preference, edition, or review change.
const impressionVariant = `LEFT JOIN capx_core.reel_variants v ON v.artifact_hash = i.artifact_hash AND v.status = 'approved'
    AND v.tone_level <= coalesce((SELECT tone_max FROM capx_core.learner_media_prefs WHERE learner_id = i.learner_id), 0)
    AND (v.course_version IS NULL OR EXISTS (SELECT 1 FROM capx_core.enrollments e
      WHERE e.learner_id = i.learner_id AND e.course_id = v.course_id AND e.course_version = v.course_version))`

async function feedView(db, learnerId, sessionKey) {
  const { rows } = await db.query(`SELECT i.*, v.artifact_hash AS eligible_hash, v.spec, v.format, v.tone_level, v.lesson_id, v.origin,
      rc.concept_id AS card_topic, rc.version AS card_version, rc.due_at AS card_due,
      o.prediction_choice, o.prediction_correct, o.recall_event_id, o.completed_at, t.id AS transfer_id,
      (SELECT r.actor_kind FROM capx_core.reel_variant_reviews r WHERE r.artifact_hash = i.artifact_hash AND r.decision = 'approved' ORDER BY r.decided_at DESC LIMIT 1) AS approval_kind
    FROM capx_core.reel_impressions i
    ${impressionVariant}
    LEFT JOIN capx_core.review_cards rc ON rc.id = i.card_id
    LEFT JOIN capx_core.reel_outcomes o ON o.impression_id = i.id
    LEFT JOIN capx_core.reel_transfer_items t ON t.impression_id = i.id AND NOT t.delayed
    WHERE i.learner_id = $1 AND i.session_key = $2 ORDER BY i.position`, [learnerId, sessionKey])
  await Promise.all(rows.map(async (row) => {
    if (!row.eligible_hash) return
    row.narrated = Boolean(await reelRender(row.lesson_id, row.eligible_hash, { narrated: true }))
    if (row.origin === 'model-draft' && !row.narrated) row.eligible_hash = null
  }))
  const now = new Date()
  return rows.filter((row) => row.eligible_hash || row.recall_event_id || row.card_due <= now && row.card_topic).map((row) => ({
    impressionId: row.id, kind: row.eligible_hash ? 'reel' : 'text-card', conceptId: row.concept_id, title: CONCEPTS[row.concept_id]?.title ?? row.concept_id, due: row.due, extra: row.extra,
    reason: row.reason, conceptBreakdown: row.concept_breakdown, policyVersion: row.policy_version,
    card: row.card_id && row.card_topic && (row.recall_event_id || row.card_due <= now)
      ? cardView({ id: row.card_id, concept_id: row.card_topic, version: row.card_version, due_at: row.card_due }) : null,
    variant: row.eligible_hash ? { artifactHash: row.eligible_hash, lessonId: row.lesson_id, format: row.format, toneLevel: row.tone_level, origin: row.origin,
      narrated: row.narrated, approvalKind: row.approval_kind, spec: row.spec,
      reason: row.variant_reason, breakdown: row.variant_breakdown, propensity: row.propensity, arm: row.arm, filtered: row.filtered } : null,
    progress: { predicted: row.prediction_choice !== null, predictionCorrect: row.prediction_correct, recallLinked: Boolean(row.recall_event_id), completed: Boolean(row.completed_at),
      transferIssued: Boolean(row.transfer_id) },
  }))
}

async function ownImpression(db, learnerId, id) {
  if (!uuid(id)) throw notFound()
  const { rows: [row] } = await db.query(`SELECT i.*, v.spec FROM capx_core.reel_impressions i ${impressionVariant}
    WHERE i.id = $1 AND i.learner_id = $2`, [id, learnerId])
  if (!row) throw notFound()
  return row
}

export async function lookupReelMedia(db, principal, { mode, id }) {
  if (mode === 'review') {
    requireRole(principal, ['mentor', 'admin'])
    if (!/^[a-f0-9]{64}$/u.test(id)) return null
    const { rows: [row] } = await db.query('SELECT spec FROM capx_core.reel_variants WHERE artifact_hash=$1', [id])
    return row ? { spec: row.spec, artifactHash: id } : null
  }
  requireRole(principal, ['learner'])
  const row = await ownImpression(db, principal.userId, id)
  return row.spec ? { spec: row.spec, artifactHash: row.artifact_hash } : null
}

const ensureOutcome = (tx, impression) => tx.query(`INSERT INTO capx_core.reel_outcomes (impression_id, learner_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [impression.id, impression.learner_id])
const transferResult = (row, choice) => ({ choice: row.choice, correct: row.correct, correctOption: row.item.options[row.answer_index].text,
  explanation: row.item.explanation, replayed: row.choice !== choice, practiceOnly: true })

// ---------------------------------------------------------------- routes
export function registerReels({ route, db }) {
  route('GET', '/learner/reels/prefs', async ({ principal }) => {
    requireRole(principal, ['learner'])
    return { data: await prefsFor(db, principal.userId) }
  })

  route('POST', '/learner/reels/prefs', async ({ principal, body }) => {
    requireRole(principal, ['learner'])
    const { toneMax, preferredFormat, experimentConsent, profanityOptIn, expectedVersion } = body ?? {}
    if (![0, 1, 2].includes(toneMax) || !FORMATS.includes(preferredFormat) || typeof experimentConsent !== 'boolean' || typeof profanityOptIn !== 'boolean'
      || !Number.isInteger(expectedVersion)) throw invalid('Choose a tone, a style and your experiment preference.')
    if (toneMax === 2 && !profanityOptIn) throw invalid('Mild swearing needs an explicit opt-in.')
    return db.transaction(async (tx) => {
      await tx.query('SELECT id FROM capx_core.users WHERE id = $1 FOR UPDATE', [principal.userId])
      const { rows: [current] } = await tx.query('SELECT version FROM capx_core.learner_media_prefs WHERE learner_id = $1', [principal.userId])
      if ((current?.version ?? 0) !== expectedVersion) throw new ApiError(409, 'STALE_PREFERENCES', 'Your preferences changed elsewhere. Reload and try again.')
      await tx.query(`INSERT INTO capx_core.learner_media_prefs (learner_id, tone_max, preferred_format, profanity_opt_in_at, experiment_consent, consent_changed_at)
        VALUES ($1,$2,$3,CASE WHEN $4 THEN now() END,$5,now())
        ON CONFLICT (learner_id) DO UPDATE SET tone_max = EXCLUDED.tone_max, preferred_format = EXCLUDED.preferred_format,
          profanity_opt_in_at = CASE WHEN $4 THEN coalesce(capx_core.learner_media_prefs.profanity_opt_in_at, now()) END,
          consent_changed_at = CASE WHEN capx_core.learner_media_prefs.experiment_consent <> EXCLUDED.experiment_consent THEN now() ELSE capx_core.learner_media_prefs.consent_changed_at END,
          experiment_consent = EXCLUDED.experiment_consent, version = capx_core.learner_media_prefs.version + 1, updated_at = now()`,
      [principal.userId, toneMax, preferredFormat, profanityOptIn && toneMax === 2, experimentConsent])
      return { data: await prefsFor(tx, principal.userId) }
    })
  })

  // Builds (or replays) one recommended session. Idempotent per session key: a replay returns the same items.
  route('POST', '/learner/reels/session', async ({ principal, body }) => {
    requireRole(principal, ['learner'])
    const sessionKey = body?.sessionKey
    if (typeof sessionKey !== 'string' || !/^[\w-]{12,100}$/.test(sessionKey)) throw invalid('Include a session key.')
    await ensureGoldenCatalog(db)
    let remaining = null
    await db.transaction(async (tx) => {
      await tx.query('SELECT id FROM capx_core.users WHERE id = $1 FOR UPDATE', [principal.userId])
      const { rows: [existing] } = await tx.query('SELECT 1 FROM capx_core.reel_impressions WHERE learner_id = $1 AND session_key = $2 LIMIT 1', [principal.userId, sessionKey])
      if (!existing) remaining = (await buildFeed(tx, principal.userId, sessionKey, body.includeExtras === true)).remaining
    })
    const items = await feedView(db, principal.userId, sessionKey)
    const { rows: learned } = await db.query('SELECT count(*)::int AS n FROM capx_core.review_cards WHERE learner_id = $1', [principal.userId])
    return { data: { sessionKey, items, policyVersion: REEL_POLICY.version, remainingToday: remaining, studiedConcepts: learned[0].n,
      empty: items.length ? null : learned[0].n ? 'No recommendations are available in this session. Refresh or choose extra practice.' : 'Reels appear after you practise a concept.' } }
  })

  // Telemetry only: start, completion and watch time. Never evidence, never scheduling.
  route('POST', '/learner/reels/impressions/:id/progress', async ({ principal, params, body }) => {
    requireRole(principal, ['learner'])
    const impression = await ownImpression(db, principal.userId, params.id)
    if (!impression.spec) throw notFound()
    const durationMs = Math.round(impression.spec.scenes.reduce((sum, scene) => sum + scene.durationInFrames, 0) * 1000 / impression.spec.fps)
    const watchMs = Number.isInteger(body?.watchMs) ? Math.min(durationMs, Math.max(0, body.watchMs)) : 0
    await ensureOutcome(db, impression)
    await db.query(`UPDATE capx_core.reel_outcomes SET started_at = coalesce(started_at, now()),
        completed_at = CASE WHEN $2 THEN coalesce(completed_at, now()) ELSE completed_at END, watch_ms = GREATEST(coalesce(watch_ms, 0), $3), updated_at = now()
      WHERE impression_id = $1`, [impression.id, body?.completed === true, watchMs])
    return { data: { recorded: true } }
  })

  // The learner's prediction. The server binds the correct answer and the counterfactual branch from the stored spec.
  route('POST', '/learner/reels/impressions/:id/prediction', async ({ principal, params, body }) => {
    requireRole(principal, ['learner'])
    return db.transaction(async (tx) => {
      const impression = await ownImpression(tx, principal.userId, params.id)
      if (!impression.spec) throw invalid('This item has no reel prediction.')
      const scene = impression.spec.scenes.find((item) => item.component === 'prediction')
      const choice = body?.choice
      if (!scene || !Number.isInteger(choice) || choice < 0 || choice >= scene.props.choices.length) throw invalid('Choose one of the answers.')
      const correct = choice === scene.props.answerIndex
      const branch = correct ? null : scene.props.branches?.find((item) => item.choice === choice)
      await ensureOutcome(tx, impression)
      const updated = await tx.query(`UPDATE capx_core.reel_outcomes SET prediction_choice = $2, prediction_branch = $3, prediction_correct = $4, predicted_at = now(), updated_at = now()
        WHERE impression_id = $1 AND prediction_choice IS NULL`, [impression.id, choice, branch?.scene ?? null, correct])
      if (updated.rowCount && branch) {
        await consumeMisconception(tx, { learnerId: principal.userId, conceptId: impression.concept_id, misconceptionId: branch.misconceptionId,
          evidenceRef: `reel:${impression.id}`, sourceAttemptId: `prediction:${impression.id}` }, { producer: 'prediction' })
      }
      const { rows: [saved] } = await tx.query('SELECT prediction_choice, prediction_branch, prediction_correct FROM capx_core.reel_outcomes WHERE impression_id = $1', [impression.id])
      return { data: { choice: saved.prediction_choice, correct: saved.prediction_correct, branchScene: saved.prediction_branch,
        misconceptionId: scene.props.branches?.find((item) => item.choice === saved.prediction_choice)?.misconceptionId ?? null,
        replayed: saved.prediction_choice !== choice } }
    })
  })

  // Links an impression to the FSRS review event the learner made through /learner/reviews/:id/rate. Creates nothing.
  route('POST', '/learner/reels/impressions/:id/recall', async ({ principal, params, body }) => {
    requireRole(principal, ['learner'])
    const impression = await ownImpression(db, principal.userId, params.id)
    if (!impression.card_id || !uuid(body?.eventId)) throw invalid('This reel has no due recall card to link.')
    const { rows: [event] } = await db.query(`SELECT event_id, rating FROM capx_core.review_events WHERE learner_id = $1 AND card_id = $2 AND event_id = $3`,
      [principal.userId, impression.card_id, `review:${body.eventId}`])
    if (!event) throw new ApiError(409, 'RECALL_NOT_FOUND', 'Rate the recall question first.')
    await linkReelRecall(db, { learnerId: principal.userId, cardId: impression.card_id, impressionId: impression.id, eventId: event.event_id, rating: event.rating })
    return { data: { linked: true } }
  })

  route('GET', '/learner/reels/follow-ups', async ({ principal }) => {
    requireRole(principal, ['learner'])
    const { rows } = await db.query(`SELECT i.id, i.concept_id FROM capx_core.reel_impressions i ${impressionVariant}
      JOIN capx_core.reel_transfer_items immediate ON immediate.impression_id=i.id AND NOT immediate.delayed
      LEFT JOIN capx_core.reel_transfer_items delayed ON delayed.impression_id=i.id AND delayed.delayed
      WHERE i.learner_id=$1 AND v.status='approved' AND immediate.answered_at <= now() - interval '24 hours' AND delayed.answered_at IS NULL
      ORDER BY immediate.answered_at DESC LIMIT 6`, [principal.userId])
    return { data: { items: rows.map(row => ({ impressionId: row.id, title: CONCEPTS[row.concept_id]?.title ?? row.concept_id })) } }
  })

  // Issues the fresh-parameter transfer item for this impression (idempotent). Parameters and answer stay here.
  route('POST', '/learner/reels/impressions/:id/transfer', async ({ principal, params, body }) => {
    requireRole(principal, ['learner'])
    const delayed = body?.delayed === true
    return db.transaction(async (tx) => {
      // Serialise concurrent requests for a learner so different impressions cannot reuse transfer parameters.
      await tx.query('SELECT id FROM capx_core.users WHERE id = $1 FOR UPDATE', [principal.userId])
      const impression = await ownImpression(tx, principal.userId, params.id)
      if (!impression.spec) throw notFound()
      const { rows: [progress] } = await tx.query('SELECT completed_at FROM capx_core.reel_outcomes WHERE impression_id = $1', [impression.id])
      if (!progress?.completed_at) throw new ApiError(409, 'REEL_INCOMPLETE', 'Finish the reel to try the fresh problem.')
      if (delayed) {
        const { rows: [ready] } = await tx.query(`SELECT 1 FROM capx_core.reel_transfer_items
          WHERE impression_id=$1 AND NOT delayed AND answered_at <= now() - interval '24 hours'`, [impression.id])
        if (!ready) throw new ApiError(409, 'TRANSFER_NOT_DUE', 'The follow-up opens 24 hours after you answer the first fresh problem.')
      }
      const { rows: [existing] } = await tx.query('SELECT * FROM capx_core.reel_transfer_items WHERE impression_id = $1 AND delayed = $2', [impression.id, delayed])
      if (existing) return { data: { id: existing.id, ...publicTransfer(existing.item), result: existing.answered_at ? transferResult(existing, existing.choice) : null } }
      const exclude = Object.values(impression.spec.simulators).map((entry) => entry.params)
      const { rows: prior } = await tx.query('SELECT item FROM capx_core.reel_transfer_items WHERE learner_id = $1 AND concept_id = $2', [principal.userId, impression.concept_id])
      const seed = `${principal.userId}:${impression.id}:${delayed ? 'delayed' : 'immediate'}`
      const item = transferItem(impression.concept_id, seed, [...exclude, ...prior.map((row) => row.item.params)])
      const id = randomUUID()
      await tx.query(`INSERT INTO capx_core.reel_transfer_items (id, impression_id, learner_id, concept_id, artifact_hash, seed, item, answer_index, delayed)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, impression.id, principal.userId, impression.concept_id, impression.artifact_hash, item.seed, JSON.stringify(item), item.answerIndex, delayed])
      return { data: { id, ...publicTransfer(item), result: null } }
    })
  })

  route('POST', '/learner/reels/transfer/:id/answer', async ({ principal, params, body }) => {
    requireRole(principal, ['learner'])
    if (!uuid(params.id)) throw notFound()
    return db.transaction(async (tx) => {
      const { rows: [row] } = await tx.query('SELECT * FROM capx_core.reel_transfer_items WHERE id = $1 AND learner_id = $2 FOR UPDATE', [params.id, principal.userId])
      if (!row) throw notFound()
      const choice = body?.choice
      if (!Number.isInteger(choice) || choice < 0 || choice >= row.item.options.length) throw invalid('Choose one of the answers.')
      if (row.answered_at === null) {
        await tx.query('UPDATE capx_core.reel_transfer_items SET choice = $2, correct = $3, chosen_misconception_id = $4, answered_at = now() WHERE id = $1',
          [row.id, choice, choice === row.answer_index, row.item.options[choice].misconceptionId])
      }
      const { rows: [saved] } = await tx.query('SELECT choice, correct FROM capx_core.reel_transfer_items WHERE id = $1', [row.id])
      return { data: transferResult({ ...row, ...saved }, choice) }
    })
  })

  // ---- reviewer: exact-artifact decisions (mentor or admin, signed-in human session)
  route('GET', '/mentor/reels/variants', async ({ principal }) => {
    requireRole(principal, ['mentor', 'admin'])
    await ensureGoldenCatalog(db)
    const { rows } = await db.query(`SELECT v.*, (SELECT json_agg(r ORDER BY r.decided_at DESC) FROM (SELECT decision, reason, actor_kind, decided_at FROM capx_core.reel_variant_reviews
        WHERE artifact_hash = v.artifact_hash) r) AS reviews FROM capx_core.reel_variants v ORDER BY v.concept_id, v.created_at`)
    return { data: { items: await Promise.all(rows.map(async (row) => ({ artifactHash: row.artifact_hash, lessonId: row.lesson_id, familyId: row.family_id, conceptId: row.concept_id,
      misconceptionId: row.misconception_id, format: row.format, toneLevel: row.tone_level, origin: row.origin, model: row.model, promptVersion: row.prompt_version,
      previewReady: Boolean(await reelRender(row.lesson_id, row.artifact_hash, { requireQa: row.origin === 'model-draft' })),
      editorialScore: row.origin === 'model-draft' ? Math.round(row.editorial_prior * 100) : null,
      narrated: Boolean(await reelRender(row.lesson_id, row.artifact_hash, { narrated: true })),
      status: row.status, spec: row.spec, checks: checkVariant(row.spec, rowSidecar(row)), reviews: row.reviews ?? [] }))) } }
  })

  route('POST', '/mentor/reels/variants/:hash/decision', async ({ principal, params, body }) => {
    requireRole(principal, ['mentor', 'admin'])
    return { data: await decideVariant(db, { artifactHash: params.hash, reviewerId: principal.userId, decision: body?.decision, reason: body?.reason,
      editorialOverride: body?.editorialOverride, actorKind: 'human' }) }
  })

  // ---- gate H2: blinded benchmark of model-drafted scripts. Writer, model and critic scores stay hidden until this
  // reviewer has submitted a selection; order is shuffled per reviewer. A vote records a human selection only.
  route('GET', '/mentor/reels/benchmark', async ({ principal, query }) => {
    requireRole(principal, ['mentor', 'admin'])
    const { rows: [run] } = query.runId
      ? await db.query('SELECT * FROM capx_core.reel_benchmark_runs WHERE id = $1', [query.runId])
      : await db.query('SELECT * FROM capx_core.reel_benchmark_runs ORDER BY (mode = \'live\') DESC, created_at DESC LIMIT 1')
    if (!run) return { data: { run: null, candidates: [], voted: false } }
    const { rows: [vote] } = await db.query('SELECT * FROM capx_core.reel_benchmark_votes WHERE run_id = $1 AND reviewer_id = $2', [run.id, principal.userId])
    const { rows } = await db.query('SELECT * FROM capx_core.reel_benchmark_candidates WHERE run_id = $1', [run.id])
    const rng = rngFor(`${run.id}:${principal.userId}`)
    const order = rows.map((row) => ({ row, key: rng() })).sort((a, b) => a.key - b.key).map((item) => item.row)
    return { data: { run: { id: run.id, mode: run.mode, createdAt: run.created_at, finished: Boolean(run.finished_at) }, voted: Boolean(vote),
      vote: vote ? { selected: vote.selected, ratings: vote.ratings, note: vote.note, at: vote.created_at } : null,
      candidates: order.map((row) => ({ id: row.id, label: row.blind_label, conceptId: row.concept_id, title: CONCEPTS[row.concept_id]?.title ?? row.concept_id, format: row.format,
        toneLevel: row.tone_level, status: row.status, errors: row.errors, script: row.spec ? readableScript(row.spec) : null,
        // Blind preview: the provenance that names the writer is masked until this reviewer has voted.
        spec: row.spec ? (vote ? row.spec : { ...row.spec, provenance: { ...row.spec.provenance, model: 'hidden-until-vote', promptVersion: 'hidden-until-vote' } }) : null,
        ...(vote ? { revealed: { writer: row.writer_stage, model: row.model, promptVersion: row.prompt_version, critic: row.critic, criticModel: row.critic_model, repairs: row.repairs,
          usage: row.usage, fallback: row.fallback } } : {}) })) } }
  })

  route('POST', '/mentor/reels/benchmark/vote', async ({ principal, body }) => {
    requireRole(principal, ['mentor', 'admin'])
    const { runId, selected, ratings = {}, note = '' } = body ?? {}
    if (typeof runId !== 'string' || !Array.isArray(selected) || selected.length !== 3 || new Set(selected).size !== 3 || !selected.every(uuid)
      || typeof ratings !== 'object' || Array.isArray(ratings) || Object.entries(ratings).some(([id, value]) => !uuid(id) || ![1, 2, 3, 4, 5].includes(value))
      || typeof note !== 'string' || note.length > 2000) throw invalid('Select exactly three scripts; ratings are 1 to 5.')
    const { rows } = await db.query(`SELECT c.id FROM capx_core.reel_benchmark_candidates c JOIN capx_core.reel_benchmark_runs r ON r.id = c.run_id
      WHERE c.run_id = $1 AND r.finished_at IS NOT NULL AND c.status = 'valid' AND c.id = ANY($2)`, [runId, [...new Set([...selected, ...Object.keys(ratings)])]])
    if (rows.length !== new Set([...selected, ...Object.keys(ratings)]).size) throw invalid('Use a finished benchmark and select or rate only scripts that passed the deterministic checks.')
    const inserted = await db.query(`INSERT INTO capx_core.reel_benchmark_votes (id, run_id, reviewer_id, actor_kind, selected, ratings, note) VALUES ($1,$2,$3,'human',$4,$5,$6)
      ON CONFLICT (run_id, reviewer_id) DO NOTHING`, [randomUUID(), runId, principal.userId, JSON.stringify(selected), JSON.stringify(ratings), note])
    if (!inserted.rowCount) throw new ApiError(409, 'ALREADY_VOTED', 'You already submitted a selection for this run.')
    return { data: { recorded: true } }
  })

  // ---- admin: Layer C outcomes with n and intervals. Never a learner-level view.
  route('GET', '/admin/reels/outcomes', async ({ principal }) => {
    requireRole(principal, ['admin', 'mentor'])
    return { data: await outcomeStats(db) }
  })
}

export async function outcomeStats(db) {
  const { rows } = await db.query(`WITH imp AS (
      SELECT i.artifact_hash, count(*)::int AS impressions,
        count(*) FILTER (WHERE o.completed_at IS NOT NULL)::int AS completed,
        count(*) FILTER (WHERE o.prediction_choice IS NOT NULL)::int AS predicted,
        count(*) FILTER (WHERE o.prediction_correct)::int AS predicted_correct,
        count(*) FILTER (WHERE o.recall_event_id IS NOT NULL)::int AS recalls,
        coalesce(sum(o.watch_ms), 0)::bigint AS watch_ms
      FROM capx_core.reel_impressions i LEFT JOIN capx_core.reel_outcomes o ON o.impression_id = i.id
      WHERE i.artifact_hash IS NOT NULL GROUP BY i.artifact_hash),
    tr AS (
      SELECT artifact_hash, count(*) FILTER (WHERE answered_at IS NOT NULL AND NOT delayed)::int AS transfer_n,
        count(*) FILTER (WHERE correct AND NOT delayed)::int AS transfer_correct,
        count(*) FILTER (WHERE answered_at IS NOT NULL AND delayed)::int AS delayed_n,
        count(*) FILTER (WHERE correct AND delayed)::int AS delayed_correct
      FROM capx_core.reel_transfer_items WHERE artifact_hash IS NOT NULL GROUP BY artifact_hash)
    SELECT v.artifact_hash, v.lesson_id, v.family_id, v.format, v.tone_level, v.status,
      coalesce(imp.impressions, 0) AS impressions, coalesce(imp.completed, 0) AS completed, coalesce(imp.predicted, 0) AS predicted,
      coalesce(imp.predicted_correct, 0) AS predicted_correct, coalesce(imp.recalls, 0) AS recalls, coalesce(imp.watch_ms, 0) AS watch_ms,
      coalesce(tr.transfer_n, 0) AS transfer_n, coalesce(tr.transfer_correct, 0) AS transfer_correct,
      coalesce(tr.delayed_n, 0) AS delayed_n, coalesce(tr.delayed_correct, 0) AS delayed_correct
    FROM capx_core.reel_variants v LEFT JOIN imp USING (artifact_hash) LEFT JOIN tr USING (artifact_hash)
    ORDER BY v.family_id, v.format`)
  const min = REEL_POLICY.minOutcomeN
  return { policyVersion: REEL_POLICY.version, minN: min, items: rows.map((row) => {
    const interval = wilson(row.transfer_correct, row.transfer_n)
    const minutes = Number(row.watch_ms) / 60_000
    return { artifactHash: row.artifact_hash, lessonId: row.lesson_id, familyId: row.family_id, format: row.format, toneLevel: row.tone_level, status: row.status,
      impressions: row.impressions, completed: row.completed, predicted: row.predicted, predictedCorrect: row.predicted_correct, recalls: row.recalls,
      transfer: { n: row.transfer_n, correct: row.transfer_correct, interval, insufficient: row.transfer_n < min },
      delayedTransfer: { n: row.delayed_n, correct: row.delayed_correct, interval: wilson(row.delayed_correct, row.delayed_n), insufficient: row.delayed_n < min,
        note: row.delayed_n ? null : 'No delayed transfer data yet: it needs real elapsed time.' },
      correctPerMinute: minutes > 0 && row.transfer_n >= min ? Math.round((row.transfer_correct / minutes) * 100) / 100 : null }
  }) }
}
