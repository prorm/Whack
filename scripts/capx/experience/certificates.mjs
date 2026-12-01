import { randomBytes, randomUUID } from 'node:crypto'
import { ApiError, invalid, notFound, requireRole, uuid } from '../platform/errors.mjs'
import { digest, verifySigned } from '../platform/signing.mjs'
import { makeCertificatePdf } from './certificate-pdf.mjs'

export const beaconCompletion = { version: 1, kind: 'learning-completion',
  criteria: ['Pass the Beacon counter investigation', 'Earn mentor approval on the incident handoff'] }

const issuerJoin = 'JOIN capx_core.issuer_keys k ON k.id=c.key_id'
const select = `SELECT c.*,k.public_key FROM capx_core.course_certificates c ${issuerJoin}`
const inactive = () => new ApiError(410, 'CERTIFICATE_INACTIVE', 'This certificate or share is no longer active.')
const courseOf = async (db, id, version) => (await db.query(`SELECT document FROM capx_intel.course_versions
  WHERE course_id=$1 AND version=$2 AND published_at IS NOT NULL AND status IN ('published','stale')`, [id, version])).rows[0]?.document

async function evaluate(db, learnerId, courseId, version) {
  const course = await courseOf(db, courseId, version)
  if (course?.completion?.kind !== beaconCompletion.kind || course.completion.version !== beaconCompletion.version) throw notFound()
  const keys = [learnerId, courseId, version]
  const enrolled = (await db.query('SELECT 1 FROM capx_core.enrollments WHERE learner_id=$1 AND course_id=$2 AND course_version=$3', keys)).rowCount
  const practice = (await db.query(`SELECT id FROM capx_core.beacon_practice_attempts WHERE learner_id=$1 AND course_id=$2 AND course_version=$3
    AND feedback @> '{"correct":true}'::jsonb ORDER BY created_at,id LIMIT 1`, keys)).rows[0]
  const assignment = (await db.query(`SELECT document_hash FROM capx_core.beacon_assignment_revisions
    WHERE learner_id=$1 AND course_id=$2 AND course_version=$3 ORDER BY revision DESC LIMIT 1`, keys)).rows[0]
  const accepted = assignment && (await db.query(`SELECT 1 FROM capx_core.beacon_assignment_revisions
    WHERE learner_id=$1 AND course_id=$2 AND course_version=$3 AND document_hash=$4 AND status='passed'`, [...keys, assignment.document_hash])).rowCount
  const missing = [...(!enrolled ? ['Enroll in this edition.'] : []),
    ...(!practice ? ['Pass the Beacon counter investigation.'] : []), ...(!accepted ? ['Receive mentor approval on the incident handoff.'] : [])]
  return { course, missing, practiceId: practice?.id, assignmentHash: accepted ? assignment.document_hash : null }
}

function bundle(row) {
  const envelope = { bytes: row.signed_record, signature: row.signature, publicKey: row.public_key, keyId: row.key_id }
  const record = verifySigned(envelope)
  if (!record || record.serial !== row.serial || record.courseId !== row.course_id || record.courseVersion !== row.course_version) throw inactive()
  return { id: row.id, envelope, record }
}

async function validateActive(db, row) {
  if (!row || row.revoked_at) throw inactive()
  const keys = [row.learner_id, row.course_id, row.course_version]
  const inForce = (await db.query(`SELECT 1 FROM capx_core.beacon_assignment_revisions a
    JOIN capx_core.beacon_practice_attempts p ON p.learner_id=a.learner_id AND p.course_id=a.course_id AND p.course_version=a.course_version
    WHERE a.learner_id=$1 AND a.course_id=$2 AND a.course_version=$3 AND a.document_hash=$4 AND a.status='passed'
      AND p.id=$5 AND p.feedback @> '{"correct":true}'::jsonb`, [...keys, row.assignment_hash, row.practice_attempt])).rowCount
  if (!inForce) throw inactive()
  return bundle(row)
}

export function registerCertificates({ route, db, auth, config, audit, getIssuer }) {
  async function owner(principal, id, target = db, lock = false) {
    requireRole(principal, ['learner'])
    if (!uuid(id)) throw notFound()
    const row = (await target.query(select + ' WHERE c.id=$1 AND c.learner_id=$2' + (lock ? ' FOR UPDATE OF c' : ''), [id, principal.userId])).rows[0]
    if (!row) throw notFound()
    return row
  }
  route('GET', '/learner/certificates', async ({ principal }) => {
    requireRole(principal, ['learner'])
    const { rows } = await db.query(`SELECT v.course_id,v.version FROM capx_core.enrollments e
      JOIN capx_intel.course_versions v ON v.course_id=e.course_id AND v.version=e.course_version
      WHERE e.learner_id=$1 AND v.document->'completion'->>'kind'='learning-completion' LIMIT 30`, [principal.userId])
    const items = await Promise.all(rows.map(async ({ course_id, version }) => {
      const result = await evaluate(db, principal.userId, course_id, version)
      const row = (await db.query(select + ' WHERE c.learner_id=$1 AND c.course_id=$2 AND c.course_version=$3 AND c.revoked_at IS NULL',
        [principal.userId, course_id, version])).rows[0]
      const certificate = row ? await validateActive(db, row).catch(error => { if (error.status === 410) return null; throw error }) : null
      return { courseId: course_id, courseVersion: version, title: result.course.title, missing: result.missing, certificate }
    }))
    return { data: { items } }
  })
  route('POST', '/learner/certificates', async ({ principal, body }) => {
    requireRole(principal, ['learner'])
    if (typeof body.courseId !== 'string' || body.courseId.length > 120 || !Number.isInteger(body.courseVersion) ||
        body.courseVersion < 1 || body.courseVersion > 2147483647) throw invalid('Choose an enrolled course edition.')
    await auth.rateLimit(`certificate-issue:${principal.userId}`, 12, 60)
    return db.transaction(async tx => {
      const identity = (await tx.query('SELECT display_name,demo FROM capx_core.users WHERE id=$1 FOR UPDATE', [principal.userId])).rows[0]
      const keys = [principal.userId, body.courseId, body.courseVersion]
      await tx.query('SELECT 1 FROM capx_core.enrollments WHERE learner_id=$1 AND course_id=$2 AND course_version=$3 FOR SHARE', keys)
      const result = await evaluate(tx, ...keys)
      if (result.missing.length) throw new ApiError(409, 'CERTIFICATE_INCOMPLETE', result.missing.join(' '))
      const previous = (await tx.query(select + ' WHERE c.learner_id=$1 AND c.course_id=$2 AND c.course_version=$3 AND c.revoked_at IS NULL FOR UPDATE OF c', keys)).rows[0]
      if (previous) {
        try { return { data: await validateActive(tx, previous) } } catch (error) { if (error.status !== 410) throw error }
        await tx.query('UPDATE capx_core.course_certificates SET revoked_at=now() WHERE id=$1', [previous.id])
      }
      const issuedAt = new Date().toISOString()
      const serial = `CX-${issuedAt.slice(0, 4)}-${randomBytes(10).toString('hex').toUpperCase()}`
      const record = { kind: 'capable.course-completion/1', issuer: 'CAPABLE', serial, issuedAt,
        learnerName: identity.display_name, demo: identity.demo, courseId: body.courseId, courseTitle: result.course.title,
        courseVersion: body.courseVersion, ruleVersion: result.course.completion.version, provenCapabilityIds: [], scope: 'learning-completion' }
      const issuer = await getIssuer()
      const signed = issuer.sign(record)
      const id = randomUUID()
      await tx.query('INSERT INTO capx_core.issuer_keys (id,public_key) VALUES ($1,$2) ON CONFLICT DO NOTHING', [issuer.keyId, issuer.publicKey])
      await tx.query(`INSERT INTO capx_core.course_certificates
        (learner_id,course_id,course_version,id,rule_version,serial,assignment_hash,practice_attempt,key_id,signature,signed_record,issued_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [...keys, id, record.ruleVersion, serial, result.assignmentHash, result.practiceId, signed.keyId, signed.signature, signed.bytes, issuedAt])
      await audit({ principal, action: 'certificate.issue', subjectId: id, details: { ruleVersion: record.ruleVersion } }, tx)
      return { status: 201, data: { id, record, envelope: { ...signed, publicKey: issuer.publicKey } } }
    })
  })
  route('GET', '/learner/certificates/:id', async ({ principal, params }) => ({ data: await validateActive(db, await owner(principal, params.id)) }))
  route('GET', '/learner/certificates/:id/pdf', async ({ principal, params }) => {
    const { id, record } = await validateActive(db, await owner(principal, params.id))
    await auth.rateLimit(`certificate-pdf:${principal.userId}`, 14, 60)
    const pdf = await makeCertificatePdf(record, `${config.publicOrigin}/#/proof/cert-private-${id}`)
    return { stream(_request, response) {
      response.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': pdf.length,
        'Content-Disposition': `attachment; filename="${record.serial}.pdf"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
      response.end(pdf)
    } }
  })
  route('POST', '/learner/certificates/:id/share', async ({ principal, params, body }) => {
    if (body.publishDisplayName !== true) throw invalid('Confirm that the public link may display your name and course completion.')
    await auth.rateLimit(`certificate-share:${principal.userId}`, 12, 60)
    return db.transaction(async tx => {
      const certificate = await validateActive(tx, await owner(principal, params.id, tx, true))
      const token = randomBytes(32).toString('base64url')
      const id = randomUUID()
      const { rows: [share] } = await tx.query(`INSERT INTO capx_core.evidence_shares (id,certificate_id,token_hash,expires_at)
        VALUES ($1,$2,$3,now()+interval '7 days') RETURNING expires_at`, [id, certificate.id, digest(token)])
      await audit({ principal, action: 'certificate.share', subjectId: certificate.id }, tx)
      return { status: 201, data: { id, publicUrl: `${config.publicOrigin}/#/proof/cert-${token}`, expiresAt: share.expires_at.toISOString() } }
    })
  })
  route('GET', '/learner/certificates/:id/shares', async ({ principal, params }) => {
    const row = await owner(principal, params.id)
    const { rows } = await db.query(`SELECT id,expires_at AS "expiresAt" FROM capx_core.evidence_shares
      WHERE certificate_id=$1 AND revoked_at IS NULL AND expires_at>now() ORDER BY created_at DESC LIMIT 30`, [row.id])
    return { data: { items: rows } }
  })
  route('POST', '/learner/certificates/:id/shares/:shareId/revoke', async ({ principal, params }) => {
    if (!uuid(params.shareId)) throw notFound()
    const row = await owner(principal, params.id)
    const changed = await db.query('UPDATE capx_core.evidence_shares SET revoked_at=COALESCE(revoked_at,now()) WHERE id=$1 AND certificate_id=$2',
      [params.shareId, row.id])
    if (!changed.rowCount) throw notFound()
    await audit({ principal, action: 'certificate.revoke_share', subjectId: row.id })
    return { data: { revoked: true } }
  })
  route('GET', '/public/certificates/:token', async ({ params, address }) => {
    if (!/^[\w-]{43}$/.test(params.token)) throw notFound()
    await auth.rateLimit(`certificate-public:${address}`, 60, 60)
    const row = (await db.query(select + ` JOIN capx_core.evidence_shares s ON s.certificate_id=c.id
      WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now()`, [digest(params.token)])).rows[0]
    const { id: _id, ...publicRecord } = await validateActive(db, row)
    return { data: publicRecord }
  }, 'public')
}
