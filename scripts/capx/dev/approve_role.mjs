// REHEARSAL ONLY: clears the human review gates of a generated role as the DEMO administrator so a demo can show the published
// course without clicking through every gate. Every decision is recorded with a comment saying it is scripted. For a real demo
// of the gates, approve them yourself in the app (Mentor / Admin) instead.
//   node scripts/capx/dev/approve_role.mjs role-<uuid>
import { readFileSync } from 'node:fs'
process.loadEnvFile?.(new URL('../../../.env', import.meta.url))
const ORIGIN = process.env.CAPX_DEMO_UPSTREAM || 'http://127.0.0.1:4189', B = `${ORIGIN}/api/capx/v1`
const ROLE = process.argv[2]
// Optional: --picks file.json maps a skill id to a title fragment to prefer (the mentor's choice), or null to skip that unit.
const picksFile = process.argv.includes('--picks') ? process.argv[process.argv.indexOf('--picks') + 1] : null
const picks = picksFile ? JSON.parse(readFileSync(picksFile, 'utf8')) : {}
if (!ROLE) { console.error('Usage: approve_role.mjs role-<id>'); process.exit(2) }
async function login(email) {
  const jar = new Map()
  const take = (r) => { for (const c of r.headers.getSetCookie?.() ?? []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)) } }
  const ck = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
  let r = await fetch(`${B}/auth/csrf`); take(r); const boot = await r.json()
  r = await fetch(`${B}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: ck(), origin: ORIGIN, 'x-csrf-token': boot.data.csrfToken }, body: JSON.stringify({ email, password: process.env.CAPX_DEMO_PASSWORD }) })
  if (!r.ok) throw new Error(`Login failed (${r.status})`)
  take(r)
  const me = await (await fetch(`${B}/session`, { headers: { cookie: ck() } })).json()
  return async (method, path, body) => {
    const x = await fetch(B + path, { method, headers: { 'content-type': 'application/json', cookie: ck(), origin: ORIGIN, 'x-csrf-token': me.data.csrfToken }, body: body ? JSON.stringify(body) : undefined })
    const j = await x.json().catch(() => ({}))
    return { status: x.status, data: j.data, error: j.error }
  }
}
const admin = await login('demo-admin@capable.test')
const NOTE = 'Scripted rehearsal review (DEMO): fictional role, resources and assessment scope.'
const course = `course-${ROLE}`
const gate = async (kind, extra = {}) => {
  const list = (await admin('GET', '/admin/gates?limit=100')).data.items.filter((g) => g.id.startsWith(`${ROLE}:`) && g.kind === kind)
  const g = list.sort((a, b) => b.version - a.version)[0]
  if (!g) return console.log(kind, 'not found')
  if (g.status === 'approved') return console.log(kind, 'already approved')
  const r = await admin('POST', `/admin/gates/${encodeURIComponent(g.id)}/decision`, { expectedVersion: g.version, decision: 'approved', comment: NOTE, ...extra })
  console.log(kind, r.status, r.error?.message ?? 'approved')
}
await gate('G2', { acceptedAi: [{ stage: 'A2', index: 0 }] })
// G3: choose the highest-scored resource for each unit that has candidates. Selection needs G3 still open and its version.
const g3 = async () => (await admin('GET', '/admin/gates?limit=100')).data.items.find((g) => g.id.startsWith(`${ROLE}:`) && g.kind === 'G3')
const g2 = (await admin('GET', '/admin/gates?limit=100')).data.items.find((g) => g.id.startsWith(`${ROLE}:`) && g.kind === 'G2')
const unitIds = (g2?.reviewPayload?.modules ?? []).flatMap((m) => m.units.map((u) => u.id)).filter((id) => !id.endsWith('-unit-capstone'))
for (const unitId of unitIds) {
  const cap = unitId.split('-unit-')[1]
  const evals = (await admin('GET', `/admin/resources/evaluations?courseId=${course}&courseVersion=1&unitId=${encodeURIComponent(unitId)}&limit=50`)).data?.items ?? []
  evals.sort((a, b) => b.points - a.points)
  const want = picks[cap]
  if (want === null) { console.log('select', cap, 'skipped by mentor choice'); continue }
  const top = want ? evals.find((e) => (e.resource?.title ?? '').toLowerCase().includes(want.toLowerCase())) ?? evals[0] : evals[0]
  if (!top) { console.log('select', cap, 'no candidates'); continue }
  const gv = (await g3())?.version
  const r = await admin('POST', '/admin/resources/select', { courseId: course, courseVersion: 1, unitId, resourceId: top.resourceId, expectedVersion: gv })
  console.log('select', cap, top.points, r.status, r.error?.message ?? '')
}
await gate('G3'); await gate('G4'); await gate('G5')
const jid = encodeURIComponent(`pipeline:${ROLE}:1`)
const job = (await admin('GET', '/admin/pipelines?limit=50')).data.items.find((x) => x.roleId === ROLE)
const r = await admin('POST', `/admin/pipelines/${jid}/action`, { action: 'publish', expectedVersion: job.version })
console.log('publish', r.status, r.error?.message ?? 'published')
console.log(`Course: ${ORIGIN}/#/courses/${course}`)
