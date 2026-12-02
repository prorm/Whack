import { createAuth } from './auth.mjs'
import { settings } from './config.mjs'
import { openDatabase } from './db.mjs'
import { ApiError, forbidden, invalid, requireOrg, requireRole, unavailable, unauthorized } from './errors.mjs'
import { discoverIntelligence, installIntelligence, intelligenceRoutes } from './intelligence.mjs'
import { createEvidence } from './evidence.mjs'
import { registerFixture } from './fixture.mjs'
import { getAssessmentCatalog, getCapabilities, publicBlueprint } from './registry.mjs'
import { createRouter, prefix, send } from './router.mjs'
import { createAdcTokenProvider } from '../intelligence/ai/adc.mjs'
import { loadIssuer } from './signing.mjs'
import { registerLearner } from '../experience/learner.mjs'
import { registerMentor } from '../experience/mentor.mjs'
import { registerTrials } from '../experience/trials.mjs'
import { registerWorkplace } from '../experience/workplace.mjs'
import { registerCourses } from '../experience/courses.mjs'
import { registerBeaconPractice } from '../experience/beacon-practice.mjs'
import { registerBeaconAssignment } from '../experience/beacon-assignment.mjs'
import { registerCertificates } from '../experience/certificates.mjs'
import { registerCommunity } from '../experience/community.mjs'
import { registerOperations } from '../experience/operations.mjs'
import { registerReviews } from '../experience/reviews.mjs'
import { lookupReelMedia, recordRecallMistake, registerReels } from '../experience/reels.mjs'
import { reviewedMotionSpec } from '../reviewed_motion_media.mjs'
import { createObservability } from './observability.mjs'

const absent = () => unavailable('MODULE_NOT_INSTALLED', 'The intelligence module is not installed in this build.')
export const platformPath = (path) => path === '/health' || path === prefix || path.startsWith(prefix + '/')

export async function createPlatform({ env = process.env, host = '127.0.0.1', port = 4173, db: connection, register, issuer, now, log = console, observability: suppliedObservability } = {}) {
  const config = settings(env, host, port)
  if (!config) return null
  const db = connection ?? openDatabase(env.DATABASE_URL)
  const observability = suppliedObservability ?? createObservability()
  const auth = createAuth(db, config)
  const router = createRouter(auth, log)
  const { route, handle } = router
  let intelligence = null
  let signing
  const getIssuer = () => issuer ?? (signing ??= loadIssuer(env).catch((error) => { signing = undefined; throw error }))
  const audit = ({ principal, action, subjectId, details }, tx = db) =>
    tx.query('INSERT INTO capx_core.audit_events (actor_id, action, subject_id, details) VALUES ($1, $2, $3, $4)',
      [principal?.userId ?? null, action, subjectId ?? null, JSON.stringify(details ?? {})])
  const intelligenceFor = () => {
    if (!intelligence) throw absent()
    return intelligence
  }
  const roleFor = (id) => intelligenceFor().getRole(id)
  const evidence = createEvidence({ db, config, roleFor, audit })
  // Application Default Credentials stay on the server. The token provider is only consulted by a live, budgeted,
  // explicitly enabled AI stage; it never reaches the browser, a model prompt or a log line.
  const adc = createAdcTokenProvider({ env })
  const services = {
    requireRole, requireOrg, getCapabilities, getAssessmentCatalog, audit,
    rateLimit: auth.rateLimit,
    getVertexAccessToken: ({ signal } = {}) => adc.getAccessToken({ signal }),
    describeVertexIdentity: () => adc.describe(),
    getLearnerEvidence: evidence.getLearnerEvidence,
    getCandidateCoverage: evidence.getCandidateCoverage,
    async getMentorAssignments(principal) {
      requireRole(principal, ['mentor'])
      const { rows } = await db.query('SELECT role_id AS "roleId" FROM capx_core.mentor_role_assignments WHERE mentor_id = $1 ORDER BY role_id', [principal.userId])
      return rows
    },
    async getAnalytics({ principal }) {
      requireRole(principal, ['admin'])
      const { rows: [counts] } = await db.query(`SELECT
        (SELECT count(*)::int FROM capx_core.users WHERE disabled_at IS NULL) AS users,
        (SELECT count(*)::int FROM capx_core.beacon_practice_attempts) AS "beaconPracticeAttempts",
        (SELECT count(*)::int FROM capx_core.beacon_assignment_revisions WHERE status='submitted') AS "assignmentsAwaitingReview",
        (SELECT count(*)::int FROM capx_core.course_certificates WHERE revoked_at IS NULL) AS "activeCompletionCertificates"`)
      return counts
    },
  }
  const registration = register === undefined ? await discoverIntelligence() : register
  const scribe = registration ? (await import('../intelligence/scribe.mjs')).createScribe({ db, env }) : null
  const fixture = !registration && config.fixture
  const install = registration ?? (fixture ? registerFixture : null)
  intelligence = install
    ? await installIntelligence(install, { route: (method, path, handler) => route(method, path, ({ params, query, body, principal, requestId, headers }) => handler({ params, query, body, principal, requestId, headers })), db, services, env, log })
    : null
  if (!registration) {
    for (const [method, path] of intelligenceRoutes) {
      if (fixture && method === 'GET' && /^\/(roles|courses)(\b|$)/.test(path)) continue
      route(method, path, () => { throw absent() })
    }
  }

  route('GET', '/auth/csrf', () => auth.bootstrap(), 'public')
  route('POST', '/auth/login', ({ headers, body, address }) => auth.login(headers, body, address), 'login')
  route('POST', '/auth/logout', ({ current }) => auth.logout(current))
  route('POST', '/auth/demo-switch', ({ current, headers, body }) => auth.demoSwitch(current, headers, body))
  route('GET', '/session', ({ principal, current }) => ({
    data: { ...principal, demo: config.demo && principal.demo, displayName: current.displayName, csrfToken: current.csrfToken },
  }))
  route('GET', '/capabilities', () => ({ data: services.getCapabilities() }))
  route('GET', '/assessments/catalog', () => ({ data: services.getAssessmentCatalog() }))
  route('GET', '/assessments/blueprints/:id', ({ params }) => ({ data: publicBlueprint(params.id) }))
  route('GET', '/learner/evidence', async ({ principal }) => ({ data: await evidence.getLearnerEvidence({ principal, learnerId: principal.userId }) }))
  route('GET', '/learner/consents', async ({ principal }) => ({ data: await evidence.grants(principal) }))
  route('POST', '/learner/consents', async ({ principal, body }) => ({ data: await evidence.changeConsent(principal, body) }))
  route('GET', '/employer/roles/:id/candidates', async ({ principal, params }) => ({
    data: { items: await evidence.getCandidateCoverage({ principal, roleId: params.id }), nextCursor: null },
  }))
  route('POST', '/evidence/:id/share', async ({ principal, params }) => ({ status: 201, data: await evidence.share(principal, params.id) }))
  route('GET', '/evidence/:id/shares', async ({ principal, params }) => ({ data: { items: await evidence.shares(principal, params.id), nextCursor: null } }))
  route('POST', '/evidence/shares/:id/revoke', async ({ principal, params }) => ({ data: await evidence.revoke(principal, params.id) }))
  route('GET', '/public/receipts/:token', async ({ params }) => ({ data: await evidence.publicReceipt(params.token) }), 'public')
  route('GET', '/admin/analytics', async ({ principal }) => ({ data: await services.getAnalytics({ principal }) }))
  route('POST', '/session/heartbeat', () => ({ data: { recorded: true } }))
  route('GET', '/admin/observability', async ({ principal }) => {
    requireRole(principal, ['admin'])
    if (!principal.scopes.includes('platform:admin')) throw forbidden()
    const snapshot = observability.snapshot()
    const { activeUsers, activeSessions } = await observability.activeCounts(db)
    return { data: { ...snapshot, activeUsers, activeSessions } }
  })
  route('GET', '/voice/status', ({ principal }) => {
    requireRole(principal, ['learner','employer'])
    return { data: { available: scribe?.enabled() ?? false } }
  })
  route('POST', '/employer/work-profile/transcribe', async ({ principal, body }) => {
    requireRole(principal, ['employer'])
    const orgId = body.orgId ?? principal.orgIds[0]
    if (typeof orgId !== 'string' || !orgId || orgId.length > 160) throw invalid('Choose your work profile organization.')
    requireOrg(principal, orgId)
    if (!scribe?.enabled()) throw unavailable('SCRIBE_DISABLED', 'Voice transcription is unavailable. You can type instead.')
    await auth.rateLimit(`profile-transcribe:${principal.userId}`, 4, 900)
    return { data: await scribe.transcribe({ actorId: principal.userId, subjectId: orgId, purpose: 'work-profile',
      media: body.media, consent: body.consent, language: body.language }) }
  }, 'session', 700_000)
  const context = { route, db, evidence, audit, auth, getIssuer, now, scribe }
  registerLearner({ ...context, optionalIntelligence: () => intelligence })
  registerWorkplace(context)
  registerTrials(context)
  registerMentor({ ...context, intelligenceFor })
  const { placement } = registerCourses({ ...context, intelligenceFor })
  registerBeaconPractice({ ...context, placement })
  registerBeaconAssignment({ ...context, placement })
  registerCertificates({ ...context, config })
  registerCommunity({ ...context, placement })
  registerReviews({ ...context, onWrongRecall: recordRecallMistake })
  registerReels(context)
  registerOperations({ ...context, config, optionalIntelligence: () => intelligence })

  async function health(request, response) {
    if (request.method !== 'GET') return send(response, 405, { ok: false, error: { code: 'METHOD', message: 'Use GET.' } })
    let database = 'ready'
    try { await db.query('SELECT 1 FROM capx_core.users LIMIT 1') } catch { database = 'unavailable' }
    const status = { database, intelligence: fixture ? 'fixture' : intelligence ? 'ready' : 'not_installed', worker: 'not_configured', mode: config.demo ? 'demo' : 'standard' }
    if (database !== 'ready') return send(response, 503, { ok: false, error: { code: 'DATABASE_UNAVAILABLE', message: 'Run the migrations and ensure PostgreSQL is reachable.' } })
    return send(response, 200, { ok: true, data: status })
  }

  return {
    db, config, intelligence, services, route, health, handle,
    async reviewedMotion(request, locator) {
      const current = await auth.session(request.headers)
      if (!current) throw unauthorized()
      request.observabilityIdentity = { userId: current.principal.userId, sessionKey: current.sessionKey }
      requireRole(current.principal, ['learner', 'employer', 'mentor', 'admin'])
      const course = await intelligenceFor().getPublishedCourse(locator.courseId, locator.version)
      return reviewedMotionSpec(course, locator)
    },
    async reelMedia(request, locator) {
      const current = await auth.session(request.headers)
      if (!current) throw unauthorized()
      request.observabilityIdentity = { userId: current.principal.userId, sessionKey: current.sessionKey }
      return lookupReelMedia(db, current.principal, locator)
    },
    async legacyDevice(request, pathname) {
      const current = await auth.session(request.headers)
      if (!current) throw unauthorized()
      request.observabilityIdentity = { userId: current.principal.userId, sessionKey: current.sessionKey }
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
