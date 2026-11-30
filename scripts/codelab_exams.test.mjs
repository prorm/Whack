import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { familyErrors, gateFamily, instantiate, learnerIncident, loadVault, provable } from './codelab_exams.mjs'
import { runSandboxed } from './codelab_runner.mjs'

const dir = new URL('../vault.example', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

test('exam vault: the public example family loads, passes every foundry gate, and is refused for proof by default', async () => {
  const families = loadVault(dir)
  assert.equal(families.length, 1)
  assert.deepEqual(provable(families), [], 'the public example is never used for proof unless explicitly allowed')
  assert.equal(provable(families, { allowExample: true }).length, 1)
  assert.deepEqual(await gateFamily(families[0], runSandboxed, { seeds: [5, 77], reruns: 3 }), [])
  assert.deepEqual(loadVault(''), [], 'no vault configured means no families')
})

test('exam vault: malformed families are rejected, and a starter that does not break anything fails the gates', async () => {
  const good = JSON.parse(readFileSync(`${dir}/codelab/example-tips.json`, 'utf8'))
  assert.deepEqual(familyErrors(good), [])
  assert.ok(familyErrors({ ...good, status: 'published' }).length > 0)
  assert.ok(familyErrors({ ...good, variants: { x: { ...good.variants.rounding, bug: { file: 'money.js', find: 'not in the file', replace: '' } } } }).length > 0)
  assert.ok(familyErrors({ ...good, hidden: good.hidden.slice(0, 1) }).length > 0)
  const harmless = { ...good, variants: { noop: { ...good.variants.rounding, bug: { file: 'money.js', find: 'function toPaise(amount) {', replace: 'function toPaise(amount) {' } } } }
  const failures = await gateFamily(harmless, runSandboxed, { seeds: [5], reruns: 2 })
  assert.ok(failures.some((f) => /passes its own repro/.test(f)))
})

test('exam vault: the learner view of an incident never carries the reference, hidden events or canary', () => {
  const family = loadVault(dir)[0]
  const inst = instantiate(family, 'retry', 42)
  assert.deepEqual(instantiate(family, 'retry', 42), inst, 'same seed, same incident')
  assert.notDeepEqual(instantiate(family, 'retry', 43).hidden, inst.hidden, 'fresh seed, fresh hidden values')
  const view = JSON.stringify(learnerIncident(family, inst, inst.visible.map(() => ({ statuses: [], ledgerCount: 0, ledgerPaise: 0, refundedPaise: 0 }))))
  assert.ok(!view.includes(family.canary))
  for (const c of inst.hidden) for (const e of c.events) assert.ok(!view.includes(e.id), 'hidden event ids stay on the server')
  assert.ok(!view.includes(family.variants.retry.bug.find.trim()), 'the fixed line is not in the starter files')
})

test('exam vault: the root-cause lines are real log lines that show the fault, never the alert that reports it', () => {
  const family = loadVault(dir)[0]
  for (const variant of Object.keys(family.variants)) {
    for (const seed of [1, 99, 4242]) {
      const inst = instantiate(family, variant, seed)
      assert.ok(inst.rootCause.length > 0)
      for (const line of inst.rootCause) {
        assert.ok(inst.log.includes(line), 'pinnable in the production log')
        assert.ok(!line.includes('ALERT'))
      }
    }
  }
})
