import { CAPABILITIES } from '../../../app/src/os/taxonomy.ts'
import { COMPETENCIES } from '../../../app/src/flux/skills.ts'
import { createAuth } from './auth.mjs'
import { settings } from './config.mjs'
import { openDatabase } from './db.mjs'
import { ApiError, requireOrg, requireRole, unavailable, unauthorized } from './errors.mjs'
import { discoverIntelligence, installIntelligence, intelligenceRoutes } from './intelligence.mjs'
import { createRouter, prefix, send } from './router.mjs'

export function getCapabilities() {
  return CAPABILITIES.map((capability) => {
    const { proof } = capability
    const flux = proof.flux && COMPETENCIES.find((item) => item.id === proof.flux)
    const validation = capability.hazardous || proof.kind === 'in_person' || (flux && flux.hazardous)
      ? 'supervised' : proof.kind === 'pending' || proof.kind === 'human' || (flux && !flux.assessment?.unseen)
        ? 'awaiting_validation' : 'validated'
    return {
      id: capability.id, title: capability.title, description: proof.label, prerequisiteIds: capability.prereqs,
      proofKind: proof.kind, registryVersion: 1, validation,
    }
  })
}

const absent = () => unavailable('MODULE_NOT_INSTALLED', 'The intelligence module is not installed in this build.')
export const platformPath = (path) => path === '/health' || path === prefix || path.startsWith(prefix + '/')

export async function createPlatform({ env = process.env, host = '127.0.0.1', port = 4173, db: connection, register, log = console } = {}) {
  const config = settings(env, host, port)
  if (!config) return null
  const db = connection ?? openDatabase(env.DATABASE_URL)
  const auth = createAuth(db, config)
  const router = createRouter(auth, log)
  const { route, handle } = router
  const services = {
    requireRole, requireOrg, getCapabilities,
    getAssessmentCatalog: () => [],
    getLearnerEvidence: async ({ principal }) => {
      requireRole(principal, ['learner', 'mentor', 'employer'])
      throw unavailable('EVIDENCE_UNAVAILABLE', 'Canonical evidence is not available yet.')
    },
    getCandidateCoverage: async ({ principal }) => {
      requireRole(principal, ['employer'])
      throw unavailable('EVIDENCE_UNAVAILABLE', 'Candidate evidence is not available yet.')
    },
    async getMentorAssignments(principal) {
      requireRole(principal, ['mentor'])
      const { rows } = await db.query('SELECT learner_id AS "learnerId" FROM capx_core.mentor_assignments WHERE mentor_id = $1 ORDER BY learner_id', [principal.userId])
      return rows
    },
    async getAnalytics({ principal }) {
      requireRole(principal, ['admin'])
      const { rows: [counts] } = await db.query('SELECT count(*)::int AS users FROM capx_core.users WHERE disabled_at IS NULL')
      return counts
    },
    async audit({ principal, action, subjectId, details }) {
      await db.query('INSERT INTO capx_core.audit_events (actor_id, action, subject_id, details) VALUES ($1, $2, $3, $4)', [principal?.userId ?? null, action, subjectId ?? null, JSON.stringify(details ?? {})])
    },
  }
  const registration = register ?? await discoverIntelligence()
  const intelligence = registration
    ? await installIntelligence(registration, { route: (method, path, handler) => route(method, path, ({ params, query, body, principal, requestId, headers }) => handler({ params, query, body, principal, requestId, headers })), db, services, env, log })
    : null
  if (!intelligence) for (const [method, path] of intelligenceRoutes) route(method, path, () => { throw absent() })

  route('GET', '/auth/csrf', () => auth.bootstrap(), 'public')
  route('POST', '/auth/login', ({ headers, body, address }) => auth.login(headers, body, address), 'login')
  route('POST', '/auth/logout', ({ current }) => auth.logout(current))
  route('POST', '/auth/demo-switch', ({ current, headers, body }) => auth.demoSwitch(current, headers, body))
  route('GET', '/session', ({ principal, current }) => ({
    data: { ...principal, demo: config.demo && principal.demo, displayName: current.displayName, csrfToken: current.csrfToken },
  }))
  route('GET', '/capabilities', () => ({ data: services.getCapabilities() }))
  route('GET', '/assessments/catalog', () => ({ data: services.getAssessmentCatalog() }))
  route('GET', '/admin/analytics', async ({ principal }) => ({ data: await services.getAnalytics({ principal }) }))

  async function health(request, response) {
    if (request.method !== 'GET') return send(response, 405, { ok: false, error: { code: 'METHOD', message: 'Use GET.' } })
    let database = 'ready'
    try { await db.query('SELECT 1 FROM capx_core.users LIMIT 1') } catch { database = 'unavailable' }
    const status = { database, intelligence: intelligence ? 'ready' : 'not_installed', worker: 'not_configured', mode: config.demo ? 'demo' : 'standard' }
    if (database !== 'ready') return send(response, 503, { ok: false, error: { code: 'DATABASE_UNAVAILABLE', message: 'Run the migrations and ensure PostgreSQL is reachable.' } })
    return send(response, 200, { ok: true, data: status })
  }

  return {
    db, config, intelligence, services, route, health, handle,
    async legacyDevice(request, pathname) {
      const current = await auth.session(request.headers)
      if (!current) throw unauthorized()
      auth.checkMutation(request.headers, current)
      requireRole(current.principal, pathname === '/api/capable/compile' ? ['employer', 'learner'] : ['learner'])
      return current.principal.userId
    },
    close: () => connection ? undefined : db.close(),
  }
}

export function platformDisabled(response, path) {
  if (path === '/health') return send(response, 200, { ok: true, data: { database: 'not_configured', intelligence: 'not_installed', worker: 'not_configured', mode: 'legacy' } })
  return send(response, 503, { ok: false, error: { code: 'PLATFORM_NOT_CONFIGURED', message: 'Configure PostgreSQL to use CAPABLE X.' } })
}

export function legacyAuthError(response, error) {
  if (!(error instanceof ApiError)) throw error
  return send(response, error.status, { error: error.message })
}
