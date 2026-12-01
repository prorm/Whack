import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadEnvironment } from '../platform/config.mjs'
import { openDatabase } from '../platform/db.mjs'
import { passwordHash } from '../platform/auth.mjs'
import { formatPaise, refundInvariant } from '../../../app/src/capx/motion/simulate.ts'

loadEnvironment()
const database = new URL(process.env.DATABASE_URL ?? '')
const origin = new URL(process.env.APP_ORIGIN ?? '')
const local = ['localhost', '127.0.0.1', '[::1]']
assert.ok(local.includes(origin.hostname) && local.includes(database.hostname))
assert.match(database.pathname, /^\/capx_reel_rehearsal(?:_[a-z0-9_]+)?$/u)
assert.equal(process.env.CAPX_FIXTURE_MODE, '1')
const health = await (await fetch(new URL('/health', origin))).json()
assert.equal(health.data?.mode, 'demo')
const playwright = process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright'
const { chromium } = await import(playwright)
const out = resolve(process.env.CAPX_REEL_BROWSER_OUT ?? 'outputs/capx-qa/reels')
await mkdir(out, { recursive: true })
const db = openDatabase(process.env.DATABASE_URL)
const browser = await chromium.launch(process.env.CAPX_BROWSER_CHANNEL === 'chromium' ? {} : { channel: process.env.CAPX_BROWSER_CHANNEL ?? 'chrome' })

async function state(learnerId) {
  const { rows: [record] } = await db.query(`SELECT
    (SELECT count(*)::int FROM capx_core.review_events WHERE learner_id=$1 AND event_id LIKE 'review:%') AS ratings,
    (SELECT count(*)::int FROM capx_core.receipts r JOIN capx_core.trials t ON t.id=r.id WHERE t.learner_id=$1) AS receipts`, [learnerId])
  return record
}

try {
  // Expose the seeded fictional practice ticket on the disposable rehearsal listener.
  // This prepares a browser fixture and creates no review decisions.
  await db.transaction(async (tx) => {
    const { rows: [role] } = await tx.query("SELECT demo FROM capx_intel.roles WHERE id='role-paylane-backend' FOR UPDATE")
    assert.equal(role?.demo, true, 'Seed the local fixture before running the rehearsal.')
    await tx.query("UPDATE capx_intel.role_versions SET status='published' WHERE role_id='role-paylane-backend' AND version=1")
    await tx.query("UPDATE capx_intel.roles SET published_version=1 WHERE id='role-paylane-backend' AND published_version IS NULL")
  })
  const results = await Promise.allSettled([journey(false), journey(true)])
  for (const result of results) {
    if (result.status === 'rejected') console.error(result.reason)
    else console.log(result.value)
  }
  assert.ok(results.every((result) => result.status === 'fulfilled'), 'Both reel browser journeys must pass.')
} finally {
  await browser.close()
  await db.close()
}

async function journey(mobile) {
  const name = mobile ? 'mobile' : 'desktop'
  const id = randomUUID()
  const email = `${id}@capable.test`
  const password = randomBytes(24).toString('base64url')
  await db.query(`INSERT INTO capx_core.users (id, email, display_name, password_hash, role, demo)
    VALUES ($1,$2,$3,$4,'learner',true)`, [id, email, `Reel rehearsal ${name}`, await passwordHash(password)])
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', reducedMotion: mobile ? 'reduce' : 'no-preference',
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(12000)
  const button = (label) => page.getByRole('button', { name: label, exact: true })
  const go = (route) => page.goto(new URL(`/#/${route}`, origin).href)
  const screenshot = (stage) => page.screenshot({ path: resolve(out, `${name}-${stage}.png`) })
  const assertWidth = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflows`)
  try {
    await go('reels')
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await button('Sign in').click()
    await page.getByText('Reels appear after you practise a concept.').waitFor()

    await go('workplace/role-paylane-backend')
    await button('Accept ticket').click()
    await button('Pin refunds line').click()
    for (const match of [/The ticket/, /Production log/, /payments\.js/, /handler.s contract/]) {
      await page.getByRole('checkbox', { name: match }).check()
    }
    await page.getByLabel('What should the assistant check?').fill('Check the remaining balance after the first refund and replay a second refund.')
    await button('Send safe brief').click()
    await page.getByLabel('Captured amount in paise').fill('64000')
    await page.getByLabel('First refund in paise').fill('20000')
    await page.getByLabel('Second refund in paise').fill('50000')
    await button('Run regression test').click()
    await page.getByText(/Your test exposed the defect/).waitFor()
    await page.getByLabel('Refund guard', { exact: true }).selectOption('captured')
    await button('Apply guard and retest').click()
    await page.getByText('The guard failed your regression test.').waitFor()
    const { rows: [miss] } = await db.query('SELECT misconception_id, producer FROM capx_core.reel_misconception_events WHERE learner_id=$1', [id])
    assert.deepEqual(miss, { misconception_id: 'mc.refund-vs-capture-only', producer: 'workplace' })

    const { rows: [card] } = await db.query("SELECT due_at FROM capx_core.review_cards WHERE learner_id=$1 AND concept_id='refund'", [id])
    const dueIn = card.due_at.getTime() - Date.now()
    assert.ok(dueIn < 65000, 'The first FSRS recall should be due within about a minute.')
    if (dueIn > 0) await new Promise((done) => setTimeout(done, dueIn + 150))
    await go('reels')
    const reel = page.locator('[data-concept="payments.cumulative-refunds"]')
    await reel.getByText('Scripted rehearsal approval', { exact: true }).waitFor()
    await reel.getByText('Why this reel', { exact: true }).click()
    await reel.getByText(/exact mistake you made/).waitFor()
    await assertWidth()
    await screenshot('recommendation')
    await reel.getByText('Why this reel', { exact: true }).click()
    await reel.getByRole('button', { name: /Play reel/ }).click()
    if (mobile) assert.equal(await reel.getByRole('checkbox', { name: 'Reduced motion' }).isChecked(), true)
    const prediction = reel.getByRole('region', { name: 'Prediction' })
    const wrong = prediction.getByRole('radio').first()
    await wrong.waitFor({ timeout: 20000 })
    if (mobile) {
      await context.setOffline(true)
      await wrong.focus()
      await wrong.press('Space')
      await button('Retry prediction').waitFor()
      assert.equal(await button('Run my answer').count(), 0)
      await context.setOffline(false)
      await button('Retry prediction').click()
    } else await wrong.check()
    await button('Run my answer').waitFor()
    assert.deepEqual(await state(id), { ratings: 0, receipts: 0 })
    await assertWidth()
    await screenshot('prediction')
    await button('Run my answer').press('Enter')
    const reveal = reel.getByText('What if: your answer', { exact: true })
    await reveal.waitFor()
    await reveal.scrollIntoViewIfNeeded({ timeout: 2000 })
    const bounds = await reveal.boundingBox()
    assert.ok(bounds && bounds.y >= 0 && bounds.y < (mobile ? 844 : 900), 'The counterfactual is shown in view.')
    await screenshot('counterfactual')
    const transferButton = reel.getByRole('button', { name: 'Try a fresh problem (new numbers)', exact: true })
    await transferButton.waitFor({ timeout: 35000 })
    assert.deepEqual(await state(id), { ratings: 0, receipts: 0 })
    const { rows: [outcome] } = await db.query(`SELECT o.*, i.shown_misconception_id FROM capx_core.reel_outcomes o
      JOIN capx_core.reel_impressions i ON i.id=o.impression_id WHERE o.learner_id=$1`, [id])
    assert.equal(outcome.prediction_branch, 'what-if')
    assert.equal(outcome.shown_misconception_id, miss.misconception_id)
    assert.ok(outcome.completed_at)

    const recall = reel.locator('.cx-recall-card')
    const correctRecall = await recall.getByText(/capture of ₹240/).count() ? '₹140' : '₹200'
    await recall.getByRole('radio', { name: correctRecall, exact: true }).check()
    await recall.getByRole('button', { name: 'Good', exact: true }).click()
    await recall.getByText(/Next review/).waitFor()
    assert.deepEqual(await state(id), { ratings: 1, receipts: 0 })

    await transferButton.click()
    const transfer = reel.locator('.cx-transfer')
    await transfer.getByRole('heading', { name: /Fresh problem/ }).waitFor()
    const { rows: [held] } = await db.query('SELECT item FROM capx_core.reel_transfer_items WHERE impression_id=$1', [outcome.impression_id])
    const { capturePaise, refunds } = held.item.params
    assert.notEqual(capturePaise, 64_000)
    const status = refundInvariant({ capturePaise, refunds }).facts.fixedStatus
    const option = held.item.options.findIndex(({ text }) => held.item.kind === 'status'
      ? text.startsWith(`HTTP ${status}`) : text === formatPaise(capturePaise - refunds[0]))
    assert.ok(option >= 0)
    await transfer.getByRole('radio').nth(option).check()
    await transfer.getByRole('button', { name: 'Check my answer', exact: true }).click()
    await transfer.getByText(/^Correct\./).waitFor()
    await assertWidth()
    await screenshot('transfer')
    await page.reload()
    await reel.getByText('Your recall rating is saved.', { exact: true }).waitFor()
    await transferButton.click()
    await transfer.getByText(/^Correct\./).waitFor()
    assert.deepEqual(await state(id), { ratings: 1, receipts: 0 })
    assert.deepEqual(errors, [])
    return { name, predictionBranch: outcome.prediction_branch, ratings: 1, freshTransferCorrect: true, receipts: 0 }
  } catch (error) {
    await screenshot('failure').catch(() => {})
    throw error
  } finally {
    await context.close()
  }
}
