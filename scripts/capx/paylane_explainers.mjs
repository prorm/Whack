// Paylane module explainers: spoken lines, validated specs, and the narrated MP4 for each module's Watch lane.
//
//   node scripts/capx/paylane_explainers.mjs lines > lines.json         # every narration line (for the TTS step)
//   node scripts/capx/paylane_explainers.mjs specs                      # validated spec JSON per module, timed to the voice
//   node remotion/scripts/motion.mjs render-spec outputs/paylane_explainers/specs/m01.json
//   node scripts/capx/paylane_explainers.mjs ship m01                    # voice + video -> app/public/media/paylane/m01.*
//
// The spec is the single source: captions, transcript and narration all come from it, and ship refuses a render whose
// spec hash does not match the current lesson.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { PAYLANE_EXPLAINER_MODULES, paylaneExplainer, paylaneExplainerId, paylaneNarration } from '../../app/src/capx/motion/paylane-explainers.ts'
import { contentHash, FPS, sceneStarts, toVtt, validateLesson } from '../../app/src/capx/motion/spec.ts'

const root = resolve(import.meta.dirname, '../..')
const out = join(root, 'outputs', 'paylane_explainers')
const ship = join(root, 'app', 'public', 'media', 'paylane')
const tts = join(out, 'tts')
const timing = () => JSON.parse(readFileSync(join(root, 'app/src/capx/motion/paylane-explainers.timing.json'), 'utf8'))
const voice = 'en-IN-Chirp3-HD-Charon'
const clip = (text) => join(tts, createHash('sha1').update(`${voice}|${text}`).digest('hex').slice(0, 16) + '.trim.wav')
const [mode, ...args] = process.argv.slice(2)

if (mode === 'lines') {
  console.log(JSON.stringify(PAYLANE_EXPLAINER_MODULES.flatMap(paylaneNarration), null, 1))
} else if (mode === 'specs') {
  mkdirSync(join(out, 'specs'), { recursive: true })
  for (const module of PAYLANE_EXPLAINER_MODULES) {
    const spec = paylaneExplainer(module, timing())
    const checked = validateLesson(spec)
    if (!checked.ok) throw new Error(`${module}: ${checked.errors.join('; ')}`)
    writeFileSync(join(out, 'specs', `${module}.json`), JSON.stringify(spec, null, 1))
    console.log(module, contentHash(spec).slice(0, 12), (spec.scenes.reduce((n, s) => n + s.durationInFrames, 0) / FPS).toFixed(1) + ' s')
  }
} else if (mode === 'ship') {
  for (const module of args) {
    const spec = paylaneExplainer(module, timing())
    const hash = contentHash(spec)
    const dir = join(root, 'outputs', 'capx-media', 'drafts', paylaneExplainerId(module))
    const video = existsSync(dir) && readdirSync(dir).find((name) => name.startsWith(hash + '.') && name.endsWith('.mp4') && !name.includes('partial'))
    if (!video) throw new Error(`${module}: no render for spec ${hash.slice(0, 12)}. Run render-spec on outputs/paylane_explainers/specs/${module}.json.`)
    const lines = paylaneNarration(module)
    const starts = sceneStarts(spec)
    const placed = []
    let i = 0
    spec.scenes.forEach((scene, index) => scene.captions.forEach((caption) => {
      const wav = clip(lines[i++])
      if (!existsSync(wav)) throw new Error(`${module}: missing narration for "${lines[i - 1]}"`)
      placed.push({ wav, ms: Math.round(((starts[index] + caption.from) / FPS) * 1000) })
    }))
    const inputs = placed.flatMap(({ wav }) => ['-i', wav])
    const delays = placed.map(({ ms }, k) => `[${k + 1}:a]adelay=${ms}|${ms},aformat=channel_layouts=mono[a${k}]`).join(';')
    const mix = `${delays};${placed.map((_, k) => `[a${k}]`).join('')}amix=inputs=${placed.length}:normalize=0:dropout_transition=0,volume=1.6,apad[voice]`
    const target = join(ship, `${module}.mp4`)
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', join(dir, video), ...inputs, '-filter_complex', mix,
      '-map', '0:v', '-map', '[voice]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', target])
    writeFileSync(join(ship, `${module}.vtt`), toVtt(spec))
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '2.5', '-i', target, '-frames:v', '1', '-vf', 'scale=960:-2', '-q:v', '4', join(ship, `${module}.jpg`)])
    console.log(module, '->', target, `(${placed.length} narrated lines)`)
  }
} else {
  console.log('Usage: lines | specs | ship <module...>')
}
