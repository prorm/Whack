import { createHash } from 'node:crypto'
import { CAP } from '../../../app/src/os/taxonomy.ts'
import { LESSONS_PAY } from '../../../app/src/flux/learn/course2.ts'
import { SCENE, process as processPayments, toPaise } from '../../../app/src/flux/payments.ts'
import { buildCapabilityGraph, quoteMatches } from './compiler.mjs'
import { beaconContent } from './beacon-content.mjs'
import { beaconAssignment } from '../experience/beacon-assignment.mjs'
import { beaconCompletion } from '../experience/certificates.mjs'
import { buildLesson, LESSON_IDS } from '../../../app/src/capx/motion/lessons.ts'
import { contentHash, durationInFrames, FPS, transcript } from '../../../app/src/capx/motion/spec.ts'

const LEVELS = ['foundations', 'core', 'applied', 'capstone']
const UNIT_MIN = 10
const UNIT_MAX = 20
const MODULE_MAX = 90
const LOCAL_ROUTES = new Set(['home', 'codelab', 'datalab', 'ailab', 'infralab', 'capable', 'flux-pay', 'flux-ev', 'fl-lesson', 'fl-project', 'motion'])
const LESSONS = new Map(LESSONS_PAY.map(lesson => [lesson.id, lesson]))
const LESSON_NOTES = {
  p1: {
    summary: 'Trace how a lost reply can turn one payment attempt into repeated deliveries. Then compare behavior with and without a stable idempotency key.',
    takeaways: ['A timeout leaves the request outcome uncertain.', 'Retries of one operation keep the same key.'],
    lookFor: ['The number of ledger effects as delivery count changes.'],
    pitfall: 'Reading a timeout as proof that the first request did not run.',
  },
  p2: {
    summary: 'Use the payment event type to decide whether a webhook should add to the ledger. Compare exact matching with a filter that accepts an entire event prefix.',
    takeaways: ['An event can report a failed payment without moving funds.'],
    lookFor: ['How the total changes when declined attempts are added.'],
    pitfall: 'Treating every payment event as a capture.',
  },
  p3: {
    summary: 'Work through amounts as whole paise. Derive the amount left to refund by subtracting prior refunds from the original capture.',
    takeaways: ['Use a whole-number representation for rupee subunits.', 'Use the remaining balance when checking a later refund.'],
    lookFor: ['The first refund request that crosses the remaining limit.'],
    pitfall: 'Checking the original capture without subtracting refunds already issued.',
  },
}
const KNOWN_CONTENT = Object.freeze({
  programming: {
    objectives: ['Given a function and three sample inputs, predict each output and summarize how the inputs determine it.'],
    misconception: 'The result can be inferred from the function name alone.',
    recall: 'What does a deterministic function return when the same inputs are supplied again?',
    expected: 'the same output',
    reason: 'Evaluate the function against each concrete input and compare its output to the stated contract.',
  },
  'http-apis': {
    objectives: ['Given three webhook events, classify which event changes the ledger and give one reason for each rejected event.'],
    misconception: 'All events with the same payment prefix represent captured funds.',
    recall: 'What exact event represents a captured payment in the existing practice lesson?',
    expected: 'payment.captured',
    reason: 'Match the event type exactly and check the downstream state change before treating it as a capture.',
    lessons: ['p2'],
  },
  'payments-idempotency': {
    objectives: ['Given a capture event delivered three times, trace a stable idempotency key and show one resulting credit.'],
    misconception: 'A duplicate delivery always means a second legitimate payment.',
    recall: 'What stable identifier tells the handler that it already applied the same operation?',
    expected: 'idempotency key',
    reason: 'Check one resulting credit across repeated deliveries of the same operation.',
    lessons: ['p1', 'p2'],
  },
  retries: {
    objectives: ['Given a timeout and a retry policy, trace three attempts and explain one cap that bounds repeated delivery.'],
    misconception: 'Timeout proves the server never received the request.',
    recall: 'What pattern increases the delay between repeated attempts?',
    expected: 'backoff',
    reason: 'Separate the request outcome from the response timeout and choose a bounded retry policy.',
    lessons: ['p1'],
  },
  'log-analysis': {
    objectives: ['Given a redacted incident trace, order three observations and cite one line that supports the observed failure.'],
    misconception: 'The last or loudest error line is always the root cause.',
    recall: 'What identifier helps relate events from one request across systems?',
    expected: 'correlation id',
    reason: 'Use a request-specific marker to link related records and look for the first failure in that trace.',
  },
  'api-debugging': {
    objectives: ['Given an API incident and its expected contract, reproduce one symptom, name a plausible cause, and check a repair against the example.'],
    misconception: 'Changing the returned message is enough to correct incorrect state.',
    recall: 'What kind of example shows a defect before you try to repair it?',
    expected: 'minimal reproduction',
    reason: 'Compare actual status and state with the expected contract on a minimal example.',
  },
  'regression-testing': {
    objectives: ['Given an API fix, propose three tests covering a typical request, a boundary, and a retry of the same request.'],
    misconception: 'A single passing example is sufficient evidence that earlier behavior is preserved.',
    recall: 'What kind of test protects an earlier fixed behavior from breaking again?',
    expected: 'regression test',
    reason: 'Include a previously failing case and at least one nearby case that used to work.',
  },
  'incident-report': {
    objectives: ['Given a sanitized incident timeline, write a short report with observed impact, evidence, and one follow-up.'],
    misconception: 'A confident causal explanation replaces supporting evidence.',
    recall: 'What belongs alongside a claimed root cause in the report?',
    expected: 'supporting evidence',
    reason: 'Separate observed facts, hypotheses and follow-up checks in the incident report.',
  },
  sql: {
    objectives: ['Given example transaction rows, identify the row key and state what would keep one query from counting the same transaction twice.'],
    misconception: 'A query that returns rows necessarily counts each real-world transaction once.',
    recall: 'What kind of constraint prevents the same logical identifier from being inserted twice?',
    expected: 'unique constraint',
    reason: 'Check the result against a small fixture with a deliberate duplicate.',
  },
  git: {
    objectives: ['Given a two-file change, produce a concise pull request summary and include one piece of verification evidence.'],
    misconception: 'A long list of changes communicates intent without including a verification result.',
    recall: 'Where do reviewers compare the exact added and removed lines?',
    expected: 'diff',
    reason: 'Describe the purpose of the change and give reviewers one reproducible check.',
  },
  linux: {
    objectives: ['Given fictional service output, distinguish a running process from a failed start and state one read-only check to confirm.'],
    misconception: 'A successful command means the target service is running correctly.',
    recall: 'What output helps explain why a service failed to start?',
    expected: 'service logs',
    reason: 'Compare process state with service logs before changing configuration.',
  },
  containers: {
    objectives: ['Given a practice build and its runtime settings, name which configuration must vary by environment and one smoke check.'],
    misconception: 'An image and a running container are interchangeable.',
    recall: 'What is the runtime instance of a container image?',
    expected: 'container',
    reason: 'Record the image version, distinguish build from runtime, and check startup with the declared configuration.',
    practice: '#/infralab',
  },
  'ci-cd': {
    objectives: ['Given a sample delivery workflow, place build, verification and release in dependency order and name one step that should block release.'],
    misconception: 'A pipeline run is sufficient evidence of a successful deployment.',
    recall: 'Which stage must pass before a change is released?',
    expected: 'verification',
    reason: 'Show the verification result and where the release is prevented if it fails.',
    practice: '#/infralab',
  },
})

const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 12)
const allUnits = course => (course?.modules ?? []).flatMap(module => module.units)
const normalize = value => value.normalize('NFKC').toLowerCase().trim()
const unique = values => [...new Set(values)]

function capabilityState(capability) {
  if (!capability) return 'awaiting_validation'
  if (capability.validation === 'supervised' || capability.proofKind === 'in_person' || CAP[capability.id]?.hazardous) return 'supervised'
  if (capability.proofKind === 'pending') return 'awaiting_validation'
  return capability.validation
}

function eligibleAssessments(capability, assessments) {
  if (capabilityState(capability) !== 'validated') return []
  return assessments.filter(assessment =>
    assessment.status === 'approved' && typeof assessment.blueprintId === 'string' && assessment.blueprintId.length > 0
    && Number.isSafeInteger(assessment.version) && assessment.version > 0
    && Array.isArray(assessment.tests)
    && assessment.tests.some(test => test.capabilityId === capability.id && test.required === true))
}

function localRoute(route) {
  if (typeof route !== 'string' || !route.startsWith('#/')) return false
  const [path, query] = route.slice(2).split('?')
  const [page, id, ...rest] = path.split('/')
  if (!LOCAL_ROUTES.has(page) || rest.length) return false
  if (page === 'motion') return LESSON_IDS.includes(id)
  if (id !== undefined) return false
  if (page !== 'fl-lesson') return true
  const lessonId = new URLSearchParams(query).get('id')
  return LESSONS.has(lessonId) || /^l[1-5]$/u.test(lessonId ?? '')
}

function editorialResource(lessonId) {
  const lesson = LESSONS.get(lessonId)
  const path = '#/fl-lesson?id=' + lesson.id + '&course=pay-101'
  return {
    id: 'capable-flux-' + lesson.id, lane: 'explain', source: 'CAPABLE FLUX',
    title: lesson.title, creatorName: 'CAPABLE', creatorUrl: '#/home', canonicalUrl: path,
    language: 'en', minutes: lesson.minutes, licence: null, status: 'published',
    notes: LESSON_NOTES[lessonId], media: { kind: 'interactive', url: path }, provenance: 'existing_flux_lesson',
  }
}

// Explainer lessons compiled by the Educational Motion Compiler. Each resource names the exact validated spec hash; the
// rendered MP4 is served only when a render with that hash exists, and the same spec plays interactively in the browser.
const MOTION_EXPLAINERS = LESSON_IDS.map(id => buildLesson(id)).filter(spec => spec.kind === 'explainer')
function motionResources(capabilityIds) {
  return MOTION_EXPLAINERS.filter(spec => capabilityIds.includes(spec.binding.capabilityIds[0])).map(spec => ({
    id: 'capable-motion-' + spec.id, lane: 'explain', source: 'CAPABLE Motion', title: spec.title, creatorName: 'CAPABLE', creatorUrl: '#/home',
    canonicalUrl: '#/motion/' + spec.id, language: 'en', minutes: Math.max(1, Math.round(durationInFrames(spec) / FPS / 60)), licence: null, status: 'published',
    notes: { summary: spec.summary, takeaways: [], lookFor: ['The prediction pause and the simulator values on screen.'], pitfall: spec.misconceptionIds.join(', ') },
    media: { kind: 'mp4', url: '/media/capx/motion/' + spec.id + '.mp4', captionsUrl: '/media/capx/motion/' + spec.id + '.vtt', posterUrl: '/media/capx/motion/' + spec.id + '.jpg',
      transcript: transcript(spec), lessonId: spec.id, specHash: contentHash(spec), interactiveRoute: '#/motion/' + spec.id, narration: spec.narration.mode },
    provenance: 'motion_compiler_' + spec.provenance.origin,
  }))
}

function practiceResource(practiceRoute, title) {
  return {
    id: 'capable-practice-' + hash(practiceRoute), lane: 'practice', source: 'CAPABLE Labs',
    title, creatorName: 'CAPABLE', creatorUrl: '#/home', canonicalUrl: practiceRoute, language: 'en',
    minutes: 10, licence: null, status: 'published', media: { kind: 'interactive', url: practiceRoute },
    provenance: 'existing_public_practice',
  }
}

function blueprint(capability, prerequisites) {
  if (Object.hasOwn(KNOWN_CONTENT, capability.id)) return KNOWN_CONTENT[capability.id]
  if (Object.hasOwn(beaconContent, capability.id)) return beaconContent[capability.id]
  const focus = capability.title.toLowerCase()
  const prerequisite = prerequisites.at(-1)?.title
  return {
    objectives: ['Given a sanitized ' + focus + ' scenario, identify its expected outcome and cite one observable check.'],
    misconception: 'A plausible explanation by itself demonstrates the work is correct.',
    recall: 'Name one observation from the scenario that would let you check the outcome.',
    expected: null,
    reason: prerequisite
      ? 'Connect the example to ' + prerequisite + ' and write one check you can repeat.'
      : 'Compare the stated outcome with an observable result and record the check.',
  }
}

function checkpoint(version, unit, definition) {
  const unitId = unit.id
  const id = unit.checkpointId
  const tags = { objectiveId: unit.objectiveIds[0], conceptIds: unit.capabilityIds, confidence: true }
  const recall = { id: 'recall', type: 'free_recall', prompt: definition.recall, evaluation: definition.expected === null ? 'self_review' : 'deterministic', ...tags }
  const choices = [definition.reason, definition.misconception, 'Share a conclusion without recording what was checked.']
    .map((text, index) => ({ id: 'option-' + hash(unitId + ':' + index), text }))
  const position = parseInt(hash(unitId).slice(0, 2), 16) % choices.length
  const options = [...choices.slice(position), ...choices.slice(0, position)]
  const question = { id: 'check', type: 'multiple_choice', prompt: 'Which approach gives the clearest check against the example?', options, misconceptionId: unitId + '-misconception', ...tags }
  const explain = { id: 'explain', type: 'why', prompt: 'Explain one observation that would change your conclusion.', evaluation: 'self_review', ...tags }
  return {
    id, unitId, version,
    items: [recall, question, explain],
    answers: {
      recall: definition.expected,
      check: choices[0].id,
      explain: null,
      feedback: definition.reason,
    },
    variants: [{ id: 'reordered-choices', items: [recall, { ...question, options: [...options.slice(1), options[0]] }, explain] }],
  }
}

function unknownDefinition(label) {
  if (normalize(label) === 'refunds') {
    const captured = toPaise(SCENE.capture)
    const refunded = toPaise(SCENE.partialRefund)
    return {
      objectives: ['Given a captured amount and prior refunds, compute the remaining balance in whole paise and justify one boundary check.'],
      misconception: 'The original captured amount remains refundable after a partial refund.',
      recall: 'A capture has ' + captured + ' paise and prior refunds total ' + refunded + ' paise. What amount remains refundable, in paise?',
      expected: String(captured - refunded),
      reason: 'Subtract total prior refunds from the captured amount before evaluating the next request.',
      lessons: ['p3'],
    }
  }
  return {
    objectives: ['Given a sanitized example of ' + label + ', describe the task and propose one observable acceptance criterion for a reviewer.'],
    misconception: 'A course objective alone establishes that a skill can be assessed.',
    recall: 'What output should a reviewer use to tell whether this task succeeded?',
    expected: null,
    reason: 'Write a specific observation that a reviewer can confirm in the work product.',
  }
}

function practiceCapstone(requirementIds) {
  const objective = requirementIds.length
    ? 'Given a sanitized ticket, deliver a proposed change, a reproducible verification, and a brief explanation tied to its acceptance criteria.'
    : 'Given a sanitized example, draft one work ticket and one observable acceptance criterion.'
  return {
    objectives: [objective],
    misconception: 'The implementation is ready to review without verification or an explanation of impact.',
    recall: 'Which observation would you show a reviewer to justify that your deliverable meets its acceptance criterion?',
    expected: null,
    reason: 'Link a reproducible check and its result to the exact requirement being addressed.',
  }
}

function makeUnit({ id, contentId, title, definition, validation, assessmentBlueprintIds = [], prerequisiteIds = [], capabilityIds = [], requirementIds = [], awaitingRequirementLabels = [], practiceRoute = null, effortMinutes }) {
  const resources = [...(definition.lessons ?? []).map(editorialResource), ...motionResources(capabilityIds)]
  if (practiceRoute && !resources.some(resource => resource.canonicalUrl === practiceRoute)) {
    resources.push(practiceResource(practiceRoute, 'Practice · ' + title))
  }
  return {
    id, contentId, title, objectives: definition.objectives, effortMinutes, capabilityIds, prerequisiteIds,
    ...(definition.explanation ? { lesson: { explanation: definition.explanation, workedExample: definition.workedExample,
      misconceptions: [{ id: id + '-misconception', text: definition.misconception, correction: definition.reason }],
      successCriteria: [definition.reason] }, applicationTask: definition.task } : {}),
    objectiveIds: definition.objectives.map((_, index) => id + '-objective-' + (index + 1)),
    misconceptionIds: [id + '-misconception'], resources, checkpointId: id + '-checkpoint',
    assessmentBlueprintIds, practiceRoute, validation, requirementIds, awaitingRequirementLabels,
  }
}

export function buildCourse({ role, capabilities, assessments = [], version = role.version, courseId = role.courseId ?? 'course-' + role.id }) {
  const registry = new Map(capabilities.map(capability => [capability.id, capability]))
  const graph = buildCapabilityGraph(role.requirements, capabilities)
  const levelOf = new Map()
  const groups = new Map(LEVELS.map(level => [level, []]))
  const checkpoints = []
  const unitId = id => courseId + '-unit-' + id
  const add = (level, unit, definition) => {
    groups.get(level).push(unit)
    checkpoints.push(checkpoint(version, unit, definition))
  }

  for (const id of graph.orderedIds) {
    const capability = registry.get(id)
    const prereqs = capability.prerequisiteIds ?? []
    const matched = role.requirements.filter(requirement => requirement.capabilityId === id)
    const maxReqLevel = matched.some(requirement => requirement.level === 'proficient') ? 2 : 0
    const level = Math.max(prereqs.length ? 1 : 0, maxReqLevel, ...prereqs.map(prereq => levelOf.get(prereq)))
    levelOf.set(id, level)
    const definition = blueprint(capability, prereqs.map(prereq => registry.get(prereq)))
    const linked = eligibleAssessments(capability, assessments)
    const contentMinutes = (definition.lessons ?? []).reduce((sum, lessonId) => sum + LESSONS.get(lessonId).minutes, 0)
    const candidateRoute = definition.practice ?? (definition.lessons?.length ? editorialResource(definition.lessons[0]).canonicalUrl : CAP[id]?.learn?.href)
    add(LEVELS[level], makeUnit({
      id: unitId(id), contentId: 'capability:' + id, title: capability.title, definition,
      validation: capabilityState(capability) === 'supervised' ? 'supervised' : linked.length ? 'validated' : 'awaiting_validation',
      assessmentBlueprintIds: unique(linked.map(assessment => assessment.blueprintId)).sort(),
      prerequisiteIds: prereqs.map(unitId), capabilityIds: [id], requirementIds: matched.map(row => row.id),
      practiceRoute: localRoute(candidateRoute) ? candidateRoute : null,
      effortMinutes: Math.min(UNIT_MAX, Math.max(UNIT_MIN, contentMinutes + (contentMinutes ? 4 : 12))),
    }), definition)
  }

  const pending = new Map()
  for (const requirement of role.requirements.filter(row => !row.capabilityId)) {
    const label = requirement.label ?? requirement.quote
    const key = normalize(label)
    if (!pending.has(key)) pending.set(key, { label, requirementIds: [] })
    pending.get(key).requirementIds.push(requirement.id)
  }
  for (const [key, { label, requirementIds }] of pending) {
    const definition = unknownDefinition(label)
    const practiceRoute = definition.lessons?.length ? editorialResource(definition.lessons[0]).canonicalUrl : null
    add('applied', makeUnit({
      id: unitId('pending-' + hash(key)), contentId: 'pending:' + hash(key), title: label, definition,
      validation: 'awaiting_validation', requirementIds, awaitingRequirementLabels: [label],
      practiceRoute, effortMinutes: 12,
    }), definition)
  }

  if (role.requirements.length) {
    const requirementIds = role.requirements.filter(row => row.priority === 'must').map(row => row.id)
    const definition = practiceCapstone(requirementIds)
    const allOrdered = LEVELS.flatMap(level => groups.get(level))
    const referenced = new Set(allOrdered.flatMap(unit => unit.prerequisiteIds))
    add('capstone', makeUnit({
      id: unitId('capstone'), contentId: 'practice-capstone:' + courseId, title: 'Work sample capstone',
      definition, validation: 'awaiting_validation',
      prerequisiteIds: allOrdered.filter(unit => !referenced.has(unit.id)).map(unit => unit.id),
      requirementIds, effortMinutes: 20,
    }), definition)
  }

  const modules = []
  const moduleByUnit = new Map()
  for (const [level, units] of groups) {
    let module
    let block = 0
    let duration = 0
    for (const unit of units) {
      if (!module || duration + unit.effortMinutes > MODULE_MAX) {
        block++
        module = { id: courseId + '-module-' + level + '-' + block, title: level[0].toUpperCase() + level.slice(1), level, prerequisiteIds: [], units: [] }
        modules.push(module)
        duration = 0
      }
      duration += unit.effortMinutes
      module.units.push(unit)
      moduleByUnit.set(unit.id, module.id)
    }
  }
  for (const module of modules) {
    module.contentId = 'module:' + hash([module.level, ...module.units.map(unit => unit.contentId)].join('\n'))
    module.prerequisiteIds = unique(module.units.flatMap(unit => unit.prerequisiteIds).map(id => moduleByUnit.get(id))).filter(id => id !== module.id)
  }

  return {
    course: {
      id: courseId, roleId: role.id, version,
      title: courseId === 'course-pay-101' ? 'Backend & Payments' : role.title + ' work curriculum',
      ...(role.id === 'role-beacon-observability' ? { assignment: beaconAssignment, completion: beaconCompletion } : {}),
      status: 'draft', modules, demo: role.demo === true, provenance: 'deterministic_backward_design',
      estimatedMinutes: modules.reduce((sum, module) => sum + module.units.reduce((duration, unit) => duration + unit.effortMinutes, 0), 0),
    },
    checkpoints,
  }
}

function practiceRefundVariant() {
  const orderId = 'practice-order'
  const capture = { id: 'practice-capture', type: 'payment.captured', orderId, amount: SCENE.capture }
  const refund = { id: 'practice-refund', type: 'refund.requested', orderId, amount: SCENE.partialRefund }
  const priorRefund = { ...refund, id: 'practice-prior-refund' }
  const visible = processPayments([capture, refund])
  const cumulative = processPayments([capture, priorRefund, refund])
  const proposedWouldAllow = toPaise(refund.amount) <= toPaise(capture.amount)
  return {
    label: 'Fictional practice variant',
    title: 'A refund handler passes its ordinary example',
    visibleOutcome: 'A single refund smaller than the captured balance is recorded correctly.',
    invariantOutcome: 'With an earlier partial refund already recorded, the same approach would exceed the remaining captured balance.',
    practiceRoute: '#/fl-lesson?id=p3&course=pay-101',
    practiceResult: {
      visibleExamplePasses: proposedWouldAllow && visible.refused === 0,
      cumulativeInvariantFails: proposedWouldAllow && cumulative.refused === 1,
      capturedPaise: visible.creditedPaise,
      remainingPaise: cumulative.creditedPaise - cumulative.refundedPaise,
    },
  }
}

export function buildAssessmentPreview(role, capabilities, assessments) {
  const registry = new Map(capabilities.map(capability => [capability.id, capability]))
  const results = (role.capabilityIds ?? []).map(capabilityId => {
    const capability = registry.get(capabilityId)
    const available = eligibleAssessments(capability, assessments).map(assessment => ({
      id: assessment.id, version: assessment.version, blueprintId: assessment.blueprintId, kind: assessment.kind,
      difficulty: assessment.difficulty, estimatedMinutes: assessment.estimatedMinutes,
      publicRubric: Array.isArray(assessment.publicRubric) ? assessment.publicRubric.filter(line => typeof line === 'string') : [],
      status: 'approved',
    }))
    return { capabilityId, title: capability?.title ?? capabilityId, status: available.length ? 'available' : capabilityState(capability) === 'supervised' ? 'supervised' : 'awaiting_validation', assessments: available }
  })
  const practiceVariant = role.demo && role.capabilityIds?.includes('payments-idempotency') ? practiceRefundVariant() : null
  return {
    capabilities: results,
    available: results.filter(item => item.status === 'available'),
    pending: [
      ...results.filter(item => item.status === 'awaiting_validation').map(item => ({ label: item.title, reason: 'No approved active assessment is linked.' })),
      ...(role.awaitingValidation ?? []),
    ],
    invariants: role.workProfile?.invariants ?? [],
    humanRubric: role.workProfile?.rubric ?? [],
    practiceVariant,
  }
}

function containsPrivate(value) {
  if (!value || typeof value !== 'object') return false
  return Object.entries(value).some(([key, entry]) =>
    /^(?:answers?|answer_?keys?|key|seeds?|hidden_?(?:tests?|cases?|checks?)|private_?(?:spec|key))$/iu.test(key) || containsPrivate(entry))
}

export function validateCourse({ course, role, capabilities, assessments = [], checkpoints = [] }) {
  const issues = []
  if (!Array.isArray(course?.modules)) return ['The course has no readable module list.']
  if (course.modules.some(module => !Array.isArray(module?.units) || !Array.isArray(module.prerequisiteIds))) {
    return ['The course contains an invalid module.']
  }
  const registry = new Map(capabilities.map(capability => [capability.id, capability]))
  const units = allUnits(course)
  const priorModules = new Set()
  const priorUnits = new Set()
  const assigned = new Set()
  const checkByUnit = new Map(checkpoints.map(check => [check.unitId, check]))
  if (!units.length) issues.push('The course has no learning units.')
  if (containsPrivate(course)) issues.push('The course contains checkpoint or assessment private fields.')

  for (const module of course.modules) {
    if (priorModules.has(module.id)) issues.push('Duplicate module: ' + module.id)
    if (!LEVELS.includes(module.level)) issues.push('Invalid module level: ' + module.id)
    if (module.prerequisiteIds.some(id => !priorModules.has(id))) issues.push('Unordered, missing, or cyclic module prerequisite: ' + module.id)
    if (module.units.reduce((sum, unit) => sum + (Number(unit?.effortMinutes) || 0), 0) > MODULE_MAX) issues.push('Module is longer than 90 minutes: ' + module.id)
    priorModules.add(module.id)

    for (const unit of module.units) {
      if (!unit || ![unit.prerequisiteIds, unit.capabilityIds, unit.assessmentBlueprintIds, unit.resources].every(Array.isArray)) {
        issues.push('The module contains an invalid unit: ' + module.id)
        continue
      }
      if (priorUnits.has(unit.id)) issues.push('Duplicate unit: ' + unit.id)
      if (unit.prerequisiteIds.some(id => !priorUnits.has(id))) issues.push('Unordered, missing, or cyclic unit prerequisite: ' + unit.id)
      if (!unit.objectives?.length || unit.objectives.some(objective => typeof objective !== 'string' || objective.trim().length < 20)) issues.push('Missing measurable objective: ' + unit.id)
      if (!Number.isSafeInteger(unit.effortMinutes) || unit.effortMinutes < UNIT_MIN || unit.effortMinutes > UNIT_MAX) issues.push('Unit must last 10 to 20 minutes: ' + unit.id)
      if (unit.capabilityIds.some(id => !registry.has(id))) issues.push('Unknown capability: ' + unit.id)
      const eligibleBlueprints = new Set(unit.capabilityIds.flatMap(id => eligibleAssessments(registry.get(id), assessments).map(assessment => assessment.blueprintId)))
      if (unit.assessmentBlueprintIds.some(id => !eligibleBlueprints.has(id)) || (unit.validation === 'validated') !== Boolean(unit.assessmentBlueprintIds.length)) {
        issues.push('The unit references an unapproved assessment or claims invalid coverage: ' + unit.id)
      }
      if (unit.practiceRoute && !localRoute(unit.practiceRoute)) issues.push('Unknown practice route: ' + unit.id)
      for (const resource of unit.resources) {
        if (!resource?.title || !resource.creatorName || !resource.creatorUrl || !resource.canonicalUrl || !resource.provenance || typeof resource.source !== 'string') {
          issues.push('Missing resource attribution: ' + (resource?.id ?? unit.id))
          continue
        }
        if (resource.source.startsWith('CAPABLE') && !localRoute(resource.canonicalUrl)) issues.push('Unknown CAPABLE resource route: ' + resource.id)
      }
      const check = checkByUnit.get(unit.id)
      if (!check || check.id !== unit.checkpointId || check.version !== course.version || !Array.isArray(check.items) || check.items.length < 3 || check.items.length > 5 || !check.answers) {
        issues.push('Missing or malformed private checkpoint: ' + unit.id)
      }
      // The capstone references the requirements, but each must be taught by a preceding unit.
      if (module.level !== 'capstone') for (const id of unit.requirementIds ?? []) assigned.add(id)
      priorUnits.add(unit.id)
    }
  }

  for (const requirement of role.requirements) {
    if (requirement.priority === 'must' && !assigned.has(requirement.id)) issues.push('Uncovered requirement: ' + requirement.id)
    if (typeof role.sourceText === 'string' && !quoteMatches(role.sourceText, requirement.quote, requirement.span)) issues.push('Invalid source span: ' + requirement.id)
  }
  return issues
}
