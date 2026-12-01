// Demo-only bridge: lets the main site (no accounts) drive the real CAPX pipeline for any role by signing in as the fictional
// DEMO accounts on a local CAPX server. It exists only when CAPX_DEMO_UPSTREAM is set, only answers loopback callers, and only
// forwards an allowlist of pipeline paths. Every call still goes through CAPX's own auth, CSRF, validation, gates and budget
// ledger; the bridge adds no powers. Never enable it on a public host.
const ACCOUNTS = { employer: 'demo-employer@capable.test', mentor: 'demo-mentor@capable.test', admin: 'demo-admin@capable.test', learner: 'demo-ananya@capable.test' }
const ALLOW = [/^\/employer\/roles(\/[\w:.-]+(\/(confirm|generate|compile))?)?$/, /^\/admin\/pipelines(\/[^/]+(\/(action|stages|ai-stages|ai-stages\/reset))?)?(\?.*)?$/,
  /^\/admin\/gates(\/[^/]+\/decision)?(\?.*)?$/, /^\/admin\/resources\/(discover|select|evaluations)(\?.*)?$/, /^\/admin\/budget$/, /^\/courses(\/[\w:.-]+)?(\?.*)?$/]
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

export function createDemoProxy({ upstream, password, env = process.env }) {
  const origin = new URL(upstream).origin
  const base = `${origin}/api/capx/v1`
  const sessions = new Map()

  async function login(as) {
    const jar = new Map()
    const take = (r) => { for (const c of r.headers.getSetCookie?.() ?? []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)) } }
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
    let r = await fetch(`${base}/auth/csrf`); take(r)
    const boot = await r.json()
    r = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookie(), origin, 'x-csrf-token': boot.data.csrfToken }, body: JSON.stringify({ email: ACCOUNTS[as], password }) })
    if (!r.ok) throw Object.assign(new Error(r.status === 429 ? 'Demo sign-in is rate limited. Wait a few minutes.' : 'Demo sign-in failed. Is the CAPX server seeded?'), { status: 502 })
    take(r)
    const me = await (await fetch(`${base}/session`, { headers: { cookie: cookie() } })).json()
    const session = { cookie: cookie(), csrf: me.data.csrfToken }
    sessions.set(as, session)
    return session
  }

  async function call(as, method, path, body, retry = true) {
    const session = sessions.get(as) ?? await login(as)
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', cookie: session.cookie, origin, 'x-csrf-token': session.csrf },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}), signal: AbortSignal.timeout(12 * 60_000) })
    if ((res.status === 401 || res.status === 403) && retry) { sessions.delete(as); return call(as, method, path, body, false) }
    return { status: res.status, body: await res.json().catch(() => ({})) }
  }

  /** `request` is the Node request (already parsed body is passed in). Returns [status, json]. */
  return async function handle(request, body) {
    if (!LOOPBACK.has(request.socket.remoteAddress ?? '')) return [403, { error: 'The demo bridge answers this computer only.' }]
    if (!password) return [503, { error: 'Set CAPX_DEMO_PASSWORD to use the live demo pipeline.' }]
    const { as, method = 'GET', path, body: payload } = body ?? {}
    if (!ACCOUNTS[as] || !['GET', 'POST'].includes(method) || typeof path !== 'string' || !ALLOW.some((re) => re.test(path))) {
      return [400, { error: 'That request is not part of the demo pipeline.' }]
    }
    try {
      const out = await call(as, method, path, payload)
      return [out.status, out.body]
    } catch (error) {
      return [error.status ?? 502, { error: error.message || 'The pipeline server is not reachable. Start it on the upstream port.' }]
    }
  }
}
