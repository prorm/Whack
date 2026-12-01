#!/usr/bin/env node
// CAPABLE X GCP activation. Run this when Google Cloud credentials become available.
//
//   node scripts/capx/activate_gcp.mjs                  # offline: configuration, credentials file, price records (no network)
//   node scripts/capx/activate_gcp.mjs --identity       # + mint an access token through ADC (token never printed)
//   node scripts/capx/activate_gcp.mjs --discover       # + check each configured model ID exists in the publisher catalog (no tokens billed)
//   node scripts/capx/activate_gcp.mjs --smoke A1 --yes-spend   # + one budgeted live call per named stage, then a cached replay
//   node scripts/capx/activate_gcp.mjs --budget --voice-smoke # read the ledger and the existing voice subscription; no synthesis
//
// Every paid call goes through the PostgreSQL budget ledger with a fail-closed reservation. The smoke refuses to run
// without --yes-spend, without CAPX_AI_MODE=live, or when the total reservation exceeds CAPX_SMOKE_MAX_MICRODOLLARS
// (default 250000 = USD 0.25). A JSON report without secrets is written to outputs/capx-activation/.
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { loadEnvironment } from './platform/config.mjs'
import { openDatabase } from './platform/db.mjs'
import { createAdcTokenProvider } from './intelligence/ai/adc.mjs'
import { budgetConfig, createAiClient } from './intelligence/ai/client.mjs'
import { loadAiConfig, publicAiConfig } from './intelligence/ai/config.mjs'
import { PROMPTS } from './intelligence/ai/prompts.mjs'
import { createBudgetLedger } from './intelligence/providers.mjs'
import { createTimedNarration } from './intelligence/voice.mjs'
import { getCapabilities, getAssessmentCatalog } from './platform/registry.mjs'
import { compileWorkProfile } from './intelligence/compiler.mjs'
import { buildCourse } from './intelligence/curriculum.mjs'

loadEnvironment()
const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const smokeStages = flag('--smoke') ? args.slice(args.indexOf('--smoke') + 1).filter((item) => !item.startsWith('--')) : []
const report = { at: new Date().toISOString(), steps: [] }
const step = (name, status, detail = {}) => {
  report.steps.push({ name, status, ...detail })
  const mark = { PASS: '✔', FAIL: '✖', SKIP: '–', WARN: '!' }[status] ?? '?'
  console.log(`${mark} ${name}${detail.note ? ` — ${detail.note}` : ''}`)
}
const env = process.env

// 1. Configuration (offline)
const config = loadAiConfig(env)
const view = publicAiConfig(config)
report.config = view
step('AI mode', config.mode === 'live' ? 'PASS' : 'WARN', { note: `CAPX_AI_MODE=${config.mode}${config.mode !== 'live' ? ' (set live to enable paid calls)' : ''}` })
step('Google Cloud project', config.project ? 'PASS' : 'FAIL', { note: config.project ? `configured (${view.project}), location ${config.location}` : 'set CAPX_GCP_PROJECT' })
for (const error of config.priceErrors) step('Price configuration', 'FAIL', { note: error })
for (const stage of view.stages) {
  step(`Stage ${stage.stage} (${stage.promptId}@${stage.promptVersion})`, stage.mode === 'live' ? 'PASS' : 'WARN', {
    note: stage.mode === 'live' ? `${stage.model}, reserve ${(stage.reservationMicrodollars / 1e6).toFixed(4)} USD per call, price verified ${stage.priceVerifiedOn}`
      : stage.mode === 'fixture' ? `labelled synthetic fixture transport (not a model); ${stage.modelEnv}=${stage.model ?? 'unset'}`
      : `${stage.modelEnv}: ${stage.reason}`,
  })
}
step('ElevenLabs', 'PASS', { note: `${config.elevenLabs.mode}: ${config.elevenLabs.reason}` })

// 2. Credentials
const adc = createAdcTokenProvider({ env })
const identity = await adc.describe()
report.identity = identity
step('Credentials source', identity.source === 'none' || identity.source === 'error' ? 'FAIL' : 'PASS', {
  note: identity.source === 'none' ? 'no ADC file; run `gcloud auth application-default login` or set GOOGLE_APPLICATION_CREDENTIALS' : `${identity.source}${identity.subject ? ' · ' + identity.subject : ''}${identity.code ? ' · ' + identity.code : ''}`,
})
let token = null
if (flag('--identity') || flag('--discover') || smokeStages.length) {
  try {
    token = await adc.getAccessToken({ signal: AbortSignal.timeout(15_000) })
    step('Access token', 'PASS', { note: 'minted in memory (not printed or stored)' })
  } catch (error) {
    step('Access token', 'FAIL', { note: error.code ?? 'ADC_ERROR' })
  }
} else step('Access token', 'SKIP', { note: 'add --identity to mint one' })

// 3. Model discovery: never assume a model ID exists.
if (flag('--discover')) {
  if (!token) step('Model discovery', 'SKIP', { note: 'needs a token' })
  else {
    const models = [...new Set(view.stages.map((stage) => stage.model).filter(Boolean))]
    const host = config.location === 'global' ? 'aiplatform.googleapis.com' : `${config.location}-aiplatform.googleapis.com`
    report.models = {}
    for (const model of models) {
      try {
        const response = await fetch(`https://${host}/v1beta1/publishers/google/models/${encodeURIComponent(model)}`, {
          headers: { authorization: `Bearer ${token}`, 'x-goog-user-project': config.project ?? '' }, redirect: 'error', signal: AbortSignal.timeout(15_000) })
        const body = response.ok ? await response.json() : null
        report.models[model] = { status: response.status, versionId: body?.versionId ?? null, launchStage: body?.launchStage ?? null }
        step(`Model ${model}`, response.ok ? 'PASS' : 'FAIL', { note: response.ok ? `found (${body?.launchStage ?? 'stage unknown'})` : `HTTP ${response.status}; check the ID, region and project access` })
      } catch (error) {
        step(`Model ${model}`, 'FAIL', { note: error.name })
      }
    }
    if (!models.length) step('Model discovery', 'WARN', { note: 'no CAPX_MODEL_* variables are set' })
  }
}

// 4. Budgeted live smoke with synthetic inputs, then a cached replay that must not reserve again.
if (smokeStages.length) {
  const limit = Number(env.CAPX_SMOKE_MAX_MICRODOLLARS ?? 250_000)
  const unknown = smokeStages.filter((stage) => !PROMPTS[stage] || !['A1', 'A2', 'A3', 'MENTOR'].includes(stage))
  const planned = smokeStages.reduce((sum, stage) => sum + (config.stages[stage]?.reservationMicrodollars ?? 0) * 4, 0)
  if (unknown.length) step('Live smoke', 'FAIL', { note: `smoke supports A1, A2, A3 and MENTOR; not ${unknown.join(', ')}` })
  else if (smokeStages.some((stage) => config.stages[stage].mode !== 'live')) step('Live smoke', 'FAIL', { note: `not live-configured: ${smokeStages.filter((stage) => config.stages[stage].mode !== 'live').join(', ')}` })
  else if (!flag('--yes-spend')) step('Live smoke', 'SKIP', { note: `would reserve up to ${(planned / 1e6).toFixed(4)} USD; add --yes-spend to run` })
  else if (config.mode !== 'live') step('Live smoke', 'FAIL', { note: 'set CAPX_AI_MODE=live' })
  else if (!Number.isSafeInteger(limit) || limit < 1 || planned > limit) step('Live smoke', 'FAIL', { note: `planned reservation ${(planned / 1e6).toFixed(4)} USD exceeds CAPX_SMOKE_MAX_MICRODOLLARS or the ceiling is invalid` })
  else if (!env.DATABASE_URL) step('Live smoke', 'FAIL', { note: 'DATABASE_URL is required so the ledger can reserve' })
  else {
    const db = openDatabase(env.DATABASE_URL)
    try {
      const ledger = createBudgetLedger(db, budgetConfig(env))
      const before = await ledger.summary('capx-activation-smoke')
      const client = createAiClient({ db, ledger, getAccessToken: (options) => adc.getAccessToken(options) })
      const capabilities = getCapabilities()
      const assessments = getAssessmentCatalog()
      const source = 'Synthetic DEMO profile. Debug failed payments in Node.js and read logs to reconstruct each incident. Build REST APIs that handle duplicate webhooks with an idempotency key. Handle retries with backoff. We use Temporal for workflows.'
      const compiled = compileWorkProfile({ title: 'Synthetic smoke', jobDescription: source }, capabilities)
      const role = { id: 'role-smoke', title: 'Synthetic smoke', requirements: compiled.requirements, sourceText: compiled.sourceText }
      const { course } = buildCourse({ role, capabilities, assessments, version: 1, courseId: 'course-smoke' })
      const unit = course.modules.flatMap((module) => module.units).find((item) => item.capabilityIds.includes('payments-idempotency'))
      const contexts = {
        A1: { sourceText: compiled.sourceText, capabilities, compiledCapabilityIds: compiled.capabilityIds },
        A2: { role, course, assessments }, A3: { course, deterministicFindings: [] },
        MENTOR: { unit, question: 'Why does a retry repeat the same event ID?' },
      }
      report.smoke = []
      for (const stage of smokeStages) {
        for (const pass of ['first', 'replay']) {
          const started = Date.now()
          try {
            const result = await client.invoke({ stage, context: contexts[stage], courseId: 'capx-activation-smoke', signal: AbortSignal.timeout(120_000) })
            report.smoke.push({ stage, pass, mode: result.mode, status: result.status, ms: Date.now() - started, errors: result.errors?.slice(0, 5) ?? [] })
            step(`Smoke ${stage} (${pass})`, result.status === 'succeeded' && (pass === 'first' ? result.mode === 'live' : result.mode === 'cached') ? 'PASS' : 'FAIL',
              { note: `${result.mode}/${result.status} in ${Date.now() - started} ms` })
          } catch (error) {
            report.smoke.push({ stage, pass, error: error.code ?? error.name })
            step(`Smoke ${stage} (${pass})`, 'FAIL', { note: error.code ?? error.name })
            break
          }
        }
      }
      const after = await ledger.summary('capx-activation-smoke')
      report.budget = { committedBefore: before.committedMicrodollars, committedAfter: after.committedMicrodollars, estimatedAfter: after.estimatedMicrodollars,
        historicalCommitted: after.historicalCommittedMicrodollars, totalCommitted: after.totalCommittedMicrodollars,
        remaining: after.remainingMicrodollars, actualBilling: 'not available from the ledger; read Cloud Billing reports' }
      step('Reservations recorded', 'PASS', { note: `committed ${(before.committedMicrodollars / 1e6).toFixed(4)} → ${(after.committedMicrodollars / 1e6).toFixed(4)} USD; estimated ${(after.estimatedMicrodollars / 1e6).toFixed(4)} USD` })
    } finally {
      await db.close()
    }
  }
}

if (flag('--budget') || flag('--voice-smoke')) {
  if (!env.DATABASE_URL) step('Provider ledger', 'FAIL', { note: 'Use the migrated release DATABASE_URL.' })
  else {
    const db = openDatabase(env.DATABASE_URL)
    try {
      if (flag('--budget')) {
        report.ledger = await createBudgetLedger(db, budgetConfig(env)).summary()
        step('Release ledger', 'PASS', { note: `$${(report.ledger.totalCommittedMicrodollars / 1e6).toFixed(6)} committed, including audited history.` })
      }
      if (flag('--voice-smoke')) {
        const voice = createTimedNarration({ db, env })
        const account = await voice.subscription()
        report.voice = { ...await voice.summary(), account }
        step('ElevenLabs subscription', account.noOverage ? 'PASS' : 'FAIL', {
          note: `${account.remainingCredits} included credits reported, ${account.noOverage ? 'overage disabled' : 'overage status blocks synthesis'}. Read-only check.`,
        })
      }
    } catch (error) {
      step('Provider checks', 'FAIL', { note: error.code ?? 'PROVIDER_CHECK_FAILED' })
    } finally {
      await db.close()
    }
  }
}

const dir = resolve(import.meta.dirname, '../../outputs/capx-activation')
await mkdir(dir, { recursive: true })
const file = resolve(dir, `activation-${report.at.replace(/[:.]/g, '-')}.json`)
await writeFile(file, JSON.stringify(report, null, 2) + '\n')
console.log(`\nReport (no secrets): ${file}`)
process.exitCode = report.steps.some((item) => item.status === 'FAIL') ? 1 : 0
