import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { timeoutReel } from '../../../app/src/capx/motion/lessons.ts'
import { contentHash, durationInFrames } from '../../../app/src/capx/motion/spec.ts'
import { createReviewedMotionMedia, reviewedMotionSpec } from '../../../scripts/capx/reviewed_motion_media.mjs'

function setup() {
  const spec = timeoutReel()
  spec.provenance = { ...spec.provenance, reviewStatus: 'approved', reviewer: 'Fixture reviewer' }
  const specHash = contentHash(spec)
  const course = { id: spec.binding.courseId, version: 3, status: 'stale', modules: [{ units: [{ id: spec.binding.unitId,
    objectiveIds: [spec.binding.objectiveId], reviewedAi: { motion: [{ spec, contentHash: specHash, provenance: { approval: 'human_approved' } }] } }] }] }
  const locator = { courseId: course.id, version: course.version, id: spec.id, specHash }
  const base = '/media/capx/reviewed-motion/' + [course.id, course.version, spec.id, specHash].join('/')
  return { course, spec, locator, specHash, base }
}

test('published motion uses an exact approved course edition, unit, objective, ID, and spec hash', () => {
  const { course, spec, locator } = setup()
  assert.equal(reviewedMotionSpec(course, locator), spec)
  assert.equal(reviewedMotionSpec({ ...course, status: 'draft' }, locator), null)
  assert.equal(reviewedMotionSpec(course, { ...locator, version: 2 }), null)
  assert.equal(reviewedMotionSpec(course, { ...locator, courseId: 'other-course' }), null)
  assert.equal(reviewedMotionSpec(course, { ...locator, id: 'other-video' }), null)
  spec.provenance.reviewStatus = 'draft'
  assert.equal(reviewedMotionSpec(course, locator), null)
  spec.provenance.reviewStatus = 'approved'
  spec.summary = 'Tampered version of the lesson.'
  assert.equal(reviewedMotionSpec(course, locator), null)
})

test('reviewed media requires the session resolver and verifies manifest, exact bytes, and captions', async t => {
  const { course, spec, specHash, base } = setup()
  const storage = await mkdtemp(join(tmpdir(), 'capx-reviewed-render-'))
  t.after(() => rm(storage, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }))
  const media = createReviewedMotionMedia({ dir: storage, lookup: (request, locator) => {
    if (!request.authenticated) throw Object.assign(new Error('Sign in.'), { status: 401 })
    return reviewedMotionSpec(course, locator)
  } })
  const session = { authenticated: true }
  assert.equal(media.matches(base + '.mp4'), true)
  await assert.rejects(media.resolve({}, base + '.mp4'), { status: 401 })
  assert.equal((await media.resolve(session, base.replace('/3/', '/2/') + '.mp4')).status, 404)
  assert.equal((await media.resolve(session, base + '.json')).json.rendered, false)
  assert.match((await media.resolve(session, base + '.vtt')).text, /^WEBVTT/u)
  assert.equal((await media.resolve(session, base + '.mp4')).status, 404)

  const directory = join(storage, 'drafts', spec.id)
  await mkdir(directory, { recursive: true })
  const clip = Buffer.from('synthetic filesystem check, not an MP4 render')
  const sha256 = createHash('sha256').update(clip).digest('hex')
  const movie = join(directory, specHash + '.' + sha256 + '.mp4')
  const file = join(directory, specHash + '.json')
  const metadata = { schema: 'capable.motion-render/1', spec, specHash, codec: 'h264', width: 1080, height: 1920,
    durationSeconds: durationInFrames(spec) / spec.fps, sizeBytes: clip.length, sha256 }
  await writeFile(movie, clip)
  await writeFile(file, JSON.stringify({ ...metadata, width: 1920, height: 1080 }))
  assert.equal((await media.resolve(session, base + '.mp4')).status, 404)
  await writeFile(file, JSON.stringify(metadata))
  assert.deepEqual((await media.resolve(session, base + '.json')).json, { rendered: true, width: 1080, height: 1920, durationSeconds: metadata.durationSeconds, narration: null })
  const rendered = await media.resolve(session, base + '.mp4')
  assert.equal(rendered.type, 'video/mp4')
  assert.equal(rendered.file.cacheControl, 'private, no-store')
  assert.equal(rendered.file.path, movie)
  const narrated = Buffer.from('synthetic narrated fixture bytes')
  const timed = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nTimed fixture text.\n'
  const narratedHash = createHash('sha256').update(narrated).digest('hex')
  const captionHash = createHash('sha256').update(timed).digest('hex')
  const variant = join(directory, specHash + '.narrated.' + narratedHash + '.mp4')
  const captions = join(directory, specHash + '.' + captionHash + '.narrated.vtt')
  const voice = join(directory, specHash + '.narration.json')
  await Promise.all([writeFile(variant, narrated), writeFile(captions, timed), writeFile(voice, JSON.stringify({
    schema: 'capable.motion-narration/1', specHash, baseSha256: sha256, sha256: narratedHash, sizeBytes: narrated.length, captionSha256: captionHash,
  }))])
  assert.equal((await media.resolve(session, base + '.json')).json.narration, 'elevenlabs-aligned')
  assert.equal((await media.resolve(session, base + '.mp4')).file.path, variant)
  assert.equal((await media.resolve(session, base + '.vtt')).text, timed)
  await writeFile(captions, 'WEBVTT\n\nTampered subtitles.\n')
  assert.equal((await media.resolve(session, base + '.json')).json.narration, null)
  assert.equal((await media.resolve(session, base + '.mp4')).file.path, movie)
  await writeFile(movie, Buffer.alloc(clip.length, 65))
  assert.equal((await media.resolve(session, base + '.json')).json.rendered, false)
})
