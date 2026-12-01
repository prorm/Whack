import { createHash, randomUUID } from 'node:crypto'
import { readMedia } from '../../capable_gemini.mjs'
import { prepareModelInput } from './ai/guard.mjs'
import { ProviderError } from './providers.mjs'
import { createTimedNarration } from './voice.mjs'

const API = 'https://api.elevenlabs.io/v1/speech-to-text'
const MODEL = 'scribe_v2'
const LANGUAGES = new Set(['en', 'hi', 'kn'])
const CREDIT_RESERVATION = 450
const CREDIT_HARD_CAP = 2_000
const ID = /^[a-zA-Z0-9_:.-]{1,160}$/
const UUID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i
const digest = (value) => createHash('sha256').update(value).digest('hex')

function inputAudio(media) {
  let checked
  try { checked = readMedia(media, 'audio') }
  catch { throw new ProviderError('VOICE_INPUT', 'Record a short mono WAV clip before sending it.', 422) }
  const bytes = Buffer.from(checked.inlineData.data, 'base64')
  const durationMs = Math.ceil((bytes.length - 44) / 32)
  if (durationMs < 100 || durationMs > 16_000) {
    throw new ProviderError('VOICE_INPUT', 'Record a WAV clip between 0.1 and 16 seconds.', 422)
  }
  return { bytes, durationMs }
}

export function createScribe({ db, env = process.env, fetchImpl = fetch }) {
  const key = env.ELEVENLABS_API_KEY
  const cap = /^\d{1,8}$/.test(env.CAPX_ELEVENLABS_STT_CREDIT_CAP ?? '')
    ? Math.min(Number(env.CAPX_ELEVENLABS_STT_CREDIT_CAP), CREDIT_HARD_CAP) : 0
  const enabled = () => env.CAPX_ELEVENLABS_STT_LIVE === '1' && Boolean(key) && cap >= CREDIT_RESERVATION
  const getSubscription = createTimedNarration({ db, env: { ...env, CAPX_ELEVENLABS_LIVE: '1', CAPX_ELEVENLABS_MAX_CHARS: '6000' }, fetchImpl }).subscription

  async function transcribe({ actorId, subjectId, purpose, consent, media, language, signal }) {
    if (!enabled()) throw new ProviderError('SCRIBE_DISABLED', 'Voice transcription is unavailable. You can type instead.')
    if (consent !== true || typeof actorId !== 'string' || !ID.test(actorId) || typeof subjectId !== 'string' ||
        !ID.test(subjectId) || !['work-profile','viva'].includes(purpose) || !LANGUAGES.has(language)) {
      throw new ProviderError('SCRIBE_CONSENT_REQUIRED', 'Confirm that this recording may be sent to ElevenLabs and choose a supported language.', 422)
    }
    const { bytes, durationMs } = inputAudio(media)
    const audioHash = digest(bytes)
    const account = await getSubscription({ signal })
    if (!account.noOverage) throw new ProviderError('VOICE_OVERAGE_ENABLED', 'The workspace has not confirmed that usage-based overages are disabled.')
    signal?.throwIfAborted()
    const id = await db.transaction(async (tx) => {
      const baseline = await tx.query('SELECT singleton FROM capx_intel.release_provider_baseline WHERE singleton=true FOR UPDATE')
      if (!baseline.rowCount) throw new ProviderError('BUDGET_NOT_RECONCILED', 'The historical voice baseline is unavailable.')
      const { rows: [usage] } = await tx.query(`SELECT COALESCE(sum(reserved_credits),0) AS transcription,
        COALESCE(sum(reserved_credits) FILTER (WHERE subscription_reset_at=$1),0) +
          (SELECT COALESCE(sum(reserved_credits),0) FROM capx_intel.voice_synthesis WHERE subscription_reset_at=$1) AS period_credits,
        COALESCE(bool_or(reported_credits > reserved_credits),false) OR EXISTS (
          SELECT 1 FROM capx_intel.voice_synthesis WHERE reported_credits > reserved_credits
        ) AS halted FROM capx_intel.voice_transcription`, [account.resetAt])
      if (usage.halted) throw new ProviderError('VOICE_HALTED', 'A prior request exceeded the verified credit ceiling.')
      if (Number(usage.transcription) + CREDIT_RESERVATION > cap) throw new ProviderError('SCRIBE_CAP', 'The transcription allowance is exhausted.', 429)
      if (Number(usage.period_credits) + CREDIT_RESERVATION > account.remainingCredits) {
        throw new ProviderError('VOICE_INCLUDED_CREDITS', 'There are insufficient confirmed included credits for this transcription.', 429)
      }
      const reservation = randomUUID()
      const inserted = await tx.query(`INSERT INTO capx_intel.voice_transcription
        (id,actor_id,subject_id,purpose,audio_digest,duration_ms,reserved_credits,subscription_reset_at,state)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'reserved') ON CONFLICT (actor_id,subject_id,purpose,audio_digest) DO NOTHING`,
      [reservation, actorId, subjectId, purpose, audioHash, durationMs, CREDIT_RESERVATION, account.resetAt])
      if (!inserted.rowCount) throw new ProviderError('SCRIBE_ALREADY_RESERVED', 'This recording has already been sent. Use the transcript you received or type your explanation.', 409)
      return reservation
    })
    let reported = null
    try {
      const form = new FormData()
      form.set('file', new Blob([bytes], { type: 'audio/wav' }), 'recording.wav')
      form.set('model_id', MODEL)
      form.set('language_code', language)
      form.set('timestamps_granularity', 'none')
      form.set('tag_audio_events', 'false')
      const timeout = AbortSignal.timeout(25_000)
      const response = await fetchImpl(API, { method: 'POST', redirect: 'error', headers: { 'xi-api-key': key }, body: form,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
      if (!response.ok) {
        await response.body?.cancel?.().catch(() => {})
        throw new ProviderError('SCRIBE_HTTP', `Transcription returned HTTP ${response.status}. You can type instead.`)
      }
      const header = response.headers.get('character-cost')
      reported = header && /^\d{1,8}$/.test(header) ? Number(header) : null
      if (reported !== null && reported > CREDIT_RESERVATION) throw new ProviderError('VOICE_CREDIT_CEILING', 'The provider reported a credit cost above the reserved ceiling.')
      const parsed = await response.json()
      const text = typeof parsed?.text === 'string' ? prepareModelInput(parsed.text.slice(0, 1_800)).text.slice(0, 600).trim() : ''
      if (!text.trim()) throw new ProviderError('SCRIBE_NO_TEXT', 'Speech could not be transcribed. You can type instead.')
      await db.query(`UPDATE capx_intel.voice_transcription SET state='complete',transcript_digest=$2,reported_credits=$3
        WHERE id=$1 AND state='reserved'`, [id, digest(text), reported])
      return { text, transcriptionId: id, language, model: MODEL }
    } catch (error) {
      await db.query("UPDATE capx_intel.voice_transcription SET state='uncertain',reported_credits=$2 WHERE id=$1 AND state='reserved'", [id, reported]).catch(() => {})
      if (error instanceof ProviderError) throw error
      throw new ProviderError('SCRIBE_TRANSPORT', 'The recording could not be transcribed. You can type instead.')
    }
  }

  async function verifiesViva(tx, { transcriptionId, actorId, trialId, text }) {
    if (typeof transcriptionId !== 'string' || !UUID.test(transcriptionId)) return false
    const result = await tx.query(`SELECT 1 FROM capx_intel.voice_transcription WHERE id=$1 AND actor_id=$2 AND subject_id=$3
      AND purpose='viva' AND state='complete' AND transcript_digest=$4`, [transcriptionId, actorId, trialId, digest(text)])
    return result.rowCount === 1
  }

  return { enabled, transcribe, verifiesViva }
}
