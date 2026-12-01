// Per-stage AI configuration. No model identifier is assumed: each stage reads its own environment variable, and a
// stage without a configured model, a current verified price record and an enabled live switch never calls a model.
import { readFileSync } from 'node:fs'
import { excludedVertexModel } from '../providers.mjs'
import { PROMPTS } from './prompts.mjs'

export const MODEL_ID = /^[a-z][a-z0-9.-]{1,79}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const PRICE_HOSTS = new Set(['cloud.google.com', 'docs.cloud.google.com', 'ai.google.dev'])
export const AI_MODES = ['off', 'fixture', 'live']
const RELEASE_MODELS = { A1: 'gemini-4-hydrogen', A2: 'gemini-4-argon', A3: 'gemini-4-hydrogen', A6: 'gemini-4-hydrogen',
  A8: 'gemini-4-hydrogen', A9: 'gemini-4-argon', A10: 'gemini-4-hydrogen', MENTOR: 'gemini-4-hydrogen' }
const GEMINI_4_COMBINED = new Set(['gemini-4-argon', 'gemini-4-hydrogen'])
const PRICE_REFERENCE = 'https://cloud.google.com/model-garden/pricing'
const VERIFIED_RELEASE_RATES = { 'gemini-4-argon': [4, 20], 'gemini-4-hydrogen': [1.5, 7.5] }
const RELEASE_PRICE_RECORDS = Object.entries(VERIFIED_RELEASE_RATES).map(([model, rates]) => ({
  model, location: 'global', source: PRICE_REFERENCE, verifiedOn: '2026-12-01', validThrough: '2026-12-31',
  inputUsdPerMillion: rates[0], outputUsdPerMillion: rates[1], maxInputTokens: 64_000, maxOutputTokens: 16_384,
  maxReasoningTokens: 16_384, requestAllowanceMicrodollars: 2_500, thinkingLevel: 'LOW',
}))

function validDay(raw) {
  return typeof raw === 'string' && DATE.test(raw) && Number.isFinite(Date.parse(raw)) && new Date(raw).toISOString().slice(0, 10) === raw
}
const bounded = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max

/** Validates one price record. Returns null and a reason when anything is missing, stale, or unbounded. */
export function checkPriceRecord(record, { model, location, day }) {
  if (!record || typeof record !== 'object') return { price: null, reason: 'No price record.' }
  if (record.model !== model || record.location !== location) return { price: null, reason: 'No price record for this model and location.' }
  if (!validDay(record.verifiedOn) || !validDay(record.validThrough) || record.verifiedOn > day || record.validThrough < day) {
    return { price: null, reason: 'The price record is not valid today.' }
  }
  if (Date.parse(record.validThrough) - Date.parse(record.verifiedOn) > 90 * 86_400_000) return { price: null, reason: 'Price records expire within 90 days of verification.' }
  if (!bounded(record.maxInputTokens, 1_024, 1_000_000) || !bounded(record.maxOutputTokens, 128, 32_768) || !bounded(record.maxReasoningTokens, 0, 65_536)
      || !bounded(record.requestAllowanceMicrodollars, 1_000, 1_000_000)) return { price: null, reason: 'Token ceilings or the request allowance are out of bounds.' }
  if (![record.inputUsdPerMillion, record.outputUsdPerMillion].every((rate) => Number.isFinite(rate) && rate > 0 && rate <= 1_000)) {
    return { price: null, reason: 'Rates must be positive USD per million tokens.' }
  }
  const combined = GEMINI_4_COMBINED.has(model)
  if (combined && (record.thinkingBudget !== undefined || record.thinkingLevel === 'MINIMAL')) {
    return { price: null, reason: 'This Gemini 4 model takes a thinking level, without MINIMAL or a numeric budget.' }
  }
  const releaseRate = location === 'global' ? VERIFIED_RELEASE_RATES[model] : null
  if (releaseRate && (record.inputUsdPerMillion < releaseRate[0] || record.outputUsdPerMillion < releaseRate[1])) {
    return { price: null, reason: 'The record understates the verified Standard global rates.' }
  }
  if (record.thinkingLevel !== undefined && !['MINIMAL', 'LOW', 'MEDIUM', 'HIGH'].includes(record.thinkingLevel)) return { price: null, reason: 'thinkingLevel is invalid.' }
  let source
  try { source = new URL(record.source) } catch { return { price: null, reason: 'The price source must be an official pricing URL.' } }
  if (source.protocol !== 'https:' || !PRICE_HOSTS.has(source.hostname) || source.username || source.password || source.port) {
    return { price: null, reason: 'The price source must be an official Google pricing URL.' }
  }
  return { price: { ...record, source: source.href, combinedOutputCap: combined }, reason: null }
}

/** The conservative amount reserved before every attempt: full input, output and reasoning ceilings plus allowance. */
export function reservationFor(price, requestedOutput = price.maxOutputTokens) {
  const output = price.combinedOutputCap ? requestedOutput : price.maxOutputTokens + price.maxReasoningTokens
  return Math.ceil(price.maxInputTokens * price.inputUsdPerMillion + output * price.outputUsdPerMillion
    + price.requestAllowanceMicrodollars)
}

function loadPrices(env, read) {
  const records = []
  const errors = []
  if (env.CAPX_PRICE_CONFIG) {
    try {
      const parsed = JSON.parse(read(env.CAPX_PRICE_CONFIG, 'utf8'))
      if (!Array.isArray(parsed)) throw new Error('not an array')
      records.push(...parsed)
    } catch (error) { errors.push(`CAPX_PRICE_CONFIG could not be read: ${error.message}`) }
  }
  if (env.CAPX_VERTEX_PRICE_JSON) {
    try { records.push(JSON.parse(env.CAPX_VERTEX_PRICE_JSON)) } catch { errors.push('CAPX_VERTEX_PRICE_JSON is not JSON.') }
  }
  return { records, errors }
}

export function loadAiConfig(env = process.env, { now = new Date(), read = readFileSync } = {}) {
  const requested = env.CAPX_AI_MODE ?? (env.CAPX_VERTEX_LIVE === '1' ? 'live' : 'off')
  const mode = AI_MODES.includes(requested) ? requested : 'off'
  const production = env.NODE_ENV === 'production'
  const project = env.CAPX_GCP_PROJECT || env.CAPX_VERTEX_PROJECT || env.GOOGLE_CLOUD_PROJECT || env.GCP_PROJECT || null
  const location = env.CAPX_GCP_LOCATION || env.CAPX_VERTEX_LOCATION || 'global'
  const day = now.toISOString().slice(0, 10)
  const { records, errors } = loadPrices(env, read)
  const release = env.CAPX_RELEASE_LIVE === '1'
  if (release && !env.CAPX_PRICE_CONFIG) records.push(...RELEASE_PRICE_RECORDS)
  const projectOk = typeof project === 'string' && /^[a-z][a-z0-9-]{4,29}$/.test(project)
  const locationOk = location === 'global' || /^[a-z]+-[a-z]+\d$/.test(location)
  const stages = {}
  for (const [stage, prompt] of Object.entries(PROMPTS)) {
    const model = env[prompt.modelEnv] || (release && mode === 'live' ? RELEASE_MODELS[stage] : null)
    let price = null
    let reason = null
    if (mode === 'off') reason = 'AI stages are off (CAPX_AI_MODE=off).'
    else if (mode === 'fixture') reason = production ? 'Fixture mode is refused in production.' : null
    else if (!projectOk) reason = 'Set CAPX_GCP_PROJECT to a valid Google Cloud project ID.'
    else if (!locationOk) reason = 'CAPX_GCP_LOCATION is invalid.'
    else if (!model) reason = `Set ${prompt.modelEnv} to a model ID available to this project.`
    else if (!MODEL_ID.test(model)) reason = `${prompt.modelEnv} is not a valid model ID.`
    else if (excludedVertexModel(model)) reason = 'That Vertex model is excluded from this release.'
    else {
      const candidates = records.filter((record) => record?.model === model && record?.location === location)
      const checked = candidates.map((record) => checkPriceRecord(record, { model, location, day }))
      price = checked.find((item) => item.price)?.price ?? null
      if (!price) reason = checked[0]?.reason ?? 'Add a current verified price record for this model and location.'
    }
    if (price && prompt.maxOutputTokens > price.maxOutputTokens) {
      reason = `The verified output ceiling is below this stage's ${prompt.maxOutputTokens} tokens.`
      price = null
    }
    const ready = mode === 'live' ? Boolean(price) && !reason : mode === 'fixture' && !reason
    stages[stage] = { stage, promptId: prompt.id, promptVersion: prompt.version, modelEnv: prompt.modelEnv, tier: prompt.tier, model,
      mode: ready ? mode : 'unavailable', reason, reservationMicrodollars: price ? reservationFor(price, prompt.maxOutputTokens) : null, price }
  }
  const voiceRequested = env.CAPX_ELEVENLABS_LIVE === '1'
  const voiceConfigured = Boolean(env.ELEVENLABS_API_KEY && env.CAPX_ELEVENLABS_VOICE_ID)
  const elevenLabs = {
    mode: voiceRequested && voiceConfigured ? 'subscription-check-required' : 'disabled', networkAllowed: voiceRequested && voiceConfigured,
    configured: voiceConfigured, voiceId: env.CAPX_ELEVENLABS_VOICE_ID || null,
    ttsModel: env.CAPX_ELEVENLABS_TTS_MODEL || null, sttModel: env.CAPX_ELEVENLABS_STT_MODEL || null,
    reason: !voiceRequested ? 'ElevenLabs is disabled.' : voiceConfigured ? 'Approved narration requires an included-credit and no-overage check.'
      : 'Set the primary voice and a workspace key with subscription and synthesis access.',
  }
  return { mode, project: projectOk ? project : null, location, stages, priceErrors: errors, elevenLabs }
}

/** A redacted view safe for the admin dashboard: no prices beyond the reservation, no credentials. */
export function publicAiConfig(config) {
  return {
    mode: config.mode, project: config.project ? config.project.replace(/^(.{3}).*(.{2})$/, '$1…$2') : null, location: config.location,
    priceErrors: config.priceErrors,
    stages: Object.values(config.stages).map(({ price, ...stage }) => ({ ...stage, priceVerifiedOn: price?.verifiedOn ?? null, priceSource: price?.source ?? null })),
    elevenLabs: { mode: config.elevenLabs.mode, configured: config.elevenLabs.configured, reason: config.elevenLabs.reason },
  }
}
