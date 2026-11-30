// Server-issued FLUX quick-checks. The server picks the seed, sends the learner the task without its answer key or
// worked solution, grades the raw answers once, and only a check it issued and graded can be shared.
// A record built in the browser (seed chosen by the client, answers read from client code) is never accepted as proof.
import { randomInt, randomUUID } from 'node:crypto'
import { makeTask } from '../app/src/flux/assess.ts'
import { makeRecord } from '../app/src/flux/passport.ts'
import EV_BLUEPRINT from '../app/src/flux/blueprints/ev_charger.json' with { type: 'json' }

export const QUICK_CHECKS = new Set(['quick.series', 'wo.solar-string', 'wo.ev-load', 'quick.idempotency', 'quick.backoff'])
const UUID = /^[a-f0-9-]{36}$/

/** What the learner may see before answering: no seed, key or worked solution. */
export function learnerTask(task) {
  const { assessmentId, version, label, story, givens, asks, tolerance } = task
  return { assessmentId, version, label, story, givens, asks, tolerance }
}

function validResponse(task, response) {
  if (!response || typeof response !== 'object' || Array.isArray(response)) return null
  const ids = new Set(task.asks.map((a) => a.id))
  const out = {}
  for (const [k, v] of Object.entries(response)) {
    if (!ids.has(k) || typeof v !== 'string' || v.length > 48) return null
    out[k] = v
  }
  return out
}

export function quickChecks(db, { now = Date.now } = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS proof_share (
      token TEXT PRIMARY KEY, device TEXT NOT NULL, payload TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS quick_ticket (
      id TEXT PRIMARY KEY, device TEXT NOT NULL, assessment TEXT NOT NULL, seed INTEGER NOT NULL, version INTEGER NOT NULL,
      issued_at INTEGER NOT NULL, record TEXT
    );
    CREATE INDEX IF NOT EXISTS quick_ticket_device ON quick_ticket(device, assessment);
  `)
  const issue = db.prepare('INSERT INTO quick_ticket(id,device,assessment,seed,version,issued_at) VALUES (?,?,?,?,?,?)')
  const lastSeed = db.prepare('SELECT seed FROM quick_ticket WHERE device=? AND assessment=? ORDER BY rowid DESC LIMIT 1')
  const own = db.prepare('SELECT * FROM quick_ticket WHERE id=? AND device=?')
  const saveRecord = db.prepare('UPDATE quick_ticket SET record=? WHERE id=? AND record IS NULL')
  const addShare = db.prepare('INSERT INTO proof_share (token, device, payload, at) VALUES (?, ?, ?, ?)')
  const revokeShare = db.prepare('UPDATE proof_share SET revoked = 1 WHERE token = ? AND device = ?')
  const readShare = db.prepare('SELECT payload, revoked, at FROM proof_share WHERE token = ?')

  return {
    public(token) {
      if (!UUID.test(token)) return [404, { error: 'No record at this link.' }]
      const row = readShare.get(token)
      if (!row) return [404, { error: 'No record at this link.' }]
      if (row.revoked) return [410, { error: 'The learner revoked this link.' }]
      return [200, { record: JSON.parse(row.payload), regraded: true, at: row.at }]
    },
    async handle(path, device, body) {
      if (path === 'start') {
        const { assessmentId } = body
        if (!QUICK_CHECKS.has(assessmentId)) return [400, { error: 'Choose an available check.' }]
        const previous = lastSeed.get(device, assessmentId)?.seed
        let seed = randomInt(1, 1_000_000)
        while (seed === previous) seed = randomInt(1, 1_000_000)
        const task = makeTask(assessmentId, seed, EV_BLUEPRINT)
        const id = randomUUID()
        issue.run(id, device, assessmentId, seed, task.version, now())
        return [201, { ticket: id, task: learnerTask(task) }]
      }
      if (path === 'revoke') {
        const { token } = body
        if (typeof token !== 'string' || !UUID.test(token)) return [400, { error: 'Invalid link.' }]
        return revokeShare.run(token, device).changes ? [200, { revoked: true }] : [404, { error: 'Only the learner who created a link can revoke it.' }]
      }
      if (path !== 'grade' && path !== 'share') return [404, { error: 'Endpoint not found.' }]
      if (path === 'share' && body.record !== undefined && body.ticket === undefined) {
        return [409, { error: 'Only a check issued and graded by the server can be shared. Take the server check to create proof.' }]
      }
      const row = typeof body.ticket === 'string' && UUID.test(body.ticket) ? own.get(body.ticket, device) : null
      if (!row) return [404, { error: 'This check was not issued to this learner.' }]
      const task = makeTask(row.assessment, row.seed, EV_BLUEPRINT)
      if (path === 'grade') {
        if (row.record) return [200, { record: JSON.parse(row.record) }]
        if (task.version !== row.version) return [409, { error: 'This check was issued for an older task version. Take a new check.' }]
        const response = validResponse(task, body.response)
        if (!response) return [400, { error: 'Answer each question with a short value.' }]
        const record = makeRecord(task, response, now(), row.id, 'server')
        saveRecord.run(JSON.stringify(record), row.id)
        return [200, { record: JSON.parse(own.get(row.id, device).record) }]
      }
      if (!row.record) return [409, { error: 'Submit the check before sharing it.' }]
      const record = JSON.parse(row.record)
      if (!Object.values(record.outcomes).every((o) => o?.pass)) return [409, { error: 'Only a passed check can be shared as proof.' }]
      const token = randomUUID()
      addShare.run(token, device, row.record, now())
      return [200, { token, regraded: true }]
    },
  }
}
