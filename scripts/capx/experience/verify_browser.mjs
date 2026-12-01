import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadEnvironment } from '../platform/config.mjs'
import { referenceCode, testCases } from '../../../app/src/os/codelab.ts'

loadEnvironment()
const base = process.env.CAPX_BROWSER_URL ?? 'http://127.0.0.1:4174'
const origin = new URL(base)
if (!['127.0.0.1', 'localhost'].includes(origin.hostname)) throw new Error('Run the journey smoke on a local test database and listener.')
if (origin.origin === process.env.APP_ORIGIN) throw new Error('Use a separate fixture listener. This smoke resets the demo accounts.')
const health = await (await fetch(base + '/health')).json()
const merged = health.data?.intelligence === 'ready'
assert.ok(health.data?.mode === 'demo' && (merged || health.data.intelligence === 'fixture'))
assert.ok(process.env.CAPX_DEMO_PASSWORD, 'Seed the separate browser test database first.')
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright')
const browser = await chromium.launch(process.env.CAPX_BROWSER_CHANNEL === 'chromium' ? {} : { channel: process.env.CAPX_BROWSER_CHANNEL ?? 'chrome' })
const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
const learner = await desktop.newPage()
learner.setDefaultTimeout(15000)
const errors = []
learner.on('pageerror', (error) => errors.push(error.message))
const out = resolve(import.meta.dirname, '../../../outputs/capx-qa')
await mkdir(out, { recursive: true })
if (process.argv.includes('--beacon')) {
  const { verifyBeacon } = await import('./verify_beacon.mjs')
  try {
    await verifyBeacon({ browser, base, out, password: process.env.CAPX_DEMO_PASSWORD })
  } finally {
    await browser.close()
  }
  process.exit(0)
}
const shot = (name) => learner.screenshot({ path: resolve(out, name), fullPage: true })
const button = (name) => learner.getByRole('button', { name, exact: true })
const go = (hash) => learner.goto(base + '/' + hash)

async function move(role, title) {
  await learner.getByLabel('Demo role').selectOption(role)
  await button('Switch identity').click()
  await learner.getByRole('heading', { name: title, exact: true }).waitFor()
}

async function publishDemoCourse() {
  await move('employer', 'Employer Command Center')
  await learner.getByRole('heading', { name: 'Capability map', exact: true }).waitFor()
  await shot('07-employer.png')
  await learner.setViewportSize({ width: 360, height: 780 })
  assert.ok(await learner.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await learner.setViewportSize({ width: 1440, height: 900 })
  await button('Review requirements').click()
  await button('Confirm reviewed requirements').click()
  await button('Stage curriculum').click()
  await learner.getByText(/curriculum queued/i).first().waitFor()
  await move('admin', 'Intelligence Operations')
  await button('Run ready jobs').click()
  await button('Publish').waitFor()
  await shot('08-admin.png')
  await move('mentor', 'Review queue')
  await button('Publication gates').click()
  const select = learner.getByRole('combobox', { name: 'Select a gate', exact: true })
  for (const label of ['G2 · Curriculum outline', 'G3 · Practice checkpoints and resources', 'G4 · Explainer media', 'G5 · Assessment specification']) {
    await select.selectOption({ label })
    await learner.getByLabel('Decision notes', { exact: true }).fill('Reviewed the fictional course, resources and assessment scope.')
    const decision = learner.waitForResponse((response) => response.url().endsWith('/decision') && response.request().method() === 'POST')
    await button('approved').click()
    assert.ok((await decision).ok(), label)
    await select.getByRole('option', { name: label, exact: true }).waitFor({ state: 'detached' })
  }
  await move('admin', 'Intelligence Operations')
  const publication = learner.waitForResponse((response) => response.url().endsWith('/action') && response.request().method() === 'POST')
  await button('Publish').click()
  assert.ok((await publication).ok())
}

try {
  await go('#/admin')
  await learner.getByLabel('Email', { exact: true }).fill('demo-admin@capable.test')
  await learner.getByLabel('Password', { exact: true }).fill(process.env.CAPX_DEMO_PASSWORD)
  await button('Sign in').click()
  await button('Platform administration').click()
  await learner.getByLabel('Type reset demo', { exact: true }).fill('reset demo')
  await button('Reset demo').click()
  await learner.getByText('Demo reset complete.', { exact: true }).waitFor()
  if (merged) await publishDemoCourse()
  await button('Sign out').click()
  await learner.getByRole('heading', { name: 'Sign in to your workspace' }).waitFor()

  await go('#/learner')
  await learner.getByLabel('Email', { exact: true }).fill('demo-ananya@capable.test')
  await learner.getByLabel('Password', { exact: true }).fill(process.env.CAPX_DEMO_PASSWORD)
  await button('Sign in').click()
  await learner.getByRole('heading', { name: 'Your next action' }).waitFor()
  await shot('01-learner.png')
  await learner.setViewportSize({ width: 360, height: 780 })
  await button('Open menu').press('Enter')
  assert.ok(await learner.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await shot('06-mobile-learner.png')
  await button('Close menu').press('Enter')
  await learner.setViewportSize({ width: 1440, height: 900 })

  await go('#/gps')
  for (const name of [/^Paylane · /, /^KiranaCart · /, /^Metro Ledger · /]) {
    await learner.getByRole('checkbox', { name }).check()
  }
  await learner.getByText('Shared requirements', { exact: true }).waitFor()

  await go('#/courses/course-pay-101')
  await button('Enroll in this course').click()
  await learner.getByText('Enrolled in version 1', { exact: true }).waitFor()
  const course = (await (await learner.request.get(base + '/api/capx/v1/courses/course-pay-101')).json()).data
  const idempotency = course.modules.flatMap(({ units }) => units).find(({ capabilityIds, checkpointId }) => checkpointId && capabilityIds.includes('payments-idempotency'))
  assert.ok(idempotency)
  const unit = learner.locator('article').filter({ has: learner.getByRole('heading', { name: idempotency.title, exact: true }) })
  await unit.getByRole('button', { name: 'Study notes' }).click()
  await unit.getByLabel('Private study note').fill('Use the event identifier to detect a repeated delivery.')
  await unit.getByRole('button', { name: 'Save note' }).click()
  await unit.getByText('Note saved.', { exact: true }).waitFor()
  await unit.getByRole('button', { name: 'Recall checkpoint' }).click()
  if (merged) {
    await unit.getByLabel('Your short answer', { exact: true }).fill('The order ID')
    await unit.getByRole('radio', { name: /Share a conclusion/ }).check()
  } else {
    await unit.getByRole('radio', { name: 'The order ID' }).check()
  }
  for (const confidence of await unit.getByRole('combobox').all()) await confidence.selectOption('sure')
  await unit.getByRole('button', { name: 'Check recall' }).click()
  await unit.getByText(merged ? '0/2 correct' : '0/1 correct', { exact: true }).waitFor()
  await desktop.setOffline(true)
  await unit.getByRole('button', { name: 'practice', exact: true }).click()
  await learner.getByText(/study updates waiting to sync/).waitFor()
  await desktop.setOffline(false)
  await learner.getByText(/study updates waiting to sync/).waitFor({ state: 'hidden' })
  const courseProgress = await (await learner.request.get(base + '/api/capx/v1/learner/progress?courseId=course-pay-101&version=1')).json()
  assert.equal(courseProgress.data.items.find(({ unitId }) => unitId === idempotency.id).lane, 'practice')

  await go('#/workplace/role-paylane-backend')
  await button('Accept ticket').click()
  await button('Pin refunds line').click()
  await learner.getByText('Pinned', { exact: true }).waitFor()
  for (const name of [/The ticket/, /Production log/, /payments\.js/, /handler.s contract/]) {
    await learner.getByRole('checkbox', { name }).check()
  }
  await learner.getByLabel('What should the assistant check?').fill('Replay two refunds on the same order. Check the remaining balance after the first refund.')
  await button('Send safe brief').click()
  await learner.getByLabel('Captured amount in paise').fill('64000')
  await learner.getByLabel('First refund in paise').fill('20000')
  await learner.getByLabel('Second refund in paise').fill('50000')
  await button('Run regression test').click()
  await learner.getByText(/Your test exposed the defect/).waitFor()
  await learner.getByLabel('Refund guard', { exact: true }).selectOption('balance')
  await button('Apply guard and retest').click()
  await shot('02-workplace.png')
  await learner.getByLabel('Root cause, regression evidence, and prevention').fill(
    'The original guard ignored prior refunds. Two partial refunds expose the error. The new guard compares the request with the remaining balance, and the regression case protects that invariant.',
  )
  await button('Submit practice PR').click()
  await learner.getByRole('link', { name: 'Open unseen assessment' }).click()
  await learner.getByRole('checkbox', { name: /ready to start/ }).check()
  const issued = learner.waitForResponse((response) => response.url().endsWith('/trials/start') && response.ok())
  await button('Start exam').click()
  const { data: trial } = await (await issued).json()
  assert.doesNotMatch(JSON.stringify(trial), /"seed"|"key"|"private_items"/)
  const [ledger, retries] = trial.items
  const unique = new Map(ledger.givens.map(({ value }) => {
    const [id, amount] = value.split(' · ₹')
    return [id, Number(amount)]
  }))
  const ledgerAnswers = [unique.size, [...unique.values()].reduce((sum, value) => sum + value, 0)]
  for (const [index, ask] of ledger.asks.entries()) await learner.getByLabel(new RegExp('^' + ask.label)).fill(String(ledgerAnswers[index]))
  const delay = parseFloat(retries.givens.find(({ label }) => label === 'Base delay').value)
  const cap = parseFloat(retries.givens.find(({ label }) => label === 'Cap').value)
  for (const ask of retries.asks) {
    const number = Number(ask.label.match(/#(\d+)/)[1])
    await learner.getByLabel(new RegExp('^' + ask.label)).fill(String(Math.min(delay * 2 ** (number - 1), cap)))
  }
  await shot('03-exam.png')
  await button('Submit for server grading').click()
  await learner.getByRole('heading', { name: 'Assessment passed' }).waitFor()
  await move('mentor', 'Review queue')
  await learner.getByText(/The original guard ignored prior refunds/).waitFor()
  for (const input of await learner.getByRole('group', { name: 'Review rubric' }).getByRole('checkbox').all()) await input.check()
  await button('Approve and sign review').click()
  await learner.getByText(/Decision saved/).waitFor()

  await move('learner', 'Build the skills your next role needs')
  await go('#/gps/role-paylane-backend')
  await learner.getByRole('checkbox', { name: 'payments-idempotency', exact: true }).check()
  await learner.getByRole('checkbox', { name: 'retries', exact: true }).check()
  await button('Save sharing choices').click()
  await learner.getByText('Sharing preferences saved.', { exact: true }).waitFor()
  if (merged) {
    await move('employer', 'Employer Command Center')
    await button('Candidates').click()
    await learner.getByRole('button', { name: /^Ananya \(DEMO\)/ }).click()
    await learner.getByRole('heading', { name: 'Ananya (DEMO)', exact: true }).waitFor()
    await learner.getByText('Idempotent payment handling, Retries, timeouts & backoff', { exact: true }).waitFor()
    await learner.getByLabel('Proposed interview time').fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 16))
    await learner.getByLabel('Invitation message').fill('DEMO interview about the payments work sample.')
    await button('Invite to interview').click()
    await learner.getByText(/Interview invitation recorded for Ananya/).waitFor()
  } else {
    await move('employer', 'Employer workspace')
    const dossier = learner.getByRole('listitem').filter({ hasText: 'Ananya (DEMO)' })
    await dossier.getByText('Simulation and scoped evidence complete', { exact: true }).waitFor()
  }
  await move('learner', 'Build the skills your next role needs')
  if (merged) await learner.getByText(/DEMO interview about the payments work sample\./).waitFor()
  await go('#/passport')
  await learner.getByText('Mentor review signed', { exact: true }).first().waitFor()
  await shot('04-passport.png')
  await button('Share or revoke').first().click()
  await button('Create public link').click()
  const publicUrl = await learner.getByRole('link', { name: 'Open public proof' }).getAttribute('href')
  const mobile = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block' })
  const verifier = await mobile.newPage()
  await verifier.goto(publicUrl)
  await verifier.getByText('Assessment signature verified.', { exact: true }).waitFor()
  await verifier.getByText(/Mentor attestation verified/).waitFor()
  await verifier.getByRole('button', { name: 'Test a modified copy' }).press('Enter')
  await verifier.getByText(/modified copy failed verification/).waitFor()
  assert.ok(await verifier.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await verifier.screenshot({ path: resolve(out, '05-mobile-verifier.png'), fullPage: true })
  const revocation = learner.waitForResponse((response) => response.url().endsWith('/revoke') && response.request().method() === 'POST')
  await button('Revoke link').first().click()
  assert.ok((await revocation).ok())
  await verifier.getByRole('button', { name: 'Refresh verification' }).click()
  await verifier.getByText(/proof link is no longer active/).waitFor()

  const offline = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 360, height: 780 } })
  const practice = await offline.newPage()
  await practice.goto(base + '/#/home')
  await practice.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 20000 })
  const manifest = await (await practice.request.get(base + '/precache-manifest.json')).json()
  const workerPath = manifest.urls.find((path) => /\/codelab\.worker-/.test(path))
  assert.ok(workerPath)
  assert.match((await practice.request.get(base + workerPath)).headers()['content-security-policy'], /connect-src 'none'/)
  const workerGrade = await practice.evaluate(({ workerPath, code, cases }) => new Promise((resolve, reject) => {
    const worker = new Worker(workerPath, { type: 'module' })
    worker.onmessage = (event) => { worker.terminate(); resolve(event.data) }
    worker.onerror = (event) => { worker.terminate(); reject(new Error(event.message)) }
    worker.postMessage({ code, cases })
  }), { workerPath, code: `if (typeof fetch !== 'undefined' || typeof WebSocket !== 'undefined') throw new Error('unexpected resource access');\n${referenceCode()}`,
    cases: testCases('duplicate', 42) })
  assert.ok(workerGrade.every((item) => item.pass))
  await offline.setOffline(true)
  await practice.goto(base + '/?offline-demo=1#/fl-lesson?id=l1')
  await practice.locator('.ln-stage').waitFor()
  assert.ok(await practice.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await offline.close()
  assert.deepEqual(errors, [])
  console.log(`CAPABLE X browser journey verified on desktop and mobile (${merged ? 'merged Intelligence' : 'fixture'}).`)
} catch (error) {
  await shot('00-failed-step.png').catch(() => {})
  throw error
} finally {
  await browser.close()
}
