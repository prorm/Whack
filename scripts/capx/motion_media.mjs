// Bounded serving for Educational Motion Compiler media. Only whitelisted lesson IDs are addressable. Captions and
// transcripts are generated from the validated spec on every request. A rendered MP4 or poster is served only when
// the render manifest in CAPX_MEDIA_DIR names the same spec content hash, so a stale render can never play beside a
// changed lesson. Nothing outside the media directory is reachable.
import { readFile, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { buildLesson, LESSON_IDS } from '../../app/src/capx/motion/lessons.ts'
import { contentHash, toVtt, transcript } from '../../app/src/capx/motion/spec.ts'

const ROUTE = /^\/media\/capx\/motion\/([a-z0-9-]{3,80})\.(mp4|jpg|vtt|txt)$/

export function motionMediaDir(env = process.env) {
  return resolve(env.CAPX_MEDIA_DIR || resolve(import.meta.dirname, '../../outputs/capx-media'))
}

export function createMotionMedia({ dir = motionMediaDir() } = {}) {
  let cached = { at: 0, manifest: null }
  async function manifest() {
    if (Date.now() - cached.at < 5_000) return cached.manifest
    let value = null
    try { value = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) } catch { value = null }
    cached = { at: Date.now(), manifest: value }
    return value
  }

  async function rendered(id) {
    const entry = (await manifest())?.items?.[id]
    if (!entry || entry.specHash !== contentHash(buildLesson(id))) return null
    const files = {}
    for (const kind of ['video', 'poster']) {
      const name = entry.files?.[kind]
      const expected = kind === 'poster' ? `${id}.jpg` : `${id}${entry.narration === 'elevenlabs-aligned' ? '.narrated' : ''}.mp4`
      if (name !== expected) return null
      const info = await stat(join(dir, name)).catch(() => null)
      if (!info?.isFile()) return null
      if (kind === 'video' && info.size !== entry.sizeBytes) return null
      files[kind] = { path: join(dir, name), info }
    }
    return { entry, files }
  }

  return {
    matches: (pathname) => pathname === '/media/capx/motion/status' || ROUTE.test(pathname),
    /** Returns { status, json } | { status, text, type } | { file: { path, info }, type }. */
    async resolve(pathname) {
      if (pathname === '/media/capx/motion/status') {
        const items = await Promise.all(LESSON_IDS.map(async (id) => {
          const spec = buildLesson(id)
          const render = await rendered(id)
          return { id, kind: spec.kind, aspect: spec.aspect, specHash: contentHash(spec), rendered: Boolean(render),
            durationSeconds: render?.entry.durationSeconds ?? null, width: render?.entry.width ?? null, height: render?.entry.height ?? null,
            narration: render?.entry.narration === 'elevenlabs-aligned' ? render.entry.narration : null }
        }))
        return { status: 200, json: { items } }
      }
      const [, id, ext] = ROUTE.exec(pathname)
      if (!LESSON_IDS.includes(id)) return { status: 404, json: { error: 'Unknown lesson.' } }
      if (ext === 'vtt') {
        const entry = (await rendered(id))?.entry
        const timed = entry?.narration === 'elevenlabs-aligned' && entry.files?.captions === `${id}.narrated.vtt`
          ? await readFile(join(dir, entry.files.captions), 'utf8').catch(() => null) : null
        return { status: 200, text: timed ?? toVtt(buildLesson(id)), type: 'text/vtt; charset=utf-8' }
      }
      if (ext === 'txt') return { status: 200, text: transcript(buildLesson(id)) + '\n', type: 'text/plain; charset=utf-8' }
      const render = await rendered(id)
      if (!render) return { status: 404, json: { error: 'The rendered video for this lesson is not available on this server. The interactive version plays the same lesson.' } }
      return { file: ext === 'mp4' ? render.files.video : render.files.poster, type: ext === 'mp4' ? 'video/mp4' : 'image/jpeg' }
    },
  }
}
