import { requireRole } from '../platform/errors.mjs'
import { diagnosticFor, getCapabilities } from '../platform/registry.mjs'

export function registerLearner({ route, db, evidence, optionalIntelligence }) {
  route('GET', '/learner/dashboard', async ({ principal }) => {
    requireRole(principal, ['learner'])
    const summary = await evidence.getLearnerEvidence({ principal, learnerId: principal.userId })
    const { rows: workplace } = await db.query(`SELECT role_id AS "roleId", stage, updated_at AS "updatedAt"
      FROM capx_core.workplace_progress WHERE learner_id = $1 ORDER BY updated_at DESC`, [principal.userId])
    const roles = await optionalIntelligence()?.listRoles() ?? []
    return { data: { evidence: summary, workplace, roles } }
  })

  route('GET', '/learner/roles/:id/gaps', async ({ principal, params }) => {
    requireRole(principal, ['learner'])
    const role = await evidence.roleById(params.id)
    const summary = await evidence.getLearnerEvidence({ principal, learnerId: principal.userId })
    const capabilities = new Map(getCapabilities().map((capability) => [capability.id, capability]))
    const requirements = role.requirements.map((requirement) => {
      const item = capabilities.get(requirement.capabilityId)
      const status = !item || requirement.status === 'awaiting_validation' ? 'awaiting_validation'
        : item.validation !== 'validated' ? item.validation
          : summary.provenCapabilityIds.includes(item.id) ? 'proven' : 'missing'
      return { ...requirement, evidenceStatus: status, diagnosticBlueprintId: status === 'missing' ? diagnosticFor(item.id) : null }
    })
    const course = role.courseId ? await optionalIntelligence()?.getPublishedCourse(role.courseId) : null
    const nextUnits = course?.status === 'published' ? course.modules.flatMap((module) => module.units).filter((unit) =>
      unit.capabilityIds.some((id) => requirements.some((requirement) => requirement.capabilityId === id && requirement.evidenceStatus === 'missing'))) : []
    return { data: { role, requirements, provenCapabilityIds: summary.provenCapabilityIds,
      remainingMinutes: nextUnits.reduce((sum, unit) => sum + unit.effortMinutes, 0) } }
  })
}
