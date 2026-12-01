import { pathToFileURL } from 'node:url'
import { grade, makeTask } from '../../../app/src/flux/assess.ts'
import { getFixtureAssessments } from './registry-fixture.mjs'

const RUNNABLE_TEMPLATES = new Set(['quick.idempotency', 'quick.backoff'])
const FIXTURE_CASES = [17, 73, 191]

export function draftAssessmentSpec({ templateId, catalog }) {
  if (!RUNNABLE_TEMPLATES.has(templateId)) throw new Error('No reviewed offline template is available for this assessment.')
  const approved = catalog.find(assessment => assessment.id === templateId && assessment.status === 'approved')
  if (!approved) throw new Error('The offline template requires approved metadata in the active catalog.')

  let referenceChecks = 0
  let wrongChecks = 0
  for (const fixture of FIXTURE_CASES) {
    const task = makeTask(templateId, fixture)
    if (task.version !== approved.version) throw new Error('The local template version differs from the approved catalog version.')
    const reference = Object.fromEntries(task.asks.map(({ id }) => [id, String(task.key[id])]))
    const first = task.asks[0].id
    const wrong = { ...reference, [first]: String(task.key[first] + Math.max(1, task.tolerance + 1)) }
    if (!grade(task, reference).pass || grade(task, wrong).pass) {
      throw new Error('The offline template failed deterministic sanity checks.')
    }
    referenceChecks++
    wrongChecks++
  }

  return {
    status: 'awaiting_validation',
    kind: approved.kind,
    suggestedTests: approved.tests.map(({ capabilityId, required }) => ({ capabilityId, required })),
    publicRubric: [...approved.publicRubric],
    difficulty: approved.difficulty,
    estimatedMinutes: approved.estimatedMinutes,
    template: { id: approved.id, version: approved.version, blueprintId: approved.blueprintId },
    verification: { mode: 'offline_template_sanity', referenceChecks, wrongChecks },
    nextReview: 'Request independent approval and lock in the core assessment registry before release.',
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const templateId = process.argv[2] ?? 'quick.idempotency'
    console.log(JSON.stringify(draftAssessmentSpec({ templateId, catalog: getFixtureAssessments() }), null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
