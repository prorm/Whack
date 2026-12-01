// The device identity and the one JSON POST helper every server call uses.
// The storage key is unchanged from earlier builds, so existing devices keep their records and share links.
import { legacyCsrf, refreshSession } from './capx/platform/api'

const DEVICE = 'scrollproof:device:v1'

export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // Plain HTTP on a LAN still provides getRandomValues.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export function deviceToken() {
  const existing = localStorage.getItem(DEVICE)
  if (existing) return existing
  const token = newId()
  localStorage.setItem(DEVICE, token)
  return token
}

export async function request<T>(path: string, body: unknown): Promise<T> {
  const post = (csrf?: string) => fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : { Authorization: 'Bearer ' + deviceToken() }) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  })
  const csrf = legacyCsrf()
  let response = await post(csrf)
  if (response.status === 401 && !csrf) {
    const session = await refreshSession(AbortSignal.timeout(3000)).catch(() => null)
    if (session) response = await post(session.csrfToken)
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => null)
    throw new Error(detail?.error ?? 'The server is unavailable. Your work is saved on this device.')
  }
  return response.json()
}
