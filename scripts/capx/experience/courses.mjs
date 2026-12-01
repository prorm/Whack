import { randomUUID } from 'node:crypto'
import { ApiError, invalid, notFound, requireRole, unavailable } from '../platform/errors.mjs'
import { reportMistake } from './reels.mjs'
import { CHECKPOINT_OPTION_MISCONCEPTIONS } from '../../../app/src/capx/motion/concepts.ts'

const lanes = ['watch', 'read', 'explain', 'practice']
const confidence = ['not_sure', 'probably', 'sure']
const normalizeRecall = (value) => value.trim().toLowerCase().replace(/\s+/g, ' ')
const missedTopics = { 'payments-idempotency': 'quick.idempotency', retries: 'quick.backoff',
  'obs-prom-rate': 'obs.counter-reset', 'obs-cache-ttl-lru': 'obs.cache-expiry' }
const conflict = (message) => new ApiError(409, 'STALE_VERSION', message)
const courseVersion = (value) => {
  const version = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (!Number.isSafeInteger(version) || version < 1) throw invalid('Choose a valid course version.')
  return version
}

export function registerCourses({ route, db, intelligenceFor, auth }) {
  async function published(id, version, allowPinned = false) {
    if (typeof id !== 'string' || id.length > 120) throw invalid('Choose a course.')
    const course = await intelligenceFor().getPublishedCourse(id, version)
    if (course?.id !== id || !(course.status === 'published' || (allowPinned && course.status === 'stale'))
      || (version !== undefined && course.version !== version)) throw notFound()
    return course
  }

  async function placement(principal, input, requireEnrollment = true) {
    requireRole(principal, ['learner'])
    const version = courseVersion(input.version)
    const course = await published(input.courseId, version, requireEnrollment)
    const unit = course.modules.flatMap((module) => module.units).find(({ id }) => id === input.unitId)
    if (!unit) throw notFound()
    if (requireEnrollment && !(await db.query('SELECT 1 FROM capx_core.enrollments WHERE learner_id = $1 AND course_id = $2 AND course_version = $3',
      [principal.userId, course.id, version])).rowCount) throw conflict('Enroll in this edition before saving work.')
    return { course, unit, version }
  }

  async function checkpoint(principal, input, id) {
    const placementResult = await placement(principal, input)
    const { unit, version } = placementResult
    if (unit.checkpointId !== id) throw notFound()
    const authored = await intelligenceFor().getUnitCheckpoint(unit.id, version)
    if (authored?.id !== id || !Array.isArray(authored.items) || !authored.items.length || authored.items.length > 20) {
      throw unavailable('CHECKPOINT_UNAVAILABLE', 'A supported authored checkpoint is unavailable for this unit.')
    }
    const items = []
    const reflections = []
    for (const item of authored.items) {
      const question = item.question ?? item.prompt
      const expected = authored.answers?.[item.id]
      const misconceptionId = unit.capabilityIds.map((capability) => missedTopics[capability]).find(Boolean) ?? item.misconceptionId
      if (typeof item.id !== 'string' || typeof question !== 'string') continue
      if (item.type === 'free_recall' && item.evaluation === 'deterministic' && typeof expected === 'string' && expected) {
        items.push({ id: item.id, question, options: [], expectedText: expected, feedback: authored.answers.feedback, misconceptionId })
      } else if (item.evaluation === 'self_review') {
        reflections.push(question)
      } else if (Array.isArray(item.options)) {
        const options = item.options.map(({ id, label, text }) => ({ id, label: label ?? text }))
        const correctOptionId = item.correctOptionId ?? expected
        if (options.length >= 2 && options.every((option) => typeof option.id === 'string' && typeof option.label === 'string')
          && options.some((option) => option.id === correctOptionId)) {
          items.push({ id: item.id, question, options, correctOptionId, feedback: item.feedback ?? authored.answers?.feedback, misconceptionId })
        }
      }
    }
    if (!items.length) throw unavailable('CHECKPOINT_UNAVAILABLE', 'A supported authored checkpoint is unavailable for this unit.')
    return { ...placementResult, specification: { id, items, reflections } }
  }

  route('GET', '/learner/enrollments', async ({ principal }) => {
    requireRole(principal, ['learner'])
    const { rows } = await db.query(`SELECT course_id AS "courseId", course_version AS version, enrolled_at AS "enrolledAt"
      FROM capx_core.enrollments WHERE learner_id = $1 ORDER BY updated_at DESC`, [principal.userId])
    return { data: { items: rows, nextCursor: null } }
  })

  route('POST', '/learner/enrollments', async ({ principal, body }) => {
    requireRole(principal, ['learner'])
    const course = await published(body.courseId, courseVersion(body.version))
    return db.transaction(async (tx) => {
      await tx.query('SELECT id FROM capx_core.users WHERE id = $1 FOR UPDATE', [principal.userId])
      const { rows: [existing] } = await tx.query('SELECT course_version FROM capx_core.enrollments WHERE learner_id = $1 AND course_id = $2', [principal.userId, course.id])
      if (existing && existing.course_version !== course.version && body.expectedVersion !== existing.course_version) {
        throw conflict('Confirm the current enrollment before moving to a new edition.')
      }
      if (!existing || existing.course_version !== course.version) {
        await tx.query(`INSERT INTO capx_core.enrollments (learner_id, course_id, course_version) VALUES ($1, $2, $3)
          ON CONFLICT (learner_id, course_id) DO UPDATE SET course_version = EXCLUDED.course_version, updated_at = now()`,
        [principal.userId, course.id, course.version])
        if (existing) {
          const stableUnits = course.modules.flatMap((module) => module.units.map((unit) => unit.id))
          await tx.query(`INSERT INTO capx_core.unit_progress (learner_id, course_id, course_version, unit_id, lane)
            SELECT learner_id, course_id, $3, unit_id, lane FROM capx_core.unit_progress
            WHERE learner_id = $1 AND course_id = $2 AND course_version = $4 AND unit_id = ANY($5)
            ON CONFLICT DO NOTHING`, [principal.userId, course.id, course.version, existing.course_version, stableUnits])
        }
      }
      return { data: { courseId: course.id, version: course.version } }
    })
  })

  route('GET', '/learner/progress', async ({ principal, query }) => {
    requireRole(principal, ['learner'])
    const course = await published(query.courseId, courseVersion(query.version), true)
    const params = [principal.userId, course.id, course.version]
    const { rows: items } = await db.query(`SELECT unit_id AS "unitId", lane, opened_resource_ids AS "openedResourceIds",
      last_seen_at AS "updatedAt" FROM capx_core.unit_progress WHERE learner_id = $1 AND course_id = $2 AND course_version = $3`, params)
    const { rows: checkpoints } = await db.query(`SELECT DISTINCT ON (unit_id) unit_id AS "unitId", result, at
      FROM capx_core.checkpoint_attempts WHERE learner_id = $1 AND course_id = $2 AND course_version = $3 ORDER BY unit_id, at`, params)
    return { data: { items, checkpoints } }
  })

  route('POST', '/learner/progress', async ({ principal, body }) => {
    const { course, unit, version } = await placement(principal, body)
    const lane = body.lane
    if (!lanes.includes(lane)) throw invalid('Select an available learning lane.')
    const resource = body.resourceId
    if (resource !== undefined && !unit.resources.some((item) => item.id === resource && item.lane === lane && item.status === 'published')) {
      throw invalid('Choose a published resource in this lane.')
    }
    const { rows: [row] } = await db.query(`INSERT INTO capx_core.unit_progress(learner_id, course_id, course_version, unit_id, lane, opened_resource_ids)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (learner_id, course_id, course_version, unit_id) DO UPDATE SET
      lane = EXCLUDED.lane, opened_resource_ids = ARRAY(SELECT DISTINCT unnest(unit_progress.opened_resource_ids || EXCLUDED.opened_resource_ids)),
      last_seen_at = now() RETURNING unit_id AS "unitId", lane, opened_resource_ids AS "openedResourceIds"`,
    [principal.userId, course.id, version, unit.id, lane, resource ? [resource] : []])
    return { data: row }
  })

  route('GET', '/learner/checkpoints/:id', async ({ principal, params, query }) => {
    const { specification } = await checkpoint(principal, query, params.id)
    return { data: {
      id: specification.id,
      items: specification.items.map(({ id, question, options }) => ({ id, question, options: options.map(({ id, label }) => ({ id, label })) })),
      reflections: specification.reflections,
      passPercent: 80,
    } }
  })

  route('POST', '/learner/checkpoints/:id/attempts', async ({ principal, params, body }) => {
    const { course, unit, version, specification } = await checkpoint(principal, body, params.id)
    const key = body.idempotencyKey
    if (typeof key !== 'string' || !/^[\w-]{12,100}$/.test(key)) throw invalid('Include a checkpoint submission key.')
    if (!body.answers || typeof body.answers !== 'object' || Array.isArray(body.answers)) throw invalid('Answer every checkpoint question.')
    const answers = Object.create(null)
    const result = specification.items.map((item) => {
      const answer = body.answers[item.id]
      const text = item.expectedText !== undefined
      if (!confidence.includes(answer?.confidence) || (text
        ? typeof answer.text !== 'string' || !answer.text.trim() || answer.text.length > 200
        : !item.options.some(({ id }) => id === answer.optionId))) throw invalid('Provide an answer and confidence for each checkpoint question.')
      answers[item.id] = { ...(text ? { text: answer.text.trim() } : { optionId: answer.optionId }), confidence: answer.confidence }
      const correct = text ? normalizeRecall(answer.text) === normalizeRecall(item.expectedText) : answer.optionId === item.correctOptionId
      return { id: item.id, correct, confidence: answer.confidence,
        ...(typeof item.feedback === 'string' ? { feedback: item.feedback } : {}) }
    })
    const correct = result.filter((item) => item.correct).length
    const summary = { correct, total: result.length, passed: correct * 100 >= result.length * 80, items: result }
    await auth.rateLimit(`checkpoint:${principal.userId}`, 40, 600)
    return db.transaction(async (tx) => {
      const id = randomUUID()
      const saved = await tx.query(`INSERT INTO capx_core.checkpoint_attempts
        (id, learner_id, course_id, course_version, unit_id, checkpoint_id, answers, result, attempt_key)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (learner_id, attempt_key) DO NOTHING`,
      [id, principal.userId, course.id, version, unit.id, params.id, JSON.stringify(answers), JSON.stringify(summary), key])
      if (!saved.rowCount) {
        const { rows: [original] } = await tx.query(`SELECT result FROM capx_core.checkpoint_attempts
          WHERE learner_id = $1 AND attempt_key = $2 AND checkpoint_id = $3 AND answers = $4
            AND course_id = $5 AND course_version = $6 AND unit_id = $7`,
        [principal.userId, key, params.id, JSON.stringify(answers), course.id, version, unit.id])
        if (!original) throw conflict('This submission key is already used.')
        return { data: original.result }
      }
      for (const [index, item] of result.entries()) {
        if (!item.correct) await reportMistake(tx, { learnerId: principal.userId, topic: specification.items[index].misconceptionId, evidenceRef: `checkpoint:${params.id}:${item.id}`,
          misconceptionId: CHECKPOINT_OPTION_MISCONCEPTIONS[`${params.id}/${item.id}`]?.[answers[item.id].optionId] ?? null,
          sourceAttemptId: `checkpoint:${id}:${item.id}`, producer: 'checkpoint', fsrsEventId: id })
      }
      return { data: summary }
    })
  })

  route('GET', '/learner/notes', async ({ principal, query }) => {
    requireRole(principal, ['learner'])
    const { rows: [note] } = await db.query(`SELECT note, version FROM capx_core.learner_notes
      WHERE learner_id = $1 AND course_id = $2 AND unit_id = $3`, [principal.userId, query.courseId, query.unitId])
    return { data: note ?? { note: '', version: 0 } }
  })

  route('POST', '/learner/notes', async ({ principal, body }) => {
    const { course, unit } = await placement(principal, body)
    if (typeof body.note !== 'string' || body.note.length > 8000 || !Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0) {
      throw invalid('Provide a note of up to 8000 characters and its current version.')
    }
    const { rows: [saved] } = await db.query(`
      WITH changed AS (
        UPDATE capx_core.learner_notes SET note = $4, version = version + 1, updated_at = now()
        WHERE learner_id = $1 AND course_id = $2 AND unit_id = $3 AND version = $5 RETURNING note, version
      ), added AS (
        INSERT INTO capx_core.learner_notes(learner_id, course_id, unit_id, note, version)
        SELECT $1,$2,$3,$4,1 WHERE $5 = 0 ON CONFLICT DO NOTHING RETURNING note, version
      ) SELECT * FROM changed UNION ALL SELECT * FROM added`,
    [principal.userId, course.id, unit.id, body.note, body.expectedVersion])
    if (!saved) throw conflict('This note changed. Reload before saving.')
    return { data: saved }
  })
  return { placement }
}
