import { randomBytes, randomUUID } from 'node:crypto';
import { registerIntelligence } from '../index.mjs';
import { getFixtureAssessments, getFixtureCapabilities } from '../registry-fixture.mjs';
import { IntelligenceError, localRole } from '../support.mjs';

const prefix = '/api/capx/v1';
const roleDisplays = { employer: 'Paylane employer', admin: 'Content administrator', mentor: 'Assigned mentor', learner: 'Ananya learner' };
const roleIds = { employer: '2de0d9fe-529c-4bcb-b365-0556dcd09259', admin: 'd8c75338-0d8a-4902-8cc6-8a4464c3e2e2', mentor: '4dabf9ea-79d0-427e-a381-2b4980ca100a', learner: '5f883b9a-1d5b-49ff-8b13-9642103edba2' };

export function demoPrincipal(role, orgId = 'demo-paylane') {
  return {
    userId: roleIds[role], displayName: roleDisplays[role], role, demo: true,
    orgIds: role === 'employer' ? [orgId] : [], scopes: role === 'admin' ? ['intelligence:admin'] : [],
  };
}

export function fixtureServices(overrides = {}) {
  return {
    requireRole: localRole,
    requireOrg(principal, orgId) {
      return principal.orgIds.includes(orgId);
    },
    getCapabilities: getFixtureCapabilities,
    getAssessmentCatalog: getFixtureAssessments,
    getMentorAssignments: () => ['role-paylane-backend'],
    getCandidateCoverage: () => [],
    getAnalytics: () => ({ items: [], sampleSize: 0 }),
    audit: async () => {},
    ...overrides,
  };
}

export function routeTable() {
  const entries = [];
  return {
    route(method, path, handler) {
      if (entries.some(row => row.method === method && row.path === path)) throw new Error('Duplicate route ' + method + ' ' + path);
      entries.push({ method, path, handler, parts: path.split('/') });
    },
    async execute(method, path, { principal = null, body = {}, query = {}, headers = {} } = {}) {
      const parts = path.split('/').map(decodeURIComponent);
      const match = entries.find(row => row.method === method && parts.length === row.parts.length &&
        row.parts.every((part, i) => part.startsWith(':') || part === parts[i]));
      if (!match) return { status: 404, error: { code: 'ROUTE_NOT_FOUND', message: 'This route is unavailable in the standalone preview.' } };
      const params = Object.fromEntries(match.parts.flatMap((part, i) => part.startsWith(':') ? [[part.slice(1), parts[i]]] : []));
      return match.handler({ params, query, body, principal, requestId: randomUUID(), headers });
    },
  };
}

async function readJson(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new IntelligenceError(400, 'JSON_REQUIRED', 'Send a JSON request.');
  }
  const chunks = [];
  let count = 0;
  for await (const chunk of request) {
    count += chunk.length;
    if (count > 96 * 1024) throw new IntelligenceError(400, 'BODY_TOO_LARGE', 'The work profile is too large.');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Object required');
    return value;
  } catch {
    throw new IntelligenceError(400, 'INVALID_JSON', 'Send a valid JSON object.');
  }
}

function send(response, result) {
  response.writeHead(result.status ?? 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  response.end(JSON.stringify(result.error ? { ok: false, error: result.error } : { ok: true, data: result.data }));
}

export async function previewTransport(db, origin) {
  if (process.env.NODE_ENV === 'production') throw new Error('The standalone intelligence preview is disabled in production.');
  const table = routeTable();
  const operations = await registerIntelligence({ route: table.route, db, services: fixtureServices(), env: {}, log: console });
  await operations.seedDemo({ principal: demoPrincipal('admin') });
  const sessions = new Map();
  const methodMutates = method => !['GET', 'HEAD'].includes(method);
  const coreMissing = { status: 503, error: { code: 'CORE_NOT_CONNECTED', message: 'Agent 2 platform data is unavailable in this standalone preview.' } };

  return async function handler(request, response, next) {
    const url = new URL(request.url ?? '/', origin);
    if (!url.pathname.startsWith(prefix + '/')) return next();
    try {
      if (request.headers.host !== new URL(origin).host || url.origin !== origin) {
        send(response, { status: 403, error: { code: 'LOOPBACK_REQUIRED', message: 'The preview is available only on its loopback address.' } });
        return;
      }
      const path = url.pathname.slice(prefix.length);
      const method = request.method;
      const existing = request.headers.cookie?.match(/(?:^|;\s*)capx_intel_preview=([a-f0-9]{64})(?:;|$)/)?.[1];
      const previous = sessions.get(existing);
      const principal = previous?.until > Date.now() ? previous.principal : null;
      if (methodMutates(method) && request.headers.origin !== origin) {
        send(response, { status: 403, error: { code: 'INVALID_ORIGIN', message: 'Use the local preview to submit changes.' } });
        return;
      }
      const body = methodMutates(method) ? await readJson(request) : undefined;
      if (path === '/session' && method === 'GET') {
        send(response, { data: principal });
        return;
      }
      if (path === '/preview/switch' && method === 'POST') {
        if (!Object.hasOwn(roleDisplays, body.role)) {
          send(response, { status: 400, error: { code: 'INVALID_DEMO_ROLE', message: 'Choose a fixture account.' } });
          return;
        }
        if (principal && principal.csrfToken !== request.headers['x-csrf-token']) {
          send(response, { status: 403, error: { code: 'INVALID_CSRF', message: 'Refresh the preview session.' } });
          return;
        }
        for (const [key, record] of sessions) if (record.until <= Date.now()) sessions.delete(key);
        if (sessions.size >= 100) {
          send(response, { status: 429, error: { code: 'PREVIEW_LIMIT', message: 'The local preview session limit has been reached.' } });
          return;
        }
        sessions.delete(existing);
        const id = randomBytes(32).toString('hex');
        const session = { ...demoPrincipal(body.role), csrfToken: randomBytes(24).toString('hex') };
        sessions.set(id, { principal: session, until: Date.now() + 4 * 60 * 60 * 1000 });
        response.setHeader('Set-Cookie', 'capx_intel_preview=' + id + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=14400');
        send(response, { data: session });
        return;
      }
      if (methodMutates(method) && principal && principal.csrfToken !== request.headers['x-csrf-token']) {
        send(response, { status: 403, error: { code: 'INVALID_CSRF', message: 'Refresh the preview session.' } });
        return;
      }
      if (path === '/preview/reset' && method === 'POST') {
        send(response, { data: await operations.resetDemo({ principal }) });
        return;
      }
      if (/^\/admin\/(analytics|users|audit)$/.test(path) || /^\/employer\/roles\/[^/]+\/(candidates|invitations)$/.test(path)) {
        localRole(principal, path.startsWith('/admin') ? ['admin'] : ['employer']);
        send(response, coreMissing);
        return;
      }
      if (path === '/capabilities' && method === 'GET') {
        localRole(principal, ['employer', 'admin', 'mentor', 'learner']);
        send(response, { data: { items: getFixtureCapabilities(), nextCursor: null } });
        return;
      }
      const query = Object.fromEntries(url.searchParams);
      send(response, await table.execute(method, path, { principal, body, query, headers: request.headers }));
    } catch (error) {
      if (error instanceof IntelligenceError) {
        send(response, { status: error.status, error: { code: error.code, message: error.message } });
      } else {
        console.error('Standalone intelligence request failed', error.code ?? error.name);
        send(response, { status: 503, error: { code: 'PREVIEW_UNAVAILABLE', message: 'Standalone preview is unavailable.' } });
      }
    }
  };
}
