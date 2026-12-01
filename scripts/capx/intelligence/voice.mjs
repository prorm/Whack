import { createHash } from 'node:crypto';
import { prepareModelInput } from './ai/guard.mjs';
import { ProviderError } from './providers.mjs';

export const VOICE_HARD_CAP_CHARACTERS = 20_000;
const API = 'https://api.elevenlabs.io/v1';
const VOICE_ID = /^[a-zA-Z0-9_-]{8,64}$/;
const LANGUAGES = new Set(['en', 'hi', 'kn']);
const MODELS = new Set(['eleven_multilingual_v2', 'eleven_flash_v2_5', 'eleven_v3']);
const FORMAT = 'mp3_44100_128';
const MAX_JSON_BYTES = 5_000_000;

function integer(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function timeAlignment(raw) {
  const { characters, character_start_times_seconds: starts, character_end_times_seconds: ends } = raw ?? {};
  if (![characters, starts, ends].every(Array.isArray) || characters.length !== starts.length || starts.length !== ends.length ||
      !characters.length || characters.length > 30_000) return null;
  const words = [];
  let word = null;
  for (const [i, character] of characters.entries()) {
    if (typeof character !== 'string' || !character || !Number.isFinite(starts[i]) || !Number.isFinite(ends[i]) || starts[i] < 0 ||
        ends[i] < starts[i] || ends[i] > 600 || (i > 0 && starts[i] < starts[i - 1])) return null;
    if (/^\s+$/u.test(character)) { word = null; continue; }
    if (!word) { word = { text: '', start: starts[i], end: ends[i] }; words.push(word); }
    word.text += character;
    word.end = ends[i];
  }
  return words.length ? { words, alignment: { characters, character_start_times_seconds: starts, character_end_times_seconds: ends } } : null;
}

async function boundedJson(response, limit) {
  if (!response.body || Number(response.headers.get('content-length')) > limit) {
    throw new ProviderError('VOICE_RESPONSE', 'ElevenLabs returned an invalid response size.');
  }
  const parts = [];
  let length = 0;
  for await (const part of response.body) {
    length += part.byteLength;
    if (length > limit) throw new ProviderError('VOICE_RESPONSE', 'ElevenLabs returned an invalid response size.');
    parts.push(part);
  }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); }
  catch { throw new ProviderError('VOICE_RESPONSE', 'ElevenLabs returned unreadable metadata.'); }
}

export function createTimedNarration({ db, env = process.env, fetchImpl = fetch } = {}) {
  if (!db?.query || !db?.transaction) throw new TypeError('Timed narration requires the release PostgreSQL ledger.');
  const apiKey = env.ELEVENLABS_API_KEY;
  const configuredCap = env.CAPX_ELEVENLABS_MAX_CHARS ?? '6000';
  const cap = /^\d{1,8}$/.test(String(configuredCap)) ? Math.min(Number(configuredCap), VOICE_HARD_CAP_CHARACTERS) : 0;
  const active = () => env.CAPX_ELEVENLABS_LIVE === '1' && typeof apiKey === 'string' && Boolean(apiKey) && cap > 0;

  async function request(path, { signal, body, limit = 262_144 } = {}) {
    if (!active()) throw new ProviderError('VOICE_DISABLED', 'Included-credit narration is disabled.');
    const timeout = AbortSignal.timeout(body ? 80_000 : 12_000);
    let response;
    try {
      response = await fetchImpl(`${API}/${path}`, {
        method: body ? 'POST' : 'GET', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: { 'xi-api-key': apiKey, ...(body ? { 'content-type': 'application/json' } : {}) }, body,
      });
    } catch { throw new ProviderError('VOICE_TRANSPORT', 'ElevenLabs did not complete the request.'); }
    if (!response.ok) {
      await response.body?.cancel?.().catch(() => {});
      throw new ProviderError('VOICE_HTTP', `ElevenLabs returned HTTP ${response.status}.`);
    }
    return { data: await boundedJson(response, limit), headers: response.headers };
  }

  async function subscription({ signal } = {}) {
    const { data } = await request('user/subscription', { signal });
    const { character_count: used, character_limit: includedCredits, max_credit_limit_extension: extension,
      next_character_count_reset_unix: resetAt } = data ?? {};
    if (!integer(used) || !integer(includedCredits) || includedCredits <= 0 || !integer(resetAt) ||
        resetAt <= Math.floor(Date.now() / 1000)) {
      throw new ProviderError('VOICE_QUOTA_UNKNOWN', 'ElevenLabs did not expose a current included credit allowance.');
    }
    const noOverage = extension === 0;
    return { usedCredits: used, includedCredits, remainingCredits: Math.max(0, includedCredits - used), resetAt, noOverage };
  }

  async function requirePremade(voiceId, signal) {
    const { data } = await request(`voices/${voiceId}`, { signal });
    if (data?.voice_id !== voiceId || data.category !== 'premade' || (data.sharing?.rate != null && data.sharing.rate !== 0)) {
      throw new ProviderError('VOICE_PREMADE_REQUIRED', 'Choose a standard premade voice with no custom credit rate.', 422);
    }
  }

  async function read(hash, query = db) {
    return (await query.query(`SELECT state,model,characters,reserved_credits,reported_credits,audio,timing
      FROM capx_intel.voice_synthesis WHERE content_hash=$1`, [hash])).rows[0];
  }

  function convert(row, cached) {
    return { audio: row.audio, ...row.timing, model: row.model, characters: row.characters,
      reservedCredits: row.reserved_credits, reportedCredits: row.reported_credits, cached };
  }

  async function totals(query, currentPeriod = null) {
    const { rows: [usage] } = await query.query(`SELECT COALESCE(sum(characters),0) AS characters,
      COALESCE(sum(reserved_credits),0) AS credits, COALESCE(sum(reported_credits),0) AS reported,
      COALESCE(sum(reserved_credits) FILTER (WHERE subscription_reset_at=$1),0) +
        (SELECT COALESCE(sum(reserved_credits),0) FROM capx_intel.voice_transcription WHERE subscription_reset_at=$1) AS period_credits,
      count(*) FILTER (WHERE state <> 'complete') AS outstanding,
      COALESCE(bool_or(reported_credits > reserved_credits),false) OR EXISTS (
        SELECT 1 FROM capx_intel.voice_transcription WHERE reported_credits > reserved_credits
      ) AS halted FROM capx_intel.voice_synthesis`, [currentPeriod]);
    return usage;
  }

  async function summary() {
    const [{ rows: [baseline] }, data] = await Promise.all([
      db.query('SELECT voice_characters FROM capx_intel.release_provider_baseline WHERE singleton=true'), totals(db),
    ]);
    if (!baseline) throw new ProviderError('BUDGET_NOT_RECONCILED', 'The historical narration baseline is unavailable.');
    return { mode: active() ? 'subscription-check-required' : 'disabled', hardCapCharacters: VOICE_HARD_CAP_CHARACTERS,
      configuredCapCharacters: cap, historicalCharacters: baseline.voice_characters, reservedCharacters: Number(data.characters),
      remainingCharacters: Math.max(0, cap - baseline.voice_characters - Number(data.characters)),
      reservedCredits: Number(data.credits), reportedCredits: Number(data.reported), outstanding: Number(data.outstanding), halted: data.halted };
  }

  async function narrate({ text, reviewed, voiceId = env.CAPX_ELEVENLABS_VOICE_ID,
    model = env.CAPX_ELEVENLABS_TTS_MODEL || 'eleven_multilingual_v2', language = 'en', signal } = {}) {
    if (reviewed !== true || typeof text !== 'string' || !text.trim() || text.length > 5_000 ||
        typeof voiceId !== 'string' || !VOICE_ID.test(voiceId) || !MODELS.has(model) || !LANGUAGES.has(language)) {
      throw new ProviderError('VOICE_INPUT', 'Use a reviewed script of up to 5,000 characters, a supported language, and a configured standard voice.', 422);
    }
    const safety = prepareModelInput(text);
    if (safety.blocked || safety.text !== text) throw new ProviderError('VOICE_INPUT_PRIVATE', 'Remove sensitive information before synthesizing this script.', 422);
    const hash = createHash('sha256').update(JSON.stringify([FORMAT, voiceId, model, language, text])).digest('hex');
    const saved = await read(hash);
    if (saved?.state === 'complete') return convert(saved, true);
    if (saved) throw new ProviderError('VOICE_ALREADY_RESERVED', 'This recording has an existing unresolved reservation.', 409);
    const account = await subscription({ signal });
    if (!account.noOverage) throw new ProviderError('VOICE_OVERAGE_ENABLED', 'The workspace has not confirmed that usage-based overages are disabled.');
    await requirePremade(voiceId, signal);
    const characters = text.length;
    signal?.throwIfAborted();
    const reserved = await db.transaction(async (tx) => {
      const { rows: [baseline] } = await tx.query('SELECT voice_characters FROM capx_intel.release_provider_baseline WHERE singleton=true FOR UPDATE');
      if (!baseline) throw new ProviderError('BUDGET_NOT_RECONCILED', 'The historical narration baseline is unavailable.');
      const existing = await read(hash, tx);
      if (existing?.state === 'complete') return existing;
      if (existing) throw new ProviderError('VOICE_ALREADY_RESERVED', 'This recording has an existing unresolved reservation.', 409);
      const usage = await totals(tx, account.resetAt);
      if (usage.halted) throw new ProviderError('VOICE_HALTED', 'A prior request exceeded the verified credit ceiling.');
      if (baseline.voice_characters + Number(usage.characters) + characters > cap) {
        throw new ProviderError('VOICE_CHARACTER_CAP', 'The synthesis would exceed the cumulative character cap.', 429);
      }
      // Count this billing period's local reserves as well as the latest account counter to cover provider reporting delays.
      if (characters + Number(usage.period_credits) > account.remainingCredits) {
        throw new ProviderError('VOICE_INCLUDED_CREDITS', 'There are insufficient confirmed included credits for this synthesis.', 429);
      }
      await tx.query(`INSERT INTO capx_intel.voice_synthesis (content_hash,model,language,characters,reserved_credits,subscription_reset_at,state)
        VALUES ($1,$2,$3,$4,$4,$5,'reserved')`, [hash, model, language, characters, account.resetAt]);
      return null;
    });
    if (reserved) return convert(reserved, true);
    let reported = null;
    try {
      const result = await request(`text-to-speech/${voiceId}/with-timestamps?output_format=${FORMAT}`, { signal, limit: MAX_JSON_BYTES,
        body: JSON.stringify({ text, model_id: model, language_code: language }) });
      const header = result.headers.get('character-cost');
      reported = header && /^\d{1,8}$/.test(header) ? Number(header) : null;
      if (reported !== null && reported > characters) throw new ProviderError('VOICE_CREDIT_CEILING', 'ElevenLabs reported a credit cost above the verified standard rate.');
      const data = result.data;
      const timing = timeAlignment(data?.alignment ?? data?.normalized_alignment);
      const base64 = data?.audio_base64;
      if (!timing || typeof base64 !== 'string' || base64.length < 4 || base64.length % 4 !== 0 || !/^[a-z\d+/]+={0,2}$/i.test(base64)) {
        throw new ProviderError('VOICE_RESPONSE', 'ElevenLabs returned incomplete narration or timing.');
      }
      const audio = Buffer.from(base64, 'base64');
      const { rows: [completed] } = await db.query(`UPDATE capx_intel.voice_synthesis SET state='complete',audio=$2,timing=$3::jsonb,
        reported_credits=$4,updated_at=now() WHERE content_hash=$1 RETURNING model,characters,reserved_credits,reported_credits,audio,timing`,
      [hash, audio, JSON.stringify(timing), reported]);
      return convert(completed, false);
    } catch (error) {
      await db.query(`UPDATE capx_intel.voice_synthesis SET state='uncertain',reported_credits=$2,updated_at=now()
        WHERE content_hash=$1 AND state='reserved'`, [hash, reported]).catch(() => {});
      throw error;
    }
  }

  return { narrate, subscription, summary };
}
