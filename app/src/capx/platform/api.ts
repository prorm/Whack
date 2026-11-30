import type { Api, Session } from './contract'

interface ErrorBody {
  code: string
  message: string
  fieldErrors?: Record<string, string | string[]>
  requestId?: string
}

export class CapxError extends Error {
  code: string
  status: number
  fieldErrors?: ErrorBody['fieldErrors']
  requestId?: string

  constructor(status: number, error: ErrorBody) {
    super(error.message)
    this.status = status
    this.code = error.code
    this.fieldErrors = error.fieldErrors
    this.requestId = error.requestId
  }
}

let activeSession: Session | null = null

function apiWith(csrf?: string): Api {
  return async <T>(path: string, options?: { method?: string; body?: unknown; signal?: AbortSignal }) => {
    if (!path.startsWith('/') || path.startsWith('//')) throw new Error('CAPABLE X API paths must be relative.')
    const method = options?.method?.toUpperCase() ?? 'GET'
    const mutation = method !== 'GET'
    const response = await fetch('/api/capx/v1' + path, {
      method, credentials: 'same-origin', cache: 'no-store', signal: options?.signal,
      ...(mutation ? {
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) },
        body: JSON.stringify(options?.body ?? {}),
      } : {}),
    })
    const result = await response.json().catch(() => null)
    if (!response.ok || result?.ok !== true) {
      throw new CapxError(response.status, result?.error ?? { code: 'SERVICE_UNAVAILABLE', message: 'The service is unavailable.' })
    }
    return result.data as T
  }
}

export const sessionApi = (session = activeSession): Api => apiWith(session?.csrfToken)
export const legacyCsrf = () => activeSession?.csrfToken

export async function refreshSession(signal?: AbortSignal) {
  try {
    activeSession = await apiWith()<Session>('/session', { signal })
    return activeSession
  } catch (error) {
    if (!signal?.aborted) activeSession = null
    throw error
  }
}

export async function login(email: string, password: string) {
  const { csrfToken } = await apiWith()<{ csrfToken: string }>('/auth/csrf')
  await apiWith(csrfToken)('/auth/login', { method: 'POST', body: { email, password } })
  return refreshSession()
}

export async function logout() {
  await sessionApi()('/auth/logout', { method: 'POST' })
  activeSession = null
}
