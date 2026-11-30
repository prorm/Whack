export class ApiError extends Error {
  constructor(status, code, message, fieldErrors) {
    super(message)
    this.status = status
    this.code = code
    this.fieldErrors = fieldErrors
  }
}

export const unauthorized = () => new ApiError(401, 'UNAUTHENTICATED', 'Sign in to continue.')
export const forbidden = () => new ApiError(403, 'FORBIDDEN', 'You do not have access to this action.')
export const invalid = (message, fieldErrors) => new ApiError(400, 'INVALID_REQUEST', message, fieldErrors)
export const notFound = () => new ApiError(404, 'NOT_FOUND', 'The requested resource could not be found.')
export const unavailable = (code, message) => new ApiError(503, code, message)
export const uuid = (value) => typeof value === 'string' && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value)

export function requireRole(principal, roles) {
  if (!principal) throw unauthorized()
  if (!roles.includes(principal.role)) throw forbidden()
  return principal
}

export function requireOrg(principal, orgId) {
  if (!principal) throw unauthorized()
  if (!principal.orgIds.includes(orgId)) throw forbidden()
  return principal
}
