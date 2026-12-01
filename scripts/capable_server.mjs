import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readFile, stat } from 'node:fs/promises'
import { dirname, extname, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { createGemini, GeminiError, makeBudget } from './capable_gemini.mjs'
import { createNarration, NarrationError } from './capable_narration.mjs'
import { createVoice } from './capable_voice.mjs'
import { capableUpgrade } from './capable_upgrade.mjs'
import { quickChecks } from './capable_quickcheck.mjs'
import { loadVault, provable } from './codelab_exams.mjs'
import { loadEnvironment, localDemoPageRedirect } from './capx/platform/config.mjs'
import { createDemoProxy } from './capx/dev/demo_proxy.mjs'
import { createPlatform, legacyAuthError, platformDisabled, platformPath } from './capx/platform/index.mjs'
import { createMotionMedia } from './capx/motion_media.mjs'
import { createReviewedMotionMedia } from './capx/reviewed_motion_media.mjs'
import { createReelMedia } from './capx/reel_media.mjs'

const root = resolve(import.meta.dirname, '../app/dist')
loadEnvironment()
const args = process.argv.slice(2)
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback
const port = Number(option('--port', process.env.PORT || 4173))
const host = option('--host', '127.0.0.1')
const data = option('--data', resolve(import.meta.dirname, '../app/.data/progress.sqlite'))
const latency = Number(option('--latency', '0'))
const metrics = args.includes('--metrics')
const failMedia = args.includes('--fail-media')
const platform = await createPlatform({ host, port })
const motionMedia = createMotionMedia()
const reviewedMotion = createReviewedMotionMedia({ lookup: (request, locator) => platform?.reviewedMotion(request, locator) })
const reelMedia = createReelMedia({ lookup: (request, locator) => platform?.reelMedia(request, locator) })
if (data !== ':memory:') await mkdir(dirname(data), { recursive: true })
const db = new DatabaseSync(data)
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = FULL;
  PRAGMA busy_timeout = 5000;
`)
const modelData = resolve(import.meta.dirname, '../app/.data/capable-gemini.sqlite')
await mkdir(dirname(modelData), { recursive: true })
const modelDb = new DatabaseSync(modelData)
modelDb.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;')
// Unseen CodeLab incidents come only from the private exam vault (outside this repository). Without one, the server
// says no unseen incident is available. The public example vault is accepted only when explicitly allowed (tests, dev).
const vault = provable(loadVault(process.env.VAULT_DIR ? resolve(process.env.VAULT_DIR) : ''), { allowExample: process.env.CAPABLE_ALLOW_EXAMPLE_VAULT === '1' })
console.log(vault.length ? `Exam vault: ${vault.map((f) => `${f.id} v${f.version} (${f.status}${f.example ? ', PUBLIC EXAMPLE' : ''})`).join(', ')}` : 'Exam vault: none configured (set VAULT_DIR). Unseen CodeLab incidents are unavailable.')
const legacyProviderEnv = platform ? { ...process.env, CAPABLE_ELEVENLABS_ENABLED: '0' } : process.env
const gemini = platform
  ? { status: () => ({ enabled: false }), lens: providerOffline, decision: providerOffline, mentor: providerOffline }
  : createGemini({ budget: makeBudget(modelDb, Number(process.env.CAPABLE_GEMINI_BUDGET_USD ?? process.env.MAX_TEST_BUDGET_USD ?? 4.75)) })
const localCodeDemo = !platform && ['127.0.0.1', 'localhost', '::1'].includes(host)
const upgrade = capableUpgrade(db, gemini, createVoice(modelDb, { env: legacyProviderEnv }), { vault, allowCodeRun: localCodeDemo })
const narrate = createNarration(modelDb, { env: legacyProviderEnv })
const quick = quickChecks(db)
// Demo-only: drive the CAPX pipeline from this site when a CAPX server is running upstream (see scripts/capx/dev/demo_proxy.mjs).
const demoBridge = process.env.CAPX_DEMO_UPSTREAM && !platform && ['127.0.0.1', 'localhost', '::1'].includes(host)
  ? createDemoProxy({ upstream: process.env.CAPX_DEMO_UPSTREAM, password: process.env.CAPX_DEMO_PASSWORD }) : null

const tokenPattern = /^Bearer ([a-f0-9-]{36})$/i
const hash = (value) => createHash('sha256').update(value).digest()
async function providerOffline() {
  throw new GeminiError('Live assistance is unavailable in CAPABLE X. Continue with the prepared example.', 503)
}
function json(response, status, body) {
  const encoded = JSON.stringify(body)
  response.setHeader('Content-Length', Buffer.byteLength(encoded))
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(encoded)
}

async function readJson(request, limit = 128_000) {
  let size = 0
  const chunks = []
  for await (const chunk of request) {
    size += chunk.length
    if (size > limit) throw new Error('Request too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

async function api(request, response, pathname) {
  if (request.method !== 'POST' || !request.headers['content-type']?.startsWith('application/json')) {
    return json(response, 405, { error: 'Use a JSON POST request.' })
  }
  let device
  if (platform) {
    try { device = hash(await platform.legacyDevice(request, pathname)).toString('hex') } catch (error) { return legacyAuthError(response, error) }
  } else {
    const token = tokenPattern.exec(request.headers.authorization ?? '')?.[1]
    if (!token) return json(response, 401, { error: 'This learner session is missing.' })
    device = hash(token).toString('hex')
  }
  let body
  const mediaLimit = /^\/api\/capable\/(viva|transcribe)$/.test(pathname) ? 1_700_000 : /^\/api\/capable\/(lens|mentor)$/.test(pathname) ? 700_000 : 128_000
  try { body = await readJson(request, mediaLimit) } catch { return json(response, 400, { error: 'Invalid or oversized request.' }) }
  if (!body || typeof body !== 'object') return json(response, 400, { error: 'Invalid request.' })
  if (platform && (/^\/api\/proof\//.test(pathname) || /^\/api\/capable\/(start|arena-step|grade|viva|share|revoke)$/.test(pathname))) {
    return json(response, 409, { error: 'Legacy proof is historical in CAPABLE X. Open an assessment in the new workspace to create account evidence.' })
  }

  if (pathname === '/api/capable/narration') {
    try { return json(response, 200, await narrate(body)) }
    catch (error) {
      if (error instanceof NarrationError) return json(response, error.status, { error: error.message })
      throw error
    }
  }
  if (pathname.startsWith('/api/capable/')) {
    const [status, payload] = await upgrade.handle(pathname.slice('/api/capable/'.length), device, body)
    return json(response, status, payload)
  }

  // FLUX quick-checks: issued, graded and shared only by the server (capable_quickcheck.mjs).
  const proof = /^\/api\/proof\/(start|grade|share|revoke)$/.exec(pathname)
  if (proof) {
    const [status, payload] = await quick.handle(proof[1], device, body)
    return json(response, status, payload)
  }
  return json(response, 404, { error: 'Endpoint not found.' })
}

const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.vtt': 'text/vtt; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2',
}
const compressedFiles = new Map()
async function motion(request, response, pathname) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json(response, 405, { error: 'Method unavailable.' })
  const privateMedia = reviewedMotion.matches(pathname) ? reviewedMotion : reelMedia.matches(pathname) ? reelMedia : null
  let result
  try {
    result = privateMedia ? await privateMedia.resolve(request, pathname) : await motionMedia.resolve(pathname)
  } catch (error) {
    if (privateMedia) return legacyAuthError(response, error)
    throw error
  }
  if (result.json) {
    response.setHeader('Cache-Control', privateMedia ? 'private, no-store' : 'no-cache')
    return json(response, result.status, result.json)
  }
  if (result.text !== undefined) {
    const body = Buffer.from(result.text)
    response.writeHead(200, { 'Content-Type': result.type, 'Content-Length': body.length, 'Cache-Control': privateMedia ? 'private, no-store' : 'no-cache', 'X-Content-Type-Options': 'nosniff' })
    return response.end(request.method === 'HEAD' ? undefined : body)
  }
  return file(request, response, pathname, result.file)
}

async function file(request, response, pathname, resolved) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json(response, 405, { error: 'Method unavailable.' })
  const path = resolved?.path ?? resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname))
  if (!resolved && !path.startsWith(root + sep)) return json(response, 404, { error: 'File not found.' })
  const info = resolved?.info ?? await stat(path).catch(() => null)
  if (!info?.isFile()) return json(response, 404, { error: 'File not found.' })
  const headers = {
    'Content-Type': contentTypes[extname(path)] ?? 'application/octet-stream',
    'Cache-Control': resolved?.cacheControl ?? (/^\/assets\//.test(pathname) ? 'public, max-age=31536000, immutable'
      : /^\/media\//.test(pathname) ? 'public, max-age=14400' : 'no-cache'),
    'Accept-Ranges': 'bytes',
  }
  if (/^\/assets\/codelab\.worker-[\w-]+\.js$/.test(pathname)) {
    headers['Content-Security-Policy'] = "default-src 'none'; script-src 'unsafe-eval'; connect-src 'none'; worker-src 'none'"
    headers['Cross-Origin-Resource-Policy'] = 'same-origin'
  }
  let start = 0, end = info.size - 1
  const range = request.headers.range
  if (!range && /\.(html|css|js|json|svg)$/.test(path)) {
    headers.Vary = 'Accept-Encoding'
    const accepts = request.headers['accept-encoding'] ?? ''
    const encoding = /\bbr\b/.test(accepts) ? 'br' : /\bgzip\b/.test(accepts) ? 'gzip' : null
    if (encoding) {
      const key = `${encoding}:${info.mtimeMs}:${path}`
      if (!compressedFiles.has(key)) {
        const raw = await readFile(path)
        const compressed = encoding === 'br'
          ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }) : gzipSync(raw)
        compressedFiles.set(key, compressed)
      }
      const body = compressedFiles.get(key)
      response.setHeader('Content-Length', body.length)
      response.writeHead(200, { ...headers, 'Content-Encoding': encoding })
      return response.end(request.method === 'HEAD' ? undefined : body)
    }
  }
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    start = match?.[1] ? Number(match[1]) : Math.max(0, info.size - Number(match?.[2]))
    if (match?.[1] && match[2]) end = Math.min(end, Number(match[2]))
    if (!match || (!match[1] && !match[2]) || start > end || start >= info.size) {
      response.writeHead(416, { 'Content-Range': `bytes */${info.size}` })
      return response.end()
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`
  }
  response.setHeader('Content-Length', Math.max(0, end - start + 1))
  response.writeHead(range ? 206 : 200, headers)
  if (request.method === 'HEAD' || info.size === 0) return response.end()
  const stream = createReadStream(path, { start, end })
  response.on('close', () => stream.destroy())
  stream.on('error', () => response.destroy())
  stream.pipe(response)
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost')
    const redirect = localDemoPageRedirect(platform?.config, request, url)
    if (redirect) {
      response.writeHead(307, { Location: redirect, 'Cache-Control': 'no-store' })
      return response.end()
    }
    if (platformPath(url.pathname)) {
      if (!platform) return platformDisabled(response, url.pathname)
      if (url.pathname === '/health') return await platform.health(request, response)
      return await platform.handle(request, response, url)
    }
    const pathname = decodeURIComponent(url.pathname)
    if (metrics && request.method !== 'HEAD') response.once('finish', () => console.log(JSON.stringify({
      path: pathname, status: response.statusCode, bytes: Number(response.getHeader('Content-Length')) || 0,
    })))
    if (latency > 0) await new Promise((resolveDelay) => setTimeout(resolveDelay, latency))
    if (failMedia && /^\/(media|fixtures)\//.test(pathname)) return json(response, 404, { error: 'Media unavailable.' })
    if (request.method === 'GET' && (pathname === '/api/capable/key' || pathname.startsWith('/api/capable/public/'))) {
      const [status, payload] = upgrade.public(pathname)
      return json(response, status, payload)
    }
    const shared = /^\/api\/proof\/public\/([a-f0-9-]{36})$/.exec(pathname)
    if (shared && request.method === 'GET') {
      const [status, payload] = quick.public(shared[1])
      return json(response, status, payload)
    }
    if (motionMedia.matches(pathname) || reviewedMotion.matches(pathname) || reelMedia.matches(pathname)) return await motion(request, response, pathname)
    if (pathname === '/api/demo/capx' && demoBridge && request.method === 'POST') {
      let body
      try { body = await readJson(request, 64_000) } catch { return json(response, 400, { error: 'Invalid request.' }) }
      const [status, payload] = await demoBridge(request, body)
      return json(response, status, payload)
    }
    if (pathname.startsWith('/api/')) await api(request, response, pathname)
    else await file(request, response, pathname === '/verify' ? '/' : pathname)
  } catch (error) {
    console.error(error.message)
    if (!response.headersSent) json(response, 500, { error: 'The service could not finish the request.' })
    else response.destroy()
  }
}).listen(port, host, () => console.log(`CAPABLE at http://${host}:${port}`))
