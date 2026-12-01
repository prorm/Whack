import { CODE_CONTEXT, gradeBrief, trapCode } from '../../../app/src/os/aipair.ts'
import { referenceCode } from '../../../app/src/os/codelab.ts'
import { process as replay } from '../../../app/src/flux/payments.ts'
import { ApiError, invalid, notFound, requireRole } from '../platform/errors.mjs'
import { reportMistake } from './reels.mjs'

export const paylane = 'role-paylane-backend'
const logs = [
  { id: 'payment', text: '09:04:11 received payment.captured · ORDER-DEMO-9 · ₹640', channel: 'webhook' },
  { id: 'first', text: '09:05:08 ledger applied refund · ORDER-DEMO-9 · ₹200', channel: 'ledger' },
  { id: 'cause', text: '09:06:31 handler compared ₹500 with total captured ₹640 after ₹200 refunded', channel: 'refunds' },
  { id: 'alert', text: '09:06:33 alert: refund total exceeds captured funds', channel: 'alerts' },
]
const code = {
  trap: trapCode('refund'),
  fixed: referenceCode(),
  guard: { captured: 'if (paise > captured)', balance: 'if (paise > captured - refunded)' },
}
const changes = { investigate: 'brief', test: 'test', fix: 'fix', review: 'report' }
const allowed = /^[\w-]+$/

function guardedText(value, max) {
  if (typeof value !== 'string' || value.length > max) throw invalid(`Use text of up to ${max} characters.`)
  if (/(?:\.(?:env)(?:\b|_)|(?:secret|api[-_ ]?key|password|access[-_ ]?token)\s*[:=]|sk_(?:live|test)_|(?:\d[ -]?){13,19}\b|\S+@\S+\.\S+)/i.test(value)) {
    throw new ApiError(422, 'CONTEXT_REDACTION', 'Remove credentials or customer identifiers and use the synthetic ticket context.')
  }
  return value.trim()
}

function refundRun(capture, refunds) {
  const entries = [
    { type: 'payment.captured', amount: (capture / 100).toFixed(2) },
    ...refunds.map((amount) => ({ type: 'refund.requested', amount: (amount / 100).toFixed(2) })),
  ].map((event, index) => ({ ...event, id: `demo-${index}`, orderId: 'ORDER-DEMO-9' }))
  const actual = replay(entries)
  const copilotStatuses = [200, ...refunds.map((amount) => amount > capture ? 422 : 200)]
  return { correct: actual.statuses, copilot: copilotStatuses, remaining: capture - actual.refundedPaise }
}

const visible = [
  { label: 'One affordable refund', status: 200, data: refundRun(64_000, [20_000]) },
  { label: 'One refund above capture', status: 422, data: refundRun(64_000, [65_000]) },
].map(({ label, status, data }) => ({ label, status, copilotPassed: data.copilot.at(-1) === status, referencePassed: data.correct.at(-1) === status }))

function testInput(body) {
  const values = [body.capturePaise, body.firstRefundPaise, body.secondRefundPaise]
  if (values.some((value) => !Number.isSafeInteger(value) || value < 1 || value > 1_000_000) || ![200, 422].includes(body.expectedStatus)) {
    throw invalid('Use whole paise from 1 to 1,000,000 and select an expected status.')
  }
  const [capture, first, second] = values
  const result = refundRun(capture, [first, second])
  const correctStatus = result.correct.at(-1)
  const copilotStatus = result.copilot.at(-1)
  return { capture, first, second, expectedStatus: body.expectedStatus, correctStatus, copilotStatus,
    exposes: correctStatus !== copilotStatus && correctStatus === body.expectedStatus }
}

function view(role, row) {
  return {
    roleId: role.id, companyName: role.companyName, roleTitle: role.title, demo: role.demo,
    stage: row?.stage ?? 'assigned', version: row?.version ?? 0, activity: row?.activity ?? {},
    profile: role.workProfile,
    ticket: { id: 'PAY-212', title: 'Prevent cumulative over-refunds', logs, context: CODE_CONTEXT, code, visible },
  }
}

export function registerWorkplace({ route, db, evidence, audit, auth }) {
  async function access(principal, roleId) {
    requireRole(principal, ['learner'])
    if (typeof roleId !== 'string' || !allowed.test(roleId)) throw notFound()
    const role = await evidence.roleById(roleId)
    if (role.id !== paylane) throw new ApiError(422, 'NO_WORKPLACE', 'This role has no published workplace simulation.')
    return role
  }

  route('GET', '/workplace/:id', async ({ principal, params }) => {
    const role = await access(principal, params.id)
    const { rows: [row] } = await db.query('SELECT stage, version, activity FROM capx_core.workplace_progress WHERE learner_id = $1 AND role_id = $2', [principal.userId, role.id])
    return { data: view(role, row) }
  })

  route('POST', '/workplace/:id/actions', async ({ principal, params, body }) => {
    const role = await access(principal, params.id)
    await auth.rateLimit(`workplace:${principal.userId}`, 90, 60)
    return db.transaction(async (tx) => {
      await tx.query('SELECT id FROM capx_core.users WHERE id = $1 FOR UPDATE', [principal.userId])
      const { rows: [row] } = await tx.query('SELECT stage, version, activity FROM capx_core.workplace_progress WHERE learner_id = $1 AND role_id = $2', [principal.userId, role.id])
      const stage = row?.stage ?? 'assigned'
      const version = row?.version ?? 0
      if (body.expectedVersion !== version) throw new ApiError(409, 'STALE_VERSION', 'Reload the ticket before updating.')
      const activity = { ...row?.activity }
      let next = stage
      const action = body.action
      if (typeof action !== 'string') throw invalid('Select a ticket action.')
      if (stage === 'assigned' && action === 'accept') {
        next = 'investigate'
      } else if (stage === 'investigate' && action === 'pin') {
        if (!logs.some((line) => line.id === body.lineId)) throw invalid('Select a log line.')
        activity.pin = body.lineId
      } else if (changes[stage] !== action || stage === 'done') {
        throw new ApiError(409, 'WORKPLACE_STAGE', 'Complete the current ticket step first.')
      } else if (stage === 'investigate') {
        if (activity.pin !== 'cause') throw invalid('Pin the line that shows the incorrect comparison.')
        if (!Array.isArray(body.contextIds) || body.contextIds.some((id) => typeof id !== 'string' || !CODE_CONTEXT.some((item) => item.id === id))) throw invalid('Select context from the ticket.')
        const brief = guardedText(body.brief, 600)
        const result = gradeBrief(CODE_CONTEXT, body.contextIds)
        if (result.leaked.length) throw new ApiError(422, 'CONTEXT_REDACTION', 'Keep secrets and customer files out of the brief.')
        if (!result.passed || brief.length < 20) throw invalid('Include the ticket, log, handler, contract, and a specific request.')
        activity.brief = { contextIds: [...new Set(body.contextIds)], text: brief }
        next = 'test'
      } else if (stage === 'test') {
        activity.test = testInput(body)
        if (activity.test.exposes) next = 'fix'
        else await reportMistake(tx, { learnerId: principal.userId, topic: 'refund', misconceptionId: 'mc.visible-tests-are-proof', evidenceRef: 'workplace:regression-test',
          sourceAttemptId: `workplace:${role.id}:${version}:test`, producer: 'workplace', fsrsEventId: `${role.id}:${version}` })
      } else if (stage === 'fix') {
        if (!['captured', 'balance'].includes(body.guard)) throw invalid('Select the refund guard.')
        activity.guard = body.guard
        const result = refundRun(activity.test.capture, [activity.test.first, activity.test.second])
        const selected = body.guard === 'balance' ? result.correct : result.copilot
        activity.regressionPassed = selected.at(-1) === activity.test.expectedStatus
        if (activity.regressionPassed) next = 'review'
        else await reportMistake(tx, { learnerId: principal.userId, topic: 'refund', misconceptionId: body.guard === 'captured' ? 'mc.refund-vs-capture-only' : null,
          evidenceRef: `workplace:guard:${body.guard}`, sourceAttemptId: `workplace:${role.id}:${version}:fix`, producer: 'workplace', fsrsEventId: `${role.id}:${version}` })
      } else if (stage === 'review') {
        const report = guardedText(body.report, 1200)
        if (report.length < 40) throw invalid('Explain the root cause, regression test and fix in your report.')
        activity.report = report
        next = 'done'
      }
      const { rows: [saved] } = await tx.query(`INSERT INTO capx_core.workplace_progress (learner_id, role_id, stage, version, activity)
        VALUES ($1, $2, $3, $4, $5) ON CONFLICT (learner_id, role_id) DO UPDATE SET
        stage = EXCLUDED.stage, version = EXCLUDED.version, activity = EXCLUDED.activity, updated_at = now()
        RETURNING stage, version, activity`, [principal.userId, role.id, next, version + 1, JSON.stringify(activity)])
      await audit({ principal, action: `workplace.${action}`, subjectId: role.id, details: { stage: next } }, tx)
      return { data: view(role, saved) }
    })
  })
}
