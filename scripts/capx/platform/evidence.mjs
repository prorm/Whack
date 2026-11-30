import { randomBytes, randomUUID } from 'node:crypto'
import { assess } from './assessment.mjs'
import { ApiError, forbidden, invalid, notFound, requireOrg, requireRole, uuid } from './errors.mjs'
import { currentAwards, requestedCapabilities } from './registry.mjs'
import { digest, openReceipt, openReview } from './signing.mjs'

const activeRole = (role) => role?.status === 'published'
const conflict = (message) => new ApiError(409, 'STALE_VERSION', message)
const receiptSelect = `SELECT r.*, k.public_key, t.learner_id, t.blueprint_id,
  m.status AS review_status, m.digest AS review_digest, m.attestation, m.attestation_key_id, m.attestation_signature,
  a.public_key AS attestation_public_key
  FROM capx_core.receipts r JOIN capx_core.trials t ON t.id = r.id
  JOIN capx_core.issuer_keys k ON k.id = r.key_id
  LEFT JOIN capx_core.mentor_reviews m ON m.trial_id = r.id LEFT JOIN capx_core.issuer_keys a ON a.id = m.attestation_key_id`

export function asReceiptDTO(row, record, allowed) {
  const capabilityIds = currentAwards(record).filter((id) => !allowed || allowed.has(id))
  let reviewStatus = row.review_digest === record.digest ? row.review_status ?? 'none' : 'none'
  if (reviewStatus === 'approved' && !openReview(row, record)) reviewStatus = 'none'
  return {
    id: record.id, trialId: record.id, assessmentId: record.assessmentId, assessmentVersion: record.version, capabilityIds,
    passed: record.passed === true, level: reviewStatus === 'approved' && capabilityIds.length ? 'reviewer_verified' : 'system_assessed',
    issuedAt: row.issued_at.toISOString(), signature: row.signature, keyId: row.key_id, digest: record.digest, reviewStatus,
  }
}

export async function storeReceipt(tx, issuer, record, issuedAt) {
  const envelope = issuer.sign(record)
  await tx.query('INSERT INTO capx_core.issuer_keys (id, public_key) VALUES ($1, $2) ON CONFLICT DO NOTHING', [issuer.keyId, issuer.publicKey])
  await tx.query(`INSERT INTO capx_core.receipts (id, key_id, signature, signed_record, issued_at)
    VALUES ($1, $2, $3, $4, $5)`, [record.id, envelope.keyId, envelope.signature, envelope.bytes, issuedAt])
  return envelope
}

export function createEvidence({ db, config, roleFor, audit }) {
  async function roleById(id) {
    const role = typeof id === 'string' ? await roleFor(id) : null
    if (!activeRole(role)) throw notFound()
    return role
  }

  async function rowsFor(learnerId) {
    const { rows } = await db.query(receiptSelect + ' WHERE t.learner_id = $1 AND t.archived_at IS NULL ORDER BY t.issued_at DESC, r.issued_at DESC, r.id DESC', [learnerId])
    return rows
  }

  async function summarize(learnerId, allowed) {
    const rows = await rowsFor(learnerId)
    const receipts = []
    const checked = new Set()
    const proof = new Set()
    let reviewPending = 0
    for (const row of rows) {
      const first = !checked.has(row.blueprint_id)
      checked.add(row.blueprint_id)
      const record = openReceipt(row)
      if (!record) continue
      const receipt = asReceiptDTO(row, record, allowed)
      if (!allowed || (first && receipt.capabilityIds.length)) receipts.push(receipt)
      if (first) {
        for (const id of receipt.capabilityIds) proof.add(id)
        if (!allowed && receipt.reviewStatus === 'pending') reviewPending++
      }
    }
    return { learnerId, provenCapabilityIds: [...proof].sort(), receipts, reviewPending, asOf: new Date().toISOString() }
  }

  async function consentFor(principal, learnerId, roleId) {
    const role = await roleById(roleId)
    requireOrg(principal, role.orgId)
    const { rows: [consent] } = await db.query(`SELECT capability_ids FROM capx_core.evidence_consents
      WHERE learner_id = $1 AND org_id = $2 AND role_id = $3 AND revoked_at IS NULL`, [learnerId, role.orgId, role.id])
    if (!consent) throw notFound()
    return new Set(consent.capability_ids.filter((id) => role.capabilityIds.includes(id)))
  }

  async function getLearnerEvidence({ principal, learnerId, roleId }) {
    requireRole(principal, ['learner', 'mentor', 'employer'])
    if (!uuid(learnerId)) throw notFound()
    if (principal.role === 'learner' && principal.userId !== learnerId) throw notFound()
    if (principal.role === 'mentor' && !(await db.query(
      'SELECT 1 FROM capx_core.mentor_assignments WHERE mentor_id = $1 AND learner_id = $2', [principal.userId, learnerId],
    )).rowCount) throw notFound()
    const allowed = principal.role === 'employer' ? await consentFor(principal, learnerId, roleId) : undefined
    return summarize(learnerId, allowed)
  }

  async function getCandidateCoverage({ principal, roleId, capabilityIds }) {
    requireRole(principal, ['employer'])
    const role = await roleById(roleId)
    requireOrg(principal, role.orgId)
    const required = requestedCapabilities(role, capabilityIds ?? role.capabilityIds)
    const { rows } = await db.query(`SELECT c.learner_id, c.capability_ids, u.display_name, u.demo
      FROM capx_core.evidence_consents c JOIN capx_core.users u ON u.id = c.learner_id
      WHERE c.org_id = $1 AND c.role_id = $2 AND c.revoked_at IS NULL AND u.disabled_at IS NULL ORDER BY c.learner_id`, [role.orgId, role.id])
    return Promise.all(rows.map(async (row) => {
      const sharedCapabilityIds = row.capability_ids.filter((id) => required.includes(id))
      const summary = await summarize(row.learner_id, new Set(sharedCapabilityIds))
      const coveredCapabilityIds = summary.provenCapabilityIds
      const missingCapabilityIds = required.filter((id) => !coveredCapabilityIds.includes(id))
      const receiptIds = summary.receipts.map((receipt) => receipt.id)
      const completed = (await db.query(
        "SELECT 1 FROM capx_core.workplace_progress WHERE learner_id = $1 AND role_id = $2 AND stage = 'done'",
        [row.learner_id, role.id],
      )).rowCount
      return {
        learnerId: row.learner_id, displayName: row.display_name, sharedCapabilityIds, coveredCapabilityIds, missingCapabilityIds,
        receiptIds, readiness: completed && required.length && missingCapabilityIds.length === 0 ? 'simulation_complete' : 'partial', demo: row.demo,
      }
    }))
  }

  async function grants(principal) {
    requireRole(principal, ['learner'])
    const { rows } = await db.query(`SELECT role_id AS "roleId", org_id AS "orgId", capability_ids AS "capabilityIds", version,
      revoked_at AS "revokedAt" FROM capx_core.evidence_consents WHERE learner_id = $1 ORDER BY role_id`, [principal.userId])
    return rows
  }

  async function changeConsent(principal, body) {
    requireRole(principal, ['learner'])
    const role = await roleById(body.roleId)
    const revoke = body.revoke === true
    const selected = revoke ? [] : requestedCapabilities(role, body.capabilityIds)
    if (!revoke && !selected.length) throw invalid('Select at least one capability to share.')
    if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0) throw invalid('Provide the current consent version.')
    return db.transaction(async (tx) => {
      const params = [principal.userId, role.orgId, role.id, selected, body.expectedVersion, revoke]
      const { rows: [record] } = await tx.query(`
        WITH changed AS (
          UPDATE capx_core.evidence_consents SET capability_ids = $4, version = version + 1,
            revoked_at = CASE WHEN $6 THEN now() ELSE NULL END, updated_at = now()
          WHERE learner_id = $1 AND org_id = $2 AND role_id = $3 AND version = $5 RETURNING version
        ), added AS (
          INSERT INTO capx_core.evidence_consents (learner_id, org_id, role_id, capability_ids, version)
          SELECT $1, $2, $3, $4, 1 WHERE $5 = 0 AND NOT $6 ON CONFLICT DO NOTHING RETURNING version
        ) SELECT version FROM changed UNION ALL SELECT version FROM added`, params)
      if (!record) throw conflict('Consent changed. Reload before updating it.')
      await audit({ principal, action: revoke ? 'consent.revoke' : 'consent.grant', subjectId: role.id, details: { capabilityIds: selected } }, tx)
      return { roleId: role.id, orgId: role.orgId, capabilityIds: selected, version: record.version, revoked: revoke }
    })
  }

  async function share(principal, id) {
    requireRole(principal, ['learner'])
    if (!uuid(id)) throw notFound()
    return db.transaction(async (tx) => {
      const { rows: [row] } = await tx.query(`SELECT r.*, k.public_key, t.learner_id, t.blueprint_id, t.blueprint_version,
        t.private_items, t.answers, t.submitted_at, t.issued_at AS trial_issued_at, t.expires_at, t.viva_digest, u.demo
        FROM capx_core.receipts r JOIN capx_core.trials t ON t.id = r.id
        JOIN capx_core.issuer_keys k ON k.id = r.key_id JOIN capx_core.users u ON u.id = t.learner_id
        WHERE r.id = $1 AND t.learner_id = $2 AND t.archived_at IS NULL FOR UPDATE OF t`, [id, principal.userId])
      const record = row && openReceipt(row)
      if (!record) throw notFound()
      if (!currentAwards(record).length) throw conflict('This receipt does not contain current passing evidence.')
      const regraded = assess({ ...row, issued_at: row.trial_issued_at }, row.answers, row.submitted_at).record
      if (JSON.stringify(regraded) !== row.signed_record) throw conflict('The stored receipt could not be reproduced.')
      const raw = randomBytes(32).toString('base64url')
      const shareId = randomUUID()
      const { rows: [{ expires_at }] } = await tx.query(`INSERT INTO capx_core.evidence_shares (id, receipt_id, token_hash, expires_at)
        VALUES ($1, $2, $3, now() + interval '7 days') RETURNING expires_at`, [shareId, id, digest(raw)])
      await audit({ principal, action: 'evidence.share', subjectId: id }, tx)
      return { id: shareId, receiptId: id, publicShareUrl: `${config.publicOrigin}/#/proof/${raw}`, expiresAt: expires_at.toISOString() }
    })
  }

  async function revoke(principal, id) {
    requireRole(principal, ['learner'])
    if (!uuid(id)) throw notFound()
    return db.transaction(async (tx) => {
      const result = await tx.query(`UPDATE capx_core.evidence_shares s SET revoked_at = COALESCE(s.revoked_at, now())
        FROM capx_core.trials t WHERE s.id = $1 AND s.receipt_id = t.id AND t.learner_id = $2`, [id, principal.userId])
      if (!result.rowCount) throw notFound()
      await audit({ principal, action: 'evidence.revoke', subjectId: id }, tx)
      return { revoked: true }
    })
  }

  async function shares(principal, id) {
    requireRole(principal, ['learner'])
    if (!uuid(id) || !(await db.query('SELECT 1 FROM capx_core.trials WHERE id = $1 AND learner_id = $2', [id, principal.userId])).rowCount) throw notFound()
    const { rows } = await db.query(`SELECT id, expires_at AS "expiresAt" FROM capx_core.evidence_shares
      WHERE receipt_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY created_at DESC`, [id])
    return rows
  }

  async function publicReceipt(token) {
    if (!/^[\w-]{43}$/.test(token)) throw notFound()
    const { rows: [row] } = await db.query(`SELECT r.*, k.public_key, s.revoked_at, s.expires_at,
      m.status AS review_status, m.digest AS review_digest, m.attestation, m.attestation_key_id, m.attestation_signature,
      a.public_key AS attestation_public_key
      FROM capx_core.evidence_shares s JOIN capx_core.receipts r ON r.id = s.receipt_id
      JOIN capx_core.issuer_keys k ON k.id = r.key_id LEFT JOIN capx_core.mentor_reviews m ON m.trial_id = r.id
      LEFT JOIN capx_core.issuer_keys a ON a.id = m.attestation_key_id
      WHERE s.token_hash = $1`, [digest(token)])
    if (!row) throw notFound()
    if (row.revoked_at || row.expires_at <= new Date()) throw new ApiError(410, 'SHARE_REVOKED', 'This proof link is no longer active.')
    const record = openReceipt(row)
    if (!record) throw notFound()
    const review = openReview(row, record)
    return { receipt: { record, signature: row.signature, keyId: row.key_id }, publicKey: row.public_key, summary: asReceiptDTO(row, record),
      ...(review ? { review } : {}) }
  }

  return { getLearnerEvidence, getCandidateCoverage, roleById, grants, changeConsent, share, shares, revoke, publicReceipt, rowsFor }
}
