import { loadEnvFile } from 'node:process'
import { isAbsolute, resolve } from 'node:path'

export function loadEnvironment() {
  const explicit = process.env.CAPX_ENV_FILE
  try {
    loadEnvFile(resolve(explicit ?? resolve(import.meta.dirname, '../../../.env')))
  } catch (error) {
    if (explicit || error.code !== 'ENOENT') throw error
  }
}

export function settings(env, host, port) {
  const loopback = ['127.0.0.1', 'localhost', '::1'].includes(host)
  const development = env.NODE_ENV !== 'production'
  if (!env.DATABASE_URL && !development) throw new Error('DATABASE_URL is required in production.')
  if (!env.DATABASE_URL) return null
  if (env.CAPX_STORAGE_DIR && !isAbsolute(env.CAPX_STORAGE_DIR)) throw new Error('Set CAPX_STORAGE_DIR to an absolute private directory.')
  const origin = originOf(env.APP_ORIGIN ?? `http://${host === '::1' ? '[::1]' : host}:${port}`, 'APP_ORIGIN')
  const publicOrigin = originOf(env.PUBLIC_BASE_URL ?? origin, 'PUBLIC_BASE_URL')
  if (!development && (!origin.startsWith('https:') || !publicOrigin.startsWith('https:'))) throw new Error('Use HTTPS origins in production.')
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET needs at least 32 characters.')
  const demo = env.CAPX_DEMO_MODE === '1'
  const fixture = env.CAPX_FIXTURE_MODE === '1'
  if ((demo || fixture) && (!loopback || !development)) throw new Error('CAPABLE X demo and fixture modes require a local development listener.')
  if (fixture && !demo) throw new Error('Fixture mode requires CAPX_DEMO_MODE=1.')
  const canonical = new URL(origin)
  const localNames = ['localhost', '127.0.0.1']
  const alias = localNames.find((name) => name !== canonical.hostname)
  const demoAliasHost = demo && canonical.protocol === 'http:' && localNames.includes(canonical.hostname)
    && Number(canonical.port || 80) === port ? `${alias}${canonical.port ? `:${canonical.port}` : ''}` : null
  return { origin, publicOrigin, secret: env.SESSION_SECRET, demo, fixture, demoAliasHost }
}

export function localDemoPageRedirect(config, { method, headers }, { pathname, search }) {
  if (!config?.demoAliasHost || headers.host?.toLowerCase() !== config.demoAliasHost) return null
  if (method !== 'GET' && method !== 'HEAD') return null
  if (pathname !== '/' && pathname !== '/verify') return null
  return config.origin + pathname + search
}

function originOf(value, key) {
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`${key} must be an HTTP or HTTPS origin.`)
  }
  return url.origin
}
