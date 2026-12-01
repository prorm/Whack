import { createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { ApiError, forbidden, invalid, unauthorized } from './errors.mjs'

const scrypt = promisify(scryptCallback)
const sessionCookie = 'capx_session'
const loginCookie = 'capx_login_csrf'
const lifetime = 8 * 60 * 60
const options = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const demoEmail = {
  learner: 'demo-ananya@capable.test',
  employer: 'demo-employer@capable.test',
  mentor: 'demo-mentor@capable.test',
  admin: 'demo-admin@capable.test',
}
const token = () => randomBytes(32).toString('base64url')
const tokenFormat = /^[A-Za-z0-9_-]{43}$/
const hash = (raw) => createHash('sha256').update(raw).digest('hex')
export const normalizeEmail = (value) => typeof value === 'string' ? value.trim().toLowerCase() : ''
export const validEmail = (email) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
export const validPassword = (password) => typeof password === 'string' && password.length >= 12 && password.length <= 256

export async function passwordHash(password) {
  if (!validPassword(password)) throw invalid('Use a password between 12 and 256 characters.')
  const salt = randomBytes(16).toString('hex')
  const digest = await scrypt(password, salt, 64, options)
  return `scrypt-v1:${salt}:${digest.toString('hex')}`
}

async function verifyPassword(password, stored) {
  const [version, salt, digest] = (stored ?? '').split(':')
  const valid = version === 'scrypt-v1' && /^[a-f0-9]{32}$/.test(salt) && /^[a-f0-9]{128}$/.test(digest)
  const expected = valid ? Buffer.from(digest, 'hex') : Buffer.alloc(64)
  const actual = await scrypt(password, valid ? salt : '0'.repeat(32), 64, options)
  return timingSafeEqual(actual, expected) && valid
}

function equal(a, b) {
  return typeof a === 'string' && typeof b === 'string'
    && tokenFormat.test(a) && tokenFormat.test(b)
    && timingSafeEqual(Buffer.from(a), Buffer.from(b))
}

function cookie(headers, name) {
  const value = headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(name + '='))?.slice(name.length + 1)
  return tokenFormat.test(value ?? '') ? value : null
}

export function createAuth(db, { origin, secret, demo }) {
  const secure = origin.startsWith('https:')
  const cookieValue = (name, value, maxAge) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
  const mac = (value, encoding = 'base64url') => createHmac('sha256', secret).update(value).digest(encoding)
  const csrfFor = (raw) => mac(`session:${raw}`)

  async function session(headers) {
    const raw = cookie(headers, sessionCookie)
    if (!raw) return null
    const { rows: [user] } = await db.query(`
      SELECT u.id, u.display_name, u.role, u.scopes, u.demo,
        ARRAY(SELECT org_id FROM capx_core.memberships WHERE user_id = u.id
          ORDER BY (u.demo AND org_id = 'demo-paylane') DESC, org_id) AS org_ids
      FROM capx_core.sessions s JOIN capx_core.users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND u.disabled_at IS NULL
    `, [hash(raw)])
    if (!user) return null
    const principal = { userId: user.id, role: user.role, orgIds: user.org_ids, scopes: user.scopes, demo: user.demo }
    return { principal, displayName: user.display_name, csrfToken: csrfFor(raw), sessionKey: hash(raw) }
  }

  function checkMutation(headers, current, { login = false } = {}) {
    const expected = login ? cookie(headers, loginCookie) : current?.csrfToken
    if (headers.origin !== origin || !equal(headers['x-csrf-token'], expected)) {
      throw new ApiError(403, 'CSRF', 'Reload the app and retry this request.')
    }
  }

  async function rateLimit(key, max, seconds = 900, client = db) {
    const { rows: [{ hits }] } = await client.query(`
      INSERT INTO capx_core.rate_limits (key, expires_at, hits)
      VALUES ($1, now() + make_interval(secs => $2), 1)
      ON CONFLICT (key) DO UPDATE SET
        hits = CASE WHEN rate_limits.expires_at <= now() THEN 1 ELSE rate_limits.hits + 1 END,
        expires_at = CASE WHEN rate_limits.expires_at <= now() THEN EXCLUDED.expires_at ELSE rate_limits.expires_at END
      RETURNING hits
    `, [mac(`limit:${key}`, 'hex'), seconds])
    if (hits > max) throw new ApiError(429, 'RATE_LIMIT', 'Too many requests. Try again later.')
  }

  async function rotate(user, headers, action) {
    const previous = cookie(headers, sessionCookie)
    const raw = token()
    await db.transaction(async (tx) => {
      if (previous) await tx.query('UPDATE capx_core.sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL', [hash(previous)])
      await tx.query('INSERT INTO capx_core.sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))', [hash(raw), user.id, lifetime])
      await tx.query('INSERT INTO capx_core.audit_events (actor_id, action, subject_id) VALUES ($1, $2, $3)', [user.id, action, user.id])
    })
    return [cookieValue(sessionCookie, raw, lifetime), cookieValue(loginCookie, '', 0)]
  }

  return {
    session, checkMutation, rateLimit,
    bootstrap() {
      const csrfToken = token()
      return { data: { csrfToken }, cookies: [cookieValue(loginCookie, csrfToken, 600)] }
    },
    async login(headers, body, address) {
      const email = normalizeEmail(body?.email)
      if (!validEmail(email) || !validPassword(body?.password)) throw invalid('Enter a valid email and password.')
      await rateLimit(`login-address:${address}`, 25)
      await rateLimit(`login-email:${email}`, 8)
      const { rows: [user] } = await db.query('SELECT id, password_hash FROM capx_core.users WHERE email = $1 AND disabled_at IS NULL', [email])
      if (!(await verifyPassword(body.password, user?.password_hash))) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.')
      return { data: { signedIn: true }, cookies: await rotate(user, headers, 'auth.login') }
    },
    async logout(current) {
      await db.transaction(async (tx) => {
        await tx.query('UPDATE capx_core.sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL', [current.sessionKey])
        await tx.query('INSERT INTO capx_core.audit_events (actor_id, action) VALUES ($1, $2)', [current.principal.userId, 'auth.logout'])
      })
      return { data: { signedOut: true }, cookies: [cookieValue(sessionCookie, '', 0), cookieValue(loginCookie, '', 0)] }
    },
    async demoSwitch(current, headers, body) {
      if (!demo || !current.principal.demo) throw forbidden()
      const email = Object.hasOwn(demoEmail, body?.role) ? demoEmail[body.role] : null
      if (!email) throw invalid('Select a demo role.')
      await rateLimit(`demo-switch:${current.principal.userId}`, 20)
      const { rows: [user] } = await db.query('SELECT id FROM capx_core.users WHERE email = $1 AND demo AND disabled_at IS NULL', [email])
      if (!user) throw new ApiError(503, 'DEMO_NOT_SEEDED', 'Run the demo seed command first.')
      return { data: { signedIn: true }, cookies: await rotate(user, headers, 'auth.demo_switch') }
    },
  }
}
