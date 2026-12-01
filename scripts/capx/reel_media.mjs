import { createHash } from 'node:crypto'
import { readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { contentHash, toVtt, validateLesson } from '../../app/src/capx/motion/spec.ts'
import { motionMediaDir } from './motion_media.mjs'

const sha = /^[a-f0-9]{64}$/u
const lessonId = /^[a-z0-9][a-z0-9-]{2,79}$/u
const prefix = '/media/capx/reels/'
const route = /^\/media\/capx\/reels\/(review|play)\/([a-f0-9-]{36,64})\.(mp4|vtt)$/u
const missing = { status: 404, json: { error: 'This reel render is unavailable.' } }
const verified = new Map()
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function file(root, path, limit) {
  const actual = await realpath(path).catch(() => null)
  if (!actual) return null
  const rel = relative(root, actual)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null
  const info = await stat(actual).catch(() => null)
  if (!info?.isFile() || info.size < 1 || info.size > limit) return null
  return { path: actual, info, cacheControl: 'private, no-store' }
}
async function json(root, path) {
  const found = await file(root, path, 256_000)
  if (!found) return null
  try { return JSON.parse(await readFile(found.path, 'utf8')) } catch { return null }
}
async function verifiedFile(root, path, digest, limit) {
  if (!sha.test(digest ?? '')) return null
  const found = await file(root, path, limit)
  if (!found) return null
  const key = JSON.stringify([found.path, found.info.size, found.info.mtimeMs, found.info.ctimeMs, digest])
  if (!verified.has(key)) {
    if (verified.size >= 32) verified.delete(verified.keys().next().value)
    verified.set(key, readFile(found.path).then(bytes => hash(bytes) === digest).catch(() => false))
  }
  return await verified.get(key) ? found : null
}

export async function reelRender(id, specHash, { narrated = false, requireQa = false, dir = motionMediaDir() } = {}) {
  if (!lessonId.test(id ?? '') || !sha.test(specHash ?? '')) return null
  const root = await realpath(resolve(dir)).catch(() => null)
  if (!root) return null
  const base = join(root, 'reels', id, specHash)
  const manifest = await json(root, base + '.json')
  if (manifest?.schema !== 'capable.reel-render/1' || manifest.specId !== id || manifest.specHash !== specHash || manifest.reduced
    || !sha.test(manifest.sha256 ?? '') || manifest.codec !== 'h264' || manifest.width * 16 !== manifest.height * 9) return null
  const voice = narrated ? await json(root, base + '.narration.json') : null
  if (narrated && (voice?.schema !== 'capable.reel-narration/1' || voice.specHash !== specHash || voice.baseSha256 !== manifest.sha256)) return null
  const digest = narrated ? voice.sha256 : manifest.sha256
  if (requireQa || narrated) {
    const qa = await json(root, join(root, 'reels', 'qa-reports', id, specHash.slice(0, 16), narrated ? 'voice-report.json' : 'report.json'))
    if (qa?.schema !== 'capable.reel-qa/1' || qa.ok !== true || qa.specHash !== specHash || qa.videoSha256 !== digest) return null
    if (narrated && (qa.timingSha256 !== voice.timingSha256 || !['audio-present', 'audio-loudness', 'audio-true-peak', 'caption-narration-alignment']
      .every(id => qa.gates?.some(gate => gate.id === id && gate.ok === true && gate.applicable !== false)))) return null
  }
  const video = await verifiedFile(root, base + (narrated ? '.narrated.' : '.') + digest + '.mp4', digest, 48_000_000)
  if (!video || video.info.size !== (voice ?? manifest).sizeBytes) return null
  if (!narrated) return { video, base, manifest }
  const captions = await verifiedFile(root, base + '.' + voice.captionSha256 + '.narrated.vtt', voice.captionSha256, 128_000)
  return captions ? { video, captions, base, manifest, voice } : null
}

export function createReelMedia({ lookup }) {
  return {
    matches: (pathname) => pathname.startsWith(prefix),
    async resolve(request, pathname) {
      const matched = route.exec(pathname)
      if (!matched) return missing
      const [, mode, id, ext] = matched
      const entry = await lookup(request, { mode, id })
      if (!entry || !validateLesson(entry.spec).ok || contentHash(entry.spec) !== entry.artifactHash) return missing
      const render = mode === 'review'
        ? await reelRender(entry.spec.id, entry.artifactHash, { narrated: true }) ?? await reelRender(entry.spec.id, entry.artifactHash)
        : await reelRender(entry.spec.id, entry.artifactHash, { narrated: true })
      if (!render) return missing
      if (ext === 'vtt') return { status: 200, text: render.captions ? await readFile(render.captions.path, 'utf8') : toVtt(entry.spec), type: 'text/vtt; charset=utf-8' }
      return { file: render.video }
    },
  }
}
