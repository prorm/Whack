import { randomUUID } from 'node:crypto'
import { ApiError, forbidden, invalid, notFound, requireOrg, requireRole, uuid } from '../platform/errors.mjs'
import { adminScopes } from '../platform/seed.mjs'

const demoEmails = ['demo-ananya@capable.test', 'demo-employer@capable.test', 'demo-mentor@capable.test', 'demo-admin@capable.test']

export function registerOperations({ route, db, evidence, audit, auth, config, optionalIntelligence }) {
  const admin = (principal) => {
    requireRole(principal, ['admin'])
    if (!principal.scopes.includes('platform:admin')) throw forbidden()
  }

  route('GET', '/learner/invitations', async ({ principal }) => {
    requireRole(principal, ['learner'])
    const { rows } = await db.query(`SELECT i.id, i.role_id AS "roleId", i.proposed_at AS "proposedAt", i.message, o.name AS "companyName"
      FROM capx_core.invitations i JOIN capx_core.organizations o ON o.id = i.org_id WHERE i.learner_id = $1
      ORDER BY i.created_at DESC LIMIT 50`, [principal.userId])
    return { data: { items: rows, nextCursor: null } }
  })

  route('POST', '/employer/roles/:id/invitations', async ({ principal, params, body }) => {
    requireRole(principal, ['employer'])
    const role = await evidence.roleById(params.id)
    requireOrg(principal, role.orgId)
    if (!uuid(body.learnerId) || typeof body.message !== 'string' || body.message.trim().length < 1 || body.message.length > 1200) {
      throw invalid('Choose a consented candidate and enter a short message.')
    }
    if (typeof body.proposedAt !== 'string') throw invalid('Choose a future interview time.')
    const at = new Date(body.proposedAt)
    if (!Number.isFinite(at.getTime()) || at <= new Date()) throw invalid('Choose a future interview time.')
    await auth.rateLimit(`invite:${principal.userId}`, 12, 3600)
    return db.transaction(async (tx) => {
      const consent = await tx.query(`SELECT 1 FROM capx_core.evidence_consents
        WHERE learner_id = $1 AND org_id = $2 AND role_id = $3 AND revoked_at IS NULL FOR UPDATE`,
      [body.learnerId, role.orgId, role.id])
      if (!consent.rowCount) throw notFound()
      const id = randomUUID()
      await tx.query(`INSERT INTO capx_core.invitations(id, employer_id, learner_id, org_id, role_id, proposed_at, message)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`, [id, principal.userId, body.learnerId, role.orgId, role.id, at, body.message.trim()])
      await audit({ principal, action: 'invitation.create', subjectId: id, details: { roleId: role.id } }, tx)
      return { status: 201, data: { id, roleId: role.id, proposedAt: at.toISOString() } }
    })
  })

  route('GET', '/admin/users', async ({ principal }) => {
    admin(principal)
    const { rows } = await db.query(`SELECT id, display_name AS "displayName", role, demo, role_version AS version,
      disabled_at AS "disabledAt" FROM capx_core.users WHERE (NOT $1 OR demo) ORDER BY display_name, id LIMIT 50`, [principal.demo])
    return { data: { items: rows, nextCursor: null } }
  })

  route('POST', '/admin/users/:id/roles', async ({ principal, params, body }) => {
    admin(principal)
    if (!uuid(params.id) || params.id === principal.userId) throw forbidden()
    if (!['learner', 'employer', 'mentor', 'admin'].includes(body.role) || body.confirmed !== true
      || !Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 1) throw invalid('Confirm the role change and supply its current version.')
    return db.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(379102, 2)')
      const { rows: [target] } = await tx.query('SELECT role, demo, role_version, disabled_at FROM capx_core.users WHERE id = $1 FOR UPDATE', [params.id])
      if (!target || target.disabled_at || (principal.demo && !target.demo)) throw notFound()
      if (target.role_version !== body.expectedVersion) throw new ApiError(409, 'STALE_VERSION', 'The account role changed. Refresh the user list.')
      if (body.role === target.role) return { data: { id: params.id, role: target.role, version: target.role_version } }
      if (target.role === 'admin' && !(await tx.query(`SELECT 1 FROM capx_core.users WHERE id <> $1 AND role = 'admin'
        AND 'platform:admin' = ANY(scopes) AND disabled_at IS NULL AND demo = $2 LIMIT 1`, [params.id, target.demo])).rowCount) {
        throw new ApiError(409, 'LAST_ADMIN', 'Keep at least one enabled administrator in this account group.')
      }
      const scopes = body.role === 'admin' ? adminScopes : body.role === 'mentor' ? ['review:assigned'] : []
      if (body.role !== 'employer') await tx.query('DELETE FROM capx_core.memberships WHERE user_id = $1', [params.id])
      if (body.role !== 'mentor') {
        await tx.query('DELETE FROM capx_core.mentor_assignments WHERE mentor_id = $1', [params.id])
        await tx.query('DELETE FROM capx_core.mentor_role_assignments WHERE mentor_id = $1', [params.id])
      }
      await tx.query('UPDATE capx_core.users SET role = $1, scopes = $2, role_version = role_version + 1 WHERE id = $3', [body.role, scopes, params.id])
      await tx.query('UPDATE capx_core.sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [params.id])
      await audit({ principal, action: 'admin.role_change', subjectId: params.id, details: { from: target.role, to: body.role } }, tx)
      return { data: { id: params.id, role: body.role, version: target.role_version + 1 } }
    })
  })

  route('GET', '/admin/audit', async ({ principal }) => {
    admin(principal)
    const { rows } = await db.query(`SELECT e.id::text, e.action, e.subject_id AS "subjectId", e.at
      FROM capx_core.audit_events e LEFT JOIN capx_core.users u ON u.id = e.actor_id WHERE NOT $1 OR u.demo
      ORDER BY e.at DESC LIMIT 50`, [principal.demo])
    return { data: { items: rows, nextCursor: null } }
  })

  route('POST', '/demo/reset', async ({ principal, current, body }) => {
    admin(principal)
    if (!config.demo || !principal.demo) throw forbidden()
    if (body.confirmation !== 'reset demo') throw invalid('Confirm this reset by entering “reset demo”.')
    const { rows: seeded } = await db.query('SELECT id FROM capx_core.users WHERE demo AND email = ANY($1) ORDER BY id', [demoEmails])
    if (!seeded.some(({ id }) => id === principal.userId) || seeded.length !== demoEmails.length) throw forbidden()
    const module = optionalIntelligence()
    const demoCourseIds = (await module?.listPublishedCourses() ?? []).filter((course) => course.demo).map((course) => course.id)
    await module?.resetDemo?.({ principal })
    const ids = seeded.map(({ id }) => id)
    return db.transaction(async (tx) => {
      await tx.query('SELECT id FROM capx_core.users WHERE id = ANY($1) ORDER BY id FOR UPDATE', [ids])
      await tx.query(`UPDATE capx_core.evidence_shares s SET revoked_at = COALESCE(s.revoked_at, now())
        FROM capx_core.trials t WHERE s.receipt_id = t.id AND t.learner_id = ANY($1)`, [ids])
      await tx.query('UPDATE capx_core.trials SET archived_at = now() WHERE learner_id = ANY($1) AND archived_at IS NULL', [ids])
      await tx.query('UPDATE capx_core.course_certificates SET revoked_at=now() WHERE learner_id=ANY($1) AND revoked_at IS NULL', [ids])
      await tx.query(`UPDATE capx_core.evidence_consents SET revoked_at = now(), version = version + 1
        WHERE learner_id = ANY($1) AND revoked_at IS NULL AND org_id IN (SELECT id FROM capx_core.organizations WHERE demo)`, [ids])
      for (const table of ['workplace_progress', 'unit_progress', 'checkpoint_attempts', 'enrollments', 'learner_notes',
        'review_cards', 'review_settings', 'beacon_practice_attempts', 'beacon_assignment_revisions']) {
        await tx.query(`DELETE FROM capx_core.${table} WHERE learner_id = ANY($1)`, [ids])
      }
      await tx.query(`DELETE FROM capx_core.invitations WHERE learner_id = ANY($1) AND employer_id = ANY($1)
        AND org_id IN (SELECT id FROM capx_core.organizations WHERE demo)`, [ids])
      await tx.query('UPDATE capx_core.unit_questions SET deleted_at=now() WHERE learner_id=ANY($1) AND course_id=ANY($2) AND deleted_at IS NULL', [ids, demoCourseIds])
      await tx.query(`UPDATE capx_core.unit_answers a SET deleted_at=now(), accepted=false FROM capx_core.unit_questions q
        WHERE a.question_id=q.id AND a.author_id=ANY($1) AND q.course_id=ANY($2) AND a.deleted_at IS NULL`, [ids, demoCourseIds])
      await tx.query('DELETE FROM capx_core.resource_votes WHERE learner_id=ANY($1) AND course_id=ANY($2)', [ids, demoCourseIds])
      await tx.query('DELETE FROM capx_core.resource_flags WHERE learner_id=ANY($1) AND course_id=ANY($2)', [ids, demoCourseIds])
      await tx.query('DELETE FROM capx_core.resource_flag_reviews WHERE reviewer_id=ANY($1) AND course_id=ANY($2)', [ids, demoCourseIds])
      await tx.query('UPDATE capx_core.sessions SET revoked_at = now() WHERE user_id = ANY($1) AND token_hash <> $2 AND revoked_at IS NULL', [ids, current.sessionKey])
      await audit({ principal, action: 'demo.reset' }, tx)
      return { data: { reset: true, preservedSignedHistory: true } }
    })
  })
}
