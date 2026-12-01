import { randomUUID } from 'node:crypto'
import { assess, issueItems, publicTrial, trialDraftAnswers } from '../platform/assessment.mjs'
import { asReceiptDTO, storeReceipt } from '../platform/evidence.mjs'
import { ApiError, invalid, notFound, requireRole, uuid } from '../platform/errors.mjs'
import { blueprint, publicBlueprint } from '../platform/registry.mjs'
import { digest, openReceipt } from '../platform/signing.mjs'
import { queueMistake } from './reviews.mjs'

const activeQuery = `SELECT * FROM capx_core.trials WHERE blueprint_id = $1 AND learner_id = $2 AND session_hash = $3
  AND submitted_at IS NULL AND archived_at IS NULL AND expires_at > $4 ORDER BY issued_at DESC LIMIT 1`
const appeal = (message) => new ApiError(409, 'TRIAL_CONFLICT', message)

async function owned(tx, id, current, lock = false) {
  const principal = requireRole(current?.principal, ['learner'])
  if (!uuid(id)) throw notFound()
  const { rows: [row] } = await tx.query(`SELECT * FROM capx_core.trials
    WHERE id = $1 AND learner_id = $2 AND session_hash = $3 AND archived_at IS NULL${lock ? ' FOR UPDATE' : ''}`, [id, principal.userId, current.sessionKey])
  if (!row) throw notFound()
  return { ...row, demo: principal.demo }
}

async function resultView(tx, id) {
  const { rows: [row] } = await tx.query(`SELECT r.*, k.public_key, m.status AS review_status, m.digest AS review_digest,
    m.attestation, m.attestation_key_id, m.attestation_signature, a.public_key AS attestation_public_key
    FROM capx_core.receipts r JOIN capx_core.issuer_keys k ON k.id = r.key_id
    LEFT JOIN capx_core.mentor_reviews m ON m.trial_id = r.id
    LEFT JOIN capx_core.issuer_keys a ON a.id = m.attestation_key_id WHERE r.id = $1`, [id])
  const record = row && openReceipt(row)
  if (!record) throw notFound()
  return { receipt: asReceiptDTO(row, record), outcomes: record.items, overtime: record.overtime }
}

export function registerTrials({ route, db, auth, audit, getIssuer, scribe, now = () => new Date() }) {
  route('GET', '/trials/active/:id', async ({ principal, params, current }) => {
    requireRole(principal, ['learner'])
    blueprint(params.id)
    const { rows: [row] } = await db.query(activeQuery, [params.id, principal.userId, current.sessionKey, now()])
    return { data: row ? publicTrial(row) : null }
  })

  route('POST', '/trials/start', async ({ principal, current, body }) => {
    requireRole(principal, ['learner'])
    const entry = blueprint(body.blueprintId)
    if (body.confirmed !== true) throw invalid('Confirm the exam rules before starting the timer.')
    await auth.rateLimit(`trial-issue:${principal.userId}`, 10, 900)
    return db.transaction(async (tx) => {
      await tx.query('SELECT id FROM capx_core.users WHERE id = $1 FOR UPDATE', [principal.userId])
      const requestedAt = now()
      const { rows: [active] } = await tx.query(activeQuery, [entry.id, principal.userId, current.sessionKey, requestedAt])
      if (active) return { data: publicTrial(active) }
      if (entry.roleId && !(await tx.query(`SELECT 1 FROM capx_core.workplace_progress
        WHERE learner_id = $1 AND role_id = $2 AND stage = 'done'`, [principal.userId, entry.roleId])).rowCount) {
        throw appeal('Finish the Day 1 workplace ticket before starting this exam.')
      }
      const id = randomUUID()
      const { rows: [previous] } = await tx.query(`SELECT private_items, issued_at FROM capx_core.trials WHERE learner_id = $1 AND blueprint_id = $2 ORDER BY issued_at DESC LIMIT 1`, [principal.userId, entry.id])
      const issued = new Date(Math.max(requestedAt.getTime(), previous ? previous.issued_at.getTime() + 1 : 0))
      const expires = new Date(issued.getTime() + publicBlueprint(entry.id).estimatedMinutes * 60_000)
      let items = issueItems(entry)
      while (previous?.private_items.some((item, index) => item.seed === items[index]?.seed)) items = issueItems(entry)
      const { rows: [row] } = await tx.query(`INSERT INTO capx_core.trials (id, learner_id, session_hash, blueprint_id, blueprint_version, private_items, issued_at, expires_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [id, principal.userId, current.sessionKey, entry.id, entry.version, JSON.stringify(items), issued, expires])
      await audit({ principal, action: 'trial.start', subjectId: id, details: { blueprintId: entry.id, version: entry.version } }, tx)
      return { status: 201, data: publicTrial(row) }
    })
  })

  route('GET', '/trials/:id', async ({ params, current }) => {
    const row = await owned(db, params.id, current)
    return { data: { trial: publicTrial(row), result: row.submitted_at ? await resultView(db, row.id) : null } }
  })

  route('POST', '/trials/:id/draft', async ({ principal, params, current, body }) => {
    requireRole(principal, ['learner'])
    if (!Number.isInteger(body.expectedRevision) || body.expectedRevision < 0 || body.expectedRevision > 2_000_000_000) {
      throw invalid('Send the current draft revision.')
    }
    await auth.rateLimit(`trial-draft:${principal.userId}`, 40, 60)
    return db.transaction(async tx => {
      const row = await owned(tx, params.id, current, true)
      if (row.submitted_at || now() >= row.expires_at) throw appeal('This trial is closed.')
      const next = trialDraftAnswers(publicTrial(row), body.answers)
      const previous = trialDraftAnswers(publicTrial(row), row.draft_answers)
      if (JSON.stringify(next) === JSON.stringify(previous)) return { data: { revision: row.draft_revision } }
      if (body.expectedRevision !== row.draft_revision) throw appeal('Another tab saved a newer draft. Reload the attempt before saving changes.')
      const { rows: [updated] } = await tx.query(`UPDATE capx_core.trials SET draft_answers=$2::jsonb,draft_revision=draft_revision+1
        WHERE id=$1 RETURNING draft_revision`, [row.id, JSON.stringify(next)])
      return { data: { revision: updated.draft_revision } }
    })
  }, 'session', 16_000)

  route('POST', '/trials/:id/submit', async ({ params, current, principal, body, headers }) => {
    requireRole(principal, ['learner'])
    const key = headers['idempotency-key'] ?? body.idempotencyKey
    if (typeof key !== 'string' || !/^[\w-]{12,100}$/.test(key)) throw invalid('Provide a submission idempotency key.')
    await auth.rateLimit(`trial-submit:${principal.userId}`, 25, 900)
    return db.transaction(async (tx) => {
      await tx.query('SELECT id FROM capx_core.users WHERE id = $1 FOR UPDATE', [principal.userId])
      const row = await owned(tx, params.id, current, true)
      const submittedAt = row.submitted_at ?? new Date(Math.max(now().getTime(), row.issued_at.getTime()))
      const graded = assess(row, body.answers, submittedAt)
      if (row.submitted_at) {
        const result = await resultView(tx, row.id)
        if (row.submit_key !== key || result.receipt.digest !== graded.record.digest) throw appeal('This trial already has a saved submission.')
        return { data: result }
      }
      await tx.query("UPDATE capx_core.trials SET answers = $1, submitted_at = $2, submit_key = $3, draft_answers = '{}'::jsonb WHERE id = $4",
        [JSON.stringify(graded.answers), submittedAt, key, row.id])
      await storeReceipt(tx, await getIssuer(), graded.record, submittedAt)
      for (const item of graded.record.items) {
        if (!item.passed) await queueMistake(tx, principal.userId, item.id, row.id, submittedAt)
      }
      const { roleId } = blueprint(row.blueprint_id)
      if (graded.record.passed && roleId) {
        const { rows: [workspace] } = await tx.query('SELECT activity FROM capx_core.workplace_progress WHERE learner_id = $1 AND role_id = $2', [principal.userId, roleId])
        await tx.query('INSERT INTO capx_core.mentor_reviews (trial_id, digest, report) VALUES ($1, $2, $3)',
          [row.id, graded.record.digest, workspace?.activity?.report ?? ''])
      }
      await audit({ principal, action: 'trial.submit', subjectId: row.id, details: { passed: graded.record.passed, overtime: graded.record.overtime } }, tx)
      return { data: await resultView(tx, row.id) }
    })
  })

  route('POST', '/trials/:id/viva/transcribe', async ({ params, current, body }) => {
    const row = await owned(db, params.id, current)
    if (row.submitted_at || now() > row.expires_at) throw appeal('This trial can no longer receive a viva.')
    if (!scribe?.enabled()) throw new ApiError(503, 'SCRIBE_DISABLED', 'Voice transcription is unavailable. You can type instead.')
    await auth.rateLimit(`viva-transcribe:${row.learner_id}`, 4, 900)
    const data = await scribe.transcribe({ actorId: row.learner_id, subjectId: row.id, purpose: 'viva',
      media: body.media, consent: body.consent, language: body.language })
    const confirmed = await owned(db, params.id, current)
    if (confirmed.submitted_at || now() > confirmed.expires_at) throw appeal('This trial can no longer receive a viva.')
    return { data }
  }, 'session', 700_000)

  route('POST', '/trials/:id/viva', async ({ params, current, body }) => {
    const text = typeof body.text === 'string' ? body.text.trim() : ''
    if (text.length < 1 || text.length > 600) throw invalid('Type an explanation of up to 600 characters.')
    return db.transaction(async (tx) => {
      const row = await owned(tx, params.id, current, true)
      if (row.submitted_at) throw appeal('The viva must be recorded before the trial is submitted.')
      if (now() > row.expires_at) throw appeal('The exam timer has expired.')
      const spoken = body.transcriptionId !== undefined
      if (spoken && !await scribe?.verifiesViva(tx, { transcriptionId: body.transcriptionId, actorId: row.learner_id, trialId: row.id, text })) {
        throw invalid('The transcription does not match this trial and explanation. Save edited text as a typed explanation.')
      }
      const hash = digest(text)
      await tx.query(`INSERT INTO capx_core.trial_vivas (trial_id, transcript, digest) VALUES ($1, $2, $3)
        ON CONFLICT (trial_id) DO UPDATE SET transcript = EXCLUDED.transcript, digest = EXCLUDED.digest`, [row.id, text, hash])
      await tx.query('UPDATE capx_core.trials SET viva_digest = $1 WHERE id = $2', [hash, row.id])
      return { data: { saved: true, digest: hash, source: spoken ? 'voice' : 'typed', review: 'pending' } }
    })
  })
}
