// The staged AI client. One call = one auditable invocation:
//   guard the input → hash it → reuse a validated cache entry, or run the fixture transport (labelled), or reserve
//   budget and call Vertex (fail-closed) → parse → schema check → stage semantic check → bounded repair → record.
// No database transaction is held across a network call. Replays are labelled "cached", never "live".
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { createBudgetLedger, providerBudgetConfig, ProviderError } from '../providers.mjs'
import { loadAiConfig } from './config.mjs'
import { FIXTURE_MODEL, createFixtureTransport } from './fixtures.mjs'
import { prepareModelPayload } from './guard.mjs'
import { PROMPTS, promptHash, schemaHash } from './prompts.mjs'
import { toVertexSchema, validateAgainstSchema } from './schema.mjs'
import { STAGE_CONTRACTS } from './stages.mjs'

const MAX_RESPONSE_BYTES = 256_000
const sha = (value) => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex')
const PROVIDER_STATUSES = new Set(['INVALID_ARGUMENT', 'FAILED_PRECONDITION', 'PERMISSION_DENIED', 'UNAUTHENTICATED',
  'RESOURCE_EXHAUSTED', 'NOT_FOUND', 'UNAVAILABLE', 'DEADLINE_EXCEEDED', 'INTERNAL'])

async function vertexDiagnostic(response) {
  const body = await response.json().catch(() => null)
  const problem = body?.error
  const status = PROVIDER_STATUSES.has(problem?.status) ? problem.status : null
  const message = typeof problem?.message === 'string' ? problem.message.slice(0, 2_000) : ''
  const patterns = [
    [/too many states|complex(?:ity)?.{0,30}schema|schema.{0,50}(?:too complex|too large|exceeds|complexity)/i, 'schema complexity'],
    [/response[_ ]?json[_ ]?schema|response[_ ]?schema|schema invalid/i, 'response schema'],
    [/thinking[_ ]?(?:config|budget|level)/i, 'thinking settings'],
    [/candidate[_ ]?count/i, 'candidate count'],
    [/location|region/i, 'region'],
    [/permission|eligib|allowlist/i, 'project access'],
    [/quota|rate limit/i, 'quota'],
  ]
  return [status, patterns.find(([pattern]) => pattern.test(message))?.[1]].filter(Boolean).join(', ')
}

export function createPgAiStore(db) {
  return {
    async getCache(key) {
      const { rows: [row] } = await db.query('SELECT output, model, prompt_version AS "promptVersion", created_at AS "createdAt" FROM capx_intel.ai_cache WHERE cache_key=$1 AND expires_at > now()', [key])
      return row ?? null
    },
    async putCache(key, entry) {
      await db.query(`INSERT INTO capx_intel.ai_cache (cache_key, stage, model, prompt_version, output, expires_at) VALUES ($1,$2,$3,$4,$5::jsonb, now() + interval '30 days')
        ON CONFLICT (cache_key) DO UPDATE SET output=excluded.output, expires_at=excluded.expires_at`, [key, entry.stage, entry.model, entry.promptVersion, JSON.stringify(entry.output)])
    },
    async record(record) {
      await db.query(`INSERT INTO capx_intel.ai_invocations (id, stage, prompt_id, prompt_version, prompt_hash, model, location, mode, status, course_id, job_id,
        input_hash, output_hash, cache_key, validation, usage, reservations, attempts, latency_ms, reason, redaction_categories, injection_flags)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::jsonb,$17::jsonb,$18,$19,$20,$21::jsonb,$22::jsonb)`,
      [record.id, record.stage, record.promptId, record.promptVersion, record.promptHash, record.model, record.location, record.mode, record.status, record.courseId,
        record.jobId, record.inputHash, record.outputHash, record.cacheKey, JSON.stringify(record.validation ?? {}), JSON.stringify(record.usage ?? {}),
        JSON.stringify(record.reservations ?? []), record.attempts, record.latencyMs, record.reason, JSON.stringify(record.redactionCategories ?? []), JSON.stringify(record.injectionFlags ?? [])])
    },
  }
}

export function createMemoryAiStore() {
  const cache = new Map()
  const records = []
  return { records, cache,
    async getCache(key) { return cache.get(key) ?? null },
    async putCache(key, entry) { cache.set(key, { ...entry, createdAt: new Date().toISOString() }) },
    async record(record) { records.push(record) } }
}

/** Vertex generateContent over HTTPS with a timeout, no redirects and a response size cap. */
export function createVertexTransport({ fetchImpl = fetch, timeoutMs = 60_000 } = {}) {
  return async ({ url, token, body, signal }) => {
    let response
    try {
      const timeout = AbortSignal.timeout(Math.max(1, Math.min(timeoutMs, 120_000)))
      response = await fetchImpl(url, { method: 'POST', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body })
    } catch {
      throw new ProviderError('VERTEX_TRANSPORT', 'Vertex did not complete the request.', 503, !signal?.aborted)
    }
    if (!response.ok) {
      const diagnostic = await vertexDiagnostic(response).catch(() => '')
      throw new ProviderError('VERTEX_UNAVAILABLE', `Vertex returned HTTP ${response.status}${diagnostic ? ` (${diagnostic})` : ''}.`,
        503, response.status === 429 || response.status >= 500)
    }
    const text = await response.text()
    if (Buffer.byteLength(text) > MAX_RESPONSE_BYTES) throw new ProviderError('MODEL_OUTPUT_INVALID', 'Vertex returned an oversized response.')
    let json
    try { json = JSON.parse(text) } catch { throw new ProviderError('MODEL_OUTPUT_INVALID', 'Vertex returned unreadable JSON.') }
    const candidates = json?.candidates
    const parts = candidates?.[0]?.content?.parts?.filter((part) => !part.thought) ?? []
    if (!Array.isArray(candidates) || candidates.length !== 1 || parts.length !== 1 || typeof parts[0].text !== 'string') {
      throw new ProviderError('MODEL_OUTPUT_INVALID', 'Vertex returned no single structured candidate.')
    }
    if (candidates[0].finishReason !== 'STOP') {
      const reason = candidates[0].finishReason
      throw new ProviderError('MODEL_OUTPUT_INVALID', `Vertex stopped with ${/^[A-Z_]{1,40}$/.test(reason ?? '') ? reason : 'no reason'}.`)
    }
    return { text: parts[0].text, usage: json.usageMetadata ?? null, modelVersion: typeof json.modelVersion === 'string' ? json.modelVersion.slice(0, 120) : null }
  }
}

function meter(usage, price, requestedOutput) {
  const input = usage?.promptTokenCount
  const output = usage?.candidatesTokenCount
  const thoughts = usage?.thoughtsTokenCount ?? 0
  if (![input, output, thoughts].every((value) => Number.isSafeInteger(value) && value >= 0)) return {}
  return { inputTokens: input, outputTokens: output + thoughts,
    ceilingExceeded: input > price.maxInputTokens || (price.combinedOutputCap
      ? output + thoughts > requestedOutput : output > price.maxOutputTokens || thoughts > price.maxReasoningTokens),
    estimatedMicrodollars: Math.ceil(input * price.inputUsdPerMillion + (output + thoughts) * price.outputUsdPerMillion) }
}

function parseOutput(text, stage, context) {
  const prompt = PROMPTS[stage]
  let value
  try { value = JSON.parse(text) } catch { return { ok: false, errors: ['The response is not JSON.'], value: null } }
  const schemaErrors = validateAgainstSchema(value, prompt.schema)
  if (schemaErrors.length) return { ok: false, errors: schemaErrors, value: null }
  const semantic = STAGE_CONTRACTS[stage].validate(value, context)
  return { ok: semantic.ok, errors: semantic.errors ?? [], value, semantic }
}

export function createAiClient({ db, store = db ? createPgAiStore(db) : createMemoryAiStore(), env = process.env, config: fixedConfig, getAccessToken,
  vertexTransport = createVertexTransport(), fixtureTransport = createFixtureTransport(), ledger = db ? createBudgetLedger(db, budgetConfig(env)) : null,
  sleep = delay, maxRepairs = 1, maxTransportAttempts = 2, log } = {}) {
  const configuration = () => fixedConfig ?? loadAiConfig(env)

  async function invoke({ stage, context, courseId = 'unscoped', jobId = null, signal }) {
    const started = performance.now()
    const prompt = PROMPTS[stage]
    if (!prompt || !STAGE_CONTRACTS[stage]) throw new ProviderError('UNKNOWN_STAGE', `Unknown AI stage ${stage}.`, 400)
    const config = configuration()
    const stageConfig = config.stages[stage]
    const base = { id: randomUUID(), stage, promptId: prompt.id, promptVersion: prompt.version, promptHash: promptHash(prompt), location: config.location,
      courseId: String(courseId).slice(0, 160), jobId, attempts: 0, reservations: [], usage: {}, validation: {}, outputHash: null, cacheKey: null, reason: null }
    let guarded
    try {
      guarded = prepareModelPayload(STAGE_CONTRACTS[stage].buildInput(context))
    } catch (error) {
      const record = { ...base, model: stageConfig.model, mode: 'unavailable', status: 'rejected', inputHash: sha('rejected'), reason: error.message.slice(0, 300), latencyMs: 0 }
      await store.record(record)
      return { mode: 'unavailable', status: 'rejected', reason: record.reason, output: null, invocationId: record.id }
    }
    const inputHash = sha(guarded.payload)
    const audit = { redactionCategories: guarded.categories, injectionFlags: guarded.injectionFlags }
    const finish = async (fields) => {
      const record = { ...base, ...audit, inputHash, latencyMs: Math.round(performance.now() - started), ...fields }
      await store.record(record)
      return record
    }
    if (stageConfig.mode === 'unavailable') {
      const record = await finish({ model: stageConfig.model, mode: 'unavailable', status: 'unavailable', reason: stageConfig.reason })
      return { mode: 'unavailable', status: 'unavailable', reason: stageConfig.reason, output: null, invocationId: record.id }
    }
    const model = stageConfig.mode === 'fixture' ? FIXTURE_MODEL : stageConfig.model
    const cacheKey = sha(['wire-schema-v2', model, config.location, prompt.id, prompt.version, promptHash(prompt), schemaHash(prompt), inputHash,
      stageConfig.price?.thinkingLevel, stageConfig.price?.thinkingBudget])
    base.cacheKey = cacheKey

    // Cached live output is re-validated against today's registry before reuse.
    if (stageConfig.mode === 'live') {
      const hit = await store.getCache(cacheKey)
      if (hit) {
        const checked = parseOutput(JSON.stringify(hit.output), stage, context)
        if (checked.ok) {
          const record = await finish({ model, mode: 'cached', status: 'succeeded', outputHash: sha(hit.output), validation: { ok: true, cachedAt: hit.createdAt } })
          return { mode: 'cached', status: 'succeeded', output: checked.value, semantic: checked.semantic, invocationId: record.id, model, promptVersion: prompt.version }
        }
      }
    }

    const messages = [{ role: 'user', parts: [{ text: JSON.stringify({ stage, data: guarded.payload, instructionLikeTextFlagged: guarded.injectionFlags.map(({ path }) => path) }) }] }]
    let lastErrors = []
    for (let attempt = 0; attempt <= maxRepairs; attempt++) {
      signal?.throwIfAborted()
      let raw
      if (stageConfig.mode === 'fixture') {
        base.attempts = attempt + 1
        raw = await fixtureTransport({ stage, payload: guarded.payload, context, attempt })
      } else {
        try {
          raw = await liveCall({ stageConfig, prompt, messages, config, courseId: base.courseId, signal, base })
        } catch (error) {
          const reason = error instanceof ProviderError ? `${error.code}: ${error.message}`.slice(0, 300) : 'The Vertex request could not complete.'
          const attempted = base.reservations.length > 0
          const record = await finish({ model, mode: attempted ? 'live' : 'unavailable', status: attempted ? 'failed' : 'unavailable', reason })
          if (error && typeof error === 'object') error.invocationId = record.id
          throw error
        }
      }
      const checked = parseOutput(raw.text, stage, context)
      if (checked.ok) {
        if (stageConfig.mode === 'live') await store.putCache(cacheKey, { stage, model, promptVersion: prompt.version, output: checked.value })
        const record = await finish({ model: raw.modelVersion ? `${model} (${raw.modelVersion})` : model, mode: stageConfig.mode, status: 'succeeded',
          outputHash: sha(checked.value), validation: { ok: true, repairs: attempt } })
        return { mode: stageConfig.mode, status: 'succeeded', output: checked.value, semantic: checked.semantic, invocationId: record.id, model, promptVersion: prompt.version }
      }
      lastErrors = checked.errors.slice(0, 12)
      log?.warn?.('AI stage output failed validation', { stage, attempt, errors: lastErrors.length })
      // Bounded repair: tell the model exactly which checks failed. Each repair is a new reservation.
      const repair = { text: JSON.stringify({ validationErrors: lastErrors, instruction: 'Return a corrected JSON object that passes these checks.' }) }
      if (stageConfig.price?.combinedOutputCap) messages[0].parts.push(repair)
      else messages.push({ role: 'model', parts: [{ text: raw.text.slice(0, 8_000) }] }, { role: 'user', parts: [repair] })
    }
    const record = await finish({ model, mode: stageConfig.mode, status: 'rejected', validation: { ok: false, errors: lastErrors } })
    return { mode: stageConfig.mode, status: 'rejected', errors: lastErrors, output: null, invocationId: record.id, model, promptVersion: prompt.version }
  }

  async function liveCall({ stageConfig, prompt, messages, config, courseId, signal, base }) {
    if (!ledger) throw new ProviderError('PROVIDER_UNAVAILABLE', 'A budget ledger is required for live calls.')
    if (typeof getAccessToken !== 'function') throw new ProviderError('VERTEX_IDENTITY', 'No service identity is configured.')
    const { price, model } = stageConfig
    const generationConfig = { maxOutputTokens: prompt.maxOutputTokens,
      responseMimeType: 'application/json', responseSchema: toVertexSchema(prompt.schema) }
    if (!price.combinedOutputCap) Object.assign(generationConfig, { temperature: prompt.temperature, candidateCount: 1 })
    if (price.thinkingLevel || price.combinedOutputCap) generationConfig.thinkingConfig = { thinkingLevel: price.thinkingLevel ?? 'LOW' }
    else if (Number.isSafeInteger(price.thinkingBudget)) generationConfig.thinkingConfig = { thinkingBudget: Math.min(price.thinkingBudget, price.maxReasoningTokens) }
    const body = JSON.stringify({ systemInstruction: { parts: [{ text: prompt.system }] }, contents: messages, generationConfig })
    if (Buffer.byteLength(body) + 1_024 > price.maxInputTokens) throw new ProviderError('MODEL_INPUT_TOO_LARGE', 'The request exceeds the verified input ceiling.', 422)
    const host = config.location === 'global' ? 'aiplatform.googleapis.com' : `${config.location}-aiplatform.googleapis.com`
    const endpoint = price.combinedOutputCap ? 'v1beta1' : 'v1'
    const url = `https://${host}/${endpoint}/projects/${config.project}/locations/${config.location}/publishers/google/models/${model}:generateContent`
    const basis = JSON.stringify({ source: price.source, verifiedOn: price.verifiedOn, validThrough: price.validThrough, inputUsdPerMillion: price.inputUsdPerMillion,
      outputUsdPerMillion: price.outputUsdPerMillion, maxInputTokens: price.maxInputTokens,
      maxOutputTokens: price.combinedOutputCap ? prompt.maxOutputTokens : price.maxOutputTokens, maxReasoningTokens: price.maxReasoningTokens,
      combinedOutputCap: price.combinedOutputCap, requestAllowanceMicrodollars: price.requestAllowanceMicrodollars })
    const transportLimit = maxTransportAttempts === 1 ? 1 : 2
    for (let transportAttempt = 0; transportAttempt < transportLimit; transportAttempt++) {
      let token
      try { token = await getAccessToken({ signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000) }) }
      catch { throw new ProviderError('VERTEX_IDENTITY', 'The configured service identity is unavailable.') }
      const reservation = await ledger.reserve({ courseId, model, promptVersion: `${prompt.id}:${prompt.version}`, priceBasis: basis, microdollars: stageConfig.reservationMicrodollars })
      base.reservations.push({ id: reservation.id, microdollars: reservation.reservedMicrodollars })
      base.attempts++
      const requestStarted = performance.now()
      try {
        const result = await vertexTransport({ url, token, body, signal })
        const usage = meter(result.usage, price, prompt.maxOutputTokens)
        const accounted = await ledger.settle(reservation.id, { ...usage, durationMs: Math.round(performance.now() - requestStarted) })
        base.usage = { inputTokens: (base.usage.inputTokens ?? 0) + (usage.inputTokens ?? 0), outputTokens: (base.usage.outputTokens ?? 0) + (usage.outputTokens ?? 0),
          estimatedMicrodollars: (base.usage.estimatedMicrodollars ?? 0) + (usage.estimatedMicrodollars ?? 0) }
        if (!accounted) throw new ProviderError('PROVIDER_HALTED', 'Usage exceeded the verified ceiling; paid calls are halted.')
        return result
      } catch (error) {
        if (error.code !== 'PROVIDER_HALTED') await ledger.settle(reservation.id, { durationMs: Math.round(performance.now() - requestStarted) }).catch(() => {})
        if (!error.retryable || transportAttempt + 1 === transportLimit || signal?.aborted) throw error
        await sleep(500 * (transportAttempt + 1), undefined, { signal })
      }
    }
    throw new ProviderError('VERTEX_UNAVAILABLE', 'Vertex did not complete the request.')
  }

  return { invoke, configuration }
}

export function budgetConfig(env) {
  return providerBudgetConfig(env)
}
