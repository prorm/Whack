// Bounded A2 curriculum comparison. Runs the staged compiler (A2.1 plan → A2.2 batches → A2.3 assembly) for a small,
// fixed set of model configurations on identical synthetic DEMO employer inputs and writes one JSON report.
//
//   node scripts/capx/benchmark_curriculum.mjs --offline            fixture replay, no network, no spend
//   node scripts/capx/benchmark_curriculum.mjs --yes-spend [--only <config>] [--domain payments|api]
//
// Every live call goes through the same client, guard, validators and PostgreSQL budget ledger as production.
// Anthropic spend draws only on its own approved envelope. Nothing here is published or attached to a review gate.
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { loadEnvironment } from './platform/config.mjs'
import { openDatabase } from './platform/db.mjs'
import { createAdcTokenProvider } from './intelligence/ai/adc.mjs'
import { budgetConfig, createAiClient, createMemoryAiStore } from './intelligence/ai/client.mjs'
import { loadAiConfig } from './intelligence/ai/config.mjs'
import { assembleOutline, planCurriculum, validateOutline } from './intelligence/ai/stages.mjs'
import { createBudgetLedger } from './intelligence/providers.mjs'
import { getCapabilities, getAssessmentCatalog } from './platform/registry.mjs'
import { compileWorkProfile } from './intelligence/compiler.mjs'
import { buildCourse } from './intelligence/curriculum.mjs'
import { DEMO_ROLES } from './intelligence/demo-fixtures.mjs'

loadEnvironment()
const args = process.argv.slice(2)
const offline = args.includes('--offline')
if (!offline && !args.includes('--yes-spend')) {
  console.error('Pass --offline for a fixture replay, or --yes-spend after the owner has approved the listed maximum costs.')
  process.exit(2)
}
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null
const domainFilter = args.includes('--domain') ? args[args.indexOf('--domain') + 1] : null

// Identical inputs for every configuration. Both employers are fictional DEMO organizations.
const API_ROLE = { id: 'role-demo-api-platform', orgId: 'demo-northwind-api', title: 'API Platform Engineer (DEMO)', demo: true, jobDescription: [
  'Northwind API (DEMO) runs a public REST API used by partner apps.',
  'You will authenticate every request with short-lived bearer tokens and reject expired or revoked keys with the right HTTP status.',
  'You will put a Redis cache in front of hot read endpoints and invalidate it when the underlying record changes.',
  'You will add rate limiting per API key so one noisy client cannot starve the rest, returning 429 with a Retry-After header.',
  'Debug 5xx spikes from our HTTP logs, write SQL to find which customers hit limits, and document each incident.',
  'Bonus if you have used Kong.'].join('\n') }
const DOMAINS = { payments: DEMO_ROLES.find((role) => role.id === 'role-paylane-backend'), api: API_ROLE }

const CONFIGS = {
  'opus-plan+sonnet-units': { 'A2.1': ['anthropic', 'claude-opus-5-5'], 'A2.2': ['anthropic', 'claude-sonnet-5-5'] },
  'opus-plan+haiku-units': { 'A2.1': ['anthropic', 'claude-opus-5-5'], 'A2.2': ['anthropic', 'claude-haiku-5-5'] },
  'argon-plan+hydrogen-units': { 'A2.1': ['vertex', 'gemini-4-argon'], 'A2.2': ['vertex', 'gemini-4-hydrogen'], domains: ['payments'] },
}

function envFor(config) {
  const env = { ...process.env, CAPX_AI_MODE: offline ? 'fixture' : 'live' }
  for (const [stage, key] of [['A2.1', 'CURRICULUM'], ['A2.2', 'UNITS']]) {
    env[`CAPX_PROVIDER_${key}`] = config[stage][0]
    env[`CAPX_MODEL_${key}`] = config[stage][1]
  }
  return env
}

const capabilities = getCapabilities()
const assessments = getAssessmentCatalog()
const db = offline ? null : openDatabase(process.env.DATABASE_URL)
const adc = createAdcTokenProvider({ env: process.env })
const report = { startedAt: new Date().toISOString(), mode: offline ? 'fixture-replay' : 'live', results: [] }

try {
  for (const [name, config] of Object.entries(CONFIGS)) {
    if (only && name !== only) continue
    for (const [domain, source] of Object.entries(DOMAINS)) {
      if ((domainFilter && domain !== domainFilter) || (config.domains && !config.domains.includes(domain))) continue
      const compiled = compileWorkProfile(source, capabilities)
      const role = { ...source, ...compiled, requirements: compiled.requirements }
      const { course } = buildCourse({ role, capabilities, assessments, version: 1, courseId: `benchmark-${domain}` })
      const context = { role, course, assessments }
      const env = envFor(config)
      const aiConfig = loadAiConfig(env)
      const blocked = ['A2.1', 'A2.2'].map((stage) => aiConfig.stages[stage]).find((stage) => stage.mode === 'unavailable')
      if (blocked) { report.results.push({ config: name, domain, status: 'unavailable', reason: blocked.reason }); continue }
      const client = createAiClient({ db, store: db ? undefined : createMemoryAiStore(), env, config: aiConfig,
        ledger: db ? createBudgetLedger(db, budgetConfig(env)) : null, getAccessToken: (options) => adc.getAccessToken(options) })
      const started = performance.now()
      const parts = []
      const run = async (stage, ctx) => {
        const begun = performance.now()
        try {
          const result = await client.invoke({ stage, context: ctx, courseId: `benchmark-${domain}` })
          const row = db && result.invocationId ? (await db.query('SELECT usage, reservations, attempts, latency_ms, validation FROM capx_intel.ai_invocations WHERE id=$1', [result.invocationId])).rows[0] : null
          parts.push({ stage, status: result.status, mode: result.mode, invocationId: result.invocationId, attempts: row?.attempts ?? null,
            repairs: row?.validation?.repairs ?? (result.status === 'rejected' ? 1 : 0), latencyMs: row?.latency_ms ?? Math.round(performance.now() - begun),
            estimatedMicrodollars: row?.usage?.estimatedMicrodollars ?? 0, reservedMicrodollars: (row?.reservations ?? []).reduce((sum, item) => sum + item.microdollars, 0),
            errors: result.errors ?? [] })
          return result
        } catch (error) {
          parts.push({ stage, status: 'failed', mode: error.mode ?? 'unavailable', invocationId: error.invocationId ?? null, latencyMs: Math.round(performance.now() - begun), reason: `${error.code ?? 'ERROR'}: ${String(error.message).slice(0, 200)}` })
          return { status: 'failed' }
        }
      }
      const plan = planCurriculum(context)
      const strategy = await run('A2.1', context)
      const batches = []
      if (strategy.status === 'succeeded') for (const batch of plan.batches) batches.push(await run('A2.2', { role, batch, strategy: strategy.output }))
      const complete = strategy.status === 'succeeded' && batches.length === plan.batches.length && batches.every((item) => item.status === 'succeeded')
      const outline = complete ? assembleOutline({ ...context, strategy: strategy.output, batches: batches.map((item) => item.output) }) : null
      const checked = outline ? validateOutline(outline, context) : null
      const units = outline?.units ?? []
      const mean = (values) => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0
      report.results.push({
        config: name, domain, status: checked?.ok ? 'valid' : complete ? 'invalid' : 'incomplete', units: plan.entries.length, batches: plan.batches.length,
        wallMs: Math.round(performance.now() - started), latencyMs: parts.reduce((sum, part) => sum + (part.latencyMs ?? 0), 0),
        estimatedMicrodollars: parts.reduce((sum, part) => sum + (part.estimatedMicrodollars ?? 0), 0),
        reservedMicrodollars: parts.reduce((sum, part) => sum + (part.reservedMicrodollars ?? 0), 0),
        repairs: parts.reduce((sum, part) => sum + (part.repairs ?? 0), 0), validationErrors: checked?.errors ?? [],
        metrics: outline ? { meanExplanationChars: mean(units.map((unit) => unit.lesson.explanation.length)), meanWorkedExampleChars: mean(units.map((unit) => unit.lesson.workedExample.length)),
          misconceptions: units.reduce((sum, unit) => sum + unit.misconceptions.length, 0), predictionQuestions: units.reduce((sum, unit) => sum + unit.lesson.predictionQuestions.length, 0),
          objectives: units.reduce((sum, unit) => sum + unit.objectives.length, 0), assessedObjectives: units.filter((unit) => unit.objectives[0].evidence !== 'learning-only').length,
          plannedMinutes: units.reduce((sum, unit) => sum + unit.effortMinutes, 0), modules: outline.strategy.modules.length } : null,
        parts, outline,
      })
      const last = report.results.at(-1)
      console.log(`${name} · ${domain}: ${last.status} · ${(last.latencyMs / 1000).toFixed(1)} s · est $${(last.estimatedMicrodollars / 1e6).toFixed(4)} · reserved $${(last.reservedMicrodollars / 1e6).toFixed(4)} · repairs ${last.repairs}`)
    }
  }
} finally {
  await db?.close?.()
}
report.finishedAt = new Date().toISOString()
const dir = resolve(import.meta.dirname, '../../outputs/capx-benchmark')
await mkdir(dir, { recursive: true })
const file = resolve(dir, `curriculum-${offline ? 'offline' : 'live'}-${report.startedAt.replace(/[:.]/g, '-')}.json`)
await writeFile(file, JSON.stringify(report, null, 2))
console.log('Report:', file)
