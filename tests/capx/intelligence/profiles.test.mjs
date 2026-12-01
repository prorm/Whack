// Generalization across three synthetic employer profiles. The deterministic compiler and curriculum builder must
// produce substantively different courses, keep unassessable tools awaiting validation, and the staged AI pipeline
// (fixture transport, labelled) must stay inside each course's own units and approved evidence.
import assert from 'node:assert/strict'
import test from 'node:test'
import { compileOutline } from './outline-fixture.mjs'
import { validateOutline } from '../../../scripts/capx/intelligence/ai/stages.mjs'
import { compareRoleGraphs, compileWorkProfile } from '../../../scripts/capx/intelligence/compiler.mjs'
import { buildCourse, validateCourse } from '../../../scripts/capx/intelligence/curriculum.mjs'
import { createAiClient, createMemoryAiStore } from '../../../scripts/capx/intelligence/ai/client.mjs'
import { loadAiConfig } from '../../../scripts/capx/intelligence/ai/config.mjs'
import { getAssessmentCatalog, getCapabilities } from '../../../scripts/capx/platform/registry.mjs'

const capabilities = getCapabilities()
const assessments = getAssessmentCatalog()
const PROFILES = [
  { id: 'role-synthetic-payments', title: 'Payments Reliability Engineer (DEMO)', jobDescription: [
    'Own the webhook consumer for card and UPI payments.',
    'Make duplicate webhooks safe with an idempotency key and handle retries with exponential backoff.',
    'Reconcile settlement files against the ledger every morning and write a regression test for each refund bug.',
    'Read production logs to reconstruct incidents.'].join('\n') },
  { id: 'role-synthetic-api', title: 'API Platform Engineer (DEMO)', jobDescription: [
    'Hey! we need someone who can keep our public REST API fast and fair.',
    'You will put a Redis cache in front of hot endpoints and add rate limiting per API key so one noisy client cannot starve the rest.',
    'Debug 5xx spikes from our HTTP logs, and write SQL to find which customers hit limits.',
    'Bonus if you have used Kong.'].join('\n') },
  { id: 'role-synthetic-cloud', title: 'Cloud Delivery Engineer (DEMO)', jobDescription: [
    'Ship services in Docker containers through a CI/CD pipeline on every merge.',
    'Use Git branches and pull requests, and keep Linux hosts patched.',
    'Provision environments with Pulumi and roll back a bad deploy within ten minutes.'].join('\n') },
]

const compiled = PROFILES.map((profile) => ({ profile, result: compileWorkProfile(profile, capabilities) }))
const courses = compiled.map(({ profile, result }) => {
  const role = { ...profile, requirements: result.requirements, sourceText: result.sourceText, version: 1 }
  return { role, ...buildCourse({ role, capabilities, assessments, version: 1, courseId: 'course-' + profile.id }) }
})
const unitCaps = (course) => new Set(course.modules.flatMap((module) => module.units).flatMap((unit) => unit.capabilityIds))

test('three novel profiles compile to distinct, valid curricula with honest unknowns', () => {
  for (const { role, course, checkpoints } of courses) {
    assert.deepEqual(validateCourse({ course, role, capabilities, assessments, checkpoints }), [], role.id)
  }
  const [payments, api, cloud] = courses.map(({ course }) => unitCaps(course))
  const jaccard = (a, b) => [...a].filter((id) => b.has(id)).length / new Set([...a, ...b]).size
  assert.ok(jaccard(payments, cloud) < 0.5, 'payments and cloud courses differ substantively')
  assert.ok(jaccard(api, cloud) < 0.6)
  assert.ok(payments.has('payments-idempotency') && payments.has('retries') && !cloud.has('payments-idempotency'))
  assert.ok(cloud.has('containers') || cloud.has('ci-cd'))
  const pending = (index) => compiled[index].result.requirements.filter((item) => !item.capabilityId).map((item) => item.quote.toLowerCase())
  assert.ok(pending(1).some((quote) => /redis|rate limit|kong/.test(quote)), 'caching and rate-limit tooling stays awaiting validation')
  assert.ok(pending(2).some((quote) => /pulumi/.test(quote)), 'an unassessable tool stays awaiting validation')
  // Casual wording and redaction masks never become requirements.
  const judge = compileWorkProfile({ title: 'API', jobDescription: PROFILES[1].jobDescription + ' Questions: hiring-demo@example.test' }, capabilities)
  const labels = judge.awaitingValidation.map((item) => item.label.toLowerCase())
  assert.ok(!labels.includes('hey') && !labels.some((label) => label.includes('redacted')), labels.join(', '))
  assert.ok(['redis', 'rate limiting', 'api gateway (kong)'].every((label) => labels.includes(label)), labels.join(', '))
  const cloudUnits = courses[2].course.modules.flatMap((module) => module.units)
  assert.ok(cloudUnits.filter((unit) => unit.capabilityIds.some((id) => ['containers', 'ci-cd', 'linux'].includes(id))).every((unit) => unit.validation !== 'validated'),
    'no unvalidated cloud capability is presented as validated')
})

test('the shared foundation and employer branches come from the three real compiled roles', () => {
  const comparison = compareRoleGraphs(compiled.map(({ profile, result }) => ({ id: profile.id, title: profile.title, requirements: result.requirements, capabilityIds: result.capabilityIds })), capabilities)
  assert.ok(comparison.sharedFoundationIds.length >= 1, JSON.stringify(comparison.sharedFoundationIds))
  assert.equal(comparison.roles.length, 3)
  assert.ok(comparison.roles.every((role) => role.branchIds.length > 0), JSON.stringify(comparison.roles))
})

test('fixture-mode A2 proposals stay inside each course and link only approved evidence', async () => {
  const client = createAiClient({ store: createMemoryAiStore(), config: loadAiConfig({ CAPX_AI_MODE: 'fixture' }) })
  for (const { role, course } of courses) {
    const { outline } = await compileOutline(client, { role, course, assessments })
    assert.ok(outline, `${role.id}: the staged outline assembled`)
    const checked = validateOutline(outline, { role, course, assessments })
    assert.equal(checked.ok, true, `${role.id}: ${checked.errors.join('; ')}`)
    const ids = new Set(course.modules.flatMap((module) => module.units).map((unit) => unit.id))
    assert.ok(outline.units.every((unit) => ids.has(unit.unitId)))
    const linked = outline.units.flatMap((unit) => unit.objectives).filter((objective) => objective.evidence !== 'learning-only')
    if (role.id === 'role-synthetic-cloud') assert.equal(linked.length, 0, 'no approved assessment covers cloud delivery, so everything is learning-only')
    else assert.ok(linked.length > 0 || role.id === 'role-synthetic-api')
  }
})
