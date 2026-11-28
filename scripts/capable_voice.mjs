// ElevenLabs speech-to-text for the demo server: the viva after an unseen trial, and spoken job descriptions.
// It only transcribes. Grading stays in code (app/src/os/viva.ts). Audio is never stored or logged; only the text is kept.
// Optional Voice Isolator cleans hall noise first; if it fails, the raw clip is transcribed instead.
const API = 'https://api.elevenlabs.io/v1'
const STT_MODEL = 'scribe_v2'
const MAX_AUDIO_BYTES = 1_200_000
const DEFAULT_MAX_CLIPS = 80
const MIME = /^audio\/(webm|ogg|mp4|mpeg|wav|x-wav|aac)(;\s*codecs=[\w.,-]+)?$/i
const LANGUAGES = new Set(['en', 'hi', 'kn'])

export class VoiceError extends Error {
  constructor(message, status = 503) { super(message); this.status = status }
}

/** Decode a base64 clip and check its size and type. Returns a Blob ready for multipart upload. */
export function readClip(audio, mime) {
  if (typeof audio !== 'string' || typeof mime !== 'string' || !MIME.test(mime)) throw new VoiceError('Record a short audio clip.', 400)
  if (audio.length > Math.ceil(MAX_AUDIO_BYTES / 3) * 4 + 4 || !/^[a-z\d+/]+={0,2}$/i.test(audio)) throw new VoiceError('The recording is too long. Keep it under a minute.', 400)
  const bytes = Buffer.from(audio, 'base64')
  if (bytes.length < 800) throw new VoiceError('The recording is empty. Try again, a little closer to the microphone.', 400)
  return new Blob([bytes], { type: mime.split(';')[0] })
}

export function createVoice(db, { env = process.env, fetcher = fetch } = {}) {
  const key = env.ELEVENLABS_API_KEY
  const requested = Number(env.CAPABLE_ELEVENLABS_MAX_CLIPS ?? DEFAULT_MAX_CLIPS)
  const cap = Number.isFinite(requested) ? Math.max(0, Math.floor(requested)) : 0
  const isolate = env.CAPABLE_ELEVENLABS_ISOLATE !== '0'
  db.exec('CREATE TABLE IF NOT EXISTS capable_transcription (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, bytes INTEGER NOT NULL, purpose TEXT NOT NULL)')
  const used = db.prepare('SELECT COUNT(*) AS clips FROM capable_transcription')
  const recent = db.prepare('SELECT COUNT(*) AS clips FROM capable_transcription WHERE purpose = ? AND at > ?')
  const log = db.prepare('INSERT INTO capable_transcription (at, bytes, purpose) VALUES (?, ?, ?)')

  async function call(path, form, ms) {
    try {
      return await fetcher(`${API}${path}`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(ms), headers: { 'xi-api-key': key }, body: form })
    } catch (error) {
      const code = error.cause?.code || error.name
      const reason = typeof code === 'string' && /^[\w-]{1,40}$/.test(code) ? ` (${code})` : ''
      throw new VoiceError(`ElevenLabs connection failed${reason}. You can type your answer instead.`)
    }
  }

  async function clean(clip) {
    const form = new FormData()
    form.append('audio', clip, 'clip')
    try {
      const response = await call('/audio-isolation', form, 12_000)
      if (!response.ok) return null
      const bytes = new Uint8Array(await response.arrayBuffer())
      return bytes.length > 800 ? new Blob([bytes], { type: response.headers.get('content-type')?.split(';')[0] || 'audio/mpeg' }) : null
    } catch { return null }
  }

  async function scribe(clip, { keyterms, language }) {
    const form = (withTerms) => {
      const f = new FormData()
      f.append('model_id', STT_MODEL)
      f.append('file', clip, 'clip')
      f.append('tag_audio_events', 'false')
      f.append('timestamps_granularity', 'none')
      if (language) f.append('language_code', language)
      if (withTerms) for (const term of keyterms) f.append('keyterms', term)
      return f
    }
    let response = await call('/speech-to-text', form(keyterms.length > 0), 20_000)
    // Keyterm biasing is optional: if the API rejects the list, transcribe without it.
    if (response.status === 422 && keyterms.length) response = await call('/speech-to-text', form(false), 20_000)
    if (!response.ok) throw new VoiceError(`ElevenLabs returned HTTP ${response.status}. You can type your answer instead.`)
    const raw = await response.json().catch(() => null)
    if (typeof raw?.text !== 'string') throw new VoiceError('ElevenLabs returned no transcript. You can type your answer instead.')
    return { text: raw.text.trim().slice(0, 2000), language: typeof raw.language_code === 'string' ? raw.language_code.slice(0, 8) : null }
  }

  return {
    enabled: () => env.CAPABLE_ELEVENLABS_ENABLED !== '0' && Boolean(key),
    /** Transcribe one clip. purpose is 'viva' or 'demand'; perHour limits each purpose across the server. */
    async transcribe({ audio, mime, keyterms = [], language, purpose, perHour = 60 }) {
      const clip = readClip(audio, mime)
      if (env.CAPABLE_ELEVENLABS_ENABLED === '0' || !key) throw new VoiceError('Voice transcription is unavailable. You can type your answer instead.')
      if (used.get().clips >= cap) throw new VoiceError('The demo transcription budget is used up. You can type your answer instead.', 429)
      if (recent.get(purpose, Date.now() - 3_600_000).clips >= perHour) throw new VoiceError('Too many recordings this hour. You can type your answer instead.', 429)
      const terms = keyterms.filter((t) => typeof t === 'string' && /^[^\n]{1,50}$/.test(t) && t.trim().split(/\s+/).length <= 5).slice(0, 100)
      log.run(Date.now(), clip.size, purpose)
      const cleaned = isolate ? await clean(clip) : null
      const result = await scribe(cleaned ?? clip, { keyterms: terms, language: LANGUAGES.has(language) ? language : undefined })
      return { ...result, model: STT_MODEL, isolated: Boolean(cleaned) }
    },
  }
}
