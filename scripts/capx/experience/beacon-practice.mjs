import { createHash, randomUUID } from 'node:crypto'
import { sampledCounter } from '../../../app/src/capx/motion/observability.ts'
import { ApiError, invalid, notFound, uuid } from '../platform/errors.mjs'
import { queueMistake } from './reviews.mjs'

const logs = [
  { id: 'boot', text: 'At t=20s checkout-1 started a new process after the rollout.' },
  { id: 'probe', text: 'At t=22s the health probe for search-2 returned 200.' },
  { id: 'session', text: 'At t=24s checkout-2 refreshed a configuration key.' },
]

function scenario(learnerId, courseId, version) {
  const seed = createHash('sha256').update(JSON.stringify([learnerId, courseId, version, 'beacon-counter/1'])).digest()[0]
  const low = 70 + seed % 29
  const jump = 10 + seed % 13
  const reset = 2 + seed % 8
  const totals = [low, low + jump, reset, reset + 11 + seed % 15]
  return { samples: totals.map((total, index) => ({ time: 10 * index, total })), logs }
}

export function gradeBeaconPractice(ticket, answer) {
  const correct = sampledCounter(ticket.samples)
  const increase = answer.increase === correct.increase
  const incident = answer.logId === 'boot'
  return { correct: increase && incident, increase, incident, expectedIncrease: correct.increase,
    feedback: [increase ? 'The reset-adjusted increase is correct.' : 'At the drop, add the new counter reading and keep the increases on both sides.',
      incident ? 'The startup event corroborates the reset on checkout-1.' : 'Match both the process name and the time of the drop.'],
  }
}

export function registerBeaconPractice({ route, db, auth, placement }) {
  async function incident(principal, input) {
    const { course, unit, version } = await placement(principal, input)
    if (course.roleId !== 'role-beacon-observability' || !unit.capabilityIds.includes('obs-prom-rate')) throw notFound()
    const ticket = scenario(principal.userId, course.id, version)
    return { ticket, keys: [principal.userId, course.id, version, unit.id] }
  }
  route('GET', '/learner/beacon-practice', async ({ principal, query }) => {
    const { ticket, keys } = await incident(principal, query)
    const latest = (await db.query(`SELECT feedback FROM capx_core.beacon_practice_attempts
      WHERE learner_id=$1 AND course_id=$2 AND course_version=$3 AND unit_id=$4
      ORDER BY created_at DESC LIMIT 1`, keys)).rows[0]
    return { data: { ...ticket, latest: latest?.feedback ?? null } }
  })
  route('POST', '/learner/beacon-practice', async ({ principal, body }) => {
    const { ticket, keys } = await incident(principal, body)
    if (!uuid(body.idempotencyKey) || !Number.isSafeInteger(body.increase) || body.increase < 0 || body.increase > 10_000 ||
        !ticket.logs.some(log => log.id === body.logId)) throw invalid('Enter a whole request count and choose a log event.')
    await auth.rateLimit(`beacon-practice:${principal.userId}`, 20, 60)
    const answer = { increase: body.increase, logId: body.logId }
    const feedback = gradeBeaconPractice(ticket, answer)
    return db.transaction(async tx => {
      const id = randomUUID()
      const args = [...keys, body.idempotencyKey]
      const saved = await tx.query(`INSERT INTO capx_core.beacon_practice_attempts
        (learner_id,course_id,course_version,unit_id,idempotency_key,id,response,feedback)
        VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb) ON CONFLICT DO NOTHING RETURNING id`,
      [...args, id, JSON.stringify(answer), JSON.stringify(feedback)])
      if (!saved.rowCount) {
        const { response, feedback: existing } = (await tx.query(`SELECT response,feedback FROM capx_core.beacon_practice_attempts
          WHERE learner_id=$1 AND course_id=$2 AND course_version=$3 AND unit_id=$4 AND idempotency_key=$5`, args)).rows[0]
        if (response.increase !== answer.increase || response.logId !== answer.logId) {
          throw new ApiError(409, 'PRACTICE_RETRY_MISMATCH', 'Start a new attempt to submit different answers.')
        }
        return { data: existing }
      }
      if (!feedback.correct) await queueMistake(tx, principal.userId, 'obs.counter-reset', id)
      return { data: feedback }
    })
  })
}
