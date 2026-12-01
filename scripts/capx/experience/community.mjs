import { randomUUID } from 'node:crypto'
import { ApiError, invalid, notFound, requireRole, uuid } from '../platform/errors.mjs'

const flagThreshold = 3
const whereResource = 'course_id = $1 AND course_version = $2 AND unit_id = $3 AND resource_id = $4'
const withUser = 'learner_id = $5'
const pseudonym = (id, role) => `${role === 'mentor' ? 'Mentor' : 'Learner'} ${id.slice(0, 6).toUpperCase()}`
const reasonOptions = ['incorrect', 'broken', 'unsafe', 'attribution']

function text(value) {
  if (typeof value !== 'string' || value.trim().length < 5 || value.length > 1200 || (value.match(/https?:\/\//gi) ?? []).length > 1) {
    throw invalid('Write 5–1200 characters and include at most one link.')
  }
  return value.trim()
}

export function registerCommunity({ route, db, placement, auth, audit }) {
  async function resource(principal, input, requireEnrollment = true) {
    const { course, unit, version } = await placement(principal, input, requireEnrollment)
    const entry = unit.resources.find((item) => item.id === input.resourceId && item.status === 'published')
    if (!entry) throw notFound()
    return { args: [course.id, version, unit.id, entry.id], entry }
  }

  async function visibility(args) {
    const { rows: [{ total, status }] } = await db.query(`SELECT
      (SELECT count(*)::int FROM capx_core.resource_flags WHERE ${whereResource}) AS total,
      (SELECT status FROM capx_core.resource_flag_reviews WHERE ${whereResource}) AS status`, args)
    return status === 'hidden' ? 'hidden' : !status && total >= flagThreshold ? 'pending_review' : 'visible'
  }

  async function visibleQuestions(args, userId) {
    const { rows } = await db.query(`SELECT id, learner_id, anchor_second, body, at FROM capx_core.unit_questions
      WHERE ${whereResource} AND deleted_at IS NULL ORDER BY at DESC LIMIT 20`, args)
    const { rows: answers } = await db.query(`SELECT a.id, a.question_id, a.author_id, a.body, a.accepted, a.at, u.role
      FROM capx_core.unit_answers a JOIN capx_core.users u ON u.id = a.author_id
      WHERE a.question_id = ANY($1::uuid[]) AND a.deleted_at IS NULL ORDER BY a.accepted DESC, a.at LIMIT 100`, [rows.map(({ id }) => id)])
    return rows.map((row) => ({
      id: row.id, author: pseudonym(row.learner_id), own: row.learner_id === userId, body: row.body, anchorSecond: row.anchor_second, at: row.at.toISOString(),
      answers: answers.filter((item) => item.question_id === row.id).map((answer) => ({
        id: answer.id, author: pseudonym(answer.author_id, answer.role), own: answer.author_id === userId,
        body: answer.body, accepted: answer.accepted, at: answer.at.toISOString(),
      })),
    }))
  }

  async function eligible(principal, args) {
    const { rows: [row] } = await db.query(`SELECT
      EXISTS(SELECT 1 FROM capx_core.unit_progress WHERE learner_id=$1 AND course_id=$2 AND course_version=$3 AND unit_id=$4 AND $5=ANY(opened_resource_ids))
      AND EXISTS(SELECT 1 FROM capx_core.checkpoint_attempts WHERE learner_id=$1 AND course_id=$2 AND course_version=$3 AND unit_id=$4) AS allowed`,
    [principal.userId, ...args])
    return row.allowed
  }

  route('GET', '/learner/community/resources', async ({ principal, query }) => {
    const { args } = await resource(principal, query, false)
    const { rows: [counts] } = await db.query(`SELECT count(*)::int AS votes, count(*) FILTER (WHERE helpful)::int AS helpful,
      count(*) FILTER (WHERE difficulty='fits')::int AS fits FROM capx_core.resource_votes WHERE ${whereResource}`, args)
    const { rows: [vote] } = await db.query(`SELECT helpful, difficulty FROM capx_core.resource_votes WHERE ${whereResource} AND ${withUser}`,
      [...args, principal.userId])
    const enrolled = (await db.query(`SELECT 1 FROM capx_core.enrollments WHERE learner_id = $1 AND course_id = $2 AND course_version = $3`,
      [principal.userId, args[0], args[1]])).rowCount > 0
    return { data: {
      sampleSize: counts.votes, difficultyFit: counts.fits, helpfulEstimate: (counts.helpful + 5) / (counts.votes + 10),
      voteEligible: await eligible(principal, args), ownVote: vote ?? null, visibility: await visibility(args),
      questions: enrolled ? await visibleQuestions(args, principal.userId) : [],
    } }
  })

  route('POST', '/learner/community/vote', async ({ principal, body }) => {
    const { args } = await resource(principal, body)
    if (typeof body.helpful !== 'boolean' || !['too_easy', 'fits', 'too_hard'].includes(body.difficulty)) throw invalid('Choose an outcome and difficulty.')
    if (!(await eligible(principal, args))) throw new ApiError(422, 'VOTE_NOT_AVAILABLE', 'Open this resource and attempt its unit checkpoint before voting.')
    await auth.rateLimit(`community-vote:${principal.userId}`, 20, 3600)
    await db.query(`INSERT INTO capx_core.resource_votes (course_id,course_version,unit_id,resource_id,learner_id,helpful,difficulty)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (learner_id,course_id,course_version,unit_id,resource_id) DO UPDATE SET
      helpful=EXCLUDED.helpful,difficulty=EXCLUDED.difficulty,updated_at=now()`, [...args, principal.userId, body.helpful, body.difficulty])
    return { data: { saved: true } }
  })

  route('POST', '/learner/community/flag', async ({ principal, body }) => {
    const { args } = await resource(principal, body)
    if (!reasonOptions.includes(body.reason)) throw invalid('Choose a flag reason.')
    await auth.rateLimit(`community-flag:${principal.userId}`, 12, 3600)
    return db.transaction(async (tx) => {
      await tx.query(`INSERT INTO capx_core.resource_flags (course_id,course_version,unit_id,resource_id,learner_id,reason)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (learner_id,course_id,course_version,unit_id,resource_id) DO UPDATE SET reason=EXCLUDED.reason`,
      [...args, principal.userId, body.reason])
      await audit({ principal, action: 'community.flag', subjectId: args[3], details: { reason: body.reason } }, tx)
      return { data: { saved: true } }
    })
  })

  route('POST', '/learner/community/questions', async ({ principal, body }) => {
    const { args, entry } = await resource(principal, body)
    const note = text(body.body)
    const anchor = body.anchorSecond ?? null
    if (anchor !== null && (!Number.isInteger(anchor) || anchor < 0 || anchor > entry.minutes * 60)) throw invalid('Choose a timestamp within the resource.')
    await auth.rateLimit(`community-post:${principal.userId}`, 12, 3600)
    const id = randomUUID()
    await db.query(`INSERT INTO capx_core.unit_questions(id,learner_id,course_id,course_version,unit_id,resource_id,anchor_second,body)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [id, principal.userId, ...args, anchor, note])
    return { status: 201, data: { id } }
  })

  async function questionFor(principal, id) {
    requireRole(principal, ['learner', 'mentor'])
    if (!uuid(id)) throw notFound()
    const { rows: [row] } = await db.query('SELECT * FROM capx_core.unit_questions WHERE id=$1 AND deleted_at IS NULL', [id])
    if (!row) throw notFound()
    if (principal.role === 'learner') {
      await resource(principal, { courseId: row.course_id, version: row.course_version, unitId: row.unit_id, resourceId: row.resource_id })
    } else if (!(await db.query('SELECT 1 FROM capx_core.mentor_assignments WHERE mentor_id=$1 AND learner_id=$2',
      [principal.userId, row.learner_id])).rowCount) throw notFound()
    return row
  }

  route('POST', '/learner/community/questions/:id/answers', async ({ principal, params, body }) => {
    await questionFor(principal, params.id)
    const note = text(body.body)
    await auth.rateLimit(`community-post:${principal.userId}`, 12, 3600)
    const id = randomUUID()
    await db.query('INSERT INTO capx_core.unit_answers(id,question_id,author_id,body) VALUES($1,$2,$3,$4)', [id, params.id, principal.userId, note])
    return { status: 201, data: { id } }
  })

  route('POST', '/learner/community/questions/:id/accept', async ({ principal, params, body }) => {
    requireRole(principal, ['learner'])
    if (!uuid(params.id) || !uuid(body.answerId)) throw notFound()
    return db.transaction(async (tx) => {
      if (!(await tx.query('SELECT 1 FROM capx_core.unit_questions WHERE id=$1 AND learner_id=$2 AND deleted_at IS NULL FOR UPDATE',
        [params.id, principal.userId])).rowCount) throw notFound()
      await tx.query('UPDATE capx_core.unit_answers SET accepted=false WHERE question_id=$1', [params.id])
      if (!(await tx.query('UPDATE capx_core.unit_answers SET accepted=true WHERE id=$1 AND question_id=$2 AND deleted_at IS NULL',
        [body.answerId, params.id])).rowCount) throw notFound()
      return { data: { accepted: true } }
    })
  })

  route('DELETE', '/learner/community/questions/:id', async ({ principal, params }) => {
    requireRole(principal, ['learner'])
    if (!uuid(params.id) || !(await db.query('UPDATE capx_core.unit_questions SET deleted_at=now() WHERE id=$1 AND learner_id=$2 AND deleted_at IS NULL',
      [params.id, principal.userId])).rowCount) throw notFound()
    return { data: { deleted: true } }
  })
  route('DELETE', '/learner/community/answers/:id', async ({ principal, params }) => {
    requireRole(principal, ['learner', 'mentor'])
    if (!uuid(params.id) || !(await db.query('UPDATE capx_core.unit_answers SET deleted_at=now(), accepted=false WHERE id=$1 AND author_id=$2 AND deleted_at IS NULL',
      [params.id, principal.userId])).rowCount) throw notFound()
    return { data: { deleted: true } }
  })

  route('GET', '/learner/community/export', async ({ principal }) => {
    requireRole(principal, ['learner', 'mentor'])
    const { rows: questions } = await db.query(`SELECT id, course_id AS "courseId", unit_id AS "unitId", resource_id AS "resourceId", body, at
      FROM capx_core.unit_questions WHERE learner_id=$1 AND deleted_at IS NULL ORDER BY at`, [principal.userId])
    const { rows: answers } = await db.query(`SELECT id, question_id AS "questionId", body, at FROM capx_core.unit_answers
      WHERE author_id=$1 AND deleted_at IS NULL ORDER BY at`, [principal.userId])
    return { data: { questions, answers } }
  })

  route('GET', '/mentor/community', async ({ principal }) => {
    requireRole(principal, ['mentor'])
    const { rows: questions } = await db.query(`SELECT q.id, q.body, q.at FROM capx_core.unit_questions q JOIN capx_core.mentor_assignments m
      ON m.learner_id=q.learner_id WHERE m.mentor_id=$1 AND q.deleted_at IS NULL AND q.at < now()-interval '48 hours'
      AND NOT EXISTS(SELECT 1 FROM capx_core.unit_answers a WHERE a.question_id=q.id AND a.deleted_at IS NULL) ORDER BY q.at LIMIT 30`, [principal.userId])
    const { rows: flags } = await db.query(`SELECT f.course_id AS "courseId", f.course_version AS version, f.unit_id AS "unitId",
      f.resource_id AS "resourceId", count(*)::int AS total FROM capx_core.resource_flags f
      WHERE EXISTS(SELECT 1 FROM capx_core.resource_flags mine JOIN capx_core.mentor_assignments a ON a.learner_id=mine.learner_id
        WHERE a.mentor_id=$1 AND (mine.course_id,mine.course_version,mine.unit_id,mine.resource_id)=(f.course_id,f.course_version,f.unit_id,f.resource_id))
      AND NOT EXISTS(SELECT 1 FROM capx_core.resource_flag_reviews r WHERE (r.course_id,r.course_version,r.unit_id,r.resource_id)=(f.course_id,f.course_version,f.unit_id,f.resource_id))
      GROUP BY f.course_id,f.course_version,f.unit_id,f.resource_id HAVING count(*) >= $2 LIMIT 30`, [principal.userId, flagThreshold])
    return { data: { questions, flags } }
  })

  route('POST', '/mentor/community/flags/decision', async ({ principal, body }) => {
    requireRole(principal, ['mentor'])
    const { courseId, version, unitId, resourceId, decision } = body
    if (!Number.isInteger(version) || ![courseId,unitId,resourceId].every((value) => typeof value === 'string' && value.length <= 120)
      || !['restored', 'hidden'].includes(decision)) throw invalid('Choose a flagged resource and a decision.')
    return db.transaction(async (tx) => {
      const args = [courseId, version, unitId, resourceId]
      const { rows: [counts] } = await tx.query(`SELECT count(*)::int AS total, bool_or(EXISTS(SELECT 1 FROM capx_core.mentor_assignments
        WHERE learner_id=f.learner_id AND mentor_id=$5)) AS assigned FROM capx_core.resource_flags f WHERE ${whereResource}`, [...args, principal.userId])
      if (!counts.assigned || counts.total < flagThreshold) throw notFound()
      const saved = await tx.query(`INSERT INTO capx_core.resource_flag_reviews(course_id,course_version,unit_id,resource_id,reviewer_id,status)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, [...args, principal.userId, decision])
      if (!saved.rowCount) throw new ApiError(409, 'STALE_REVIEW', 'The resource already has a decision.')
      await audit({ principal, action: 'community.flag_decision', subjectId: resourceId, details: { decision } }, tx)
      return { data: { decision } }
    })
  })
}
