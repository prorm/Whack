// Application Default Credentials for Vertex AI without a Google SDK dependency.
// Supports a service-account key file, gcloud user ADC (authorized_user), impersonated service accounts and, when
// explicitly enabled, the GCE/Cloud Run metadata server. Tokens stay in memory, are never logged, and are never
// returned to the browser, a model or a log line. Errors are sanitized.
import { createSign } from 'node:crypto'
import { readFile as readFileAsync } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const TOKEN_URI = 'https://oauth2.googleapis.com/token'
const SCOPE = 'https://www.googleapis.com/auth/cloud-platform'
const METADATA = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token'
const IMPERSONATION = /^https:\/\/iamcredentials\.googleapis\.com\/v1\/projects\/-\/serviceAccounts\/([a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com):generateAccessToken$/

export class AdcError extends Error {
  constructor(code, message) { super(message); this.code = code }
}

const b64url = (input) => Buffer.from(input).toString('base64url')
const maskEmail = (email) => typeof email === 'string' ? email.replace(/^(.{2})[^@]*(@.*)$/, '$1…$2') : null

async function tokenResponse(response) {
  if (!response.ok) throw new AdcError('ADC_TOKEN_REFUSED', `The token endpoint returned HTTP ${response.status}.`)
  let body
  try { body = await response.json() } catch { throw new AdcError('ADC_TOKEN_INVALID', 'The token endpoint returned unreadable JSON.') }
  const token = body.access_token ?? body.accessToken
  const expiresIn = Number(body.expires_in ?? (body.expireTime ? (Date.parse(body.expireTime) - Date.now()) / 1000 : 0))
  if (typeof token !== 'string' || !/^[A-Za-z0-9._~-]{12,4096}$/.test(token) || !(expiresIn > 0)) throw new AdcError('ADC_TOKEN_INVALID', 'The token endpoint returned an invalid token.')
  return { token, expiresIn }
}

export function createAdcTokenProvider({ env = process.env, fetchImpl = fetch, readFile = readFileAsync, now = () => Date.now() } = {}) {
  let cached = null
  let inflight = null

  async function credentialFile() {
    const pinned = env.CAPX_VERTEX_ADC_PATH
    if (env.CAPX_RELEASE_LIVE === '1' && !pinned && env.CAPX_ADC_METADATA !== '1') {
      throw new AdcError('ADC_RELEASE_PIN_REQUIRED', 'Set the release process credential path explicitly.')
    }
    const explicit = pinned || (env.CAPX_RELEASE_LIVE === '1' ? null : env.GOOGLE_APPLICATION_CREDENTIALS)
    const gcloudRoot = env.APPDATA ? join(env.APPDATA, 'gcloud') : join(env.HOME || homedir(), '.config', 'gcloud')
    if (!explicit && env.CAPX_RELEASE_LIVE === '1' && env.CAPX_ADC_METADATA === '1') return null
    const path = explicit || join(gcloudRoot, 'application_default_credentials.json')
    try {
      const json = JSON.parse(await readFile(path, 'utf8'))
      const project = env.CAPX_GCP_PROJECT || env.CAPX_VERTEX_PROJECT
      if (env.CAPX_RELEASE_LIVE === '1' && json.type === 'service_account' && project && json.project_id !== project) {
        throw new AdcError('ADC_PROJECT_MISMATCH', 'The release credential does not match the configured project.')
      }
      return { path, json, explicit: Boolean(explicit) }
    } catch (error) {
      if (error instanceof AdcError) throw error
      if (explicit) throw new AdcError('ADC_FILE_UNREADABLE', 'The configured credentials file could not be read.')
      if (error?.code === 'ENOENT') return null
      throw new AdcError('ADC_FILE_UNREADABLE', 'The default credentials file could not be read.')
    }
  }

  async function serviceAccount(json, signal) {
    if (json.token_uri && json.token_uri !== TOKEN_URI) throw new AdcError('ADC_TOKEN_URI', 'The credentials file names an unexpected token endpoint.')
    if (typeof json.client_email !== 'string' || typeof json.private_key !== 'string') throw new AdcError('ADC_FILE_INVALID', 'The service-account file is incomplete.')
    const iat = Math.floor(now() / 1000)
    const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({ iss: json.client_email, scope: SCOPE, aud: TOKEN_URI, iat, exp: iat + 3600 }))}`
    let signature
    try { signature = createSign('RSA-SHA256').update(unsigned).sign(json.private_key, 'base64url') } catch { throw new AdcError('ADC_KEY_INVALID', 'The service-account key could not sign a token request.') }
    const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` })
    return tokenResponse(await fetchImpl(TOKEN_URI, { method: 'POST', body, redirect: 'error', signal, headers: { 'content-type': 'application/x-www-form-urlencoded' } }))
  }

  async function authorizedUser(json, signal) {
    if (!json.client_id || !json.client_secret || !json.refresh_token) throw new AdcError('ADC_FILE_INVALID', 'The user credentials file is incomplete.')
    const body = new URLSearchParams({ grant_type: 'refresh_token', client_id: json.client_id, client_secret: json.client_secret, refresh_token: json.refresh_token })
    return tokenResponse(await fetchImpl(TOKEN_URI, { method: 'POST', body, redirect: 'error', signal, headers: { 'content-type': 'application/x-www-form-urlencoded' } }))
  }

  async function impersonated(json, signal) {
    const match = IMPERSONATION.exec(json.service_account_impersonation_url ?? '')
    if (!match) throw new AdcError('ADC_FILE_INVALID', 'The impersonation target is not a service account.')
    const source = json.source_credentials
    const base = source?.type === 'authorized_user' ? await authorizedUser(source, signal) : source?.type === 'service_account' ? await serviceAccount(source, signal) : null
    if (!base) throw new AdcError('ADC_FILE_INVALID', 'Impersonation needs user or service-account source credentials.')
    const response = await fetchImpl(match[0], { method: 'POST', redirect: 'error', signal,
      headers: { authorization: `Bearer ${base.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ scope: [SCOPE], lifetime: '3600s' }) })
    return tokenResponse(response)
  }

  async function metadata(signal) {
    const response = await fetchImpl(METADATA, { headers: { 'Metadata-Flavor': 'Google' }, redirect: 'error', signal })
    return tokenResponse(response)
  }

  async function describe() {
    try {
      const file = await credentialFile()
      if (file) {
        const type = file.json.type
        const subject = type === 'service_account' ? maskEmail(file.json.client_email)
          : type === 'impersonated_service_account' ? maskEmail(IMPERSONATION.exec(file.json.service_account_impersonation_url ?? '')?.[1]) : 'gcloud user'
        return { source: type ?? 'unknown', subject, file: file.explicit ? 'configured path' : 'gcloud default path' }
      }
      return { source: env.CAPX_ADC_METADATA === '1' ? 'metadata' : 'none', subject: null, file: null }
    } catch (error) {
      return { source: 'error', subject: null, file: null, code: error.code ?? 'ADC_ERROR' }
    }
  }

  async function fetchToken(signal) {
    const file = await credentialFile()
    if (file) {
      switch (file.json.type) {
        case 'service_account': return serviceAccount(file.json, signal)
        case 'authorized_user': return authorizedUser(file.json, signal)
        case 'impersonated_service_account': return impersonated(file.json, signal)
        default: throw new AdcError('ADC_UNSUPPORTED', 'This credentials type is not supported; use a service account, gcloud user ADC or impersonation.')
      }
    }
    if (env.CAPX_ADC_METADATA === '1') return metadata(signal)
    throw new AdcError('ADC_MISSING', 'No Application Default Credentials were found.')
  }

  return {
    describe,
    async getAccessToken({ signal } = {}) {
      if (cached && cached.expiresAt - 120_000 > now()) return cached.token
      inflight ??= (async () => {
        try {
          const { token, expiresIn } = await fetchToken(signal)
          cached = { token, expiresAt: now() + expiresIn * 1000 }
          return token
        } catch (error) {
          if (error instanceof AdcError) throw error
          throw new AdcError('ADC_TRANSPORT', 'The token request did not complete.')
        } finally {
          inflight = null
        }
      })()
      return inflight
    },
    clear() { cached = null },
  }
}
