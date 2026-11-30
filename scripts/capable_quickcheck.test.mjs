import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { makeTask } from '../app/src/flux/assess.ts'
import { makeRecord } from '../app/src/flux/passport.ts'
import EV from '../app/src/flux/blueprints/ev_charger.json' with { type: 'json' }
import { quickChecks } from './capable_quickcheck.mjs'

const answersFor = (task) => Object.fromEntries(task.asks.map((a) => [a.id, String(task.key[a.id])]))

test('a forged quick-check record is rejected: the client picked the seed and read the answer key', async () => {
  const db = new DatabaseSync(':memory:')
  const api = quickChecks(db)
  const task = makeTask('quick.idempotency', 777, EV)
  const record = makeRecord(task, answersFor(task), Date.now(), 'forged-1', 'live')
  const [status, body] = await api.handle('share', 'device-a', { record })
  assert.ok(status >= 400 && status < 500, `expected a 4xx, got ${status}`)
  assert.match(body.error, /issued and graded by the server/)
  const [unknown] = await api.handle('share', 'device-a', { ticket: '00000000-0000-4000-8000-000000000000' })
  assert.equal(unknown, 404)
})

test('quick-checks are issued without seed or key, graded once on the server, shared and revoked', async () => {
  const db = new DatabaseSync(':memory:')
  const api = quickChecks(db)
  assert.equal((await api.handle('start', 'device-a', { assessmentId: 'quick.nope' }))[0], 400)
  const [status, issued] = await api.handle('start', 'device-a', { assessmentId: 'quick.idempotency' })
  assert.equal(status, 201)
  for (const hidden of ['seed', 'key', 'working']) assert.equal(issued.task[hidden], undefined, `${hidden} must not leave the server`)
  assert.ok(issued.task.asks.length > 0 && issued.task.givens.length > 0)
  // Test oracle: the server's own row. A learner never sees this.
  const seed = db.prepare('SELECT seed FROM quick_ticket WHERE id=?').get(issued.ticket).seed
  const task = makeTask('quick.idempotency', seed, EV)
  assert.deepEqual(issued.task.asks, task.asks)

  assert.equal((await api.handle('grade', 'device-b', { ticket: issued.ticket, response: answersFor(task) }))[0], 404)
  assert.equal((await api.handle('share', 'device-a', { ticket: issued.ticket }))[0], 409, 'nothing to share before grading')
  const [, graded] = await api.handle('grade', 'device-a', { ticket: issued.ticket, response: answersFor(task) })
  assert.equal(graded.record.source, 'server')
  assert.equal(graded.record.id, issued.ticket)
  assert.ok(Object.values(graded.record.outcomes).every((o) => o.pass))
  const [, again] = await api.handle('grade', 'device-a', { ticket: issued.ticket, response: { wrong: '1' } })
  assert.deepEqual(again.record, graded.record, 'one attempt per ticket: a second grade returns the first')

  assert.equal((await api.handle('share', 'device-b', { ticket: issued.ticket }))[0], 404)
  const [, shared] = await api.handle('share', 'device-a', { ticket: issued.ticket })
  const [okStatus, view] = api.public(shared.token)
  assert.equal(okStatus, 200)
  assert.deepEqual(view.record, graded.record)
  assert.equal((await api.handle('revoke', 'device-b', { token: shared.token }))[0], 404)
  assert.equal((await api.handle('revoke', 'device-a', { token: shared.token }))[0], 200)
  assert.equal(api.public(shared.token)[0], 410)
})

test('a failed quick-check cannot be shared as proof', async () => {
  const db = new DatabaseSync(':memory:')
  const api = quickChecks(db)
  const [, issued] = await api.handle('start', 'device-a', { assessmentId: 'quick.series' })
  const wrong = Object.fromEntries(issued.task.asks.map((a) => [a.id, '0']))
  const [, graded] = await api.handle('grade', 'device-a', { ticket: issued.ticket, response: wrong })
  assert.ok(!Object.values(graded.record.outcomes).every((o) => o.pass))
  assert.equal((await api.handle('share', 'device-a', { ticket: issued.ticket }))[0], 409)
})
