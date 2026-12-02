import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { loadEnvironment, localDemoPageRedirect, settings } from '../../../scripts/capx/platform/config.mjs'
import { migrate, openDatabase } from '../../../scripts/capx/platform/db.mjs'
import { createPlatform } from '../../../scripts/capx/platform/index.mjs'
import { createObservability } from '../../../scripts/capx/platform/observability.mjs'
import { seedDemo } from '../../../scripts/capx/platform/seed.mjs'

loadEnvironment()
const databaseUrl = process.env.CAPX_TEST_DATABASE_URL
const password = process.env.CAPX_DEMO_PASSWORD
const secret = randomUUID() + randomUUID()

test('demo and fixture config cannot be served on a production or remote listener', () => {
  const env = { DATABASE_URL: 'set', SESSION_SECRET: secret, CAPX_DEMO_MODE: '1', CAPX_FIXTURE_MODE: '1' }
  assert.throws(() => settings(env, '0.0.0.0', 4173), /local development/)
  assert.throws(() => settings({ ...env, NODE_ENV: 'production', APP_ORIGIN: 'https://capable.test' }, '127.0.0.1', 4173), /local development/)
  assert.throws(() => settings({ ...env, APP_ORIGIN: 'http://127.0.0.1/path' }, '127.0.0.1', 4173), /origin/)
})

test('the alternate loopback address redirects demo page loads to the configured origin', () => {
  const env = { DATABASE_URL: 'set', SESSION_SECRET: secret, CAPX_DEMO_MODE: '1' }
  const config = settings(env, '127.0.0.1', 4173)
  const request = (host, method = 'GET') => ({ method, headers: { host } })
  const page = new URL('http://localhost:4173/?source=demo')
  assert.equal(localDemoPageRedirect(config, request('localhost:4173'), page), 'http://127.0.0.1:4173/?source=demo')
  assert.equal(localDemoPageRedirect(config, request('LOCALHOST:4173', 'HEAD'), new URL('/verify', page)), 'http://127.0.0.1:4173/verify')
  for (const host of ['localhost:4174', '127.0.0.1:4173', 'localhost.example.test:4173']) {
    assert.equal(localDemoPageRedirect(config, request(host), page), null)
  }
  assert.equal(localDemoPageRedirect(config, request('localhost:4173', 'POST'), page), null)
  assert.equal(localDemoPageRedirect(config, request('localhost:4173'), new URL('/api/capx/v1/auth/csrf', page)), null)
  assert.equal(localDemoPageRedirect(settings({ ...env, CAPX_DEMO_MODE: '0' }, '127.0.0.1', 4173), request('localhost:4173'), page), null)
})

async function serverFor(db, register = null) {
  let platform
  const observability = createObservability()
  const server = createServer((request, response) => {
    observability.observe(request, response)
    const url = new URL(request.url, origin)
    if (url.pathname === '/health') void platform.health(request, response)
    else if (url.pathname === '/__static_probe') { response.writeHead(200).end('static') }
    else if (url.pathname.startsWith('/api/capable/')) {
      void platform.legacyDevice(request, url.pathname).then(() => response.writeHead(404).end('legacy route'), (error) => response.writeHead(error.status ?? 500).end())
    } else void platform.handle(request, response, url)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = `http://127.0.0.1:${server.address().port}`
  try {
    platform = await createPlatform({
      db, register, observability, env: { DATABASE_URL: 'test database', APP_ORIGIN: origin, SESSION_SECRET: secret, CAPX_DEMO_MODE: '1', NODE_ENV: 'test' },
    })
    return { origin, observability, close: () => new Promise((resolve) => server.close(resolve)) }
  } catch (error) {
    server.close()
    throw error
  }
}

function browser(origin) {
  const cookies = new Map()
  let csrf
  const cookieHeader = () => [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
  async function send(path, { method = 'GET', body, omitCsrf = false, headers = {} } = {}) {
    const response = await fetch(origin + (path === '/health' || path.startsWith('/__') || path.startsWith('/api/capable/') ? path : '/api/capx/v1' + path), {
      method,
      headers: {
        Cookie: cookieHeader(),
        ...(method !== 'GET' ? { Origin: origin, 'Content-Type': 'application/json' } : {}),
        ...(csrf && !omitCsrf ? { 'X-CSRF-Token': csrf } : {}),
        ...headers,
      },
      body: method !== 'GET' ? JSON.stringify(body ?? {}) : undefined,
    })
    const set = response.headers.getSetCookie()
    for (const value of set) {
      const [key, token] = value.split(';')[0].split('=')
      if (token) cookies.set(key, token)
      else cookies.delete(key)
    }
    return { status: response.status, ...(await response.json()), cookies: set }
  }
  return {
    send, cookieHeader,
    async login(email, suppliedPassword = password) {
      const bootstrap = await send('/auth/csrf')
      csrf = bootstrap.data.csrfToken
      const result = await send('/auth/login', { method: 'POST', body: { email, password: suppliedPassword, role: 'admin' } })
      if (result.ok) {
        assert.ok(result.cookies.some((value) => value.startsWith('capx_session=') && value.includes('HttpOnly; SameSite=Lax')))
        const session = await send('/session')
        assert.equal(session.status, 200, JSON.stringify(session.error))
        csrf = session.data.csrfToken
        return session
      }
      return result
    },
  }
}

test('PostgreSQL sessions and the absent and present Intelligence contract', { skip: !databaseUrl && 'Set CAPX_TEST_DATABASE_URL for the PostgreSQL suite.' }, async (t) => {
  assert.notEqual(databaseUrl, process.env.DATABASE_URL, 'Use the separate test database.')
  const db = openDatabase(databaseUrl)
  t.after(() => db.close())
  await migrate(db)
  assert.deepEqual(await migrate(db), [])
  const users = await seedDemo(db, password)
  assert.deepEqual(await seedDemo(db, password), users)
  const server = await serverFor(db)
  t.after(() => server.close())
  const learner = browser(server.origin)
  assert.equal((await learner.send('/health')).data.intelligence, 'not_installed')
  assert.equal((await learner.send('/session')).status, 401)
  const signedIn = await learner.login(' DEMO-ANANYA@capable.test ')
  assert.equal(signedIn.status, 200, JSON.stringify(signedIn.error))
  assert.equal(signedIn.data.role, 'learner')
  assert.equal(signedIn.data.userId, users.learner)
  assert.equal((await learner.send('/roles')).error.code, 'MODULE_NOT_INSTALLED')
  assert.equal((await learner.send('/admin/analytics')).status, 403)
  assert.equal((await learner.send('/auth/logout', { method: 'POST', omitCsrf: true })).error.code, 'CSRF')
  assert.equal((await learner.send('/auth/logout', { method: 'POST', headers: { Origin: 'https://other.invalid' } })).error.code, 'CSRF')
  const oldCookie = learner.cookieHeader()
  assert.equal((await learner.send('/auth/demo-switch', { method: 'POST', body: { role: 'mentor' } })).status, 200)
  assert.equal((await learner.send('/session')).data.role, 'mentor')
  assert.equal((await learner.send('/session', { headers: { Cookie: oldCookie } })).status, 401)

  const expiring = browser(server.origin)
  assert.equal((await expiring.login('demo-employer@capable.test')).data.role, 'employer')
  await db.query("UPDATE capx_core.sessions SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' WHERE user_id = $1 AND revoked_at IS NULL", [users.employer])
  assert.equal((await expiring.send('/session')).status, 401)
  assert.equal((await expiring.login('demo-employer@capable.test')).data.orgIds[0], 'demo-paylane')
  const cookie = expiring.cookieHeader()
  assert.equal((await expiring.send('/auth/logout', { method: 'POST' })).status, 200)
  assert.equal((await expiring.send('/session', { headers: { Cookie: cookie } })).status, 401)

  const admin = browser(server.origin)
  assert.equal((await admin.login('demo-admin@capable.test')).data.role, 'admin')
  assert.ok((await admin.send('/admin/analytics')).data.users >= 4)
  const anonymous = browser(server.origin)
  assert.equal((await anonymous.send('/admin/observability')).status, 401)
  assert.equal((await learner.send('/admin/observability')).status, 403)
  assert.equal((await admin.send('/health')).status, 200)
  assert.equal((await admin.send('/__static_probe')).status, 200)
  const legacyUser = browser(server.origin)
  await legacyUser.login('demo-ananya@capable.test')
  assert.equal((await legacyUser.send('/api/capable/ping', { method: 'POST' })).status, 404)
  const snapshot = await admin.send('/admin/observability')
  assert.equal(snapshot.status, 200)
  assert.ok(snapshot.data.totalRequests >= 5)
  assert.ok(snapshot.data.activeUsers >= 2)
  assert.ok(snapshot.data.activeSessions >= 2)
  const aggregateText = JSON.stringify(snapshot.data)
  for (const privateValue of [users.admin, users.learner, 'demo-admin@capable.test', 'activeSessionKeys', 'activeUserIds']) {
    assert.ok(!aggregateText.includes(privateValue), `observability response leaked ${privateValue}`)
  }
  assert.equal((await admin.send('/admin/observability')).data.totalRequests, snapshot.data.totalRequests,
    'snapshot reads must not add themselves to request totals')
  const beforeHeartbeat = (await admin.send('/admin/observability')).data.totalRequests
  assert.equal((await legacyUser.send('/session/heartbeat', { method: 'POST' })).status, 200)
  const afterHeartbeat = await admin.send('/admin/observability')
  assert.equal(afterHeartbeat.data.totalRequests, beforeHeartbeat, 'heartbeats must not inflate request totals')
  const activeBeforeLogout = afterHeartbeat.data.activeSessions
  assert.equal((await legacyUser.send('/auth/logout', { method: 'POST' })).status, 200)
  const afterLogout = await admin.send('/admin/observability')
  assert.equal(afterLogout.data.activeSessions, activeBeforeLogout - 1, 'revoked sessions must stop counting immediately')

  const denied = browser(server.origin)
  const unknown = `test-${randomUUID()}@capable.test`
  assert.equal((await denied.login(unknown, password)).error.code, 'INVALID_CREDENTIALS')

  const merged = await serverFor(db, ({ route, services, db: injectedDb }) => {
    assert.equal(injectedDb, db)
    route('GET', '/employer/roles/:id/diff', ({ principal, params }) => {
      services.requireRole(principal, ['employer'])
      services.requireOrg(principal, params.id)
      return { data: { id: params.id } }
    })
    return {
      getRole: () => null, getPublishedCourse: () => null, listRoles: () => [], listPublishedCourses: () => [],
      getPendingGates: () => [], decideGate: () => null, getUnitCheckpoint: () => null,
    }
  })
  t.after(() => merged.close())
  const employer = browser(merged.origin)
  assert.equal((await employer.send('/health')).data.intelligence, 'ready')
  assert.equal((await employer.login('demo-employer@capable.test')).status, 200)
  assert.equal((await employer.send('/employer/roles/demo-paylane/diff')).data.id, 'demo-paylane')
  assert.equal((await employer.send('/employer/roles/demo-kiranacart/diff')).status, 403)
})
