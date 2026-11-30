import assert from 'node:assert/strict'
import { assess, examTasks, issueItems, publicTrial } from '../platform/assessment.mjs'
import { blueprint, getAssessmentCatalog } from '../platform/registry.mjs'

const catalog = getAssessmentCatalog()
const ids = [...new Set(catalog.map(({ blueprintId }) => blueprintId))]
const issued_at = new Date('2026-01-01T00:00:00Z')
const expires_at = new Date(issued_at.getTime() + 240_000)
for (const id of ids) {
  const entry = blueprint(id)
  for (let i = 1; i <= 64; i++) {
    let seed = i * 19_397
    const private_items = issueItems(entry, () => seed += 1549)
    const row = { id: 'reference', blueprint_id: id, blueprint_version: entry.version, private_items, issued_at, expires_at, submitted_at: null }
    const { items } = publicTrial(row)
    assert.equal(items.length, entry.items.length)
    assert.doesNotMatch(JSON.stringify(items), /"seed"|"key"|"working"/)
    const tasks = examTasks(entry, private_items)
    assert.deepEqual(tasks, examTasks(entry, private_items))
    const answers = Object.fromEntries(tasks.map(({ task }) => [task.assessmentId, Object.fromEntries(task.asks.map(({ id }) => [id, String(task.key[id])]))]))
    const expected = [...new Set(entry.items.flatMap((item) => item.tests.map(({ capabilityId }) => capabilityId)))]
    assert.deepEqual(assess(row, answers, issued_at).record.awards, expected)
    for (const { task } of tasks) {
      const ask = task.asks[0].id
      const wrong = { ...answers, [task.assessmentId]: { ...answers[task.assessmentId], [ask]: '99999999' } }
      assert.deepEqual(assess(row, wrong, issued_at).record.awards, [])
    }
  }
  console.log(`${id} v${entry.version}: 64 variants validated`)
}
