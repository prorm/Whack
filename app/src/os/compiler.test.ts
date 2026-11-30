import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compileRequirement } from './compiler.ts'
import { SEED_REQUIREMENTS } from './market.ts'

const ids = (text: string) => compileRequirement(text).matched.map((m) => m.id).sort()
const excluded = (text: string) => compileRequirement(text).excluded.map((e) => e.id).sort()
const optional = (text: string) => compileRequirement(text).optional.map((m) => m.id).sort()

test('negation: "we do not need Docker or Linux" never makes them required', () => {
  const text = 'We do not need Docker or Linux. Build REST APIs in Node.'
  assert.deepEqual(ids(text), ['http-apis'])
  assert.deepEqual(excluded(text), ['containers', 'linux'])
})

test('negation: paraphrases before and after the skill', () => {
  const cases: [string, string[], string[]][] = [
    ["We don't need Docker. Debug production issues from logs.", ['containers'], ['containers']],
    ['No Docker experience required. Write unit tests.', ['containers'], ['containers']],
    ['Docker is not required; you will reconcile settlements in spreadsheets.', ['containers'], ['containers']],
    ['Docker, Linux and Kubernetes are not needed here. Build REST APIs.', ['containers', 'linux'], ['containers', 'linux']],
    ['Without Docker, deploy the service to Linux servers.', ['containers'], ['containers']],
    ['We are not looking for Linux administration. Reconcile payouts.', ['linux'], ['linux']],
    ['We use plain servers, not Docker. Read logs and fix bugs.', ['containers'], ['containers']],
  ]
  for (const [text, mustBeAbsent, mustBeExcluded] of cases) {
    for (const id of mustBeAbsent) assert.ok(!ids(text).includes(id), `${id} should not be required in: ${text}`)
    for (const id of mustBeExcluded) assert.ok(excluded(text).includes(id), `${id} should be excluded in: ${text}`)
  }
  assert.ok(ids('Without Docker, deploy the service to Linux servers.').includes('linux'), 'negation stops at the comma before a new duty')
})

test('negation: a negated clause does not swallow the rest of the sentence', () => {
  const text = 'We do not need you to know Docker but you must know Linux.'
  assert.deepEqual(excluded(text), ['containers'])
  assert.ok(ids(text).includes('linux'))
})

test('negation: "without introducing regressions" is a quality bar, not an exclusion', () => {
  const paylane = SEED_REQUIREMENTS.find((r) => r.id === 'r-paylane')!.text
  assert.ok(ids(paylane).includes('regression-testing'))
  assert.deepEqual(excluded(paylane), [])
})

test('optional: "a plus" and "nice to have" are not requirements', () => {
  const text = 'Build REST APIs in Node. Docker is a plus; Linux is nice to have.'
  assert.deepEqual(ids(text), ['http-apis'])
  assert.deepEqual(optional(text), ['containers', 'linux'])
})

test('negation: a skill named twice, once required, stays required', () => {
  const text = 'You will run Linux servers. Docker is not required, but Linux is.'
  assert.ok(ids(text).includes('linux'))
  assert.ok(!ids(text).includes('containers'))
})

test('negation in Hindi: "डॉकर की ज़रूरत नहीं" excludes Docker', () => {
  const text = 'डॉकर की ज़रूरत नहीं है। एपीआई त्रुटियाँ ठीक करें।'
  assert.ok(!ids(text).includes('containers'))
  assert.ok(excluded(text).includes('containers'))
})

test('negation: unknown tools inside a negated span are not reported as missing requirements', () => {
  const r = compileRequirement('We do not need Kubernetes or Terraform. Build REST APIs.')
  assert.ok(!r.unmapped.some((u) => /kubernetes|terraform/i.test(u)), JSON.stringify(r.unmapped))
})

test('simulation registry: a capability with pending proof is never listed under a live lab (SQL is not "Live")', async () => {
  const { simulationMatch } = await import('./compiler.ts')
  const { CAP, LABS } = await import('./taxonomy.ts')
  const { byLab, unhosted } = simulationMatch(['sql', 'data-insight', 'api-debugging'])
  for (const [lab, ids] of byLab) {
    for (const id of ids) assert.notEqual(CAP[id].proof.kind, 'pending', `${id} is listed under ${lab} (${LABS.find((l) => l.id === lab)?.status}) but has no validated assessment`)
  }
  assert.ok(unhosted.includes('sql'))
})
