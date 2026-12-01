import assert from 'node:assert/strict';
import test from 'node:test';
import { createTimedNarration } from '../../../scripts/capx/intelligence/voice.mjs';
import { providerBudgetConfig, createBudgetLedger } from '../../../scripts/capx/intelligence/providers.mjs';
import { migratePreview } from '../../../scripts/capx/intelligence/preview/database.mjs';
import { legacyProviderBlocked } from '../../../scripts/capx/legacy_provider_policy.mjs';
import { cloudConfig, createGemini } from '../../../scripts/capable_gemini.mjs';
import { disposableDatabase } from './database-fixture.mjs';

const url = process.env.CAPX_INTEL_TEST_DATABASE_URL;
const voiceId = 'fixture-voice-123';
const env = { CAPX_ELEVENLABS_LIVE: '1', CAPX_ELEVENLABS_VOICE_ID: voiceId, ELEVENLABS_API_KEY: 'fixture-key', CAPX_ELEVENLABS_MAX_CHARS: '20000' };

test('release rejects legacy provider routes and prefers explicit ADC over ambient API keys', () => {
  assert.equal(legacyProviderBlocked({ CAPX_AI_MODE: 'live' }), true);
  assert.equal(legacyProviderBlocked({ CAPX_ELEVENLABS_LIVE: '1' }), true);
  assert.equal(legacyProviderBlocked({}), false);
  const preference = cloudConfig({ CAPX_VERTEX_ADC_PATH: '/right.json', GOOGLE_APPLICATION_CREDENTIALS: '/wrong.json',
    GOOGLE_CLOUD_PROJECT: 'fixture-project', GC_KEY: 'ineligible-key' });
  assert.equal(preference.auth, 'project');
  assert.equal(preference.credentials, '/right.json');
  const disabled = createGemini({ config: { ...preference, releaseBlocked: true }, budget: { summary: () => ({}) } });
  assert.equal(disabled.status().compiler, false);
});

test('cumulative PostgreSQL baseline bounds all release Vertex commitments', { skip: !url }, async t => {
  const db = await disposableDatabase(t, url);
  await migratePreview(db);
  const ledger = createBudgetLedger(db, providerBudgetConfig({ CAPX_BUDGET_MICRODOLLARS: '20000000', CAPX_DAY_BUDGET_MICRODOLLARS: '18000000',
    CAPX_COURSE_BUDGET_MICRODOLLARS: '18000000' }));
  const first = await ledger.summary();
  assert.equal(first.hardCapMicrodollars, 20_000_000);
  assert.equal(first.safetyReserveMicrodollars, 2_000_000);
  assert.equal(first.historicalCommittedMicrodollars, 9_500_000);
  assert.equal(first.remainingMicrodollars, 8_500_000);
  const request = { courseId: 'fixture-release', model: 'gemini-4-hydrogen', promptVersion: 'test', priceBasis: 'test price', exclusive: false };
  await ledger.reserve({ ...request, microdollars: 8_500_000 });
  await assert.rejects(ledger.reserve({ ...request, microdollars: 1 }), { code: 'BUDGET_EXCEEDED' });
  assert.equal((await ledger.summary()).remainingMicrodollars, 0);
});

test('ElevenLabs bounds included credits and characters across clients, deduplicates and preserves uncertain costs', { skip: !url }, async t => {
  const db = await disposableDatabase(t, url);
  await migratePreview(db);
  let workspaceExtension = 0;
  let accountUsed = 1_000;
  let cost = '2';
  let status = 200;
  let attempts = 0;
  const fetchImpl = async (rawUrl, request) => {
    const target = new URL(rawUrl);
    assert.equal(target.origin, 'https://api.elevenlabs.io');
    assert.equal(request.redirect, 'error');
    if (target.pathname.endsWith('/subscription')) return Response.json({ character_count: accountUsed, character_limit: 20_000,
      max_credit_limit_extension: workspaceExtension, next_character_count_reset_unix: Math.ceil(Date.now() / 1000) + 86_400 });
    if (target.pathname.includes('/voices/')) return Response.json({ voice_id: voiceId, category: 'premade' });
    attempts++;
    if (status !== 200) return Response.json({}, { status });
    const { text } = JSON.parse(request.body);
    const chars = text.split('');
    return Response.json({ audio_base64: Buffer.from([0x49, 0x44, 0x33, 0x04]).toString('base64'), alignment: {
      characters: chars, character_start_times_seconds: chars.map((_, index) => index / 10), character_end_times_seconds: chars.map((_, index) => (index + 1) / 10),
    } }, { headers: { 'character-cost': cost } });
  };
  const client = createTimedNarration({ db, env, fetchImpl });
  const speak = (text, runner = client) => runner.narrate({ text, reviewed: true });
  assert.equal((await client.summary()).remainingCharacters, 19_596);
  await assert.rejects(client.narrate({ text: 'Private notes' }), { code: 'VOICE_INPUT' });
  await assert.rejects(speak('API_KEY=syntheticsecret99999999'), { code: 'VOICE_INPUT_PRIVATE' });
  workspaceExtension = 'unlimited';
  await assert.rejects(speak('Budget check'), { code: 'VOICE_OVERAGE_ENABLED' });
  workspaceExtension = 0;
  accountUsed = 19_995;
  await assert.rejects(speak('Budget check'), { code: 'VOICE_INCLUDED_CREDITS' });
  accountUsed = 1_000;
  assert.equal(attempts, 0);
  const first = await speak('Read logs');
  assert.deepEqual(first.words, [{ text: 'Read', start: 0, end: 0.4 }, { text: 'logs', start: 0.5, end: 0.9 }]);
  assert.equal(first.reportedCredits, 2);
  const restored = createTimedNarration({ db, env: { ...env, CAPX_ELEVENLABS_LIVE: '0' }, fetchImpl });
  assert.equal((await speak('Read logs', restored)).cached, true);
  assert.equal(attempts, 1);
  status = 503;
  await assert.rejects(speak('Other script'), { code: 'VOICE_HTTP' });
  await assert.rejects(speak('Other script'), { code: 'VOICE_ALREADY_RESERVED' });
  assert.equal(attempts, 2);
  assert.equal((await client.summary()).outstanding, 1);
  assert.equal((await client.summary()).reservedCharacters, 21);
  const limited = createTimedNarration({ db, env: { ...env, CAPX_ELEVENLABS_MAX_CHARS: '430' }, fetchImpl });
  await assert.rejects(speak('Longer script', limited), { code: 'VOICE_CHARACTER_CAP' });
  status = 200;
  cost = '1000';
  await assert.rejects(speak('Credit ceiling fixture'), { code: 'VOICE_CREDIT_CEILING' });
  assert.equal((await client.summary()).halted, true);
  await assert.rejects(speak('Later script'), { code: 'VOICE_HALTED' });
});
