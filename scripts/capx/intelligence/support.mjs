import { createHash } from 'node:crypto';

export class IntelligenceError extends Error {
  constructor(status, code, message, fieldErrors) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export function fail(status, code, message, fieldErrors) {
  throw new IntelligenceError(status, code, message, fieldErrors);
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}

export function hash(value) {
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}

export function expectedVersion(input) {
  if (!Number.isSafeInteger(input) || input < 1 || input > 2147483647) {
    fail(400, 'INVALID_VERSION', 'Supply a positive expected version.');
  }
  return input;
}

export function assertVersion(actual, expected) {
  if (actual !== expectedVersion(expected)) {
    fail(409, 'VERSION_CONFLICT', 'This record changed. Refresh it and try again.');
  }
}

export function shortText(value, name, max = 180) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    fail(400, 'INVALID_FIELD', name + ' must contain 1–' + max + ' characters.');
  }
  return value.trim();
}

export const json = value => JSON.stringify(value);
export const page = items => ({ items, nextCursor: null });

export function paged(rows, limit, key = 'id') {
  const items = rows.slice(0, limit);
  return { items, nextCursor: rows.length > limit ? String(items.at(-1)[key]) : null };
}

export function limitOf(value) {
  if (value == null) return 40;
  const valueAsNumber = Number(value);
  if (!Number.isSafeInteger(valueAsNumber) || valueAsNumber < 1 || valueAsNumber > 100) {
    fail(400, 'INVALID_LIMIT', 'Choose a page size between 1 and 100.');
  }
  return valueAsNumber;
}

export function localRole(principal, roles) {
  if (!principal) fail(401, 'UNAUTHENTICATED', 'Sign in to continue.');
  if (!roles.includes(principal.role)) fail(403, 'FORBIDDEN', 'Your role cannot perform this action.');
}

export function operationsScope(principal) {
  localRole(principal, ['admin']);
  if (!principal.scopes?.some(scope => scope === 'intelligence:admin' || scope === 'admin' || scope === '*')) {
    fail(403, 'FORBIDDEN', 'An intelligence operations scope is required.');
  }
}

export async function authorizeOrg(services, principal, orgId) {
  localRole(principal, ['employer']);
  if (!principal.orgIds?.includes(orgId)) fail(404, 'ROLE_NOT_FOUND', 'Role not found.');
  const permitted = await services.requireOrg(principal, orgId);
  if (permitted === false || permitted?.error) fail(403, 'FORBIDDEN', 'Organization membership is required.');
}

export async function audit(services, log, record) {
  try {
    await services.audit(record);
  } catch {
    log?.warn?.('Intelligence audit forwarding failed', { action: record.action, subjectId: record.subjectId });
  }
}

export function wrapRoute(route, log, method, path, handler) {
  route(method, path, async request => {
    try {
      return { data: await handler({ ...request, body: request.body ?? {}, params: request.params ?? {}, query: request.query ?? {} }) };
    } catch (error) {
      const status = error.status ?? error.statusCode;
      if (Number.isInteger(status) && status >= 400 && status < 500 && typeof error.code === 'string') {
        return { status, error: { code: error.code, message: error.message, ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}) } };
      }
      if (error instanceof IntelligenceError) {
        return { status, error: { code: error.code, message: error.message } };
      }
      log?.error?.('Intelligence request failed', { requestId: request.requestId, method, path, errorCode: error.code ?? 'INTERNAL' });
      return { status: 503, error: { code: 'INTELLIGENCE_UNAVAILABLE', message: 'Intelligence could not complete this request. Try again.' } };
    }
  });
}
