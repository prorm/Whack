// Browser verification for the AI pipeline and Educational Motion surfaces on a disposable demo listener:
// employer A1 analysis (labelled fixture), admin AI stages and model-draft preview, the course Explain lane MP4,
// the interactive prediction pause with a learner-changed scenario, and revision reels gated by learned concepts.
//   CAPX_BROWSER_URL=http://127.0.0.1:4174 CAPX_BROWSER_CHANNEL=chromium node scripts/capx/experience/verify_motion_ai.mjs
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadEnvironment } from '../platform/config.mjs'

loadEnvironment()
const base = process.env.CAPX_BROWSER_URL ?? 'http://127.0.0.1:4174'
if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('Run this smoke on a local disposable listener.')
if (new URL(base).origin === process.env.APP_ORIGIN) throw new Error('Use a separate listener. This smoke resets the demo accounts.')
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright')
const browser = await chromium.launch(process.env.CAPX_BROWSER_CHANNEL === 'chromium' ? {} : { channel: process.env.CAPX_BROWSER_CHANNEL ?? 'chrome' })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
const page = await context.newPage()
page.setDefaultTimeout(20000)
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
const out = resolve(import.meta.dirname, '../../../outputs/capx-qa/motion-ai')
await mkdir(out, { recursive: true })
const shot = (name) => page.screenshot({ path: resolve(out, name), fullPage: true })
const button = (name) => page.getByRole('button', { name, exact: true })
const go = (hash) => page.goto(base + '/' + hash)
async function move(role, title) {
  await page.getByLabel('Demo role').selectOption(role)
  await button('Switch identity').click()
  await page.getByRole('heading', { name: title, exact: true }).waitFor()
}

try {
  await go('#/admin')
  await page.getByLabel('Email', { exact: true }).fill('demo-admin@capable.test')
  await page.getByLabel('Password', { exact: true }).fill(process.env.CAPX_DEMO_PASSWORD)
  await button('Sign in').click()
  await button('Platform administration').click()
  await page.getByLabel('Type reset demo', { exact: true }).fill('reset demo')
  await button('Reset demo').click()
  await page.getByText('Demo reset complete.', { exact: true }).waitFor()

  // Employer: A1 requirement analysis is labelled as a synthetic fixture and changes nothing by itself.
  await move('employer', 'Employer Command Center')
  await page.getByText('Semantic review and AI requirement analysis').click()
  await button('Run AI requirement analysis').click()
  await page.getByText('Synthetic fixture · not a model').waitFor()
  await page.getByText(/work units · \d+ awaiting validation/).waitFor()
  await shot('01-employer-a1.png')
  await button('Review requirements').click()
  await button('Confirm reviewed requirements').click()
  await button('Stage curriculum').click()
  await page.getByText(/curriculum queued/i).first().waitFor()

  // Admin: run the deterministic draft, then the AI stages; proposals are fixture-labelled and the A9 draft previews.
  await move('admin', 'Intelligence Operations')
  await button('Run ready jobs').click()
  await button('Run AI stages').click()
  await page.getByText(/AI stages finished: A2 succeeded \(fixture\) · A3 succeeded \(fixture\) · A8 succeeded \(fixture\) · A9 succeeded \(fixture\) · A10 succeeded \(fixture\)/i).waitFor({ timeout: 60000 })
  await shot('02-admin-ai-stages.png')
  await button('Preview motion draft').click()
  await page.getByText(/Unreviewed synthetic fixture draft/).waitFor()
  await page.getByText(/This draft came from the labelled synthetic fixture transport, not a model\./).waitFor()
  await page.locator('.cx-motion-stage').waitFor()
  await shot('03-admin-draft-preview.png')
  await go('#/admin')
  await page.getByRole('heading', { name: 'Intelligence Operations' }).waitFor()
  await button('AI & cost').click()
  await page.getByRole('heading', { name: 'AI stages' }).waitFor()
  await page.getByText('Recent invocations').waitFor()
  await page.locator('.ci-table').getByText('Fixture', { exact: true }).first().waitFor()
  await shot('04-admin-ai-cost.png')

  // Mentor reviews every applicable gate, including G4 media, then admin publishes.
  await move('mentor', 'Review queue')
  await button('Publication gates').click()
  const select = page.getByRole('combobox', { name: 'Select a gate', exact: true })
  for (const label of ['G2 · Curriculum outline', 'G3 · Practice checkpoints and resources', 'G4 · Explainer media', 'G5 · Assessment specification']) {
    await select.selectOption({ label })
    await page.getByLabel('Decision notes', { exact: true }).fill('Scripted rehearsal review (DEMO): fictional course, media, resources and assessment scope.')
    const decision = page.waitForResponse((response) => response.url().endsWith('/decision') && response.request().method() === 'POST')
    await button('approved').click()
    assert.ok((await decision).ok(), label)
    await select.getByRole('option', { name: label, exact: true }).waitFor({ state: 'detached' })
  }
  await move('admin', 'Intelligence Operations')
  const publication = page.waitForResponse((response) => response.url().endsWith('/action') && response.request().method() === 'POST')
  await button('Publish').click()
  assert.ok((await publication).ok())

  // Learner: Explain lane plays the rendered MP4 with captions; a wrong checkpoint queues revision.
  await move('learner', 'Build the skills your next role needs')
  await go('#/courses/course-pay-101')
  await button('Enroll in this course').click()
  await page.getByText('Enrolled in version 1', { exact: true }).waitFor()
  const unit = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Idempotent payment handling', exact: true }) })
  await unit.getByRole('button', { name: 'explain', exact: true }).click()
  const video = unit.locator('video').first()
  await video.waitFor()
  const meta = await video.evaluate((element) => new Promise((done) => {
    const report = () => done({ duration: element.duration, width: element.videoWidth, tracks: element.textTracks.length, error: element.error?.code ?? null })
    if (element.readyState >= 1) report()
    else { element.addEventListener('loadedmetadata', report, { once: true }); element.addEventListener('error', report, { once: true }) }
  }))
  assert.equal(meta.error, null, JSON.stringify(meta))
  assert.ok(Math.abs(meta.duration - 111) < 0.5 && meta.width === 1920 && meta.tracks === 1, JSON.stringify(meta))
  await unit.scrollIntoViewIfNeeded()
  await shot('05-learner-explain-lane.png')
  await unit.getByRole('button', { name: 'Recall checkpoint' }).click()
  await unit.getByLabel('Your short answer', { exact: true }).fill('The order ID')
  await unit.getByRole('radio', { name: /Share a conclusion/ }).check()
  for (const confidence of await unit.getByRole('combobox').all()) await confidence.selectOption('sure')
  await unit.getByRole('button', { name: 'Check recall' }).click()
  await unit.getByText('0/2 correct', { exact: true }).waitFor()

  // Interactive lesson: the player pauses at the prediction; the learner answers, resumes and changes the scenario.
  await go('#/motion/explainer-duplicate-charge')
  await page.locator('.cx-motion-stage').click()
  await page.getByRole('heading', { name: 'Predict before the reveal' }).waitFor({ timeout: 60000 })
  await page.getByRole('radio', { name: /one credit for one event/ }).check()
  await page.getByText(/^Correct\./).waitFor()
  await shot('06-motion-prediction.png')
  await button('Resume the lesson').click()
  await page.getByRole('heading', { name: 'Predict before the reveal' }).waitFor({ state: 'detached' })
  await page.getByLabel(/Deliveries of the same event/).fill('5')
  await page.getByText('naiveTotal: ₹2,495', { exact: true }).waitFor()
  await page.getByText(/You changed the scenario/).waitFor()

  // Revision reels appear only for concepts the learner has met, and award nothing.
  await go('#/reels')
  await page.getByRole('heading', { name: 'Revision reels' }).waitFor()
  await page.getByRole('heading', { name: 'Idempotency key scope' }).waitFor()
  assert.equal(await page.getByRole('heading', { name: 'Cumulative refunds' }).count(), 0, 'refund reel stays hidden until refunds are practised')
  await page.getByRole('button', { name: /Play reel/ }).first().click()
  await page.getByRole('heading', { name: 'Predict before the reveal' }).waitFor({ timeout: 40000 })
  await shot('07-revision-reel.png')

  await page.setViewportSize({ width: 360, height: 780 })
  await go('#/motion/reel-key-scope')
  await page.locator('.cx-motion-stage').waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal overflow at 360 px')
  await shot('08-mobile-motion.png')
  assert.deepEqual(errors, [])
  console.log('Motion lessons, revision reels and AI stages verified in the browser (fixture mode, labelled).')
} catch (error) {
  await shot('00-failed-step.png').catch(() => {})
  throw error
} finally {
  await browser.close()
}
