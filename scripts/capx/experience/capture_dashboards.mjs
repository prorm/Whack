// Screenshot every dashboard at projector (1280 px) and mobile (360 px) widths and fail on horizontal overflow or
// page errors. Read-only: it signs in and switches demo roles but changes no data.
//   CAPX_BROWSER_URL=http://127.0.0.1:4174 CAPX_BROWSER_CHANNEL=chromium node scripts/capx/experience/capture_dashboards.mjs
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadEnvironment } from '../platform/config.mjs'

loadEnvironment()
const base = process.env.CAPX_BROWSER_URL ?? 'http://127.0.0.1:4174'
if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('Run against a local listener.')
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright')
const browser = await chromium.launch(process.env.CAPX_BROWSER_CHANNEL === 'chromium' ? {} : { channel: process.env.CAPX_BROWSER_CHANNEL ?? 'chrome' })
const out = resolve(import.meta.dirname, '../../../outputs/capx-qa/dashboards')
await mkdir(out, { recursive: true })
const pages = [
  ['learner', '#/learner', 'Build the skills your next role needs'], ['learner', '#/courses/course-pay-101', null], ['learner', '#/gps', null],
  ['learner', '#/motion', 'Motion lessons'], ['learner', '#/reels', 'Revise what you missed'], ['learner', '#/passport', null],
  ['employer', '#/employer', 'Employer Command Center'], ['mentor', '#/mentor', 'Review queue'], ['admin', '#/admin', 'Intelligence Operations'],
]
const problems = []
try {
  for (const [width, height] of [[1280, 800], [360, 780]]) {
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' })
    const page = await context.newPage()
    page.setDefaultTimeout(20000)
    page.on('pageerror', (error) => problems.push(`${width}px page error: ${error.message}`))
    await page.goto(base + '/#/learner')
    await page.getByLabel('Email', { exact: true }).fill('demo-ananya@capable.test')
    await page.getByLabel('Password', { exact: true }).fill(process.env.CAPX_DEMO_PASSWORD)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('heading', { name: 'Build the skills your next role needs' }).waitFor()
    let role = 'learner'
    for (const [needed, hash, heading] of pages) {
      if (needed !== role) {
        if (width < 600) await page.getByRole('button', { name: 'Open menu' }).isVisible().catch(() => false)
        await page.getByLabel('Demo role').selectOption(needed)
        await page.getByRole('button', { name: 'Switch identity', exact: true }).click()
        await page.waitForTimeout(600)
        role = needed
      }
      await page.goto(base + '/' + hash)
      if (heading) await page.getByRole('heading', { name: heading }).first().waitFor()
      await page.waitForTimeout(700)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      if (overflow > 1) problems.push(`${width}px ${hash}: horizontal overflow ${overflow}px`)
      await page.screenshot({ path: resolve(out, `${width}-${needed}-${hash.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}.png`), fullPage: true })
    }
    await context.close()
  }
  console.log(problems.length ? problems.join('\n') : `Captured ${pages.length * 2} dashboard screenshots without overflow or page errors.`)
  assert.deepEqual(problems, [])
} finally {
  await browser.close()
}
