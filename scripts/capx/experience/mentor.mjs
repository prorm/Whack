import { ApiError, invalid, notFound, requireRole, uuid } from '../platform/errors.mjs'
import { currentAwards } from '../platform/registry.mjs'
import { digest, openReceipt } from '../platform/signing.mjs'

const criteria = [
  { id: 'root_cause', label: 'The report locates the incorrect refund condition.' },
  { id: 'impact', label: 'The explanation identifies the affected balance and customer impact.' },
  { id: 'regression', label: 'The regression check distinguishes the two behaviors.' },
  { id: 'prevention', label: 'The fix and prevention reasoning agree with the invariant.' },
]
const joins = `FROM capx_core.mentor_reviews m
  JOIN capx_core.receipts r ON r.id = m.trial_id
  JOIN capx_core.issuer_keys k ON k.id = r.key_id
  JOIN capx_core.trials t ON t.id = m.trial_id
  JOIN capx_core.users u ON u.id = t.learner_id
  JOIN capx_core.mentor_assignments a ON a.learner_id = t.learner_id
  LEFT JOIN capx_core.trial_vivas v ON v.trial_id = t.id`
const latest = `t.archived_at IS NULL AND NOT EXISTS (SELECT 1 FROM capx_core.trials n WHERE n.learner_id = t.learner_id AND n.blueprint_id = t.blueprint_id AND n.archived_at IS NULL
  AND (n.issued_at, n.id) > (t.issued_at, t.id))`

export function registerMentor({ route, db, audit, getIssuer, intelligenceFor }) {
  route('GET', '/mentor/queue', async ({ principal }) => {
    requireRole(principal, ['mentor'])
    const { rows } = await db.query(`SELECT r.*, k.public_key, m.digest, m.version, m.report, u.display_name,
      t.blueprint_id, v.transcript, v.digest AS viva_digest ${joins}
      WHERE a.mentor_id = $1 AND m.status = 'pending' AND ${latest} ORDER BY r.issued_at LIMIT 50`, [principal.userId])
    const items = rows.flatMap((row) => {
      const record = openReceipt(row)
      const capabilityIds = record ? currentAwards(record) : []
      if (!capabilityIds.length || record.digest !== row.digest) return []
      return [{
        id: row.id, digest: record.digest, expectedVersion: row.version, learnerName: row.display_name,
        blueprintId: row.blueprint_id, report: row.report, criteria, capabilityIds,
        issuedAt: row.issued_at.toISOString(), outcomes: record.items,
        viva: row.transcript && digest(row.transcript) === record.vivaDigest && row.viva_digest === record.vivaDigest
          ? { transcript: row.transcript, digest: row.viva_digest } : null,
      }]
    })
    return { data: { items, nextCursor: null } }
  })

  route('POST', '/mentor/reports/:id/decision', async ({ params, principal, body }) => {
    requireRole(principal, ['mentor'])
    if (!uuid(params.id)) throw notFound()
    const status = body.decision
    if (!['approved', 'changes_requested', 'rejected'].includes(status)) throw invalid('Choose a review decision.')
    const comment = typeof body.comment === 'string' ? body.comment.trim() : ''
    const checklist = Object.fromEntries(criteria.map(({ id }) => [id, body.checklist?.[id] === true]))
    if (comment.length > 1200 || (status !== 'approved' && !comment) || (status === 'approved' && Object.values(checklist).includes(false))) {
      throw invalid('Complete the rubric or explain the changes required.')
    }
    return db.transaction(async (tx) => {
      const { rows: [subject] } = await tx.query(`SELECT t.learner_id ${joins}
        WHERE m.trial_id = $1 AND a.mentor_id = $2`, [params.id, principal.userId])
      if (!subject) throw notFound()
      await tx.query('SELECT id FROM capx_core.users WHERE id = $1 FOR UPDATE', [subject.learner_id])
      const { rows: [row] } = await tx.query(`SELECT r.*, k.public_key, m.version, m.status, m.digest ${joins}
        WHERE m.trial_id = $1 AND a.mentor_id = $2 AND ${latest} FOR UPDATE OF m`, [params.id, principal.userId])
      const receipt = row && openReceipt(row)
      if (!receipt || !currentAwards(receipt).length || row.status !== 'pending' || row.version !== body.expectedVersion
        || row.digest !== body.digest || receipt.digest !== body.digest) {
        throw new ApiError(409, 'STALE_REVIEW', 'This review no longer matches the current attempt.')
      }
      const approval = status === 'approved'
      const persisted = approval ? 'approved' : 'changes_requested'
      const issuer = approval ? await getIssuer() : null
      const at = new Date()
      const signed = issuer?.sign({ kind: 'mentor-review', trialId: receipt.id, digest: receipt.digest, decision: status,
        rubricVersion: 1, reviewedAt: at.toISOString(), reviewerRef: digest(principal.userId) })
      if (issuer) await tx.query('INSERT INTO capx_core.issuer_keys (id, public_key) VALUES ($1, $2) ON CONFLICT DO NOTHING', [issuer.keyId, issuer.publicKey])
      await tx.query(`UPDATE capx_core.mentor_reviews SET version = version + 1, reviewer_id = $1, status = $2, checklist = $3,
        comment = $4, decided_at = $5, attestation = $6, attestation_key_id = $7, attestation_signature = $8 WHERE trial_id = $9`,
      [principal.userId, persisted, JSON.stringify(checklist), comment, at, signed?.bytes, signed?.keyId, signed?.signature, params.id])
      await audit({ principal, action: `review.${status}`, subjectId: params.id, details: { digest: receipt.digest } }, tx)
      return { data: { id: params.id, reviewStatus: persisted, version: row.version + 1 } }
    })
  })

  route('GET', '/mentor/gates', async ({ principal }) => {
    requireRole(principal, ['mentor'])
    return { data: { items: await intelligenceFor().getPendingGates(principal), nextCursor: null } }
  })
  route('POST', '/mentor/gates/:id/decision', async ({ principal, params, body }) => {
    requireRole(principal, ['mentor'])
    const { expectedVersion, decision, comment, acceptedAi } = body
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || !['approved', 'changes_requested', 'rejected'].includes(decision)
      || (comment !== undefined && (typeof comment !== 'string' || comment.length > 1200))) throw invalid('Provide a valid gate decision and version.')
    return { data: await intelligenceFor().decideGate({ principal, gateId: params.id, expectedVersion, decision, comment, acceptedAi }) }
  })
}
