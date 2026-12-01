import { getCapabilities } from './registry.mjs'
import { unavailable } from './errors.mjs'

const sharedFoundationIds = ['payments-idempotency', 'retries']
const available = new Map(getCapabilities().map((item) => [item.id, item]))
const roles = [
  ['paylane', 'Paylane', 'Backend Engineer', []],
  ['kiranacart', 'KiranaCart', 'Checkout Backend Engineer', ['http-apis']],
  ['metroledger', 'Metro Ledger', 'Settlement Backend Engineer', ['reconciliation']],
].map(([slug, companyName, title, branchIds]) => {
  const capabilityIds = [...sharedFoundationIds, ...branchIds]
  return {
    id: `role-${slug}-backend`, orgId: `demo-${slug}`, title, companyName, version: 1, status: 'published', capabilityIds,
    requirements: capabilityIds.map((capabilityId) => {
      const entry = available.get(capabilityId)
      return {
        id: `req-${capabilityId}`, quote: entry.title, span: { start: 0, end: entry.title.length }, capabilityId,
        priority: 'must', level: 'working', status: 'mapped', prerequisiteIds: entry.prerequisiteIds,
      }
    }),
    sharedFoundationIds, branchIds, awaitingValidation: [],
    workProfile: {
      tickets: ['PAY-212 · Prevent cumulative over-refunds'], stack: ['Node.js', 'PostgreSQL', 'HTTP'],
      workflows: ['Webhook → receiver → ledger → refund policy'],
      aiPolicy: ['Use synthetic or redacted context.', 'Verify a suggestion with your own regression test.'],
      invariants: ['A refund cannot exceed the remaining balance.'],
      rubric: ['Locate the faulty condition.', 'Write a regression test.', 'Explain what the fix protects.'],
    },
    courseId: slug === 'paylane' ? 'course-pay-101' : null, demo: true,
  }
})

function unit(id, title, objectives, capabilityIds, effortMinutes, practiceRoute, prerequisiteIds = []) {
  const route = practiceRoute
  return {
    id, title, objectives, effortMinutes, capabilityIds, prerequisiteIds, misconceptionIds: [],
    checkpointId: checkpoints[id]?.id ?? null,
    assessmentBlueprintIds: id === 'unit-pay-ticket' ? ['test.pay-101'] : [], practiceRoute, validation: 'validated',
    resources: [
      { id: id + '-note', lane: 'read', source: 'CAPABLE', title: title + ' notes', creatorName: 'CAPABLE DEMO', creatorUrl: '#/learner',
        canonicalUrl: route, language: 'en', minutes: 3, licence: null, status: 'published', provenance: 'Curated demo fixture',
        notes: { summary: objectives.join(' '), takeaways: objectives, lookFor: 'Compare outcomes with the first and repeated event.', pitfall: 'Use the transaction history when checking an invariant.' } },
      { id: id + '-practice', lane: 'practice', source: 'CAPABLE', title: 'Open practice', creatorName: 'CAPABLE DEMO', creatorUrl: '#/learner',
        canonicalUrl: route, language: 'en', minutes: effortMinutes, licence: null, status: 'published', media: { kind: 'interactive', url: route }, provenance: 'Existing CAPABLE practice' },
    ],
  }
}

const checkpoints = {
  'unit-pay-idempotency': { id: 'checkpoint-pay-idempotency', items: [{
    id: 'retry-id', question: 'The provider retries the same delivery. Which value tells you that it was already handled?',
    options: [{ id: 'order', label: 'The order ID' }, { id: 'event', label: 'The event ID' }, { id: 'amount', label: 'The amount' }],
    correctOptionId: 'event', feedback: 'Different events can affect one order. A repeated delivery carries the same event ID.', misconceptionId: 'quick.idempotency',
  }] },
  'unit-pay-retries': { id: 'checkpoint-pay-retries', items: [{
    id: 'retry-limit', question: 'The delay doubles from 2 seconds and is capped at 7. What is the third delay?',
    options: [{ id: '8', label: '8 seconds' }, { id: '4', label: '4 seconds' }, { id: '7', label: '7 seconds' }],
    correctOptionId: '7', feedback: 'The uncapped delay is 8 seconds. Apply the cap to get 7.', misconceptionId: 'quick.backoff',
  }] },
}

const course = {
  id: 'course-pay-101', roleId: roles[0].id, version: 1, title: 'Backend and Payments', status: 'published', demo: true,
  provenance: 'Curated local fixture. The Intelligence authoring module is absent.',
  modules: [
    { id: 'pay-foundations', title: 'Payment events', level: 'foundations', prerequisiteIds: [],
      units: [unit('unit-pay-idempotency', 'Charged twice', ['Deduplicate a repeated delivery by event ID.'], ['payments-idempotency'], 6, '#/fl-lesson?id=p1'),
        unit('unit-pay-retries', 'Retry schedule', ['Work out the capped delay for a retry.'], ['retries'], 5, '#/fl-lesson?id=p1', ['unit-pay-idempotency'])] },
    { id: 'pay-applied', title: 'First week at Paylane', level: 'applied', prerequisiteIds: ['pay-foundations'],
      units: [unit('unit-pay-ticket', 'Review the refund handler', ['Reproduce a cumulative refund bug, test it, and prepare a practice PR.'],
        sharedFoundationIds, 12, '#/workplace/role-paylane-backend', ['unit-pay-idempotency', 'unit-pay-retries'])] },
  ],
}

export function registerFixture({ route }) {
  const getRole = (id) => roles.find((role) => role.id === id) ?? null
  const getPublishedCourse = (id, version) => id === course.id && (version === undefined || version === course.version) ? course : null
  const listPublishedCourses = (roleId) => !roleId || roleId === course.roleId ? [course] : []
  route('GET', '/roles', () => ({ data: { items: roles, nextCursor: null } }))
  route('GET', '/roles/:id', ({ params }) => found(getRole(params.id)))
  route('GET', '/courses', ({ query }) => ({ data: { items: listPublishedCourses(query.roleId), nextCursor: null } }))
  route('GET', '/courses/:id', ({ params, query }) => found(getPublishedCourse(params.id, query.version === undefined ? undefined : Number(query.version))))
  return {
    getRole, getPublishedCourse, listRoles: () => roles, listPublishedCourses, getPendingGates: () => [],
    decideGate: () => { throw unavailable('MODULE_NOT_INSTALLED', 'Install the Intelligence module to decide gates.') },
    getUnitCheckpoint: (unit, version) => version === course.version ? checkpoints[unit] ?? null : null,
  }
}

const found = (data) => data ? { data } : { status: 404, error: { code: 'NOT_FOUND', message: 'The demo fixture does not have that publication.' } }
