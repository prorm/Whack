import { randomUUID } from 'node:crypto'
import { ApiError, invalid, notFound, unauthorized } from './errors.mjs'

export const prefix = '/api/capx/v1'
const mutating = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export function send(response, status, value, cookies) {
  if (cookies?.length) response.setHeader('Set-Cookie', cookies)
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
  response.end(JSON.stringify(value))
}

async function bodyOf(request, maxBytes) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) throw invalid('Send a JSON request.')
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.byteLength
    if (size > maxBytes) throw invalid('Request body is too large.')
    chunks.push(chunk)
  }
  let body
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { throw invalid('Request body is not valid JSON.') }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid('Send a JSON object.')
  return body
}

function segments(path) {
  try {
    return path.slice(1).split('/').map((part) => {
      const decoded = decodeURIComponent(part)
      if (!decoded || /[/\\\x00-\x1f]/.test(decoded) || decoded.length > 160) throw invalid('Invalid request path.')
      return decoded
    })
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw invalid('Invalid request path.')
  }
}

export function createRouter(auth, log) {
  const routes = []
  function route(method, path, handler, access = 'session', maxBodyBytes = 128_000) {
    const verb = method.toUpperCase()
    if (!['GET', 'HEAD', ...mutating].includes(verb) || typeof handler !== 'function' || !path.startsWith('/') || path.startsWith(prefix)) {
      throw new Error(`Invalid route registration for ${method} ${path}`)
    }
    const parts = segments(path)
    if (parts.some((part) => !/^:?[A-Za-z0-9._-]+$/.test(part))) throw new Error(`Invalid route path ${path}`)
    const pattern = parts.map((part) => part.startsWith(':') ? ':' : part).join('/')
    if (routes.some((entry) => entry.verb === verb && entry.pattern === pattern)) throw new Error(`Duplicate route ${verb} ${path}`)
    if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1 || maxBodyBytes > 700_000) throw new TypeError('Invalid route body limit.')
    routes.push({ verb, parts, handler, pattern, access, maxBodyBytes, specificity: parts.filter((part) => !part.startsWith(':')).length })
    routes.sort((a, b) => b.specificity - a.specificity)
  }

  async function handle(request, response, url) {
    const requestId = randomUUID()
    const method = request.method
    try {
      const path = segments(url.pathname.slice(prefix.length) || '/')
      const matched = routes.find((entry) => entry.verb === method && entry.parts.length === path.length
        && entry.parts.every((part, index) => part.startsWith(':') || part === path[index]))
      if (!matched) throw notFound()
      const params = Object.fromEntries(matched.parts.flatMap((part, index) => part.startsWith(':') ? [[part.slice(1), path[index]]] : []))
      const current = matched.access === 'session' ? await auth.session(request.headers) : null
      if (matched.access === 'session' && !current) throw unauthorized()
      if (current) request.observabilityIdentity = { userId: current.principal.userId, sessionKey: current.sessionKey }
      if (mutating.has(method)) auth.checkMutation(request.headers, current, { login: matched.access === 'login' })
      const body = mutating.has(method) ? await bodyOf(request, matched.maxBodyBytes) : undefined
      const result = await matched.handler({
        params, query: Object.fromEntries(url.searchParams), body, principal: current?.principal ?? null,
        requestId, headers: request.headers, current, address: request.socket.remoteAddress,
      })
      if (typeof result?.stream === 'function') {
        await result.stream(request, response)
      } else if (result?.error) {
        const { code, message, fieldErrors } = result.error
        send(response, result.status ?? 400, { ok: false, error: { code, message, fieldErrors, requestId } }, result.cookies)
      } else {
        send(response, result?.status ?? 200, { ok: true, data: result?.data ?? null }, result?.cookies)
      }
    } catch (error) {
      if (error instanceof ApiError || (Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 && typeof error.code === 'string')) {
        return send(response, error.status, { ok: false, error: { code: error.code, message: error.message, fieldErrors: error.fieldErrors, requestId } })
      }
      log.error(`CAPABLE X request ${requestId} failed (${error?.code ?? 'internal'}).`)
      send(response, 503, { ok: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'The service could not finish this request.', requestId } })
    }
  }
  return { route, handle }
}
