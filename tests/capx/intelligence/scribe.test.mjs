import assert from 'node:assert/strict'
import test from 'node:test'
import { createScribe } from '../../../scripts/capx/intelligence/scribe.mjs'
import { migratePreview } from '../../../scripts/capx/intelligence/preview/database.mjs'
import { disposableDatabase } from './database-fixture.mjs'

const url = process.env.CAPX_INTEL_TEST_DATABASE_URL
const consent = { actorId: 'learner-fixture', subjectId: 'trial-fixture', purpose: 'viva', consent: true, language: 'en' }
const audio = Buffer.alloc(44 + 16_000)
audio.write('RIFF', 0)
audio.writeUInt32LE(audio.length - 8, 4)
audio.write('WAVEfmt ', 8)
audio.writeUInt32LE(16, 16)
audio.writeUInt16LE(1, 20)
audio.writeUInt16LE(1, 22)
audio.writeUInt32LE(16_000, 24)
audio.writeUInt32LE(32_000, 28)
audio.writeUInt16LE(2, 32)
audio.writeUInt16LE(16, 34)
audio.write('data', 36)
audio.writeUInt32LE(audio.length - 44, 40)
const media = { mimeType: 'audio/wav', data: audio.toString('base64') }

test('Scribe is independently off without an enabled included-credit cap', async () => {
  const db = { query() { assert.fail('The disabled adapter queried a ledger.') }, transaction() {} }
  const scribe = createScribe({ db, env: { ELEVENLABS_API_KEY: 'fixture', CAPX_ELEVENLABS_LIVE: '1' },
    fetchImpl() { assert.fail('The disabled adapter contacted the provider.') } })
  assert.equal(scribe.enabled(), false)
  await assert.rejects(scribe.transcribe({ ...consent, media }), { code: 'SCRIBE_DISABLED' })
})

test('Scribe reserves shared credits, redacts the transcript and binds it to exactly one trial', { skip: !url }, async (t) => {
  const db = await disposableDatabase(t, url)
  await migratePreview(db)
  const reset = Math.ceil(Date.now() / 1000) + 43_200
  let requests = 0
  let posts = 0
  let alreadyUsed = 4_000
  let extension = 0
  const scribe = createScribe({ db, env: { ELEVENLABS_API_KEY: 'fixture', CAPX_ELEVENLABS_STT_LIVE: '1', CAPX_ELEVENLABS_STT_CREDIT_CAP: '500' },
    async fetchImpl(url, options) {
      requests++
      if (url.endsWith('/subscription')) return Response.json({ character_count: alreadyUsed, character_limit: 5_000,
        max_credit_limit_extension: extension, next_character_count_reset_unix: reset })
      assert.equal(url, 'https://api.elevenlabs.io/v1/speech-to-text')
      assert.equal(options.body.get('model_id'), 'scribe_v2')
      assert.equal(options.body.get('file').type, 'audio/wav')
      assert.equal(options.redirect, 'error')
      posts++
      return Response.json({ text: 'Check retries. API_KEY=syntheticsecret77777777' }, { headers: { 'character-cost': '99' } })
    },
  })
  assert.equal(scribe.enabled(), true)
  await assert.rejects(scribe.transcribe({ ...consent, consent: false, media }), { code: 'SCRIBE_CONSENT_REQUIRED' })
  await assert.rejects(scribe.transcribe({ ...consent, media: { ...media, data: 'aGVsbG8=' } }), { code: 'VOICE_INPUT' })
  assert.equal(requests, 0)
  extension = 'unlimited'
  await assert.rejects(scribe.transcribe({ ...consent, media }), { code: 'VOICE_OVERAGE_ENABLED' })
  extension = 0
  alreadyUsed = 4_600
  await assert.rejects(scribe.transcribe({ ...consent, media }), { code: 'VOICE_INCLUDED_CREDITS' })
  alreadyUsed = 4_000
  await db.query(`INSERT INTO capx_intel.voice_synthesis (content_hash,model,language,characters,reserved_credits,subscription_reset_at,state)
    VALUES ('other-voice-attempt','test','en',600,600,$1,'reserved')`, [reset])
  await assert.rejects(scribe.transcribe({ ...consent, media }), { code: 'VOICE_INCLUDED_CREDITS' })
  assert.equal(posts, 0)
  alreadyUsed = 3_000
  const value = await scribe.transcribe({ ...consent, media })
  assert.match(value.text, /\[REDACTED:/)
  assert.equal(value.model, 'scribe_v2')
  assert.equal(posts, 1)
  const binding = { transcriptionId: value.transcriptionId, actorId: consent.actorId, trialId: consent.subjectId, text: value.text }
  assert.equal(await scribe.verifiesViva(db, binding), true)
  assert.equal(await scribe.verifiesViva(db, { ...binding, text: value.text + ' Another thought.' }), false)
  assert.equal(await scribe.verifiesViva(db, { ...binding, actorId: 'different-learner' }), false)
  assert.equal(await scribe.verifiesViva(db, { ...binding, trialId: 'different-trial' }), false)
  const { rows: [row] } = await db.query('SELECT * FROM capx_intel.voice_transcription')
  assert.equal(row.duration_ms, 500)
  assert.equal(row.reserved_credits, 450)
  assert.equal(row.reported_credits, 99)
  assert.ok(row.consent_at)
  assert.doesNotMatch(JSON.stringify(row), /syntheticsecret|Check retries/)
  await assert.rejects(scribe.transcribe({ ...consent, subjectId: 'different-trial', media }), { code: 'SCRIBE_CAP' })
  assert.equal(posts, 1)
})
