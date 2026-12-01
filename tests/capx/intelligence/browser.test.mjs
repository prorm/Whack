import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { chromium } from '../../../scripts/capx/intelligence/preview/node_modules/playwright-core/index.mjs';

const preview = process.env.CAPX_INTEL_BROWSER_URL;
const screenshots = process.env.CAPX_INTEL_SCREENSHOTS;
const playwright = process.env.CAPX_INTEL_CHROMIUM_PATH;
const axe = fileURLToPath(new URL('../../../app/node_modules/axe-core/axe.min.js', import.meta.url));

test('standalone Employer and Admin support the browser workflow and small viewports', { skip: !preview && 'Set CAPX_INTEL_BROWSER_URL for a disposable preview' }, async t => {
  const browser = await chromium.launch({ executablePath: playwright, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => void dialog.accept());
  const save = async name => {
    if (!screenshots) return;
    await mkdir(screenshots, { recursive: true });
    await page.screenshot({ path: join(screenshots, name + '.png'), fullPage: true, animations: 'disabled' });
  };
  const observe = async (name, rules) => {
    await page.addScriptTag({ path: axe });
    const result = await page.evaluate(tags => window.axe.run({ runOnly: { type: 'tag', values: tags } }), rules);
    assert.deepEqual(result.violations.map(violation => ({ id: violation.id, nodes: violation.nodes.map(node => node.target) })), [], name);
  };

  await page.goto(preview);
  await page.getByRole('heading', { name: 'Employer Command Center' }).waitFor();
  await page.getByRole('heading', { name: 'Capability map' }).waitFor();
  const actions = page.getByRole('navigation', { name: 'Preview account' });
  await actions.getByRole('button', { name: 'Admin', exact: true }).click();
  await page.getByRole('heading', { name: 'Intelligence Operations' }).waitFor();
  const reset = page.waitForResponse(response => response.url().endsWith('/preview/reset'));
  await actions.getByRole('button', { name: 'Reset demo' }).click();
  assert.equal((await reset).status(), 200);
  await actions.getByRole('button', { name: 'Employer', exact: true }).click();
  await page.getByRole('button', { name: 'Review requirements' }).waitFor();
  await save('employer-desktop');
  await observe('Employer desktop', ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);

  await page.setViewportSize({ width: 360, height: 800 });
  await save('employer-mobile');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => document.activeElement !== document.body));
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.getByRole('button', { name: 'Review requirements' }).click();
  await page.getByRole('button', { name: 'Confirm reviewed requirements' }).click();
  await page.getByRole('button', { name: 'Stage curriculum' }).click();
  await page.getByText(/curriculum queued/i).first().waitFor();
  await actions.getByRole('button', { name: 'Admin', exact: true }).click();
  await page.getByRole('button', { name: 'Run ready jobs' }).waitFor();
  await page.getByRole('button', { name: 'Run ready jobs' }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).waitFor();
  await save('admin-desktop');
  await observe('Admin desktop', ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);

  const nav = page.getByRole('navigation', { name: 'Intelligence operations' });
  await nav.getByRole('button', { name: /review/i }).click();
  for (const title of ['Curriculum outline', 'Practice checkpoints and resources', 'Explainer media', 'Assessment specification']) {
    await page.getByRole('button', { name: title, exact: false }).click();
    await page.getByRole('textbox', { name: 'Review note' }).fill('Reviewed the fictional role, public practice and validation references.');
    const mutation = page.waitForResponse(response => response.url().endsWith('/decision') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Record decision' }).click();
    assert.equal((await mutation).status(), 200, title);
  }
  await nav.getByRole('button', { name: 'Pipeline', exact: true }).click();
  const publication = page.waitForResponse(response => response.url().endsWith('/action') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  assert.equal((await publication).status(), 200);
  await actions.getByRole('link', { name: 'Published courses', exact: true }).click();
  await page.getByRole('link', { name: 'Backend & Payments', exact: false }).first().waitFor();
  await actions.getByRole('button', { name: 'Employer', exact: true }).click();
  await page.getByRole('button', { name: 'Stack drift', exact: true }).click();
  const drift = page.waitForResponse(response => response.url().endsWith('/update') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Add Docker + CI/CD', exact: true }).click();
  const updated = await (await drift).json();
  assert.equal(updated.ok, true, JSON.stringify(updated));
  assert.ok(updated.data.diff.addedIds.includes('containers'));
  await page.getByText(/36 min/i).first().waitFor();
  await save('stack-drift-desktop');
  const practice = page.getByRole('button', { name: 'Open practice lab', exact: true });
  await practice.click();
  await page.waitForURL('**/index.html#/infralab');
  await page.getByText('InfraLab preview · practice only', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
});
