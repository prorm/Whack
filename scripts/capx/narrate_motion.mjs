// Generate synchronized narration for the reviewed, authored MotionLessonSpec library.
import { createHash, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseEnv } from 'node:util'
import { buildLesson, LESSON_IDS } from '../../app/src/capx/motion/lessons.ts'
import { captionCues, contentHash, durationInFrames, FPS, validateLesson } from '../../app/src/capx/motion/spec.ts'
import { createTimedNarration } from './intelligence/voice.mjs'
import { motionMediaDir } from './motion_media.mjs'
import { loadEnvironment } from './platform/config.mjs'
import { openDatabase } from './platform/db.mjs'
import { reviewedMotionSpec } from './reviewed_motion_media.mjs'
import { probePrivateVideo } from './platform/private-video.mjs'
import { validateTutorialChapters } from './intelligence/topic-clips.mjs'
import { reelRender } from './reel_media.mjs'

loadEnvironment()
const args = process.argv.slice(2)
const ids = args.filter((arg) => !arg.startsWith('--'))
const flag = (name) => args.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3)
const courseId = flag('course')
const version = Number(flag('version'))
const editionEnv = flag('edition-env')
const tutorialDir = flag('tutorial')
const reelHashes = [...new Set((flag('reels') ?? '').split(',').filter(Boolean))]
const reelCheck = reelHashes.length && args.includes('--check')
const voiceEnvFile = flag('voice-env')
const maximum = Number(flag('max-characters') ?? 20_000)
const prepare = args.includes('--prepare')
if ((!reelCheck && !args.includes('--yes-spend')) || !(ids.length || tutorialDir || reelHashes.length) || !Number.isSafeInteger(maximum) || maximum < 1 ||
    (courseId ? !/^[a-zA-Z0-9._-]{1,120}$/.test(courseId) || !Number.isSafeInteger(version) || version < 1 || version > 2147483647
      : editionEnv || ids.some(id => !LESSON_IDS.includes(id))) || ids.some(id => !/^[a-z0-9-]{3,80}$/.test(id))) {
  throw new Error('Use --yes-spend with lesson IDs, --tutorial=DIR, or --reels=HASH[,HASH]. For published course motion add --course=ID --version=N.')
}
if (reelHashes.length && (ids.length || tutorialDir || courseId || prepare || reelHashes.length > 3 || !flag('max-characters') || maximum > 4200 ||
    reelHashes.some(value => !/^[a-f0-9]{64}$/u.test(value)))) {
  throw new Error('Use up to three exact reel hashes and an explicit --max-characters value of 4200 or less. Use --check for a count without synthesis.')
}
if (voiceEnvFile && !reelHashes.length) throw new Error('Use --voice-env only for a reviewed reel batch.')
const dir = motionMediaDir()
const db = openDatabase(process.env.DATABASE_URL)
let voiceDb = db
let voiceEnv = process.env
const ff = (args, input) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { input, maxBuffer: 64 * 1024 * 1024 })
const probe = (path) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', path], { encoding: 'utf8' }))
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const seconds = (n) => n.toFixed(4)
const sampleRate = 44_100
const pcmFormat = ['-f', 's16le', '-ar', String(sampleRate), '-ac', '1']
const byteOffset = (seconds) => Math.round(seconds * sampleRate) * 2
function stamp(n) {
  const ms = Math.round(n * 1000)
  return `${String(Math.floor(ms / 3_600_000)).padStart(2, '0')}:${String(Math.floor(ms / 60_000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`
}

function alignCues(cues, words) {
  const normalize = (text) => text.normalize('NFKC')
  let cursor = 0
  return cues.map((cue) => {
    const script = normalize(cue.text).split(/\s+/u)
    const spoken = words.slice(cursor, cursor + script.length)
    if (script.some((word, i) => normalize(spoken[i]?.text ?? '') !== word)) {
      throw new Error(`ElevenLabs timing did not align to the reviewed caption at frame ${cue.start}.`)
    }
    cursor += script.length
    const from = Math.max(0, spoken[0].start - 0.035)
    const to = spoken.at(-1).end + 0.05
    const at = cue.start / FPS + 0.08
    const window = cue.end / FPS - at - 0.05
    const tempo = Math.max(1, (to - from) / window)
    if (!Number.isFinite(tempo) || tempo > 2.5 || window < 0.25) throw new Error(`Caption at frame ${cue.start} needs more speaking time.`)
    const words = spoken.map((word) => ({ text: word.text, start: at + (word.start - from) / tempo, end: at + (word.end - from) / tempo }))
    return { ...cue, from, to, at, tempo, speechEnd: at + (to - from) / tempo, words }
  })
}

function cuesFor(spec, narrateKinetic = false) {
  return captionCues(spec, { narrateKinetic }).map(cue => ({ ...cue, text: cue.text.replace(/\s+/gu, ' ').trim() })).filter(cue => cue.text)
}

async function loadPublished() {
  if (!courseId) return null
  const editionUrl = editionEnv ? parseEnv(await readFile(editionEnv, 'utf8')).DATABASE_URL : process.env.DATABASE_URL
  if (!editionUrl) throw new Error('Use the private configuration for the published edition.')
  const edition = editionEnv ? openDatabase(editionUrl) : db
  try {
    const { rows: [course] } = await edition.query(`SELECT document,status FROM capx_intel.course_versions
      WHERE course_id=$1 AND version=$2 AND published_at IS NOT NULL AND status IN ('published','stale')`, [courseId, version])
    if (!course) throw new Error('Publish the edition before narrating selected motion.')
    return { ...course.document, status: course.status }
  } finally {
    if (edition !== db) await edition.close()
  }
}

async function renderNarration({ baseVideo, output, cues, duration, recording, audioPath, kind, spec }) {
  const timing = alignCues(cues, recording.words)
  const pending = output + '.' + randomUUID() + '.partial.mp4'
  const source = ff(['-i', 'pipe:0', ...pcmFormat, 'pipe:1'], recording.audio)
  const track = Buffer.alloc(byteOffset(duration))
  for (const cue of timing) {
    const segment = source.subarray(byteOffset(cue.from), byteOffset(cue.to))
    const tempo = cue.tempo > 2 ? `2,atempo=${seconds(cue.tempo / 2)}` : seconds(cue.tempo)
    const speech = cue.tempo === 1 ? segment : ff([...pcmFormat, '-i', 'pipe:0', '-af', `atempo=${tempo}`, ...pcmFormat, 'pipe:1'], segment)
    if (speech.length < byteOffset(0.08) || speech.every(byte => byte === 0)) throw new Error(`Missing speech at frame ${cue.start}.`)
    const start = byteOffset(cue.at)
    const end = Math.min(byteOffset(cue.end / FPS), start + speech.length)
    speech.copy(track, start, 0, end - start)
    cue.speechEnd = end / (sampleRate * 2)
  }
  const normalize = kind === 'reel' ? ['-af', 'loudnorm=I=-16:TP=-1.5:LRA=7', '-ar', String(sampleRate)] : []
  const audio = ff([...pcmFormat, '-i', 'pipe:0', ...normalize, '-c:a', 'aac', '-b:a', '128k', '-f', 'adts', 'pipe:1'], track)
  const scratch = []
  const words = JSON.stringify({ words: timing.flatMap(cue => cue.words) })
  try {
    if (kind === 'reel') {
      const specPath = pending + '.spec.json'
      const timingPath = pending + '.words.json'
      baseVideo = pending + '.timed.mp4'
      scratch.push(specPath, timingPath, baseVideo)
      await writeFile(specPath, JSON.stringify(spec))
      await writeFile(timingPath, words)
      const cli = resolve(import.meta.dirname, '../../remotion/scripts/reel.mjs')
      execFileSync(process.execPath, [cli, 'timed', specPath, `--timings=${timingPath}`, `--output=${baseVideo}`], { stdio: 'inherit' })
    }
    ff(['-i', baseVideo, '-f', 'aac', '-i', 'pipe:0', '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-movflags', '+faststart', pending], audio)
    const rendered = probe(pending)
    const stream = rendered.streams.find(item => item.codec_type === 'audio')
    if (stream?.codec_name !== 'aac' || !Number.isFinite(Number(stream.duration)) || Math.abs(Number(stream.duration) - duration) > 0.15 ||
        Math.abs(Number(rendered.format.duration) - duration) > 0.15) throw new Error('Narrated MP4 failed duration or audio verification.')
    if (audioPath) ff(['-f', 'aac', '-i', 'pipe:0', '-c', 'copy', audioPath], audio)
    const bytes = await readFile(pending)
    const sha256 = hash(bytes)
    const target = output.endsWith('.mp4') ? output : output + '.' + sha256 + '.mp4'
    await rename(pending, target)
    const vtt = 'WEBVTT\n\n' + timing.map((cue, i) => `${i + 1}\n${stamp(cue.at)} --> ${stamp(cue.speechEnd)}\n${cue.text}`).join('\n\n') + '\n'
    return { sha256, sizeBytes: bytes.length, vtt, timing, words, path: target }
  } finally {
    await Promise.all([pending, ...scratch].map(path => rm(path, { force: true })))
  }
}

async function queueFiles() {
  const published = await loadPublished()
  const manifestPath = join(dir, 'manifest.json')
  const targets = []
  for (const specHash of reelHashes) {
    const { rows: [row] } = await db.query(`SELECT v.* FROM capx_core.reel_variants v WHERE v.artifact_hash=$1 AND v.status='approved'
      AND (SELECT r.actor_kind FROM capx_core.reel_variant_reviews r WHERE r.artifact_hash=v.artifact_hash
        ORDER BY r.decided_at DESC, r.id DESC LIMIT 1)='human'`, [specHash])
    if (!row || !validateLesson(row.spec).ok || contentHash(row.spec) !== specHash) throw new Error(`${specHash} has no exact human approval for narration.`)
    const render = await reelRender(row.lesson_id, specHash, { requireQa: true })
    if (!render) throw new Error(`${row.lesson_id} needs its matching Layer A preview report before narration.`)
    targets.push({ id: row.lesson_id, spec: row.spec, specHash, base: render.base, baseVideo: render.video.path, entry: render.manifest,
      kind: 'reel', cues: cuesFor(row.spec, true), duration: durationInFrames(row.spec) / FPS })
  }
  for (const id of new Set(ids)) {
    const artifact = published?.modules.flatMap(module => module.units).flatMap(unit => unit.reviewedAi?.motion ?? [])
      .find(item => item.spec?.id === id)
    const spec = published ? reviewedMotionSpec(published, { courseId, version, id, specHash: artifact?.contentHash }) : buildLesson(id)
    if (!validateLesson(spec).ok || spec.provenance.origin !== 'authored') throw new Error(`${id} has no validated authored script in this edition.`)
    const specHash = contentHash(spec)
    const base = join(dir, 'drafts', id, specHash)
    const manifest = prepare ? null : JSON.parse(await readFile(published ? base + '.json' : manifestPath, 'utf8'))
    const entry = published ? manifest : manifest?.items?.[id]
    if (!prepare && (!entry || entry.specHash !== specHash || !/^[a-f0-9]{64}$/.test(entry.sha256))) throw new Error(`${id} does not have a matching base render.`)
    const baseVideo = published ? base + '.' + entry?.sha256 + '.mp4' : join(dir, `${id}.mp4`)
    if (!prepare && published && hash(await readFile(baseVideo)) !== entry.sha256) throw new Error('The reviewed render bytes do not match its manifest.')
    targets.push({ id, spec, specHash, base, baseVideo, entry, manifestPath, kind: published ? 'reviewed' : 'library', cues: cuesFor(spec), duration: durationInFrames(spec) / FPS })
  }
  if (tutorialDir) {
    const source = resolve(tutorialDir)
    const baseVideo = join(source, 'beacon-observability.mp4')
    const metadataPath = join(source, 'beacon-observability.json')
    if ((await stat(metadataPath)).size > 256_000) throw new Error('Tutorial metadata is too large.')
    const metadata = JSON.parse(await readFile(metadataPath, 'utf8'))
    if (metadata.creator !== 'CAPABLE' || metadata.rights?.basis !== 'Original tutorial authored for this CAPABLE implementation' ||
        !metadata.rights.allowProcessing || !metadata.rights.allowDerivative || !metadata.rights.allowExcerptPlayback) throw new Error('Use the rights-cleared original Beacon tutorial.')
    const media = await probePrivateVideo(baseVideo)
    const chapters = validateTutorialChapters(metadata.chapters, media.durationMs)
    const cues = chapters.flatMap(chapter => chapter.captions.map(cue => ({ start: cue.startMs * FPS / 1000, end: cue.endMs * FPS / 1000, text: cue.text })))
    if (!cues.length || media.durationMs > 180_000 || (await stat(baseVideo)).size > 12_000_000) throw new Error('Use the bounded Beacon tutorial and its timed script.')
    targets.push({ id: 'beacon-tutorial', kind: 'tutorial', baseVideo, cues, duration: media.durationMs / 1000, metadata,
      output: join(source, 'beacon-observability.narrated.mp4'), sidecar: join(source, 'beacon-observability.narrated.json') })
  }
  return targets
}

try {
  await mkdir(dir, { recursive: true })
  const targets = await queueFiles()
  const approvedSize = targets.reduce((total, target) => total + target.cues.map(cue => cue.text).join('\n').length, 0)
  if (approvedSize > maximum) throw new Error(`The requested scripts contain ${approvedSize} characters, above the approved ${maximum}.`)
  if (reelCheck) console.log(`${targets.length} approved scripts, ${approvedSize}/${maximum} characters. No synthesis requested.`)
  if (!reelCheck && voiceEnvFile) {
    voiceEnv = parseEnv(await readFile(voiceEnvFile, 'utf8'))
    if (!voiceEnv.DATABASE_URL) throw new Error('The narration configuration must point to the reconciled budget ledger.')
    if (voiceEnv.DATABASE_URL !== process.env.DATABASE_URL) voiceDb = openDatabase(voiceEnv.DATABASE_URL)
  }
  const voice = createTimedNarration({ db: voiceDb, env: voiceEnv })
  for (const target of targets.filter(item => !reelCheck && item.kind !== 'library')) {
    if (target.kind === 'reel' && await reelRender(target.id, target.specHash, { narrated: true })) {
      console.log(`${target.id}: verified existing narrated release`)
      continue
    }
    const recording = await voice.narrate({ text: target.cues.map(cue => cue.text).join('\n'), reviewed: true })
    console.log(`${target.id}: ${recording.characters} characters, ${recording.cached ? 'cached' : 'synthesized'} (${recording.model}), ${recording.reportedCredits ?? 'unreported'} credits reported`)
    if (prepare) continue
    const output = target.kind === 'tutorial' ? target.output : target.base + '.narrated'
    const rendered = await renderNarration({ ...target, output, recording })
    if (target.kind === 'tutorial') {
      const byCue = new Map(rendered.timing.map(cue => [Math.round(cue.start * 1000 / FPS), cue]))
      const chapters = target.metadata.chapters.map(chapter => ({ ...chapter, captions: chapter.captions.map(original => {
        const cue = byCue.get(original.startMs)
        return { ...original, startMs: Math.round(cue.at * 1000), endMs: Math.round(cue.speechEnd * 1000) }
      }) }))
      await writeFile(target.sidecar, JSON.stringify({ ...target.metadata, chapters, narration: 'elevenlabs-aligned' }, null, 2))
    } else {
      const reel = target.kind === 'reel'
      const metadata = { schema: 'capable.motion-narration/1', baseSha256: target.entry.sha256, specHash: target.specHash,
        sha256: rendered.sha256, sizeBytes: rendered.sizeBytes, captionSha256: hash(rendered.vtt), model: recording.model }
      if (reel) {
        const timings = rendered.words
        metadata.schema = 'capable.reel-narration/1'
        metadata.timingSha256 = hash(timings)
        const timingPath = target.base + '.' + metadata.timingSha256 + '.words.json'
        await writeFile(timingPath, timings)
        console.log(`Layer A narration inputs — video: ${rendered.path} | timings: ${timingPath}`)
      }
      const manifest = target.base + '.narration.json'
      const pending = manifest + '.' + randomUUID()
      await writeFile(target.base + '.' + metadata.captionSha256 + '.narrated.vtt', rendered.vtt)
      await writeFile(pending, JSON.stringify(metadata, null, 2) + '\n')
      await rename(pending, manifest)
    }
  }
  const manifestPath = join(dir, 'manifest.json')
  for (const target of targets.filter(item => item.kind === 'library')) {
    const { id, spec, cues } = target
    const manifest = prepare ? null : JSON.parse(await readFile(manifestPath, 'utf8'))
    const entry = manifest?.items?.[id]
    if (!prepare && (!entry || entry.specHash !== contentHash(spec))) throw new Error(`${id} does not have a matching base render.`)
    if (entry?.narration === 'elevenlabs-aligned' && entry.narrationAssembly === 'pcm-v1' && entry.files.video === `${id}.narrated.mp4`) {
      const [video, audio, vtt] = await Promise.all([entry.files.video, entry.files.audio, entry.files.captions].map((file) => readFile(join(dir, file)).catch(() => null)))
      if (video && audio && vtt && hash(video) === entry.sha256 && hash(audio) === entry.narrationAudioSha256 && hash(vtt) === entry.narrationCaptionsSha256) {
        console.log(`${id}: verified existing aligned render`)
        continue
      }
    }
    const recording = await voice.narrate({ text: cues.map((cue) => cue.text).join('\n'), reviewed: true })
    console.log(`${id}: ${recording.characters} characters, ${recording.cached ? 'cached' : 'synthesized'} (${recording.model})`)
    if (prepare) continue
    const audio = join(dir, `${id}.narration.m4a`)
    const video = `${id}.narrated.mp4`
    const captions = `${id}.narrated.vtt`
    await writeFile(join(dir, `${id}.voice-source.mp3`), recording.audio)
    const { vtt, sha256, sizeBytes } = await renderNarration({ ...target, output: join(dir, video), recording, audioPath: audio })
    await writeFile(join(dir, captions), vtt)
    manifest.items[id] = { ...entry, narration: 'elevenlabs-aligned', narrationAssembly: 'pcm-v1', narrationModel: recording.model, narrationCharacters: recording.characters,
      narrationAudioSha256: hash(await readFile(audio)), narrationCaptionsSha256: hash(vtt), sizeBytes, sha256,
      files: { ...entry.files, video, captions, audio: `${id}.narration.m4a` } }
    const temporary = manifestPath + '.narrated.tmp'
    await writeFile(temporary, JSON.stringify(manifest, null, 2) + '\n')
    await rename(temporary, manifestPath)
  }
  console.log(await voice.summary())
} finally {
  if (voiceDb !== db) await voiceDb.close()
  await db.close()
}
