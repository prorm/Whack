// Generate synchronized narration for the reviewed, authored MotionLessonSpec library.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildLesson, LESSON_IDS } from '../../app/src/capx/motion/lessons.ts'
import { captionCues, contentHash, durationInFrames, FPS, validateLesson } from '../../app/src/capx/motion/spec.ts'
import { createTimedNarration } from './intelligence/voice.mjs'
import { motionMediaDir } from './motion_media.mjs'
import { loadEnvironment } from './platform/config.mjs'
import { openDatabase } from './platform/db.mjs'

loadEnvironment()
const args = process.argv.slice(2)
const ids = args.filter((arg) => !arg.startsWith('--'))
if (!args.includes('--yes-spend') || !ids.length || ids.some((id) => !LESSON_IDS.includes(id))) {
  throw new Error('Use --yes-spend <authored lesson ID> [lesson ID…] with the release configuration.')
}
const prepare = args.includes('--prepare')
const dir = motionMediaDir()
const db = openDatabase(process.env.DATABASE_URL)
const voice = createTimedNarration({ db })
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
    return { ...cue, from, to, at, tempo, speechEnd: at + (to - from) / tempo }
  })
}

try {
  await mkdir(dir, { recursive: true })
  const manifestPath = join(dir, 'manifest.json')
  for (const id of new Set(ids)) {
    const spec = buildLesson(id)
    const validation = validateLesson(spec)
    if (!validation.ok || spec.provenance.origin !== 'authored') throw new Error(`${id} has no validated authored script.`)
    const cues = captionCues(spec).map((cue) => ({ ...cue, text: cue.text.replace(/\s+/gu, ' ').trim() })).filter((cue) => cue.text)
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
    const timing = alignCues(cues, recording.words)
    const duration = durationInFrames(spec) / FPS
    const raw = join(dir, `${id}.voice-source.mp3`)
    const audio = join(dir, `${id}.narration.m4a`)
    const video = `${id}.narrated.mp4`
    const captions = `${id}.narrated.vtt`
    await writeFile(raw, recording.audio)
    const source = ff(['-i', raw, ...pcmFormat, 'pipe:1'])
    const track = Buffer.alloc(byteOffset(duration))
    for (const cue of timing) {
      const segment = source.subarray(byteOffset(cue.from), byteOffset(cue.to))
      const tempo = cue.tempo > 2 ? `2,atempo=${seconds(cue.tempo / 2)}` : seconds(cue.tempo)
      const speech = cue.tempo === 1 ? segment : ff([...pcmFormat, '-i', 'pipe:0', '-af', `atempo=${tempo}`, ...pcmFormat, 'pipe:1'], segment)
      if (speech.length < byteOffset(0.08)) throw new Error(`${id} has missing audio at frame ${cue.start}.`)
      const start = byteOffset(cue.at)
      const end = Math.min(byteOffset(cue.end / FPS), start + speech.length)
      speech.copy(track, start, 0, end - start)
      cue.speechEnd = end / (sampleRate * 2)
    }
    if (track.every((byte) => byte === 0)) throw new Error(`${id} produced a silent audio track.`)
    ff([...pcmFormat, '-i', 'pipe:0', '-c:a', 'aac', '-b:a', '128k', audio], track)
    const target = join(dir, video)
    const pending = target.replace(/\.mp4$/, '.partial.mp4')
    ff(['-i', join(dir, `${id}.mp4`), '-i', audio, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-movflags', '+faststart', pending])
    const rendered = probe(pending)
    const audioStream = rendered.streams.find((stream) => stream.codec_type === 'audio')
    if (!audioStream || !Number.isFinite(Number(audioStream.duration)) || Math.abs(Number(audioStream.duration) - duration) > 0.15 ||
        Math.abs(Number(rendered.format.duration) - duration) > 0.15) {
      throw new Error(`${id} narrated MP4 failed duration or audio verification.`)
    }
    const vtt = 'WEBVTT\n\n' + timing.map((cue, i) => `${i + 1}\n${stamp(cue.at)} --> ${stamp(cue.speechEnd)}\n${cue.text}`).join('\n\n') + '\n'
    await writeFile(join(dir, captions), vtt)
    await rename(pending, target)
    const [videoBytes, audioBytes] = await Promise.all([readFile(target), readFile(audio)])
    manifest.items[id] = { ...entry, narration: 'elevenlabs-aligned', narrationAssembly: 'pcm-v1', narrationModel: recording.model, narrationCharacters: recording.characters,
      narrationAudioSha256: hash(audioBytes), narrationCaptionsSha256: hash(vtt), sizeBytes: videoBytes.length, sha256: hash(videoBytes),
      files: { ...entry.files, video, captions, audio: `${id}.narration.m4a` } }
    const temporary = manifestPath + '.narrated.tmp'
    await writeFile(temporary, JSON.stringify(manifest, null, 2) + '\n')
    await rename(temporary, manifestPath)
  }
  console.log(await voice.summary())
} finally {
  await db.close()
}
