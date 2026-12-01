import { CAPABILITIES } from '../../../app/src/os/taxonomy.ts'
import { ASSESSMENTS, COMPETENCIES } from '../../../app/src/flux/skills.ts'
import { fluxAliases, registryVersion } from '../../../app/src/capx/platform/capabilityAliases.ts'
import { forbidden, notFound } from './errors.mjs'

export const canonicalCapability = (id) => Object.hasOwn(fluxAliases, id) ? fluxAliases[id] : CAPABILITIES.find((item) => item.id === id)?.id

const capabilities = CAPABILITIES.map((capability) => {
  const { proof } = capability
  const flux = proof.flux && COMPETENCIES.find((item) => item.id === proof.flux)
  return {
    id: capability.id, title: capability.title, description: proof.label, prerequisiteIds: capability.prereqs,
    proofKind: proof.kind, registryVersion,
    validation: capability.hazardous || proof.kind === 'in_person' ? 'supervised'
      : proof.kind === 'pending' || proof.kind === 'human' || (flux && !flux.assessment?.unseen) ? 'awaiting_validation' : 'validated',
  }
})
const byId = new Map(capabilities.map((capability) => [capability.id, capability]))
export const getCapabilities = () => structuredClone(capabilities)

function approved(source, difficulty, skills) {
  if (!source.unseen) throw new Error('An approved family must use an unseen task.')
  const tests = skills.map((id) => {
    const capabilityId = canonicalCapability(id)
    if (byId.get(capabilityId)?.validation !== 'validated') throw new Error(`Cannot approve an assessment for ${id}.`)
    return { capabilityId, required: true }
  })
  return Object.freeze({
    id: source.id, version: source.version, status: 'approved', kind: 'numeric', difficulty,
    publicRubric: source.rubric, estimatedMinutes: source.minutes, tests,
    title: source.label, source: 'Human-authored FLUX quick checks',
  })
}

const idem = approved(ASSESSMENTS.idem, 'easy', ['pay.idempotency'])
const backoff = approved(ASSESSMENTS.backoff, 'medium', ['pay.backoff'])
const series = approved(ASSESSMENTS.series, 'easy', ['solar.series'])
const solar = approved(ASSESSMENTS.solarWo, 'hard', ['solar.cold-max', 'solar.mppt-min'])
const ev = approved(ASSESSMENTS.ev, 'medium', ['ev.load'])

const blueprints = new Map([
  ['test.pay-101', { title: 'Backend and Payments', items: [idem, backoff], roleId: 'role-paylane-backend' }],
  ['test.pay-idempotency', { title: 'Payment idempotency diagnostic', items: [idem], diagnostic: true }],
  ['test.pay-retries', { title: 'Retry backoff diagnostic', items: [backoff], diagnostic: true }],
  ['test.solar-series', { title: 'Series and parallel', items: [series] }],
  ['test.solar-string', { title: 'Solar string work order', items: [solar] }],
  ['test.ev-load', { title: 'EV load work order', items: [ev] }],
].map(([id, definition]) => [id, { id, version: 1, ...definition }]))

export function blueprint(id) {
  const entry = blueprints.get(id)
  if (!entry) throw notFound()
  return entry
}

export function getAssessmentCatalog() {
  return [...blueprints.values()].flatMap(({ id: blueprintId, items }) =>
    items.map(({ title, source, ...meta }) => ({ ...structuredClone(meta), blueprintId })))
}

export function publicBlueprint(id) {
  const { version, title, items, roleId, diagnostic } = blueprint(id)
  return {
    id, version, title, roleId, diagnostic: diagnostic === true, estimatedMinutes: items.reduce((total, item) => total + item.estimatedMinutes, 0),
    items: items.map((item) => ({ id: item.id, title: item.title, difficulty: item.difficulty, estimatedMinutes: item.estimatedMinutes, publicRubric: item.publicRubric })),
    passRule: 'Pass every item to earn the capabilities this assessment tests.',
  }
}

export function diagnosticFor(capability) {
  return [...blueprints.values()].find((entry) => entry.diagnostic && entry.items.some((item) =>
    item.tests.some(({ capabilityId }) => capabilityId === capability)))?.id ?? null
}

export function currentAwards(record) {
  const entry = blueprints.get(record.assessmentId)
  if (!entry || entry.version !== record.version || !record.passed || record.overtime) return []
  if (!Array.isArray(record.items) || record.items.length !== entry.items.length
    || entry.items.some((item, i) => item.id !== record.items[i].id || item.version !== record.items[i].version || !record.items[i].passed)) return []
  const eligible = new Set(entry.items.flatMap((item) => item.tests.map((check) => check.capabilityId)))
  return [...new Set(Array.isArray(record.awards) ? record.awards.filter((id) => eligible.has(id)) : [])]
}

export function requestedCapabilities(role, ids) {
  if (!Array.isArray(ids) || ids.length > 64 || ids.some((id) => typeof id !== 'string' || !role.capabilityIds.includes(id))) throw forbidden()
  return [...new Set(ids)]
}
