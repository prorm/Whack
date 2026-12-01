import { contentHash, validateLesson } from '../../../../app/src/capx/motion/spec.ts'
import { fail, hash } from '../support.mjs'
import { PROMPTS } from './prompts.mjs'
import { validateAgainstSchema } from './schema.mjs'
import { STAGE_CONTRACTS, validateOutline as validateAssembledOutline } from './stages.mjs'

const PROMOTABLE = { G2: 'A2', G3: 'A8', G4: 'A9' }
const MODES = new Set(['live', 'cached', 'fixture'])
const REVISION_TOPICS = { retries: 'quick.backoff', 'payments-idempotency': 'quick.idempotency',
  'obs-prom-rate': 'obs.counter-reset', 'obs-cache-ttl-lru': 'obs.cache-expiry' }
const unitsOf = course => course.modules.flatMap(module => module.units)
const identifier = value => typeof value === 'string' && /^mc\.[a-z0-9-]{2,50}$/u.test(value)
const unavailable = () => fail(422, 'AI_PROPOSAL_UNAVAILABLE', 'Select a validated proposal attached to this gate.')

// The assembled A2 outline (capx.outline/2) is re-checked against the course being published: full unit coverage,
// stable objective IDs, evidence bound to approved assessments, effort limits and content safety.
function validateOutline(output, course, assessments, role) {
  return validateAssembledOutline(output, { course, assessments, role }).ok
    && output.units.every(unit => unit.objectives.every(objective => objective.text.trim().length >= 20))
}

function validateCheckpoint(output, unit) {
  if (validateAgainstSchema(output, PROMPTS.A8.schema).length || !unit?.checkpointId || output.items.length > 5
      || !output.items.some(item => item.kind !== 'self_explanation')) return false
  const misconceptions = new Set(output.items.map(item => item.misconceptionId))
  if (![...misconceptions].every(identifier)) return false
  if (new Set(output.items.map(item => item.prompt.trim().toLowerCase())).size !== output.items.length) return false
  return STAGE_CONTRACTS.A8.validate(output, { unit, misconceptions: [...misconceptions].map(id => ({ id })) }).ok
}

function boundMotion(spec, course, unit) {
  if (!unit || !validateLesson(spec).ok || spec.binding.courseId !== course.id ||
      !unit.objectiveIds?.includes(spec.binding.objectiveId) ||
      !spec.binding.capabilityIds.every(id => unit.capabilityIds.includes(id))) return false
  if (spec.kind === 'explainer') return spec.reviewTopic === null
  return spec.binding.capabilityIds.some(id => REVISION_TOPICS[id] && REVISION_TOPICS[id] === spec.reviewTopic)
}

export function selectAiArtifacts(gateKind, reviewPayload, requested, course, assessments, role = null) {
  if (requested === undefined || Array.isArray(requested) && requested.length === 0) return []
  if (!Array.isArray(requested) || requested.length > 10) {
    fail(400, 'INVALID_AI_SELECTION', 'Choose up to ten proposals from this gate.')
  }
  const units = new Map(unitsOf(course).map(unit => [unit.id, unit]))
  const unique = new Set()
  return requested.map(selection => {
    if (!selection || Object.keys(selection).sort().join(',') !== 'index,stage' ||
        !Number.isSafeInteger(selection.index) || selection.index < 0 ||
        (selection.stage !== PROMOTABLE[gateKind] && !(gateKind === 'G4' && selection.stage === 'A9_AUTHORED'))) {
      fail(400, 'INVALID_AI_SELECTION', 'Choose a supported proposal from this gate.')
    }
    const { stage, index } = selection
    const group = reviewPayload.aiProposals?.[stage]
    const item = group?.items?.[index]
    if (item?.status !== 'succeeded' || (stage === 'A9_AUTHORED'
      ? item.mode !== 'authored' || item.spec?.provenance?.origin !== 'authored'
      : !MODES.has(item.mode))) unavailable()

    let identity = stage
    if (stage === 'A2' && !validateOutline(item.output, course, assessments, role)) unavailable()
    if (stage === 'A8') {
      const unit = units.get(item.output?.items?.[0]?.unitId)
      if (!validateCheckpoint(item.output, unit)) unavailable()
      identity += ':' + unit.id
    }
    if (stage === 'A9' || stage === 'A9_AUTHORED') {
      const unit = units.get(item.spec?.binding?.unitId)
      if (!boundMotion(item.spec, course, unit)) unavailable()
      identity = 'motion:' + unit.id + ':' + item.spec.kind
    }
    if (unique.has(identity)) fail(400, 'INVALID_AI_SELECTION', 'Choose one proposal for each artifact.')
    unique.add(identity)
    return { stage, index, artifactHash: hash(item) }
  })
}

// Keep the review stable if a different gate curates resources or defers a proposal.
export function aiReviewHash(kind, payload, checkpoints) {
  const selectedUnitIds = kind === 'G3' ? payload.acceptedAi.map(({ stage, index }) =>
    payload.aiProposals[stage].items[index].output.items[0].unitId) : []
  const selected = new Set(selectedUnitIds)
  return hash({ payload, checkpoints: checkpoints.filter(item => selected.has(item.unitId)).sort((a, b) => a.unitId.localeCompare(b.unitId)) })
}

function sourceFor(stage, group, item, artifactHash) {
  const publicHash = stage === 'A8' ? hash({ stage, mode: item.mode, model: item.model, promptVersion: item.promptVersion,
    items: item.output.items.map(({ unitId, kind, prompt, choices, misconceptionId }) => ({ unitId, kind, prompt, choices, misconceptionId })) }) : artifactHash
  return {
    stage, mode: item.mode, generatedAt: item.generatedAt ?? group.generatedAt, artifactHash: publicHash, approval: 'human_approved',
    ...(typeof item.model === 'string' ? { model: item.model } : {}),
    ...(typeof item.promptVersion === 'string' ? { promptVersion: item.promptVersion } : {}),
    ...(Number.isSafeInteger(item.latencyMs) ? { latencyMs: item.latencyMs } : {}),
    ...(Number.isSafeInteger(item.reservedMicrodollars) ? { reservedMicrodollars: item.reservedMicrodollars } : {}),
  }
}

function review(unit, kind, source) {
  unit.reviewedAi = { ...unit.reviewedAi, [kind]: source }
}

export function applyOutline(course, output, source) {
  const units = new Map(unitsOf(course).map(unit => [unit.id, unit]))
  for (const entry of output.units) {
    const unit = units.get(entry.unitId)
    if (!unit) continue
    unit.objectives = entry.objectives.map(objective => objective.text.trim())
    unit.objectiveIds = unit.objectives.map((_, i) => unit.id + '-objective-' + (i + 1))
    unit.misconceptions = entry.misconceptions.map(({ text }) => text)
    unit.misconceptionIds = [...new Set([...unit.misconceptionIds, ...entry.misconceptions.map(({ id }) => id)])]
    unit.applicationTask = entry.applicationTask
    if (Number.isSafeInteger(entry.effortMinutes)) unit.effortMinutes = entry.effortMinutes
    if (entry.lesson) {
      unit.lesson = {
        workplaceContext: entry.lesson.workplaceContext, explanation: entry.lesson.explanation, workedExample: entry.lesson.workedExample,
        misconceptions: entry.misconceptions.map(({ id, text, correction }) => ({ id, text, correction: correction ?? null })),
        predictionQuestions: entry.lesson.predictionQuestions, successCriteria: entry.lesson.successCriteria,
        resourceSearchConcepts: entry.lesson.resourceSearchConcepts,
      }
    }
    if (source) review(unit, 'outline', source)
  }
  const capstone = course.modules.find(module => module.level === 'capstone')?.units.find(unit => unit.contentId?.startsWith('practice-capstone:'))
  if (capstone) {
    capstone.title = output.capstone.title
    capstone.applicationTask = output.capstone.brief
    if (Array.isArray(output.capstone.successCriteria)) capstone.lesson = { ...(capstone.lesson ?? {}), successCriteria: output.capstone.successCriteria }
    if (source) review(capstone, 'outline', source)
  }
  if (output.strategy) {
    course.aiPlan = { summary: output.strategy.summary, foundationalConcepts: output.strategy.foundationalConcepts, modules: output.strategy.modules,
      misconceptionPriorities: output.strategy.misconceptionPriorities, rationale: output.rationale, ...(source ? { provenance: source } : {}) }
  }
  course.estimatedMinutes = course.modules.reduce((sum, module) => sum + module.units.reduce((total, unit) => total + unit.effortMinutes, 0), 0)
}

function promoteCheckpoint(checkpoint, unit, output, source) {
  const prefix = 'approved-' + source.artifactHash.slice(0, 12)
  const answers = {}
  const items = output.items.map((item, index) => {
    const id = prefix + '-' + (index + 1)
    const fields = { id, prompt: item.prompt, confidence: true, objectiveId: unit.objectiveIds?.[0], misconceptionId: item.misconceptionId }
    if (item.kind === 'self_explanation') {
      answers[id] = null
      return { ...fields, type: 'why', evaluation: 'self_review' }
    }
    const options = item.choices.map((text, choice) => ({ id: 'option-' + hash([id, choice]).slice(0, 12), text }))
    answers[id] = options[item.answerIndex].id
    return { ...fields, type: 'multiple_choice', options, feedback: item.feedback }
  })
  for (const item of checkpoint.items) {
    if (items.length >= 3) break
    items.push(item)
    if (Object.hasOwn(checkpoint.answers, item.id)) answers[item.id] = checkpoint.answers[item.id]
  }
  if (typeof checkpoint.answers.feedback === 'string') answers.feedback = checkpoint.answers.feedback
  check(resultSize(items), 'The checkpoint does not contain three to five usable items.')
  review(unit, 'checkpoint', source)
  return { ...checkpoint, items, answers, variants: [], provenance: source }
}

const resultSize = items => items.length >= 3 && items.length <= 5

function check(value, message) {
  if (!value) fail(422, 'AI_PROMOTION_INVALID', message)
}

/** Returns a new immutable edition snapshot. Only the publisher persists the result. */
export function promoteAiArtifacts({ course, checkpoints, gates, assessments, decisionHashes, role = null }) {
  const next = structuredClone(course)
  const originalByUnit = new Map(checkpoints.map(item => [item.unitId, item]))
  const byUnit = new Map(originalByUnit)
  const units = new Map(unitsOf(next).map(unit => [unit.id, unit]))
  for (const gate of gates) {
    const accepted = gate.review_payload.acceptedAi
    if (accepted === undefined) continue
    check(Array.isArray(accepted) && accepted.length > 0, 'The approved artifact selection is unreadable.')
    const expected = selectAiArtifacts(gate.kind, gate.review_payload, accepted.map(({ stage, index }) => ({ stage, index })), next, assessments, role)
    check(gate.status === 'approved' && hash(expected) === hash(accepted)
      && gate.subject_hash === aiReviewHash(gate.kind, gate.review_payload, checkpoints) && gate.subject_hash === decisionHashes.get(gate.id),
    'The selected artifact changed after review. An exact human approval is required.')
    for (const { stage, index, artifactHash } of expected) {
      const group = gate.review_payload.aiProposals[stage]
      const item = group.items[index]
      const source = sourceFor(stage, group, item, artifactHash)
      if (stage === 'A2') applyOutline(next, item.output, source)
      if (stage === 'A8') {
        const unit = units.get(item.output.items[0].unitId)
        const baseline = originalByUnit.get(unit.id)
        check(baseline, 'The selected unit has no original checkpoint.')
        byUnit.set(unit.id, promoteCheckpoint(baseline, unit, item.output, source))
      }
      if (stage === 'A9' || stage === 'A9_AUTHORED') {
        const spec = { ...item.spec, provenance: { ...item.spec.provenance, reviewer: 'Authorized CAPABLE reviewer', reviewStatus: 'approved' } }
        const unit = units.get(spec.binding.unitId)
        check(boundMotion(spec, next, unit), 'The approved motion is no longer bound to a valid unit objective.')
        const motion = unit.reviewedAi?.motion ?? []
        review(unit, 'motion', [...motion, { spec, provenance: source, contentHash: contentHash(spec) }])
      }
    }
  }
  return { course: next, checkpoints: [...byUnit.values()], promotedCheckpoints: [...byUnit.values()].filter(item => item !== originalByUnit.get(item.unitId)) }
}
