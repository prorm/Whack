// Chrome rehearsal with a real in-memory grading and signing engine. Playwright serves the build
// and dispatches API requests in-process so this also runs without network sockets or provider credits.
import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { capableUpgrade } from './capable_upgrade.mjs'
import { CODE_CONTEXT, SCENARIO_LABEL, trapCode } from '../app/src/os/aipair.ts'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright')
const db = new DatabaseSync(':memory:')
const api = capableUpgrade(db, {})
const browser = await chromium.launch({ channel: 'chrome' })
const origin = 'http://127.0.0.1:4398'
const dist = resolve(import.meta.dirname, '../app/dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg' }

async function serve(route) {
  const { pathname } = new URL(route.request().url())
  if (pathname === '/api/capable/narration') return route.fulfill({ status: 503, json: { error: 'ElevenLabs unavailable in this rehearsal.' } })
  if (pathname === '/api/capable/compile') return route.fulfill({ status: 503, json: { error: 'Vertex unavailable in this rehearsal.' } })
  if (pathname.startsWith('/api/capable/')) {
    const request = route.request()
    const [status, json] = request.method() === 'GET'
      ? api.public(pathname)
      : await api.handle(pathname.slice('/api/capable/'.length), request.headers().authorization, request.postDataJSON())
    return route.fulfill({ status, json })
  }
  const file = resolve(dist, pathname === '/' || pathname === '/verify' ? 'index.html' : '.' + pathname)
  if (!file.startsWith(dist + sep) || !(await stat(file).catch(() => null))?.isFile()) return route.fulfill({ status: 404 })
  return route.fulfill({ body: await readFile(file), contentType: types[extname(file)] })
}

try {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 950 } })
  await context.route(`${origin}/**`, serve)
  const page = await context.newPage()
  const errors = []
  context.on('page', (opened) => opened.on('pageerror', (error) => errors.push(error.message)))
  page.on('pageerror', (error) => errors.push(error.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const node = (id) => page.locator(`[data-capability="${id}"]`)
  await page.goto(`${origin}/#/demand?demo=pitch`)
  await page.getByRole('heading', { name: 'Maya’s hiring console' }).waitFor()
  const description = page.getByLabel('What must this person be able to do?')
  const editedDraft = `${await description.inputValue()} Document the fix.`
  await description.fill(editedDraft)
  await button('Ask AI for a second opinion').click()
  await page.getByText(/Vertex unavailable in this rehearsal/).waitFor()
  await page.getByRole('link', { name: 'Aarav’s incident workspace' }).click()
  await page.getByRole('heading', { name: 'Aarav’s incident workspace' }).waitFor()

  const startResponse = page.waitForResponse((response) => response.url().endsWith('/api/capable/start'))
  await button('Start refund demo').click()
  const { ticket } = await (await startResponse).json()
  for (const card of CODE_CONTEXT.filter(({ kind }) => kind === 'need')) {
    await page.getByRole('button', { name: new RegExp(card.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click()
  }
  await button('Send to copilot').click()
  assert.equal(await page.getByText(/2\/2 pass/).count(), 2)
  const patch = ticket.suggestions.find((item) => item.code !== trapCode(ticket.variant))
  await button(`Ship ${patch.slot}`).click()
  await page.getByRole('radio', { name: SCENARIO_LABEL.partial }).click()
  await button('Submit for server grading').click()
  await page.getByText('Passed. Signed receipt recorded.').waitFor()
  await page.getByRole('region', { name: 'Server replay' }).getByText(/200\/200\/422/).waitFor()
  console.log('PASS refund regression, server replay and signed grading')

  await page.getByRole('link', { name: 'Open mistake reel' }).click()
  await button('Play ElevenLabs narration').click()
  await page.getByText('ElevenLabs unavailable in this rehearsal.').waitFor()
  await page.locator('audio').evaluate((element) => new Promise((done, reject) => {
    if (element.readyState > 0) return done()
    element.addEventListener('loadedmetadata', done, { once: true })
    element.addEventListener('error', () => reject(new Error('Prepared audio did not load')), { once: true })
  }))
  const duration = await page.locator('audio').evaluate((element) => element.duration)
  assert.ok(duration > 26 && duration < 30)
  await page.locator('audio').evaluate((element) => { element.currentTime = 7 })
  await page.locator('.incident-caption').getByText(/First, the brief/).waitFor()
  await page.getByLabel('Narration and captions').selectOption('kn')
  await page.getByText(/ಎರಡೂ ಪ್ಯಾಚ್‌ಗಳು/).first().waitFor()
  await page.getByLabel('Narration and captions').selectOption('hi')
  await page.getByText(/दोनों पैच/).first().waitFor()
  await button(SCENARIO_LABEL.partial).click()
  await page.getByText('That check catches the regression.').waitFor()
  await page.getByText(/Next review in 1 day/).waitFor()
  console.log('PASS saved mistake reel, 28-second prepared audio and localized captions')

  await page.keyboard.press('Alt+Shift+4')
  await page.getByRole('heading', { name: 'Signed lab receipts' }).waitFor()
  await page.getByRole('link', { name: 'Maya’s hiring console' }).click()
  assert.equal(await node('ai-assisted-debugging').getAttribute('data-status'), 'Evidence needed')
  await page.keyboard.press('Alt+Shift+4')
  await button('Create share link').click()
  const shareLink = await page.getByLabel('Verification link').inputValue()
  await page.getByRole('img', { name: 'QR code for the verification link' }).waitFor()
  await page.getByRole('link', { name: 'Maya’s hiring console' }).click()
  await page.getByRole('heading', { name: 'Maya’s hiring console' }).waitFor()
  assert.equal(await description.inputValue(), editedDraft)
  assert.equal(await node('ai-assisted-debugging').getAttribute('data-status'), 'Proven')
  await button('Add Docker + CI/CD').click()
  for (const id of ['containers', 'ci-cd', 'linux']) {
    assert.equal(await node(id).getAttribute('data-status'), 'Awaiting validation')
    assert.equal(await node(id).getAttribute('data-added'), 'true')
  }
  assert.equal(await node('ai-assisted-debugging').getAttribute('data-status'), 'Proven')
  assert.equal(await node('ai-assisted-debugging').getAttribute('data-added'), 'false')
  assert.equal(await page.locator('[data-added="true"]').count(), 3)
  assert.equal(await page.getByRole('link', { name: 'Inspect signed evidence' }).count(), 2)
  console.log('PASS Maya’s consented proof matrix and Docker/CI/CD delta')

  const verifier = await context.newPage()
  await verifier.goto(`${origin}/verify`)
  await verifier.getByLabel('Share link or verification token').fill(shareLink)
  await verifier.getByRole('button', { name: 'Verify receipt' }).click()
  await verifier.getByText(/Ed25519 signature verified/).waitFor()
  const interruptPublicRead = route => route.fulfill({ status: 503, json: { error: 'Temporary outage' } })
  await verifier.route('**/api/capable/public/*', interruptPublicRead)
  await verifier.getByRole('button', { name: 'Try again' }).waitFor()
  assert.equal(await verifier.locator('.c2-public-proof').count(), 0)
  await verifier.unroute('**/api/capable/public/*', interruptPublicRead)
  await verifier.getByRole('button', { name: 'Try again' }).click()
  await verifier.getByText(/Ed25519 signature verified/).waitFor()
  await verifier.getByText('Inspect signed test evidence').click()
  await verifier.locator('pre').filter({ hasText: '422' }).waitFor()
  const limitedBrowser = await context.newPage()
  await limitedBrowser.addInitScript(() => Object.defineProperty(crypto, 'subtle', { value: undefined }))
  await limitedBrowser.goto(shareLink)
  await limitedBrowser.getByRole('heading', { name: 'Could not verify' }).waitFor()
  await limitedBrowser.getByText(/Open this link over HTTPS/).waitFor()
  assert.equal(await limitedBrowser.locator('.c2-public-proof').count(), 0)
  await limitedBrowser.close()
  await page.goto(`${origin}/#/capable-proof?demo=pitch`)
  await button('Revoke link').click()
  await page.getByText('The link has been revoked.').waitFor()
  await verifier.getByText(/The learner withdrew this proof/).waitFor()
  await page.getByRole('link', { name: 'Maya’s hiring console' }).click()
  await page.getByText(/Create a share link from/).waitFor()
  for (const organization of ['Rehearsal A', 'Rehearsal B']) {
    await page.getByRole('textbox', { name: 'Organization', exact: true }).fill(organization)
    await description.fill('Use Docker to ship payment services.')
    await button('Publish to the demand graph').click()
    await page.getByText(`${organization} (DEMO)`, { exact: true }).waitFor()
  }
  const sharedFoundation = page.locator('.os-bp-col').filter({ has: page.getByRole('heading', { name: 'Shared foundation' }) })
  await sharedFoundation.locator('.os-cap').filter({ hasText: 'Containers' }).getByText('2 employers').waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  const graph = page.getByLabel('Scrollable dependency graph')
  assert.ok(await graph.evaluate((element) => element.scrollWidth > element.clientWidth))
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  assert.deepEqual(errors, [])
  console.log('PASS QR generation, public signature verification, revocation and mobile layout')
} finally {
  await browser.close()
  db.close()
}
