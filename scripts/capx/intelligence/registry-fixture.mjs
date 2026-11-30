// Standalone synthetic adapter. Production uses the injected core registry.
import { CAPABILITIES } from '../../../app/src/os/taxonomy.ts'
import { makeTask } from '../../../app/src/flux/assess.ts'
import { QUICK_CHECKS } from '../../capable_quickcheck.mjs'

const PUBLIC_SPECS = [
  {
    id: 'quick.idempotency', fluxId: 'pay.idempotency',
    publicRubric: ['Distinguish repeated delivery from distinct payment operations.', 'Count effects in the ledger once per captured operation.'],
    difficulty: 'medium', estimatedMinutes: 10,
  },
  {
    id: 'quick.backoff', fluxId: 'pay.backoff',
    publicRubric: ['Apply the declared delay policy to retry timing.', 'Check early and late retry boundaries.'],
    difficulty: 'medium', estimatedMinutes: 10,
  },
]

export function getFixtureAssessments() {
  return PUBLIC_SPECS.flatMap(spec => {
    if (!QUICK_CHECKS.has(spec.id)) return []
    const capability = CAPABILITIES.find(capability => capability.proof.flux === spec.fluxId)
    if (!capability || capability.hazardous) return []
    const { version } = makeTask(spec.id, 1)
    return [{
      id: spec.id, version, blueprintId: spec.id, kind: 'quick_check',
      tests: [{ capabilityId: capability.id, required: true }],
      status: 'approved', publicRubric: [...spec.publicRubric],
      difficulty: spec.difficulty, estimatedMinutes: spec.estimatedMinutes,
    }]
  })
}

export function getFixtureCapabilities() {
  const assessed = new Set(getFixtureAssessments().flatMap(assessment => assessment.tests.map(test => test.capabilityId)))
  return CAPABILITIES.map(capability => ({
    id: capability.id,
    title: capability.title,
    description: capability.proof.label,
    prerequisiteIds: [...capability.prereqs],
    proofKind: capability.proof.kind,
    registryVersion: 1,
    validation: capability.hazardous || capability.proof.kind === 'in_person'
      ? 'supervised'
      : assessed.has(capability.id) ? 'validated' : 'awaiting_validation',
  }))
}
