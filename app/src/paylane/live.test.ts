// A published CAPX course becomes the module shape the learner pages render: one module per unit, recall from the unit's
// prediction questions (exactly one right answer), only published resources, and skills without a validated test marked study-only.
import test from 'node:test'
import assert from 'node:assert/strict'
import { viewFromCourse } from './live.ts'

const doc = {
  id: 'course-role-x', title: 'ML course', roleId: 'role-x',
  modules: [{ id: 'm1', title: 'Core', level: 'core', units: [{
    id: 'course-role-x-unit-data-leakage', title: 'Avoiding data leakage', capabilityIds: ['data-leakage'], objectives: ['Diagnose leakage.'],
    applicationTask: 'Refactor a pipeline.',
    lesson: { explanation: 'Leakage is…', workedExample: 'Suppose…', workplaceContext: 'Fraud model.', successCriteria: ['Split first.'], misconceptions: [{ text: 'Scale first', correction: 'Split first' }],
      predictionQuestions: [{ prompt: 'Which leaks?', choices: ['A', 'B', 'C'], answerIndex: 1, explanation: 'B leaks.' }] },
    resources: [
      { lane: 'watch', title: 'Leakage', status: 'published', canonicalUrl: 'https://www.youtube.com/watch?v=lxcGfnyCaaU', creatorName: 'Ana', source: 'youtube', media: { kind: 'youtube', videoId: 'lxcGfnyCaaU' } },
      { lane: 'watch', title: 'Draft one', status: 'draft', canonicalUrl: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', creatorName: 'Bo', source: 'youtube', media: { kind: 'youtube', videoId: 'aaaaaaaaaaa' } },
      { lane: 'read', title: 'Guide', status: 'published', canonicalUrl: 'https://example.org/g', creatorName: 'Cy', source: 'hashnode' },
    ],
  }] }],
}

test('a generated course renders as modules without any payments data', () => {
  const v = viewFromCourse(doc as never, { title: 'ML Intern', companyName: 'Acme (DEMO)' })
  assert.equal(v.live, true); assert.equal(v.key, 'role-x'); assert.equal(v.role, 'ML Intern')
  const m = v.modules[0]
  assert.equal(m.id, 'u-data-leakage'); assert.equal(m.n, 1)
  assert.deepEqual(m.caps, ['data-leakage'])
  assert.equal(m.recall.length, 1); assert.equal(m.recall[0].options.filter((o) => o.ok).length, 1); assert.equal(m.recall[0].options[1].ok, true)
  assert.equal(m.clips.length, 1, 'only published videos'); assert.equal(m.clips[0].credit?.channel, 'Ana')
  assert.equal(m.readings.length, 1)
  assert.equal(m.studyOnly, true, 'data-leakage has no validated assessment')
  assert.equal(v.groups[0].name, 'Core')
  assert.ok(!JSON.stringify(v).toLowerCase().includes('paylane'))
})
