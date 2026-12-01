import { randomUUID } from 'node:crypto'
import { ApiError, invalid, notFound, requireRole, uuid } from '../platform/errors.mjs'
import { assertVersion, expectedVersion, hash, operationsScope, shortText } from '../intelligence/support.mjs'
import { redactKnownPatterns } from '../intelligence/redaction.mjs'

export const beaconAssignment = {
  id: 'beacon-investigate-error-spike/1',
  title: 'Investigate a service error spike',
  fields: [
    { id: 'observation', label: 'Metric window and observation', type: 'text', max: 700 },
    { id: 'logEvidence', label: 'Supporting log evidence', type: 'text', max: 700 },
    { id: 'handoff', label: 'Diagnosis, remediation and handoff', type: 'text', max: 1400 },
  ],
  rubric: ['Uses aligned metric windows.', 'Identifies relevant log evidence.', 'Suggests a remediation and a way to verify it.'],
}

const stale = () => new ApiError(409, 'ASSIGNMENT_CHANGED', 'This assignment changed. Refresh and review the latest revision.')
const fieldTypes = ['text', 'number', 'select', 'checkbox', 'url']

export function validateBeaconTemplate(input) {
  const title = shortText(input?.title, 'Assignment title', 100)
  if (!Array.isArray(input.fields) || input.fields.length < 1 || input.fields.length > 10 ||
      !Array.isArray(input.rubric) || input.rubric.length < 1 || input.rubric.length > 6) {
    throw invalid('Provide 1–10 fields and 1–6 review criteria.')
  }
  const fields = input.fields.map((field, index) => {
    if (!fieldTypes.includes(field?.type)) throw invalid('Choose a supported assignment field type.')
    const label = redactKnownPatterns(shortText(field.label, 'Field label', 100)).sourceText
    const result = { id: 'field-' + (index + 1), label, type: field.type, max: field.type === 'text' ? 1400 : 240 }
    if (field.type === 'select') {
      if (!Array.isArray(field.options) || field.options.length < 2 || field.options.length > 8) throw invalid('Add 2–8 options to a select field.')
      result.options = field.options.map(option => redactKnownPatterns(shortText(option, 'Select option', 100)).sourceText)
      if (new Set(result.options).size !== result.options.length) throw invalid('Select options must be unique.')
    }
    return result
  })
  const rubric = input.rubric.map(line => redactKnownPatterns(shortText(line, 'Review criterion', 250)).sourceText)
  const document = { title: redactKnownPatterns(title).sourceText, fields, rubric }
  return { id: 'beacon-assignment-' + hash(document).slice(0, 20), ...document }
}

export function validateBeaconAssignment(input, template = beaconAssignment) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== template.fields.length) throw invalid('Complete each assignment field.')
  return Object.fromEntries(template.fields.map(({ id, max, type, options }) => {
    const value = input[id]
    const bad = () => invalid('Complete each assignment field with the requested value.', { [id]: 'Check the response format.' })
    if (type === 'checkbox') {
      if (typeof value !== 'boolean') throw bad()
      return [id, value]
    }
    if (type === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e12) throw bad()
      return [id, value]
    }
    if (type === 'select') {
      if (!options?.includes(value)) throw bad()
      return [id, value]
    }
    if (type === 'url') {
      if (typeof value !== 'string' || value.length > max) throw bad()
      let url
      try { url = new URL(value) } catch { throw bad() }
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw bad()
      return [id, redactKnownPatterns(url.href).sourceText]
    }
    if (typeof value !== 'string' || value.trim().length < 12 || value.length > max) throw invalid('Enter a substantive response in each assignment field.', { [id]: 'Use 12–' + max + ' characters.' })
    return [id, redactKnownPatterns(value.trim()).sourceText]
  }))
}

function dto(row) {
  if (!row) return null
  return { id: row.id, revision: row.revision, document: row.document, hash: row.document_hash, status: row.status,
    feedback: row.feedback, learnerName: row.display_name, ...(row.template ? { template: row.template } : {}) }
}

async function latest(db, [learner, course, version]) {
  return (await db.query(`SELECT * FROM capx_core.beacon_assignment_revisions WHERE learner_id=$1 AND course_id=$2 AND course_version=$3
    ORDER BY revision DESC LIMIT 1`, [learner, course, version])).rows[0]
}

export function registerBeaconAssignment({ route, db, auth, audit, placement }) {
  route('POST', '/admin/beacon-assignment/stage', async ({ principal, body }) => {
    operationsScope(principal)
    const template = validateBeaconTemplate(body.template)
    const courseId = shortText(body.courseId, 'Course', 120)
    const version = expectedVersion(body.courseVersion)
    await auth.rateLimit(`assignment-builder:${principal.userId}`, 16, 60)
    return db.transaction(async tx => {
      const descriptor = (await tx.query(`SELECT role_id FROM capx_intel.course_versions
        WHERE course_id=$1 AND version=$2 AND status='draft'`, [courseId, version])).rows[0]
      if (descriptor?.role_id !== 'role-beacon-observability') throw notFound()
      const role = (await tx.query(`SELECT r.id,r.version,v.status FROM capx_intel.roles r
        JOIN capx_intel.role_versions v ON v.role_id=r.id AND v.version=r.version WHERE r.id=$1 FOR UPDATE OF r`,
      [descriptor.role_id])).rows[0]
      if (role?.version !== version || role.status !== 'confirmed') throw stale()
      const gate = (await tx.query(`SELECT id,version,status,review_payload FROM capx_intel.gates
        WHERE role_id=$1 AND role_version=$2 AND kind='G3' FOR UPDATE`, [role.id, version])).rows[0]
      if (!gate || !['pending', 'changes_requested'].includes(gate.status)) throw stale()
      assertVersion(gate.version, body.expectedVersion)
      const changed = await tx.query(`UPDATE capx_intel.course_versions
        SET document=jsonb_set(document,'{assignment}',$3::jsonb) WHERE course_id=$1 AND version=$2 AND status='draft'`,
      [courseId, version, JSON.stringify(template)])
      if (!changed.rowCount) throw stale()
      const payload = { ...gate.review_payload, assignment: template }
      const { rows } = await tx.query(`SELECT spec FROM capx_intel.checkpoints
        WHERE course_id=$1 AND course_version=$2 ORDER BY unit_id`, [courseId, version])
      const { rows: [updated] } = await tx.query(`UPDATE capx_intel.gates SET review_payload=$2::jsonb,subject_hash=$3,version=version+1
        WHERE id=$1 RETURNING version`, [gate.id, JSON.stringify(payload), hash({ payload, checkpoints: rows.map(row => row.spec) })])
      await audit({ principal, action: 'assignment.stage_template', subjectId: gate.id, details: { version: updated.version, templateId: template.id } }, tx)
      return { data: { template, gateVersion: updated.version } }
    })
  })
  async function useAssignment(principal, input) {
    const { course, unit, version } = await placement(principal, input)
    if (course.roleId !== 'role-beacon-observability' || !unit.contentId?.startsWith('practice-capstone:') ||
        !course.assignment) throw notFound()
    return { keys: [principal.userId, course.id, version], template: course.assignment }
  }
  route('GET', '/learner/beacon-assignment', async ({ principal, query }) => {
    const { keys, template } = await useAssignment(principal, query)
    return { data: { template, latest: dto(await latest(db, keys)) } }
  })
  route('POST', '/learner/beacon-assignment', async ({ principal, body }) => {
    const { keys, template } = await useAssignment(principal, body)
    if (!Number.isSafeInteger(body.revision) || body.revision < 0) throw invalid('Choose a valid assignment revision.')
    const document = validateBeaconAssignment(body.document, template)
    const digest = hash([template, keys, document])
    await auth.rateLimit(`beacon-assignment:${principal.userId}`, 8, 60)
    return db.transaction(async tx => {
      const lock = await tx.query('SELECT 1 FROM capx_core.enrollments WHERE learner_id=$1 AND course_id=$2 AND course_version=$3 FOR UPDATE', keys)
      if (!lock.rowCount) throw stale()
      const prior = await latest(tx, keys)
      if (prior?.document_hash === digest && prior.revision === body.revision + 1) return { data: dto(prior) }
      if ((prior?.revision ?? 0) !== body.revision || prior && prior.status !== 'changes_requested') throw stale()
      const row = (await tx.query(`INSERT INTO capx_core.beacon_assignment_revisions
        (learner_id,course_id,course_version,id,revision,document,document_hash,status)
        VALUES ($1,$2,$3,$4,$5,$6,$7,'submitted') RETURNING *`,
      [...keys, randomUUID(), body.revision + 1, JSON.stringify(document), digest])).rows[0]
      await audit({ principal, action: 'assignment.submit', subjectId: row.id }, tx)
      return { data: dto(row) }
    })
  })
  const assignments = `JOIN capx_core.mentor_assignments ma ON ma.learner_id=r.learner_id AND ma.mentor_id=$1
    JOIN capx_intel.course_versions v ON v.course_id=r.course_id AND v.version=r.course_version
    JOIN capx_core.mentor_role_assignments mr ON mr.role_id=v.role_id AND mr.mentor_id=$1`
  route('GET', '/mentor/beacon-assignments', async ({ principal }) => {
    requireRole(principal, ['mentor'])
    const { rows } = await db.query(`SELECT r.*,u.display_name,v.document->'assignment' AS template FROM capx_core.beacon_assignment_revisions r
      ${assignments} JOIN capx_core.users u ON u.id=r.learner_id WHERE r.status='submitted'
      ORDER BY r.submitted_at,r.id LIMIT 40`, [principal.userId])
    return { data: { template: beaconAssignment, items: rows.map(dto) } }
  })
  route('POST', '/mentor/beacon-assignments/:id/review', async ({ principal, params, body }) => {
    requireRole(principal, ['mentor'])
    if (!uuid(params.id) || !['passed', 'changes_requested'].includes(body.decision) ||
        typeof body.feedback !== 'string' || body.feedback.trim().length < 12 || body.feedback.length > 1200) {
      throw invalid('Choose a decision and write actionable feedback.')
    }
    await auth.rateLimit(`beacon-assignment-review:${principal.userId}`, 16, 60)
    return db.transaction(async tx => {
      const row = (await tx.query(`SELECT r.* FROM capx_core.beacon_assignment_revisions r
        ${assignments} WHERE r.id=$2 FOR UPDATE OF r`, [principal.userId, params.id])).rows[0]
      if (!row) throw notFound()
      if (row.status !== 'submitted' || row.document_hash !== body.hash || row.revision !== body.revision) throw stale()
      const feedback = redactKnownPatterns(body.feedback.trim()).sourceText
      const updated = (await tx.query(`UPDATE capx_core.beacon_assignment_revisions
        SET status=$2,feedback=$3,reviewer_id=$4,reviewed_at=now() WHERE id=$1 RETURNING *`,
      [row.id, body.decision, feedback, principal.userId])).rows[0]
      await audit({ principal, action: 'assignment.' + body.decision, subjectId: row.id, details: { hash: row.document_hash } }, tx)
      return { data: dto(updated) }
    })
  })
}
