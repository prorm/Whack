import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { contentHash, durationInFrames, toVtt, validateLesson } from '../../app/src/capx/motion/spec.ts'
import { motionMediaDir } from './motion_media.mjs'

const prefix = '/media/capx/reviewed-motion/'
const route = /^\/media\/capx\/reviewed-motion\/([a-zA-Z0-9._-]{1,120})\/([1-9]\d{0,9})\/([a-z0-9-]{3,80})\/([a-f0-9]{64})\.(json|mp4|vtt)$/u
const manifestLimit = 128_000
const videoLimit = 300_000_000
const missing = () => ({ status: 404, json: { error: 'No reviewed motion artifact matches this course edition.' } })

export function reviewedMotionSpec(course, { courseId, version, id, specHash }) {
  if (course?.id !== courseId || course.version !== version || !['published', 'stale'].includes(course.status)) return null
  for (const module of course.modules) for (const unit of module.units) {
    for (const artifact of unit.reviewedAi?.motion ?? []) {
      const spec = artifact.spec
      if (artifact.contentHash === specHash && artifact.provenance?.approval === 'human_approved' &&
          spec?.id === id && spec.provenance?.reviewStatus === 'approved' &&
          spec.binding?.courseId === courseId && spec.binding.unitId === unit.id &&
          unit.objectiveIds?.includes(spec.binding.objectiveId) &&
          validateLesson(spec).ok && contentHash(spec) === specHash) return spec
    }
  }
  return null
}

async function containedFile(root, path, maxSize) {
  try {
    const absolute = await realpath(path)
    const inside = relative(root, absolute)
    if (!inside || inside.startsWith('..') || isAbsolute(inside)) return null
    const info = await stat(absolute)
    if (!info.isFile() || info.size < 1 || info.size > maxSize) return null
    return { path: absolute, info }
  } catch {
    return null
  }
}

async function digest(path) {
  const hash = createHash('sha256')
  for await (const bytes of createReadStream(path)) hash.update(bytes)
  return hash.digest('hex')
}

function matchesDimensions(data, spec) {
  if (!Number.isSafeInteger(data.width) || !Number.isSafeInteger(data.height) || data.width < 1 || data.height < 1 ||
      data.width > 3840 || data.height > 3840) return false
  const [width, height] = spec.aspect === '9:16' ? [9, 16] : [16, 9]
  return Math.abs(data.width * height - data.height * width) <= 24
}

/** Streams only validated, human-approved artifacts whose local render matches the pinned content hash and bytes. */
export function createReviewedMotionMedia({ lookup, dir = motionMediaDir() }) {
  const verified = new Map()

  async function matchingRender(spec, specHash) {
    const root = await realpath(resolve(dir)).catch(() => null)
    if (!root) return null
    const base = join(root, 'drafts', spec.id, specHash)
    const metadata = await containedFile(root, base + '.json', manifestLimit)
    if (!metadata) return null
    let data
    try { data = JSON.parse(await readFile(metadata.path, 'utf8')) } catch { return null }
    const seconds = durationInFrames(spec) / spec.fps
    if (data?.schema !== 'capable.motion-render/1' || data.specHash !== specHash || data.spec?.id !== spec.id ||
        contentHash(data.spec) !== specHash || data.codec !== 'h264' || !matchesDimensions(data, spec) ||
        !Number.isFinite(data.durationSeconds) || Math.abs(data.durationSeconds - seconds) > 0.25 ||
        !/^[a-f0-9]{64}$/u.test(data.sha256)) return null
    const video = await containedFile(root, base + '.' + data.sha256 + '.mp4', videoLimit)
    if (!video || video.info.size !== data.sizeBytes) return null
    const key = JSON.stringify([video.path, video.info.mtimeMs, video.info.ctimeMs, video.info.size, data.sha256])
    if (!verified.has(key)) {
      if (verified.size >= 64) verified.delete(verified.keys().next().value)
      verified.set(key, digest(video.path).then(value => value === data.sha256).catch(() => false))
    }
    if (!await verified.get(key)) return null
    return { video, width: data.width, height: data.height, durationSeconds: data.durationSeconds }
  }

  return {
    matches: pathname => pathname.startsWith(prefix),
    async resolve(request, pathname) {
      const matched = route.exec(pathname)
      if (!matched) return missing()
      const [, courseId, rawVersion, id, specHash, ext] = matched
      const version = Number(rawVersion)
      if (version > 2147483647) return missing()
      const spec = await lookup(request, { courseId, version, id, specHash })
      if (!spec) return missing()
      if (ext === 'vtt') return { status: 200, text: toVtt(spec), type: 'text/vtt; charset=utf-8' }
      const render = await matchingRender(spec, specHash)
      if (ext === 'json') {
        return { status: 200, json: { rendered: Boolean(render), width: render?.width ?? null, height: render?.height ?? null,
          durationSeconds: render?.durationSeconds ?? null } }
      }
      if (!render) return { status: 404, json: { error: 'The matching rendered lesson is unavailable. Open the interactive lesson.' } }
      return { file: { ...render.video, cacheControl: 'private, no-store' }, type: 'video/mp4' }
    },
  }
}
