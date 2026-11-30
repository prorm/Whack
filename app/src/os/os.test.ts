import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CAPABILITIES, CAP, closure } from './taxonomy.ts'
import { blueprint, compileRequirement, diffBlueprint, simulationMatch } from './compiler.ts'
import { CHANGE_PRESET, SEED_REQUIREMENTS, coverage, opportunitiesFrom } from './market.ts'
import { evidenceFrom } from './evidence.ts'
import { planPath, unlocks } from './path.ts'
import { CODE_VERSION, PRACTICE_VARIANT, VARIANTS, VERIFIED_VARIANTS, runSuite, starterCode, testCases, verifiedVariant, type VariantId } from './codelab.ts'
import { DATA_VARIANTS, gradeData, ledgerFor, solveData } from './datalab.ts'
import { DAY } from '../flux/memory.ts'
import { recall } from './recall.ts'
import { gradeViva, vivaKeyterms } from './viva.ts'
import { SERVICE_FILES, bundleService, changedFiles, incidentOrder, pinnedRootCause, rootCauseLines, serviceLog, serviceReference, serviceStarter, validService } from './codelab.ts'
import { FILM_JD, aaravEvidence } from './aarav.ts'
import { stallRadar } from './path.ts'
import { recordDecision, verifyAudit } from './audit.ts'

const none = () => ({ state: 'not_started' as const })
/** A CodeLab receipt as the server signs it: every check with the capabilities it tests. */
const codeReceipt = (passed: boolean, at: number, extra: { report?: string } = {}) => ({ kind: 'code', passed, at, ...extra,
  tests: testCases(verifiedVariant(7), 7).map((c) => ({ name: c.name, hidden: c.hidden, pass: passed, capabilities: c.capabilities })) })

test('graph: every prerequisite exists, there are no cycles, every capability has proof or says it has none', () => {
  for (const c of CAPABILITIES) {
    for (const p of c.prereqs) assert.ok(CAP[p], `${c.id} → missing ${p}`)
    assert.ok(c.proof.label.length > 3)
    if (c.hazardous) assert.ok(['arena', 'in_person'].includes(c.proof.kind), `${c.id} hazardous proof must be supervised or simulated`)
  }
  assert.doesNotThrow(() => closure(CAPABILITIES.map((c) => c.id)))
  const order = closure(['ci-cd'])
  assert.ok(order.indexOf('linux') < order.indexOf('containers') && order.indexOf('containers') < order.indexOf('ci-cd'))
})

test('compiler: the backend employers normalise to one shared foundation with employer branches', () => {
  const paylane = compileRequirement(SEED_REQUIREMENTS[0].text).matched.map((m) => m.id)
  for (const id of ['api-debugging', 'regression-testing', 'incident-report', 'payments-idempotency', 'sql']) assert.ok(paylane.includes(id), id)
  const b = blueprint(SEED_REQUIREMENTS.filter((r) => r.cluster === 'backend'))
  for (const id of ['programming', 'http-apis', 'api-debugging', 'incident-response', 'log-analysis']) assert.ok(b.shared.includes(id), `shared ${id}`)
  assert.deepEqual(b.branches.find((x) => x.req.orgId === 'kiranacart')?.ids, ['git'])
  assert.ok(b.branches.find((x) => x.req.orgId === 'metroledger')!.ids.includes('reconciliation'))
  const one = SEED_REQUIREMENTS[0]
  const sameEmployer = blueprint([one, { ...one, id: 'another-opening' }])
  assert.equal(sameEmployer.demand['api-debugging'], 1)
  assert.ok(!sameEmployer.shared.includes('api-debugging'))
})

test('incident recall extends a remembered rule and brings a missed rule back the next day', () => {
  const first = recall(undefined, true, 0)
  const next = recall(first, true, 2 * DAY)
  const lapse = recall(next, false, next.dueAt)
  assert.ok(next.stability > first.stability)
  assert.ok(lapse.stability < next.stability)
  assert.equal(lapse.dueAt - lapse.lastAt, DAY)
  assert.ok(lapse.difficulty >= next.difficulty)
})

test('compiler: unknown tools are flagged for validation, never mapped by guesswork', () => {
  const c = compileRequirement('A junior engineer should set up Terraform for staging, write Python scripts to rotate logs, and explain outages to stakeholders.')
  assert.ok(c.unmapped.includes('Terraform'))
  assert.ok(c.matched.some((m) => m.id === 'programming'))
  assert.ok(!c.matched.some((m) => m.id === 'rooftop-design'))
  assert.equal(compileRequirement('Rest of the team handles the current queue.').matched.length, 0, 'ordinary English words are not skills')
})

test('compiler: a changed requirement adds only the new capabilities and their prerequisites', () => {
  const before = blueprint(SEED_REQUIREMENTS.filter((r) => r.cluster === 'backend'))
  const after = blueprint(SEED_REQUIREMENTS.filter((r) => r.cluster === 'backend').map((r) => r.id === CHANGE_PRESET.reqId ? { ...r, change: CHANGE_PRESET.text } : r))
  const { added, removed } = diffBlueprint(before, after)
  assert.deepEqual(added.sort(), ['ci-cd', 'containers', 'linux'])
  assert.deepEqual(removed, [])
})

test('simulation registry: CodeLab hosts the backend path; uncovered capabilities say so', () => {
  const { byLab, unhosted } = simulationMatch(['api-debugging', 'git'])
  assert.ok(byLab.get('CodeLab')!.includes('api-debugging'))
  assert.ok(unhosted.includes('git'))
})

test('evidence: only graded work counts; a passed CodeLab receipt covers its capabilities, a report waits for a human', () => {
  assert.deepEqual(evidenceFrom(none, []), {})
  const ev = evidenceFrom(none, [codeReceipt(true, 2, { report: 'Root cause: missing rounding.' })])
  assert.equal(ev['api-debugging'].state, 'evidenced')
  assert.equal(ev['incident-report'].state, 'review')
  const failed = evidenceFrom(none, [codeReceipt(false, 1)])
  assert.equal(failed['api-debugging'].state, 'failed')
  const later = evidenceFrom(none, [codeReceipt(false, 1), codeReceipt(true, 3)])
  assert.equal(later['api-debugging'].state, 'evidenced')
  const arena = evidenceFrom(none, [{ kind: 'arena', passed: true, at: 1, isolationProven: true }])
  assert.match(arena['fault-diagnosis'].level!, /simulation/)
  const flux = evidenceFrom((id) => id === 'pay.idempotency' ? { state: 'evidenced', level: 'system_assessed' } : { state: 'not_started' }, [])
  assert.equal(flux['payments-idempotency'].state, 'evidenced')
})

test('career GPS: evidence skips steps, a declared skill goes straight to proof, missing proof is honest', () => {
  const ev = evidenceFrom(none, [codeReceipt(true, 1)])
  const plan = planPath(['incident-report', 'git', 'sql'], ev, new Set(['sql']))
  const st = Object.fromEntries(plan.steps.map((s) => [s.id, s.state]))
  assert.equal(st['api-debugging'], 'proven')
  assert.equal(st['incident-report'], 'learn')
  assert.equal(st['git'], 'pending')
  assert.equal(st['sql'], 'pending')
  const fresh = planPath(['api-debugging'], {}, new Set(['programming']))
  assert.equal(fresh.steps.find((s) => s.id === 'programming')!.state, 'prove')
  assert.equal(fresh.steps.at(-1)!.id, 'api-debugging')
  assert.ok(fresh.remainingHours > 0)
})

test('exchange: coverage is a count of evidenced requirements, never a score; site safety stays in person', () => {
  const opps = opportunitiesFrom(SEED_REQUIREMENTS)
  const solar = opps.find((o) => o.id === 'o-suryodaya')!
  assert.ok(solar.supervised)
  const cov = coverage(solar, {})
  assert.equal(cov.rows.find((r) => r.id === 'site-safety')!.state, 'in_person')
  assert.equal(cov.total, cov.rows.length - 1)
  const cohort = opps.find((o) => o.commitment === 'sponsored-cohort')!
  assert.ok(cohort.requires.includes('virtualization') && cohort.requires.includes('containers'))
  const ev = evidenceFrom(none, [codeReceipt(true, 1)])
  const top = unlocks(opps, ev)
  assert.ok(top.length > 0 && top.every((u) => ev[u.id]?.state !== 'evidenced'))
})

test('codelab: the reference passes everything; each starter fails its own incident and nothing else', () => {
  for (const v of Object.keys(VARIANTS) as VariantId[]) {
    for (const seed of [1, 77, 4242, 9_000_001]) {
      const cases = testCases(v, seed)
      const starter = runSuite(starterCode(v), cases)
      assert.ok(starter.some((r) => !r.hidden && !r.pass), `${v} starter should fail a visible test`)
      assert.ok(starter.some((r) => r.hidden && !r.pass), `${v} starter should fail a hidden test`)
      assert.ok(starter.find((r) => r.name === 'A captured payment is credited once')!.pass, `${v} starter keeps the happy path`)
    }
  }
  assert.ok(!VERIFIED_VARIANTS.includes(PRACTICE_VARIANT))
  assert.equal(verifiedVariant(3), VERIFIED_VARIANTS[0])
  assert.equal(CODE_VERSION, 2)
})

test('codelab: hidden tests use fresh values per seed and hide their expectations', () => {
  const a = testCases('units', 11).filter((c) => c.hidden).map((c) => JSON.stringify(c.events))
  const b = testCases('units', 12).filter((c) => c.hidden).map((c) => JSON.stringify(c.events))
  assert.notDeepEqual(a, b)
  const res = runSuite('function handleWebhook() { return { status: 200 } }', testCases('units', 11))
  assert.ok(res.filter((r) => r.hidden).every((r) => r.got === undefined && r.expect === undefined))
  assert.ok(runSuite('this is not javascript', testCases('units', 11)).every((r) => !r.pass && r.error))
})

test('datalab: the solver passes, a typical wrong answer fails with the reason named', () => {
  for (const v of DATA_VARIANTS) for (const seed of [5, 99, 123456]) {
    const ledger = ledgerFor(v, seed)
    const right = solveData(v, seed)
    assert.equal(gradeData(v, seed, right).passed, true)
    assert.equal(gradeData(v, seed, { flagged: {} }).passed, false)
    assert.ok(ledger.length >= 12)
  }
})

test('viva: code checks the order from this trial and the broken rule, whatever words the learner uses', () => {
  const seed = 1234
  const order = incidentOrder('refund', seed)
  const digits = order.replace(/\D/g, '')
  const spoken = digits.split('').map((d) => ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][Number(d)]).join(' ')
  assert.equal(gradeViva('trap', 'refund', seed, `On ${order} the copilot ignored what was already refunded.`).named, 2)
  assert.equal(gradeViva('trap', 'refund', seed, `Order ${spoken}: it forgot the balance left after the first refund.`).named, 2)
  assert.equal(gradeViva('trap', 'refund', seed, 'It ignored what was already refunded.').named, 1)
  assert.equal(gradeViva('trap', 'refund', seed, `Order ${digits}. Looks fine to me.`).named, 1)
  assert.equal(gradeViva('trap', 'refund', seed, 'The tests passed so I shipped it.').named, 0)
  const other = [...Array(50).keys()].map((i) => seed + 3 * (i + 1)).find((s) => incidentOrder('refund', s) !== order)!
  assert.equal(gradeViva('trap', 'refund', other, `On ${order} it ignored the remaining balance.`).facts[0].named, false)
  assert.equal(gradeViva('bug', 'units', seed, `${incidentOrder('units', seed)} was not a whole number of paise; I used Math.round`).named, 2)
  assert.ok(vivaKeyterms('trap', 'refund', seed).includes(order))
  assert.ok(vivaKeyterms('trap', 'refund', seed).every((t) => t.length <= 50))
})

test('codelab service: six files that bundle into the reference; each incident breaks one file and only its own contract', () => {
  for (const seed of [1, 77, 4242, 9_000_001]) {
    for (const v of Object.keys(VARIANTS) as VariantId[]) {
      const cases = testCases(v, seed)
      assert.ok(runSuite(bundleService(serviceReference()), cases).every((r) => r.pass), `reference service passes ${v}`)
      const starter = serviceStarter(v)
      assert.equal(changedFiles(v, starter).length, 0)
      const differs = SERVICE_FILES.filter((name) => starter[name] !== serviceReference()[name])
      assert.equal(differs.length, 1, `${v} breaks exactly one file`)
      const res = runSuite(bundleService(starter), cases)
      assert.ok(res.some((r) => !r.hidden && !r.pass), `${v} service starter fails a visible test`)
      assert.ok(res.some((r) => r.hidden && !r.pass), `${v} service starter fails a hidden test`)
      assert.ok(res.find((r) => r.name === 'A captured payment is credited once')!.pass, `${v} keeps the happy path`)
      const fixed = { ...starter, [differs[0]!]: serviceReference()[differs[0]!] }
      assert.deepEqual(changedFiles(v, fixed), differs)
      assert.ok(runSuite(bundleService(fixed), cases).every((r) => r.pass))
    }
  }
  const bugFiles = new Set(VERIFIED_VARIANTS.map((v) => SERVICE_FILES.find((name) => serviceStarter(v)[name] !== serviceReference()[name])))
  assert.ok(bugFiles.size >= 3, 'the unseen bugs live in different files')
  assert.ok(validService(serviceReference()))
  assert.ok(!validService({ ...serviceReference(), 'evil.js': 'x' }))
  assert.ok(!validService({ ...serviceReference(), 'money.js': 'x'.repeat(6001) }))
  const { ['config.js']: _, ...missing } = serviceReference()
  assert.ok(!validService(missing))
  const log = serviceLog('refund', 4242)
  const order = incidentOrder('refund', 4242)
  assert.ok(log.some((line) => line.includes('ALERT') && line.includes(order)))
  assert.ok(log.length >= 12)
  assert.ok(new Set(log.join(' ').match(/ORD-\d{4}/g)).size >= 3, 'other orders appear in the noise')
  assert.deepEqual(log, [...log].sort((a, b) => a.slice(0, 8).localeCompare(b.slice(0, 8))))
})

test('codelab: pinning the root-cause line is checked against the seed, never the alert or the noise', () => {
  for (const v of Object.keys(VARIANTS) as VariantId[]) for (const seed of [5, 4242]) {
    const log = serviceLog(v, seed)
    const right = rootCauseLines(v, seed)
    assert.ok(right.length >= 1 && right.every((line) => log.includes(line) && !line.includes('ALERT')), `${v} has a pin-able line`)
    assert.equal(pinnedRootCause(v, seed, log.indexOf(right[0]!)), true)
    assert.equal(pinnedRootCause(v, seed, log.findIndex((line) => line.includes('ALERT'))), false)
    assert.equal(pinnedRootCause(v, seed, log.findIndex((line) => line.includes('healthz'))), false)
    assert.equal(pinnedRootCause(v, seed, 999), false)
    assert.equal(pinnedRootCause(v, seed, '1'), false)
  }
})

test('infralab preview: Dockerfile practice checks are deterministic and the starter fails every one', async () => {
  const { INFRA_STARTER, checkDockerfile, parseDockerfile } = await import('./infralab.ts')
  assert.ok(checkDockerfile(INFRA_STARTER).every((c) => !c.pass))
  const good = [
    '# build', 'FROM node:22.11-alpine AS build', 'WORKDIR /app', 'COPY package.json package-lock.json ./', 'RUN npm ci --omit=dev',
    'COPY . .', '', 'FROM node:22.11-alpine', 'WORKDIR /app', 'COPY --from=build /app ./', 'USER node', 'EXPOSE 8080', 'CMD ["node", "server.js"]',
  ].join('\n')
  assert.deepEqual(checkDockerfile(good).filter((c) => !c.pass).map((c) => c.id), [])
  assert.equal(checkDockerfile(good.replace('USER node', 'USER root')).find((c) => c.id === 'user')!.pass, false)
  assert.equal(checkDockerfile(good.replace('FROM node:22.11-alpine\n', 'FROM node\n')).find((c) => c.id === 'pinned')!.pass, false)
  assert.equal(checkDockerfile(good + '\nENV API_KEY=abc').find((c) => c.id === 'secrets')!.pass, false)
  assert.equal(checkDockerfile(good.replace('npm ci --omit=dev', 'npm install')).find((c) => c.id === 'cache')!.pass, false)
  assert.equal(parseDockerfile('RUN apt-get update && \\\n  apt-get install -y curl\nUSER node').length, 2)
  assert.equal(CAP['containers'].proof.kind, 'pending', 'a practice preview never makes containers awardable')
})

const descriptions = [
  ['Backend', 'Build REST services for the booking team. Write automated checks before merging each fix.', ['http-apis', 'regression-testing']],
  ['Payments', 'Investigate double billing after webhooks arrive twice. Handle retries during the overnight shift.', ['incident-response', 'payments-idempotency', 'http-apis', 'retries']],
  ['Cloud', 'Maintain Ubuntu hosts for our fulfilment service. Deploy Docker images through CI-CD after review.', ['linux', 'containers', 'ci-cd']],
  ['Data', 'Clean duplicate imports in vendor workbooks. Use SQL to deduplicate the daily feed.', ['sql', 'spreadsheets', 'data-cleaning']],
  ['Operations', 'Check cycle counts on the warehouse floor. Calculate commissions before the Friday cutoff.', ['inventory', 'percentages']],
  ['Hindi', 'स्प्रेडशीट में भुगतान का मिलान करें। डुप्लिकेट पंक्तियाँ ठीक करें।', ['spreadsheets', 'reconciliation', 'data-cleaning']],
] as const
for (const [role, description, ids] of descriptions) {
  test(role + ' job description maps to the expected graph IDs', () => {
    const compiled = compileRequirement(description)
    assert.deepEqual(compiled.matched.map(m => m.id).sort(), [...ids].sort())
    assert.equal(compiled.tasks.length, 2)
  })
}

test('film moments reproduce the script from graph data', () => {
  const jd = compileRequirement(FILM_JD)
  assert.equal(jd.tasks.length, 4)
  assert.equal(jd.matched.length, 8)
  assert.deepEqual(jd.implied, ['log-analysis'])
  const backend = SEED_REQUIREMENTS.filter(r => r.cluster === 'backend')
  const base = blueprint(backend)
  assert.equal(base.shared.length, 7)
  const delta = diffBlueprint(base, blueprint(backend.map(r => r.id === CHANGE_PRESET.reqId ? { ...r, change: CHANGE_PRESET.text } : r)))
  assert.deepEqual(delta.added, ['linux', 'containers', 'ci-cd'])
  assert.ok(delta.added.every(id => CAP[id].proof.kind === 'pending' && !aaravEvidence(5)[id]))
  const metro = opportunitiesFrom(SEED_REQUIREMENTS).find(o => o.id === 'o-metro')!
  assert.equal(stallRadar(metro, aaravEvidence(3)), 'You are 2 capabilities from Payments Support Engineer.')
})

test('audit entries commit to the decision and previous entry', async () => {
  const first = await recordDecision([], 'o-metro', 'Shortlisted')
  const both = await recordDecision(first, 'o-metro', 'Invited to practical')
  assert.equal(await verifyAudit(both), true)
  assert.equal(await verifyAudit(both.slice(1)), false)
  assert.equal(await verifyAudit([{ ...first[0], opportunity: 'other' }, both[1]]), false)
})

test('an incident mentioned independently of a report still counts', () => {
  const ids = compileRequirement('Handle an incident and write an incident report.').matched.map(m => m.id)
  assert.deepEqual(ids, ['incident-response', 'incident-report'])
})
