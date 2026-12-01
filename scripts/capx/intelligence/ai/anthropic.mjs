// Optional Anthropic adapter for the staged AI client. It is only constructed when a stage is explicitly routed to
// Anthropic (CAPX_PROVIDER_<ROLE>=anthropic) and ANTHROPIC_API_KEY plus an Anthropic budget are configured. The app
// boots and every other stage works without it. Structured output uses the Messages API's output_config.format JSON
// schema; the returned text still passes the same local schema and semantic validators as Vertex output.
import { createRequire } from 'node:module'
import { ProviderError } from '../providers.mjs'

const MAX_RESPONSE_CHARS = 256_000
const RETRYABLE = new Set([408, 409, 429, 500, 502, 503, 504, 529])

/** Our bounded OpenAPI-style subset → JSON Schema accepted by structured outputs. Bounds stay enforced locally. */
export function toJsonSchema(schema) {
  const typed = (body) => (schema.nullable ? { anyOf: [body, { type: 'null' }] } : body)
  switch (schema.type) {
    case 'OBJECT':
      return typed({ type: 'object', properties: Object.fromEntries(Object.entries(schema.properties).map(([key, child]) => [key, toJsonSchema(child)])),
        required: schema.required ?? Object.keys(schema.properties), additionalProperties: false })
    case 'ARRAY': return typed({ type: 'array', items: toJsonSchema(schema.items) })
    case 'STRING': return typed(schema.enum ? { type: 'string', enum: schema.enum } : { type: 'string' })
    case 'INTEGER': return typed({ type: 'integer' })
    case 'NUMBER': return typed({ type: 'number' })
    case 'BOOLEAN': return typed({ type: 'boolean' })
    default: throw new TypeError('Unknown schema type.')
  }
}

function loadSdk() {
  const require = createRequire(new URL('../../../../app/package.json', import.meta.url))
  return require('@anthropic-ai/sdk')
}

/** Maps SDK errors onto the platform's retry classification without echoing provider text that could carry secrets. */
export function classifyAnthropicError(error, Sdk) {
  if (error instanceof ProviderError) return error
  if (Sdk && error instanceof Sdk.APIUserAbortError) return new ProviderError('ANTHROPIC_ABORTED', 'The Anthropic request was cancelled.', 503, false)
  if (Sdk && error instanceof Sdk.APIConnectionError) return new ProviderError('ANTHROPIC_TRANSPORT', 'Anthropic did not complete the request.', 503, true)
  const status = Number.isSafeInteger(error?.status) ? error.status : null
  if (status) {
    const type = typeof error?.error?.error?.type === 'string' ? error.error.error.type.slice(0, 40) : null
    return new ProviderError('ANTHROPIC_UNAVAILABLE', `Anthropic returned HTTP ${status}${type && /^[a-z_]+$/.test(type) ? ` (${type})` : ''}.`, 503, RETRYABLE.has(status))
  }
  return new ProviderError('ANTHROPIC_TRANSPORT', 'Anthropic did not complete the request.', 503, true)
}

/**
 * createAnthropicTransport returns ({ model, system, messages, schema, maxTokens, effort, timeoutMs, signal }) → { text, usage, modelVersion }.
 * The SDK's own retries are off: every attempt is a separate ledger reservation made by the client.
 */
export function createAnthropicTransport({ apiKey = process.env.ANTHROPIC_API_KEY, sdk } = {}) {
  let client = null
  let Sdk = sdk ?? null
  return async ({ model, system, messages, schema, maxTokens, effort, timeoutMs = 120_000, signal }) => {
    if (!apiKey) throw new ProviderError('ANTHROPIC_IDENTITY', 'ANTHROPIC_API_KEY is not configured.')
    if (!Sdk) Sdk = loadSdk()
    const Anthropic = Sdk.default ?? Sdk.Anthropic ?? Sdk
    client ??= new Anthropic({ apiKey, maxRetries: 0 })
    let message
    try {
      message = await client.messages.create({
        model, max_tokens: maxTokens, system, messages,
        output_config: { format: { type: 'json_schema', schema: toJsonSchema(schema) }, ...(effort ? { effort } : {}) },
      }, { timeout: Math.max(1_000, Math.min(timeoutMs, 140_000)), signal })
    } catch (error) {
      throw classifyAnthropicError(error, Sdk)
    }
    const usage = message?.usage
    const meta = { usage: usage ? { inputTokens: (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0),
      outputTokens: usage.output_tokens ?? 0 } : null, modelVersion: typeof message?.model === 'string' ? message.model.slice(0, 120) : null }
    if (message?.stop_reason === 'refusal') throw Object.assign(new ProviderError('MODEL_REFUSED', 'Anthropic declined this request.'), meta)
    if (message?.stop_reason !== 'end_turn') {
      const reason = /^[a-z_]{1,40}$/.test(message?.stop_reason ?? '') ? message.stop_reason : 'no reason'
      throw Object.assign(new ProviderError('MODEL_OUTPUT_INVALID', `Anthropic stopped with ${reason}.`), meta)
    }
    const text = (message.content ?? []).filter((block) => block.type === 'text').map((block) => block.text).join('')
    if (!text || text.length > MAX_RESPONSE_CHARS) throw Object.assign(new ProviderError('MODEL_OUTPUT_INVALID', 'Anthropic returned no usable structured text.'), meta)
    return { text, ...meta }
  }
}

/** Free metadata call: which of the requested model IDs this key can use. No tokens are billed. */
export async function listAnthropicModels({ apiKey = process.env.ANTHROPIC_API_KEY, sdk } = {}) {
  const Sdk = sdk ?? loadSdk()
  const Anthropic = Sdk.default ?? Sdk.Anthropic ?? Sdk
  const client = new Anthropic({ apiKey, maxRetries: 0 })
  const ids = []
  for await (const model of client.models.list({ limit: 100 })) ids.push({ id: model.id, maxInputTokens: model.max_input_tokens ?? null, maxTokens: model.max_tokens ?? null })
  return ids
}
