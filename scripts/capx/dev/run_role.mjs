// Local demo helper: take a job description for ANY role through the real CAPX pipeline against the running local server.
//   node scripts/capx/dev/run_role.mjs "Machine Learning Intern" "Paylane Fintech (DEMO)" path/to/job.txt
// Steps: employer posts the role -> employer confirms (G1) -> admin runs the pipeline -> live AI stages (retried while a
// validator rejects the model's draft; passing parts are cached) -> live resource discovery per unit.
// Uses the DEMO accounts (CAPX_DEMO_PASSWORD from .env). Paid calls go through the budget ledger like any other run.
import { readFileSync } from 'node:fs'

process.loadEnvFile?.(new URL('../../../.env', import.meta.url))
const ORIGIN = process.env.CAPX_DEMO_UPSTREAM || 'http://127.0.0.1:4189'
const B = `${ORIGIN}/api/capx/v1`
const [title, company, file] = process.argv.slice(2)
if (!title || !company || !file) { console.error('Usage: run_role.mjs "<role title>" "<company (DEMO)>" <job-description.txt>'); process.exit(2) }

async function login(email) {
  const jar = new Map()
  const take = (r) => { for (const c of r.headers.getSetCookie?.() ?? []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)) } }
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
  let r = await fetch(`${B}/auth/csrf`); take(r)
  const boot = await r.json()
  r = await fetch(`${B}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookie(), origin: ORIGIN, 'x-csrf-token': boot.data.csrfToken }, body: JSON.stringify({ email, password: process.env.CAPX_DEMO_PASSWORD }) })
  if (r.status === 429) throw new Error('Login is rate-limited (8 per email per 15 min). Wait, or sign in through the app.')
  if (!r.ok) throw new Error(`Login failed (${r.status}). Is CAPX_DEMO_PASSWORD set and the demo seeded?`)
  take(r)
  const me = await (await fetch(`${B}/session`, { headers: { cookie: cookie() } })).json()
  const csrf = me.data.csrfToken
  const call = async (method, path, body) => {
    const res = await fetch(B + path, { method, headers: { 'content-type': 'application/json', cookie: cookie(), origin: ORIGIN, 'x-csrf-token': csrf }, body: body ? JSON.stringify(body) : undefined })
    return { status: res.status, data: (await res.json().catch(() => ({}))).data, raw: null }
  }
  return call
}

const text = readFileSync(file, 'utf8')
const employer = await login('demo-employer@capable.test')
let r = await employer('POST', '/employer/roles', { title, companyName: company, sourceText: text })
if (r.status !== 200) throw new Error(`Create failed (${r.status})`)
const role = r.data
console.log(`\nRole ${role.id}`)
for (const q of role.requirements) console.log(`  ${q.status === 'mapped' ? '✓' : '·'} ${q.alias}  →  ${q.capabilityId ?? 'awaiting validation'}  (${q.priority})`)
r = await employer('POST', `/employer/roles/${role.id}/confirm`, { expectedVersion: role.version }); console.log('G1 employer confirm', r.status)
r = await employer('POST', `/employer/roles/${role.id}/generate`, { expectedVersion: role.version }); console.log('queued pipeline', r.status)

const admin = await login('demo-admin@capable.test')
const jid = encodeURIComponent(`pipeline:${role.id}:1`)
const jobs = async () => (await admin('GET', '/admin/pipelines?limit=50')).data.items.find((x) => x.roleId === role.id)
let job = await jobs()
if (job && ['queued', 'failed', 'running'].includes(job.status)) { r = await admin('POST', `/admin/pipelines/${jid}/action`, { action: 'run', expectedVersion: job.version }); console.log('pipeline run', r.status) }
for (let i = 1; i <= 5; i++) {
  if (i > 1) await admin('POST', `/admin/pipelines/${jid}/ai-stages/reset`, { stage: 'A2' })
  const t = Date.now()
  r = await admin('POST', `/admin/pipelines/${jid}/ai-stages`, {})
  const out = r.data?.outcomes ?? []
  console.log(`AI stages (try ${i}, ${Math.round((Date.now() - t) / 1000)}s):`, out.map((o) => `${o.stage}:${o.status}`).join(' '))
  if (out.find((o) => o.stage === 'A2')?.status === 'succeeded') break
}
const course = `course-${role.id}`
const units = (role.capabilityIds ?? []).map((id) => `${course}-unit-${id}`)
for (const unitId of units) {
  r = await admin('POST', '/admin/resources/discover', { courseId: course, unitId, courseVersion: 1 })
  console.log(`resources ${unitId.split('-unit-')[1]}: ${r.status} · ${r.data?.queued?.length ?? 0} queued`)
}
const b = (await admin('GET', '/admin/budget')).data
console.log(`\nSpent today $${((b?.todayCommittedMicrodollars ?? 0) / 1e6).toFixed(2)} · remaining $${((b?.remainingMicrodollars ?? 0) / 1e6).toFixed(2)}`)
console.log(`Open ${ORIGIN}/#/mentor to approve G2/G3, then Admin → Publish.`)
