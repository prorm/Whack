// Browser-only rehearsal. The microphone and transcript are synthetic; transcription POSTs never reach a provider.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { loadEnvironment } from '../platform/config.mjs'

loadEnvironment()
const origin = process.env.CAPX_BROWSER_URL ?? 'http://127.0.0.1:4174'
if (!['127.0.0.1', 'localhost'].includes(new URL(origin).hostname)) throw new Error('Use a loopback fixture listener.')
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright')
const args = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
const browser = await chromium.launch(process.env.CAPX_BROWSER_CHANNEL === 'chromium' ? { args } : { args, channel: process.env.CAPX_BROWSER_CHANNEL ?? 'chrome' })
const transcript = 'Use the event identifier to identify repeated delivery.'
const transcriptionId = 'synthetic-ui-transcription'
const trialId = 'synthetic-ui-trial'
const data = (route, value) => route.fulfill({ json: { ok: true, data: value } })
try {
  const context = await browser.newContext({ viewport: { width: 1024, height: 800 }, serviceWorkers: 'block', permissions: ['microphone'] })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  let available = false
  const uploaded = []
  const saved = []
  await page.route('**/api/capx/v1/voice/status', route => data(route, { available }))
  await page.route('**/api/capx/v1/assessments/blueprints/test.pay-101', route => data(route, {
    id: 'test.pay-101', title: 'Synthetic viva UI test', version: 1, estimatedMinutes: 5, passRule: 'Synthetic test', items: [],
  }))
  await page.route('**/api/capx/v1/trials/active/test.pay-101', route => data(route, {
    id: trialId, version: 1, issuedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 300_000).toISOString(), items: [],
  }))
  async function simulatedTranscribe(route) {
    const body = route.request().postDataJSON()
    const audio = Buffer.from(body.media.data, 'base64')
    assert.equal(body.consent, true)
    assert.equal(body.language, 'en')
    assert.equal(body.media.mimeType, 'audio/wav')
    assert.equal(audio.toString('ascii', 0, 4), 'RIFF')
    assert.ok(audio.length > 1000 && audio.length <= 44 + 16 * 32_000)
    uploaded.push(new URL(route.request().url()).pathname)
    return data(route, { text: transcript, transcriptionId, language: 'en', model: 'fixture:synthetic' })
  }
  await page.route('**/api/capx/v1/employer/work-profile/transcribe', simulatedTranscribe)
  await page.route(`**/api/capx/v1/trials/${trialId}/viva/transcribe`, simulatedTranscribe)
  await page.route(`**/api/capx/v1/trials/${trialId}/viva`, route => {
    saved.push(route.request().postDataJSON())
    return data(route, { source: saved.at(-1).transcriptionId ? 'voice' : 'typed' })
  })
  const button = name => page.getByRole('button', { name, exact: true })
  async function record(useLabel) {
    await page.getByText('Record a short English voice note', { exact: true }).click()
    const start = button('Start recording')
    await start.waitFor()
    assert.equal(await start.isEnabled(), false, 'a separate consent action unlocks the microphone')
    await page.getByRole('checkbox', { name: 'I consent to ElevenLabs transcribing this recording.' }).check()
    await start.click()
    await button('Stop recording').waitFor()
    await page.waitForTimeout(900)
    await button('Stop recording').click()
    const before = uploaded.length
    await button('Transcribe recording').waitFor()
    assert.equal(uploaded.length, before, 'stopping capture does not upload')
    await button('Transcribe recording').click()
    await page.getByText(transcript, { exact: true }).waitFor()
    await button(useLabel).click()
    assert.equal(uploaded.length, before + 1)
  }
  await page.goto(origin + '/#/learner')
  await page.getByLabel('Email', { exact: true }).fill('demo-ananya@capable.test')
  await page.getByLabel('Password', { exact: true }).fill(process.env.CAPX_DEMO_PASSWORD)
  await button('Sign in').click()
  await page.getByRole('heading', { name: 'Your next action' }).waitFor()
  await page.goto(origin + '/#/test/test.pay-101')
  const explanation = page.getByLabel('Viva explanation', { exact: true })
  await explanation.waitFor()
  assert.equal(await page.getByText('Record a short English voice note', { exact: true }).count(), 0, 'typed viva works when speech is disabled')
  available = true
  await page.reload()
  await record('Use this explanation')
  assert.equal(await explanation.inputValue(), transcript)
  await button('Save viva').click()
  await page.getByText('Explanation saved for review.', { exact: true }).waitFor()
  await explanation.fill('I edited the transcript to add context.')
  await button('Save viva').click()
  await page.getByText('Explanation saved for review.', { exact: true }).waitFor()
  assert.deepEqual(saved, [{ text: transcript, transcriptionId }, { text: 'I edited the transcript to add context.' }])

  await page.getByLabel('Demo role').selectOption('employer')
  await button('Switch identity').click()
  await page.getByRole('heading', { name: 'Employer Command Center', exact: true }).waitFor()
  await button('New work profile').click()
  const description = page.getByLabel('Job description', { exact: false })
  await description.fill('Investigate payment failures.')
  await record('Add to the job description')
  assert.equal(await description.inputValue(), 'Investigate payment failures.\n\n' + transcript)
  assert.deepEqual(uploaded, [
    `/api/capx/v1/trials/${trialId}/viva/transcribe`, '/api/capx/v1/employer/work-profile/transcribe',
  ])
  assert.deepEqual(errors, [])
  console.log('Consent, browser PCM, transcript preview, typed fallback, and exact viva binding verified with synthetic audio.')
} finally {
  await browser.close()
}
