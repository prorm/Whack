// Reel Generation Factory CLI. Every model call goes through the existing staged AI client: input guard, prompt lock,
// verified price record, per-provider budget reservation in capx_intel.cost_ledger, bounded repair and an invocation
// record. Fixture mode needs no credentials and is labelled as such everywhere.
//
//   node scripts/capx/reel_factory.mjs benchmark [--run=<id>] [--writers=RW1,RW2] [--concepts=a,b] [--formats=clean,roast,pov] [--max-repairs=6]
//       Writes candidate scripts on identical fact packs, critiques each with the other model family, repairs flagged
//       scenes (at most two rounds per script, a global cap on repair calls), and stores everything for the blinded
//       human selection at gate H2 (#/reel-review). Nothing is approved and nothing is shown to learners.
//   node scripts/capx/reel_factory.mjs promote --run=<id> [--render] [--reviewer=<id>] [--hooks]
//       Registers the candidates a human selected at H2 as reel variants pending review (gate H3). With --hooks it also
//       asks for five alternative hooks per selected script (paid in live mode).
//   node scripts/capx/reel_factory.mjs report --run=<id>
//       Writes the benchmark report: candidates, Layer A status, critic scores, usage and critic-vs-human agreement.
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { CONCEPTS } from '../../app/src/capx/motion/concepts.ts'
import { rngFor } from '../../app/src/capx/motion/rng.ts'
import { checkVariant } from '../../app/src/capx/motion/variants.ts'
import { createAdcTokenProvider } from './intelligence/ai/adc.mjs'
import { createAiClient } from './intelligence/ai/client.mjs'
import { PROMPTS } from './intelligence/ai/prompts.mjs'
import { readableScript, REEL_CONTRACTS, specFromReelDraft } from './intelligence/ai/reel-stages.mjs'
import { loadEnvironment } from './platform/config.mjs'
import { migrate, openDatabase } from './platform/db.mjs'
import { registerVariant } from './experience/reels.mjs'
import { reelRender } from './reel_media.mjs'

loadEnvironment()
const [command, ...rest] = process.argv.slice(2)
const flags = Object.fromEntries(rest.filter((arg) => arg.startsWith('--')).map((arg) => { const [key, value = '1'] = arg.slice(2).split('='); return [key, value] }))
const list = (value, fallback) => (value ? value.split(',').map((item) => item.trim()).filter(Boolean) : fallback)
const MISCONCEPTION = { 'payments.cumulative-refunds': 'mc.refund-vs-capture-only', 'payments.duplicate-retries': 'mc.retry-is-new-payment', 'payments.capped-backoff': 'mc.backoff-uncapped' }
const CRITIC_FOR = { RW1: 'RC2', RW2: 'RC1' }
const TONE = { clean: 0, roast: 1, pov: 1 }
const outputRoot = resolve(process.env.CAPX_REEL_FACTORY_DIR ?? join(process.env.CAPX_MEDIA_DIR ?? 'outputs/capx-media', '..', 'factory'))

const db = openDatabase(process.env.DATABASE_URL)
await migrate(db)
const adc = createAdcTokenProvider({ env: process.env })
const client = createAiClient({ db, getAccessToken: ({ signal } = {}) => adc.getAccessToken({ signal }) })
const config = client.configuration()
// The owner-approved spend for this work (H0). The provider ledgers reserve the worst case per call and keep the
// reservation as committed; this guard additionally stops before the settled estimate plus the next worst-case
// reservation could pass the approval, so actual spend stays within it whatever the provider caps are.
const APPROVED = Number(process.env.CAPX_REEL_APPROVED_MICRODOLLARS ?? 0)
async function assertWithinApproval(stage) {
  if (config.stages[stage].mode !== 'live') return
  if (!(APPROVED > 0)) throw new Error('Set CAPX_REEL_APPROVED_MICRODOLLARS to the owner-approved spend before a live run.')
  const { rows: [used] } = await db.query(`SELECT COALESCE(sum(CASE WHEN state = 'estimated' THEN estimated_microdollars ELSE reserved_microdollars END), 0)::bigint AS spent
    FROM capx_intel.cost_ledger WHERE course_id = 'reel-benchmark'`)
  const next = config.stages[stage].reservationMicrodollars ?? 0
  if (Number(used.spent) + next > APPROVED) throw Object.assign(new Error(`Approved spend reached: ${(Number(used.spent) / 1e6).toFixed(4)} USD used, next call could cost up to ${(next / 1e6).toFixed(4)} USD.`), { code: 'APPROVAL_EXHAUSTED' })
}
const modelOf = (stage) => config.stages[stage].mode === 'fixture' ? 'fixture:synthetic' : config.stages[stage].model
const promptVersionOf = (stage) => `${PROMPTS[stage].id}:${PROMPTS[stage].version}`

try {
  if (command === 'benchmark') await benchmark()
  else if (command === 'promote') await promote()
  else if (command === 'report') await report()
  else throw new Error('Use benchmark, promote or report.')
} finally {
  await db.close()
}

async function benchmark() {
  const writers = list(flags.writers, ['RW1', 'RW2'])
  const concepts = list(flags.concepts, Object.keys(CONCEPTS))
  const formats = list(flags.formats, ['clean', 'roast', 'pov'])
  for (const stage of [...writers, ...writers.map((writer) => CRITIC_FOR[writer])]) {
    const entry = config.stages[stage]
    if (entry.mode === 'unavailable') throw new Error(`${stage} is unavailable: ${entry.reason}`)
  }
  const mode = config.stages[writers[0]].mode === 'live' ? 'live' : 'fixture'
  const runId = flags.run ?? `bench-${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 6)}`
  await db.query(`INSERT INTO capx_core.reel_benchmark_runs (id, mode, writers, critics, notes) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
    [runId, mode, JSON.stringify(writers.map((stage) => ({ stage, model: modelOf(stage), provider: config.stages[stage].provider, promptVersion: promptVersionOf(stage) }))),
      JSON.stringify(writers.map((stage) => ({ for: stage, stage: CRITIC_FOR[stage], model: modelOf(CRITIC_FOR[stage]), provider: config.stages[CRITIC_FOR[stage]].provider }))),
      `${concepts.length} concepts × ${formats.length} formats × ${writers.length} writers on identical fact packs.`])
  let repairBudget = Number(flags['max-repairs'] ?? 6)
  const jobs = concepts.flatMap((conceptId) => formats.flatMap((format) => writers.map((stage) => ({ conceptId, format, stage }))))
  // Blind labels are shuffled so neither the order nor the label reveals the writer.
  // Blind labels are shuffled per run; a resumed run hands out only labels not yet used.
  const { rows: usedRows } = await db.query('SELECT blind_label FROM capx_core.reel_benchmark_candidates WHERE run_id=$1', [runId])
  const used = new Set(usedRows.map((row) => row.blind_label))
  const pool = shuffle(Array.from({ length: Math.max(18, jobs.length + used.size) }, (_, index) => `${String.fromCharCode(65 + Math.floor(index / 9))}${(index % 9) + 1}`), rngFor(`labels:${runId}`)).filter((label) => !used.has(label))
  for (const job of jobs) {
    const { rows: [done] } = await db.query('SELECT id, status, spec, critic, usage, invocation_ids FROM capx_core.reel_benchmark_candidates WHERE run_id=$1 AND concept_id=$2 AND format=$3 AND writer_stage=$4', [runId, job.conceptId, job.format, job.stage])
    if (done && done.status === 'valid' && !done.critic) {
      // A resumed run critiques a valid script whose critic call failed earlier; the writer is not called again.
      const extra = { usage: done.usage, invocations: done.invocation_ids }
      const critic = await critique(done.spec, job.stage, async (call) => { extra.invocations.push(call.invocationId); return call })
      if (critic) await db.query('UPDATE capx_core.reel_benchmark_candidates SET critic=$2, invocation_ids=$3 WHERE id=$1', [done.id, JSON.stringify(critic), JSON.stringify(extra.invocations)])
      console.log(`${job.conceptId} ${job.format} ${job.stage}: critic ${critic ? critic.total : 'unavailable'} (resumed)`)
      continue
    }
    if (done) { console.log(`${job.conceptId} ${job.format} ${job.stage}: already done`); continue }
    const result = await writeOne(job, () => repairBudget > 0 ? (repairBudget--, true) : false)
    const label = pool.shift()
    await db.query(`INSERT INTO capx_core.reel_benchmark_candidates (id, run_id, blind_label, concept_id, misconception_id, format, tone_level, writer_stage, model, prompt_version,
        status, spec, errors, critic, critic_stage, critic_model, repairs, fallback, usage, invocation_ids)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
    [randomUUID(), runId, label, job.conceptId, MISCONCEPTION[job.conceptId], job.format, TONE[job.format], job.stage, modelOf(job.stage), promptVersionOf(job.stage),
      result.status, result.spec ? JSON.stringify(result.spec) : null, JSON.stringify(result.errors), result.critic ? JSON.stringify(result.critic) : null, CRITIC_FOR[job.stage],
      modelOf(CRITIC_FOR[job.stage]), result.repairs, result.fallback, JSON.stringify(result.usage), JSON.stringify(result.invocations)])
    console.log(`${label} ${job.conceptId} ${job.format} ${job.stage}: ${result.status}${result.critic ? ` critic ${result.critic.total}` : ''}${result.repairs ? ` repairs ${result.repairs}` : ''}`)
  }
  await db.query('UPDATE capx_core.reel_benchmark_runs SET finished_at = now() WHERE id = $1', [runId])
  console.log(`Run ${runId} finished. Open #/reel-review as a mentor for the blinded H2 selection.`)
  await report(runId)
}

async function writeOne({ conceptId, format, stage }, takeRepair) {
  const context = { conceptId, misconceptionId: MISCONCEPTION[conceptId], format, toneLevel: TONE[format], model: modelOf(stage), promptVersion: promptVersionOf(stage) }
  const usage = { inputTokens: 0, outputTokens: 0, estimatedMicrodollars: 0, calls: 0 }
  const invocations = []
  const track = async (call) => {
    const { rows: [record] } = await db.query('SELECT usage FROM capx_intel.ai_invocations WHERE id=$1', [call.invocationId])
    for (const key of ['inputTokens', 'outputTokens', 'estimatedMicrodollars']) usage[key] += Number(record?.usage?.[key] ?? 0)
    usage.calls++
    invocations.push(call.invocationId)
    return call
  }
  let writer
  try { await assertWithinApproval(stage); writer = await track(await client.invoke({ stage, context, courseId: 'reel-benchmark' })) } catch (error) {
    if (error.code === 'APPROVAL_EXHAUSTED') throw error
    if (error.invocationId) invocations.push(error.invocationId)
    return { status: 'unavailable', errors: [String(error.message).slice(0, 300)], usage, invocations, repairs: 0, fallback: null }
  }
  if (writer.status !== 'succeeded') return { status: 'rejected', errors: writer.errors ?? [writer.reason], usage, invocations, repairs: 0, fallback: fallbackFor(conceptId, format) }
  let output = writer.output
  let spec = writer.semantic.spec
  let critic = await critique(spec, stage, track)
  let repairs = 0
  // Scene-level repair: only the flagged scenes are rewritten; every other scene is kept byte for byte.
  while (critic && critic.total < 80 && repairs < 2 && critic.issues.some((issue) => issue.severity === 'major') && takeRepair()) {
    const flagged = [...new Set(critic.issues.filter((issue) => issue.severity === 'major').map((issue) => issue.sceneId))]
    const repair = { scenes: flagged, issues: critic.issues.filter((issue) => flagged.includes(issue.sceneId)), previous: output }
    let rewritten
    try { await assertWithinApproval(stage); rewritten = await track(await client.invoke({ stage, context: { ...context, repair }, courseId: 'reel-benchmark' })) } catch { break }
    repairs++
    if (rewritten.status !== 'succeeded') break
    const merged = { ...output, scenes: output.scenes.map((scene) => flagged.includes(scene.id) ? rewritten.output.scenes.find((item) => item.id === scene.id) ?? scene : scene) }
    const checked = REEL_CONTRACTS[stage].validate(merged, context)
    if (!checked.ok) continue
    output = merged
    spec = checked.spec
    critic = await critique(spec, stage, track)
  }
  return { status: 'valid', spec, errors: [], critic, usage, invocations, repairs, fallback: null }
}

async function critique(spec, writerStage, track) {
  try {
    await assertWithinApproval(CRITIC_FOR[writerStage])
    const result = await track(await client.invoke({ stage: CRITIC_FOR[writerStage], context: { spec }, courseId: 'reel-benchmark' }))
    return result.status === 'succeeded' ? result.output : null
  } catch { return null }
}

/** Never a silent fallback: a rejected script names the authored golden reel that stands in, if there is one. */
function fallbackFor(conceptId, format) {
  return conceptId === 'payments.cumulative-refunds' ? `authored golden reel reel-refunds-${format} (labelled authored, not model output)` : 'none: no authored exemplar for this concept'
}

function shuffle(items, rng) {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]] }
  return copy
}

async function promote() {
  const runId = flags.run
  if (!runId) throw new Error('Name the benchmark run with --run=<id>.')
  if (!/^[a-z0-9][a-z0-9-]{2,100}$/u.test(runId)) throw new Error('Use a valid benchmark run ID.')
  const { rows: [run] } = await db.query('SELECT mode, finished_at FROM capx_core.reel_benchmark_runs WHERE id=$1', [runId])
  if (run?.mode !== 'live' || !run.finished_at) throw new Error('Promotion requires a finished live benchmark.')
  const { rows: votes } = await db.query(`SELECT * FROM capx_core.reel_benchmark_votes WHERE run_id=$1 AND actor_kind='human'
    AND ($2::text IS NULL OR reviewer_id::text=$2) ORDER BY created_at`, [runId, flags.reviewer ?? null])
  if (!votes.length) throw new Error('No human H2 selection is recorded for this run. A mentor selects the best three at #/reel-review first.')
  if (votes.length !== 1 || new Set(votes[0].selected).size !== 3) throw new Error('Select one reviewer’s three choices with --reviewer=<id>.')
  const selected = votes[0].selected
  const out = join(outputRoot, runId, 'selected')
  await mkdir(out, { recursive: true })
  const renderer = resolve(import.meta.dirname, '../../remotion/scripts/reel.mjs')
  const qa = resolve(import.meta.dirname, '../../remotion/scripts/reel_qa.mjs')
  const { motionMediaDir } = await import('./motion_media.mjs')
  const media = motionMediaDir()
  for (const id of selected) {
    const { rows: [candidate] } = await db.query("SELECT * FROM capx_core.reel_benchmark_candidates WHERE id=$1 AND run_id=$2 AND status='valid'", [id, runId])
    if (!candidate) throw new Error('A selected candidate no longer matches the benchmark.')
    const meta = { conceptId: candidate.concept_id, misconceptionId: candidate.misconception_id, format: candidate.format, toneLevel: candidate.tone_level,
      editorialPrior: candidate.critic ? candidate.critic.total / 100 : 0.6 }
    const hash = await registerVariant(db, candidate.spec, meta)
    const specPath = join(out, `${candidate.spec.id}.${hash}.json`)
    await writeFile(specPath, JSON.stringify(candidate.spec, null, 2) + '\n')
    console.log(`${candidate.blind_label}: ${candidate.spec.id} (${hash}) pending human review (H3). Spec: ${specPath}`)
    const metaArgs = [`--concept=${meta.conceptId}`, `--misconception=${meta.misconceptionId}`, `--format=${meta.format}`, `--tone=${meta.toneLevel}`]
    if (flags.render && !await reelRender(candidate.spec.id, hash, { requireQa: true })) {
      execFileSync(process.execPath, [renderer, 'render', specPath], { stdio: 'inherit', env: { ...process.env, CAPX_MEDIA_DIR: media } })
      const render = await reelRender(candidate.spec.id, hash)
      if (!render) throw new Error('The new preview did not match its render manifest.')
      execFileSync(process.execPath, [qa, specPath, ...metaArgs, `--video=${render.video.path}`], { stdio: 'inherit', env: { ...process.env, CAPX_MEDIA_DIR: media } })
    }
    console.log(`Layer A parameters: ${metaArgs.join(' ')}`)
    if (flags.hooks) {
      await assertWithinApproval('RH')
      const hooks = await client.invoke({ stage: 'RH', context: { spec: candidate.spec }, courseId: 'reel-benchmark' })
      console.log(`  hooks (${hooks.mode}): ${(hooks.output?.hooks ?? []).map((hook) => hook.text).join(' | ')}`)
    }
  }
}

async function report(runId = flags.run) {
  if (!runId) throw new Error('Name the run with --run=<id>.')
  const { rows: [run] } = await db.query('SELECT * FROM capx_core.reel_benchmark_runs WHERE id=$1', [runId])
  const { rows: candidates } = await db.query('SELECT * FROM capx_core.reel_benchmark_candidates WHERE run_id=$1 ORDER BY concept_id, format, writer_stage', [runId])
  const { rows: votes } = await db.query('SELECT * FROM capx_core.reel_benchmark_votes WHERE run_id=$1', [runId])
  const { rows: ledger } = await db.query(`SELECT provider, model, count(*)::int AS calls, COALESCE(sum(estimated_microdollars),0)::bigint AS estimated, COALESCE(sum(reserved_microdollars),0)::bigint AS reserved
    FROM capx_intel.cost_ledger WHERE course_id = 'reel-benchmark' GROUP BY provider, model ORDER BY provider, model`)
  const human = votes.filter((vote) => vote.actor_kind === 'human')
  const agreement = agreementOf(candidates, human)
  const lines = [`# Reel benchmark ${runId}`, '', `Mode: **${run.mode}**${run.mode === 'fixture' ? ' (synthetic fixture outputs)' : ''}. ${candidates.length} scripts across ${new Set(candidates.map(row => row.concept_id)).size} concepts, ${new Set(candidates.map(row => row.format)).size} formats and ${new Set(candidates.map(row => row.writer_stage)).size} writers.`, '',
    '| Label | Concept | Format | Writer | Status | Critic | Repairs | Tokens in/out | Est. USD |', '|---|---|---|---|---|---|---|---|---|',
    ...candidates.map((c) => `| ${c.blind_label} | ${c.concept_id.replace('payments.', '')} | ${c.format} | ${c.writer_stage} ${c.model ?? ''} | ${c.status}${c.errors.length ? ` (${c.errors.length} errors)` : ''} | ${c.critic?.total ?? '-'} | ${c.repairs} | ${c.usage.inputTokens ?? 0}/${c.usage.outputTokens ?? 0} | ${((c.usage.estimatedMicrodollars ?? 0) / 1e6).toFixed(4)} |`),
    '', '## Ledger (capx_intel.cost_ledger, course reel-benchmark)', '', '| Provider | Model | Calls | Estimated USD | Reserved USD |', '|---|---|---|---|---|',
    ...ledger.map((row) => `| ${row.provider} | ${row.model} | ${row.calls} | ${(Number(row.estimated) / 1e6).toFixed(4)} | ${(Number(row.reserved) / 1e6).toFixed(4)} |`),
    '', '## Human selection (H2)', '', human.length ? `${human.length} human reviewer selection(s) recorded.` : 'Pending: no human selection yet. Nothing has been promoted.',
    '', '## Critic vs human', '', agreement]
  const dir = join(outputRoot, runId)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'BENCHMARK.md'), lines.join('\n') + '\n')
  await writeFile(join(dir, 'candidates.json'), JSON.stringify(candidates.map((c) => ({ ...c, script: c.spec ? readableScript(c.spec) : null,
    checks: c.spec ? checkVariant(c.spec, { schema: 'capable.reel-variant/1', artifactHash: '', lessonId: c.spec.id, familyId: '', conceptId: c.concept_id, misconceptionId: c.misconception_id,
      format: c.format, toneLevel: c.tone_level, characters: [], factPackHash: '', predictionHash: '', transferPoolId: '', editorialPrior: 0 }).filter((error) => !/sidecar/.test(error)) : null })), null, 2))
  console.log(`Report → ${join(dir, 'BENCHMARK.md')}`)
}

/** Spearman rank correlation between critic totals and human ratings (1–5), over candidates both scored. */
function agreementOf(candidates, votes) {
  if (!votes.length) return 'Pending: needs human ratings. The critic is advisory and has not been validated yet.'
  const rated = candidates.filter((c) => c.critic && votes.some((vote) => vote.ratings?.[c.id] !== undefined))
  if (rated.length < 3) return `Insufficient data: ${rated.length} script(s) rated by both the critic and a human.`
  const human = rated.map((c) => votes.reduce((sum, vote) => sum + Number(vote.ratings?.[c.id] ?? 0), 0) / votes.filter((vote) => vote.ratings?.[c.id] !== undefined).length)
  const critic = rated.map((c) => c.critic.total)
  const rank = (values) => values.map((value) => (values.filter((other) => other < value).length + 1 + values.filter((other) => other <= value).length) / 2)
  const a = rank(critic), b = rank(human)
  const mean = (values) => values.reduce((n, value) => n + value, 0) / values.length
  const ma = mean(a), mb = mean(b)
  const cov = a.reduce((n, value, i) => n + (value - ma) * (b[i] - mb), 0)
  const rho = cov / Math.sqrt(a.reduce((n, value) => n + (value - ma) ** 2, 0) * b.reduce((n, value) => n + (value - mb) ** 2, 0) || 1)
  return `Spearman ρ = ${rho.toFixed(2)} between critic totals and mean human ratings over n = ${rated.length} scripts from ${votes.length} human reviewer(s). Small n: treat as indicative only.`
}

export { specFromReelDraft }
