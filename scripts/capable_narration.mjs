import { createHash } from 'node:crypto'
import { legacyProviderBlocked } from './capx/legacy_provider_policy.mjs'
import { RECAPS, RECAP_LANGUAGES } from '../app/src/os/recap.ts'
import { VIVA_PROMPTS } from '../app/src/os/viva.ts'

const MAX_CHARACTERS = 6000
const DEFAULT_VOICE = 'EXAVITQu4vr4xnSDxMaL'

export class NarrationError extends Error {
  constructor(message, status = 503) { super(message); this.status = status }
}

function wordsOf(alignment) {
  const { characters, character_start_times_seconds: starts, character_end_times_seconds: ends } = alignment ?? {}
  if (![characters, starts, ends].every(Array.isArray) || characters.length !== starts.length || starts.length !== ends.length) return []
  const words = []
  let word = null
  for (const [i, char] of characters.entries()) {
    if (typeof char !== 'string' || !Number.isFinite(starts[i]) || !Number.isFinite(ends[i]) || starts[i] < 0 || ends[i] < starts[i]) return []
    if (/^\s+$/.test(char)) { word = null; continue }
    if (!word) { word = { text: '', start: starts[i], end: ends[i] }; words.push(word) }
    word.text += char
    word.end = ends[i]
  }
  return words
}

export function createNarration(db, { env = process.env, fetcher = fetch } = {}) {
  const key = env.ELEVENLABS_API_KEY
  const voice = env.CAPABLE_ELEVENLABS_VOICE_ID || DEFAULT_VOICE
  const requestedCap = Number(env.CAPABLE_ELEVENLABS_MAX_CHARS ?? MAX_CHARACTERS)
  const cap = Number.isFinite(requestedCap) ? Math.max(0, Math.min(MAX_CHARACTERS, Math.floor(requestedCap))) : 0
  db.exec(`CREATE TABLE IF NOT EXISTS capable_narration (
    id TEXT PRIMARY KEY, chars INTEGER NOT NULL, payload TEXT
  )`)
  const read = db.prepare('SELECT payload FROM capable_narration WHERE id = ?')
  const used = db.prepare('SELECT COALESCE(SUM(chars), 0) AS chars FROM capable_narration')
  const reserve = db.prepare('INSERT INTO capable_narration (id, chars) VALUES (?, ?)')
  const save = db.prepare('UPDATE capable_narration SET payload = ? WHERE id = ?')
  const release = db.prepare('DELETE FROM capable_narration WHERE id = ? AND payload IS NULL')
  const pending = new Map()

  return async ({ variant, prompt, lang }) => {
    if (!Object.hasOwn(RECAP_LANGUAGES, lang)) throw new NarrationError('Choose a supported incident and language.', 400)
    // Only authored scripts are ever spoken: an incident recap, or the viva examiner's fixed question.
    const text = prompt !== undefined ? (Object.hasOwn(VIVA_PROMPTS, prompt) ? VIVA_PROMPTS[prompt][lang] : null)
      : Object.hasOwn(RECAPS, variant) ? RECAPS[variant][lang].join(' ') : null
    if (!text) throw new NarrationError('Choose a supported incident and language.', 400)
    const model = lang === 'kn' ? 'eleven_v3' : 'eleven_flash_v2_5'
    const id = createHash('sha256').update(JSON.stringify([voice, model, lang, text])).digest('hex')
    if (pending.has(id)) return pending.get(id)
    db.exec('BEGIN IMMEDIATE')
    try {
      const cached = read.get(id)
      if (cached?.payload) { db.exec('COMMIT'); return { ...JSON.parse(cached.payload), cached: true } }
      if (cached) throw new NarrationError('This narration already has a generation attempt. Device narration is available.')
      if (legacyProviderBlocked(env) || env.CAPABLE_ELEVENLABS_ENABLED === '0' || !key || !/^[a-z\d_-]{8,64}$/i.test(voice)) {
        throw new NarrationError('ElevenLabs narration is unavailable. Device narration is available.')
      }
      if (used.get().chars + text.length > cap) throw new NarrationError('The ElevenLabs demo budget is exhausted. Device narration is available.', 429)
      reserve.run(id, text.length)
      db.exec('COMMIT')
    } catch (error) { db.exec('ROLLBACK'); throw error }

    const job = (async () => {
      let response
      try {
        response = await fetcher(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_64`, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
          headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, model_id: model, language_code: lang }),
        })
      } catch (error) {
        const code = error.cause?.code || error.name
        if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') release.run(id)
        const reason = typeof code === 'string' && /^[\w-]{1,40}$/.test(code) ? ` (${code})` : ''
        throw new NarrationError(`ElevenLabs connection failed${reason}. Device narration is available.`)
      }
      if (!response.ok) {
        if ([401, 403, 404, 422, 429].includes(response.status)) release.run(id)
        throw new NarrationError(`ElevenLabs returned HTTP ${response.status}. Device narration is available.`)
      }
      const raw = await response.json().catch(() => null)
      const audio = raw?.audio_base64
      const words = wordsOf(raw?.normalized_alignment ?? raw?.alignment)
      if (typeof audio !== 'string' || !audio.length || audio.length > 1_000_000 || !/^[a-z\d+/]+={0,2}$/i.test(audio) || !words.length) {
        throw new NarrationError('ElevenLabs returned incomplete narration. Device narration is available.')
      }
      const payload = { audio, words, model }
      save.run(JSON.stringify(payload), id)
      return { ...payload, cached: false }
    })().finally(() => pending.delete(id))
    pending.set(id, job)
    return job
  }
}
