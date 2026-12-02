import assert from 'node:assert/strict'
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { createServer } from 'node:http'
import { once } from 'node:events'
import test from 'node:test'
import { createObservability } from '../../../scripts/capx/platform/observability.mjs'
import { createPlatform, platformPath } from '../../../scripts/capx/platform/index.mjs'

function harness() {
  let time = 0
  let wall = 1_800_000_000_000
  const observability = createObservability({ now: () => time, wallNow: () => wall + time })
  function response(path = '/work', identity) {
    const response = new EventEmitter()
    response.statusCode = 200
    response.writableFinished = false
    response.getHeader = () => 0
    observability.observe({ url: path, observabilityIdentity: identity }, response)
    return {
      status(code) { response.statusCode = code },
      finish() { response.writableFinished = true; response.emit('finish') },
      close() { response.emit('close') },
    }
  }
  return { observability, response, advance(ms) { time += ms }, time: () => time }
}

test('rolling 60-second request totals expire old completions at the window boundary', () => {
  const h = harness()
  h.response().finish()
  assert.equal(h.observability.snapshot().requestsPerMinute, 1)
  h.advance(60_001)
  assert.equal(h.observability.snapshot().totalRequests, 0)
})

test('status is read at finish and 4xx, 5xx, error rate, mean, and nearest-rank P95 are correct', () => {
  const h = harness()
  for (let index = 1; index <= 20; index++) {
    const response = h.response()
    if (index === 2 || index === 3) response.status(404)
    if (index === 4 || index === 5) response.status(503)
    h.advance(index)
    if (index === 6) response.status(500) // status at finish wins
    response.finish()
  }
  const metrics = h.observability.snapshot()
  assert.equal(metrics.totalRequests, 20)
  assert.equal(metrics.clientErrors, 2)
  assert.equal(metrics.serverErrors, 3)
  assert.equal(metrics.failedRequests, 3)
  assert.equal(metrics.errorRate, 15)
  assert.equal(metrics.averageLatencyMs, 10.5)
  assert.equal(metrics.p95LatencyMs, 19)
})

test('an aborted response is counted separately and a later finish cannot double-count it', () => {
  const h = harness()
  const response = h.response()
  response.close()
  response.finish()
  const metrics = h.observability.snapshot()
  assert.equal(metrics.totalRequests, 0)
  assert.equal(metrics.abortedRequests, 1)
})

test('observability and heartbeat endpoints are excluded, while authenticated heartbeat updates active presence', async () => {
  const h = harness()
  const heartbeat = h.response('/api/capx/v1/session/heartbeat', { userId: 'account-a', sessionKey: 'session-a' })
  const observabilityRequest = h.response('/api/capx/v1/admin/observability')
  observabilityRequest.finish()
  heartbeat.finish()
  assert.equal(h.observability.snapshot().totalRequests, 0)
  const result = await h.observability.activeCounts({ query: async (_sql, [keys]) => ({ rows: keys.includes('session-a') ? [{ userId: 'account-a' }] : [] }) })
  assert.deepEqual(result, { activeUsers: 1, activeSessions: 1 })
  h.advance(300_001)
  assert.deepEqual(await h.observability.activeCounts({ query: async () => ({ rows: [] }) }), { activeUsers: 0, activeSessions: 0 })
})

test('active users deduplicate sessions, expiry and revocation are filtered, and snapshots expose no identities', async () => {
  const h = harness()
  for (const [userId, sessionKey] of [
    ['private-user-a', 'session-a1'], ['private-user-a', 'session-a2'], ['private-user-b', 'session-b1'], ['private-user-b', 'session-b-revoked'],
  ]) h.observability.touchPresence({ userId, sessionKey })
  const counts = await h.observability.activeCounts({ query: async (sql, [keys]) => {
    assert.match(sql, /revoked_at IS NULL/)
    assert.match(sql, /expires_at > now\(\)/)
    assert.deepEqual(keys.sort(), ['session-a1', 'session-a2', 'session-b-revoked', 'session-b1'])
    // The database omits the expired and revoked sessions; the duplicate user has two live sessions.
    return { rows: [{ userId: 'private-user-a' }, { userId: 'private-user-a' }, { userId: 'private-user-b' }] }
  } })
  assert.deepEqual(counts, { activeUsers: 2, activeSessions: 3 })
  const snapshot = h.observability.snapshot()
  assert.ok(!JSON.stringify(snapshot).includes('private-user-a'))
  assert.ok(!JSON.stringify(snapshot).includes('session-a1'))
  h.advance(300_001)
  assert.deepEqual(await h.observability.activeCounts({ query: async () => { throw new Error('stale presence should not query') } }),
    { activeUsers: 0, activeSessions: 0 })
})

test('real HTTP lifecycle observes CAPX, legacy, static, media, health, redirect, error, abort, and exclusions once', async (t) => {
  const observability = createObservability()
  const server = createServer((request, response) => {
    observability.observe(request, response)
    const path = new URL(request.url, 'http://localhost').pathname
    if (path === '/api/capx/v1/admin/observability') {
      const { activeSessionKeys: _keys, activeUserIds: _users, ...snapshot } = observability.snapshot()
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(snapshot))
    } else if (path === '/api/capx/v1/session/heartbeat') response.writeHead(200).end()
    else if (path === '/api/capx/v1/probe' || path === '/health' || path === '/assets/probe.js') response.writeHead(200).end('ok')
    else if (path === '/api/capable/probe') response.writeHead(400).end('bad request')
    else if (path === '/media/probe') response.writeHead(404).end('missing')
    else if (path === '/__redirect') response.writeHead(302, { Location: '/' }).end()
    else if (path === '/__failure') response.writeHead(500).end('failure')
    else if (path === '/__abort') { response.writeHead(200, { 'Content-Length': '10' }); response.flushHeaders(); response.destroy() }
    else response.writeHead(404).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const origin = `http://127.0.0.1:${server.address().port}`
  for (const path of ['/api/capx/v1/probe', '/api/capable/probe', '/assets/probe.js', '/media/probe', '/health', '/__redirect', '/__failure']) {
    const response = await fetch(origin + path, { redirect: 'manual' })
    await response.arrayBuffer()
  }
  await assert.rejects(fetch(origin + '/__abort').then((response) => response.arrayBuffer()))
  const beforeHeartbeat = await (await fetch(origin + '/api/capx/v1/admin/observability')).json()
  await fetch(origin + '/api/capx/v1/session/heartbeat', { method: 'POST' })
  const afterHeartbeat = await (await fetch(origin + '/api/capx/v1/admin/observability')).json()
  assert.equal(afterHeartbeat.totalRequests, beforeHeartbeat.totalRequests)
  assert.equal(afterHeartbeat.totalRequests, 7)
  assert.equal(afterHeartbeat.clientErrors, 2)
  assert.equal(afterHeartbeat.serverErrors, 1)
  assert.equal(afterHeartbeat.abortedRequests, 1)
})

test('real CAPX router serves protected aggregate metrics from authenticated HTTP traffic', async (t) => {
  const observability = createObservability()
  const secret = randomBytes(32).toString('hex')
  const rawTokens = { admin: randomBytes(32).toString('base64url'), learner: randomBytes(32).toString('base64url') }
  const sessions = new Map(Object.entries(rawTokens).map(([role, raw]) => [
    createHash('sha256').update(raw).digest('hex'), {
      id: `user-${role}`, display_name: `Test ${role}`, role, scopes: role === 'admin' ? ['platform:admin'] : [],
      org_ids: [], demo: false, live: true,
    },
  ]))
  const db = {
    async query(sql, params = []) {
      if (sql.includes('SELECT u.id, u.display_name')) {
        const record = sessions.get(params[0])
        return { rows: record?.live ? [record] : [], rowCount: record?.live ? 1 : 0 }
      }
      if (sql.includes('SELECT s.token_hash AS "sessionKey"')) {
        return { rows: params[0].flatMap((key) => {
          const record = sessions.get(key)
          return record?.live ? [{ sessionKey: key, userId: record.id }] : []
        }), rowCount: params[0].length }
      }
      return { rows: [], rowCount: 0 }
    },
  }
  let platform
  const server = createServer((request, response) => {
    observability.observe(request, response)
    const url = new URL(request.url, 'http://localhost')
    if (platformPath(url.pathname)) {
      if (url.pathname === '/health') void platform.health(request, response)
      else void platform.handle(request, response, url)
    } else if (url.pathname.startsWith('/api/capable/')) {
      void platform.legacyDevice(request, url.pathname).then(() => response.writeHead(404).end(), (error) => response.writeHead(error.status ?? 500).end())
    } else if (url.pathname === '/assets/probe.js') response.writeHead(200).end('actual static response')
    else response.writeHead(404).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const origin = `http://127.0.0.1:${server.address().port}`
  platform = await createPlatform({
    db, register: null, observability,
    env: { DATABASE_URL: 'mocked test connection', SESSION_SECRET: secret, APP_ORIGIN: origin, NODE_ENV: 'test' },
  })
  t.after(() => platform.close())
  const send = async (path, role, method = 'GET') => {
    const token = rawTokens[role]
    const headers = token ? { Cookie: `capx_session=${token}` } : {}
    if (method !== 'GET') {
      headers.Origin = origin
      headers['Content-Type'] = 'application/json'
      headers['X-CSRF-Token'] = createHmac('sha256', secret).update(`session:${token}`).digest('base64url')
    }
    const response = await fetch(origin + path, { method, headers, ...(method !== 'GET' ? { body: '{}' } : {}) })
    return { status: response.status, body: await response.json().catch(() => null) }
  }
  const health = await fetch(origin + '/health')
  assert.equal(health.status, 200)
  await health.arrayBuffer()
  const asset = await fetch(origin + '/assets/probe.js')
  assert.equal(asset.status, 200)
  await asset.arrayBuffer()
  assert.equal((await send('/api/capx/v1/admin/observability')).status, 401)
  assert.equal((await send('/api/capx/v1/admin/observability', 'learner')).status, 403)
  assert.equal((await send('/api/capable/probe', 'learner', 'POST')).status, 404)
  assert.equal((await send('/api/capx/v1/session', 'admin')).status, 200)
  const metrics = await send('/api/capx/v1/admin/observability', 'admin')
  assert.equal(metrics.status, 200)
  assert.equal(metrics.body.data.totalRequests, 4)
  assert.equal(metrics.body.data.clientErrors, 1)
  assert.equal(metrics.body.data.activeUsers, 2)
  assert.equal(metrics.body.data.activeSessions, 2)
  const serialized = JSON.stringify(metrics.body.data)
  assert.ok(!serialized.includes('user-admin'))
  assert.ok(!serialized.includes('user-learner'))
  assert.ok(!serialized.includes(rawTokens.admin))
  const heartbeat = await send('/api/capx/v1/session/heartbeat', 'admin', 'POST')
  assert.equal(heartbeat.status, 200)
  assert.equal((await send('/api/capx/v1/admin/observability', 'admin')).body.data.totalRequests, 4)
})
