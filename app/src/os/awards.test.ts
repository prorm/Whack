import { test } from 'node:test'
import assert from 'node:assert/strict'
import { evidenceFrom } from './evidence.ts'
import { awardsFor, MIN_CHECKS } from './awards.ts'
import { testCases, verifiedVariant } from './codelab.ts'

const none = () => ({ state: 'not_started' as const })
const passedCode = (rootCauseFound?: boolean) => {
  const seed = 41
  const tests = testCases(verifiedVariant(seed), seed).map((c) => ({ name: c.name, hidden: c.hidden, pass: true, capabilities: c.capabilities }))
  return { kind: 'code', passed: true, at: 5, variant: verifiedVariant(seed), tests, ...(rootCauseFound === undefined ? {} : { rootCause: { line: 'x', found: rootCauseFound } }) }
}

test('awards: one CodeLab fix awards only what its hidden checks test, never six capabilities', () => {
  const awarded = awardsFor(passedCode()).sort()
  assert.deepEqual(awarded, ['api-debugging', 'http-apis', 'programming'])
  for (const id of ['regression-testing', 'incident-response', 'log-analysis']) assert.ok(!awarded.includes(id), `${id} is not tested by a fix`)
})

test('awards: reading the log is awarded only when the pinned root-cause line is right', () => {
  assert.ok(awardsFor(passedCode(true)).includes('log-analysis'))
  assert.ok(awardsFor(passedCode(true)).includes('incident-response'))
  assert.ok(!awardsFor(passedCode(false)).includes('log-analysis'))
})

test('awards: a capability needs at least MIN_CHECKS hidden checks tagged with it', () => {
  const seed = 41
  const cases = testCases(verifiedVariant(seed), seed)
  const count = (id: string) => cases.filter((c) => c.hidden && c.capabilities.includes(id)).length
  for (const id of awardsFor(passedCode())) assert.ok(count(id) >= MIN_CHECKS, `${id} is tagged on ${count(id)} hidden checks`)
  assert.ok(cases.filter((c) => !c.hidden).every((c) => c.capabilities.length === 0), 'visible tests never award anything')
})

test('awards: a failed trial awards nothing, and the signed award list wins over recomputation', () => {
  assert.deepEqual(awardsFor({ ...passedCode(), passed: false }), [])
  const ev = evidenceFrom(none, [{ ...passedCode(), awards: ['api-debugging'] }])
  assert.equal(ev['api-debugging'].state, 'evidenced')
  assert.equal(ev['programming'], undefined)
})

test('awards: DataLab reconciliation does not prove spreadsheet skills it never asked for', () => {
  const awarded = awardsFor({ kind: 'data', passed: true, at: 1 })
  assert.ok(awarded.includes('reconciliation'))
  assert.ok(!awarded.includes('spreadsheets'))
})
