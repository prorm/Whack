// Stage contracts for the staged AI pipeline: what each stage may see, and the deterministic checks its output must
// pass before a human sees it. Model output is always a proposal. Nothing here publishes, awards or grades.
import { createHash } from 'node:crypto'
import { quoteMatches, validateSemanticProposal } from '../compiler.mjs'
import { computeFacts, validateLesson, COMPONENT_IDS, FPS, LIMITS, MOTION_SCHEMA } from '../../../../app/src/capx/motion/spec.ts'

export const MEASURABLE_VERBS = ['identify', 'trace', 'compute', 'calculate', 'explain', 'write', 'compare', 'diagnose', 'implement', 'test', 'reconcile',
  'classify', 'predict', 'debug', 'design', 'verify', 'configure', 'measure', 'review', 'document', 'refactor', 'deploy', 'query', 'evaluate', 'justify']
const CLAIMS = /\b(?:certif(?:y|ied|icate)|guarantee[sd]?|job[- ]ready|employment[- ]ready|you (?:have )?passed|awarded|verified (?:skill|capability)|hire[sd]? you)\b/i
const URLISH = /https?:\/\/|www\.|javascript:/i
const NEGATION = /\b(?:not (?:required|needed|necessary)|no need|don't need|do not need|without|optional|nice to have|not a must)\b/i
const MISCONCEPTION = /^mc\.[a-z0-9-]{2,50}$/

/** Approved blueprints and every capability they require. A blueprint can appear in several catalog entries. */
function approvedBlueprints(assessments) {
  const map = new Map()
  for (const item of assessments.filter((entry) => entry.status === 'approved')) {
    const set = map.get(item.blueprintId) ?? new Set()
    for (const test of item.tests) if (test.required) set.add(test.capabilityId)
    map.set(item.blueprintId, set)
  }
  return map
}
const sha = (value) => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex')
const unitsOf = (course) => course.modules.flatMap((module) => module.units)
function textIssues(value, where) {
  const issues = []
  if (typeof value !== 'string') return [`${where} is not text.`]
  if (URLISH.test(value)) issues.push(`${where} contains a URL.`)
  if (CLAIMS.test(value)) issues.push(`${where} makes a certification, award or readiness claim.`)
  return issues
}

// ---------------------------------------------------------------- A1 requirement analyst
const A1 = {
  buildInput({ sourceText, capabilities }) {
    return { sourceText, allowedCapabilities: capabilities.map(({ id, title }) => ({ id, title })).sort((a, b) => a.id.localeCompare(b.id)) }
  },
  validate(output, { sourceText, capabilities, compiledCapabilityIds = [] }) {
    const accepted = []
    const rejected = []
    const pending = []
    const mapped = output.workUnits.filter((unit) => unit.capabilityId)
    const checked = validateSemanticProposal({ requirements: mapped.map((unit) => ({ capabilityId: unit.capabilityId, quote: unit.quote,
      span: { start: unit.start, end: unit.end }, confidence: unit.confidence, priority: unit.priority, level: unit.level })) }, sourceText, capabilities)
    const rejectedIndex = new Map(checked.rejected.map(({ index, reason }) => [index, reason]))
    mapped.forEach((unit, index) => {
      const context = sourceText.slice(Math.max(0, unit.start - 48), unit.end + 24)
      let reason = rejectedIndex.get(index) ?? textIssues(unit.rationale, 'rationale')[0] ?? null
      if (!reason && unit.priority === 'must' && NEGATION.test(context)) reason = 'The source negates or relaxes this requirement; it cannot be a must.'
      if (reason) rejected.push({ capabilityId: unit.capabilityId, quote: unit.quote, reason })
      else accepted.push({ ...unit, agreement: compiledCapabilityIds.includes(unit.capabilityId) ? 'matches_compiler' : 'new_for_employer_review', status: 'pending_employer_confirmation' })
    })
    for (const item of [...output.unsupported, ...output.workUnits.filter((unit) => !unit.capabilityId).map((unit) => ({ term: unit.tools[0] ?? unit.action.slice(0, 80), quote: unit.quote, start: unit.start, end: unit.end, reason: unit.rationale }))]) {
      if (!quoteMatches(sourceText, item.quote, { start: item.start, end: item.end })) rejected.push({ term: item.term, reason: 'Unsupported term does not quote the source exactly.' })
      else pending.push({ term: item.term, quote: item.quote, start: item.start, end: item.end, reason: item.reason, validation: 'awaiting_validation' })
    }
    return { ok: true, accepted, pending, rejected, errors: [] }
  },
}

// ---------------------------------------------------------------- A2 curriculum architect
const A2 = {
  buildInput({ role, course, assessments }) {
    return {
      roleTitle: role.title,
      units: unitsOf(course).map((unit) => ({ unitId: unit.id, title: unit.title, capabilityIds: unit.capabilityIds, prerequisiteIds: unit.prerequisiteIds ?? [],
        currentObjectives: unit.objectives, validation: unit.validation })),
      approvedAssessments: [...approvedBlueprints(assessments)].map(([blueprintId, ids]) => ({ blueprintId, capabilityIds: [...ids].sort() })),
      allowedVerbs: MEASURABLE_VERBS,
    }
  },
  validate(output, { course, assessments }) {
    const errors = []
    const units = new Map(unitsOf(course).map((unit) => [unit.id, unit]))
    const seen = new Set()
    const approved = approvedBlueprints(assessments)
    for (const [index, proposal] of output.units.entries()) {
      const where = `units[${index}]`
      const unit = units.get(proposal.unitId)
      if (!unit) { errors.push(`${where}.unitId is not a unit of this course.`); continue }
      if (seen.has(proposal.unitId)) errors.push(`${where}.unitId is repeated.`)
      seen.add(proposal.unitId)
      if (!proposal.objectives.length) errors.push(`${where} has no objectives.`)
      for (const [o, objective] of proposal.objectives.entries()) {
        const verb = objective.verb.toLowerCase()
        if (!MEASURABLE_VERBS.includes(verb)) errors.push(`${where}.objectives[${o}].verb is not measurable.`)
        else if (!new RegExp(`\\b${verb}`, 'i').test(objective.text)) errors.push(`${where}.objectives[${o}] does not use its verb.`)
        errors.push(...textIssues(objective.text, `${where}.objectives[${o}].text`))
        if (objective.evidence !== 'learning-only') {
          const blueprint = /^assessment:([\w.-]{1,100})$/.exec(objective.evidence)?.[1]
          const covered = blueprint && approved.get(blueprint)
          if (!covered || !unit.capabilityIds.some((id) => covered.has(id))) errors.push(`${where}.objectives[${o}].evidence names no approved assessment for this unit.`)
        }
      }
      if (new Set(proposal.misconceptions.map(item => item.id)).size !== proposal.misconceptions.length) errors.push(`${where}.misconceptions repeats an ID.`)
      for (const [m, misconception] of proposal.misconceptions.entries()) {
        if (!MISCONCEPTION.test(misconception.id)) errors.push(`${where}.misconceptions[${m}].id must look like mc.short-name.`)
        errors.push(...textIssues(misconception.text, `${where}.misconceptions[${m}].text`))
      }
      errors.push(...textIssues(proposal.applicationTask, `${where}.applicationTask`))
    }
    errors.push(...textIssues(output.capstone.title, 'capstone.title'), ...textIssues(output.capstone.brief, 'capstone.brief'), ...textIssues(output.rationale, 'rationale'))
    const missing = [...units.keys()].filter((id) => !seen.has(id))
    return { ok: errors.length === 0, errors, coverage: { proposedUnits: seen.size, courseUnits: units.size, missingUnitIds: missing } }
  },
}

// ---------------------------------------------------------------- A3 curriculum critic
const A3 = {
  buildInput({ course, deterministicFindings }) {
    return { title: course.title, units: unitsOf(course).map((unit) => ({ unitId: unit.id, title: unit.title, objectives: unit.objectives,
      effortMinutes: unit.effortMinutes, validation: unit.validation, prerequisiteIds: unit.prerequisiteIds ?? [] })), deterministicFindings }
  },
  validate(output, { course }) {
    const ids = new Set(unitsOf(course).map((unit) => unit.id))
    const errors = []
    output.findings.forEach((finding, index) => {
      if (finding.unitId !== null && !ids.has(finding.unitId)) errors.push(`findings[${index}].unitId is not a unit of this course.`)
      errors.push(...textIssues(finding.finding, `findings[${index}].finding`).filter((issue) => !issue.includes('claim')))
    })
    return { ok: errors.length === 0, errors, advisory: true }
  },
}

// ---------------------------------------------------------------- A6 resource evaluator
const A6 = {
  buildInput({ unit, candidates }) {
    return { unit: { unitId: unit.id, title: unit.title, objectives: unit.objectives, objectiveIds: unit.objectiveIds },
      candidates: candidates.map((item) => ({ resourceId: item.id, title: item.title, creator: item.creatorName ?? null, minutes: item.minutes ?? null,
        language: item.language ?? null, excerpt: (item.description ?? '').slice(0, 400) })) }
  },
  validate(output, { unit, candidates }) {
    const ids = new Set(candidates.map((item) => item.id))
    const objectives = new Set(unit.objectiveIds)
    const errors = []
    output.evaluations.forEach((item, index) => {
      if (!ids.has(item.resourceId)) errors.push(`evaluations[${index}].resourceId was not a candidate.`)
      if (item.objectiveIds.some((id) => !objectives.has(id))) errors.push(`evaluations[${index}].objectiveIds names an unknown objective.`)
      errors.push(...textIssues(item.rationale, `evaluations[${index}].rationale`))
    })
    return { ok: errors.length === 0, errors, advisory: true }
  },
}

// ---------------------------------------------------------------- A8 checkpoint author
const A8 = {
  buildInput({ unit, misconceptions, facts = {} }) {
    return { unit: { unitId: unit.id, title: unit.title, objectives: unit.objectives }, misconceptions, facts }
  },
  validate(output, { unit, misconceptions }) {
    const allowed = new Set(misconceptions.map((item) => item.id))
    const errors = []
    if (!output.items.some(item => item.kind !== 'self_explanation') || output.items.length > 5) errors.push('A checkpoint needs a graded practice item and at most five items.')
    output.items.forEach((item, index) => {
      const where = `items[${index}]`
      if (item.unitId !== unit.id) errors.push(`${where}.unitId must be ${unit.id}.`)
      if (!allowed.has(item.misconceptionId)) errors.push(`${where}.misconceptionId is not one of the unit misconceptions.`)
      if (item.kind === 'self_explanation') {
        if (item.choices.length || item.answerIndex !== -1) errors.push(`${where} self-explanation items have no choices and answerIndex -1.`)
      } else if (item.choices.length < 2 || item.answerIndex < 0 || item.answerIndex >= item.choices.length || new Set(item.choices).size !== item.choices.length) {
        errors.push(`${where} needs two to four distinct choices and one valid answerIndex.`)
      }
      errors.push(...textIssues(item.prompt, `${where}.prompt`), ...textIssues(item.feedback, `${where}.feedback`))
      item.choices.forEach((choice, choiceIndex) => errors.push(...textIssues(choice, `${where}.choices[${choiceIndex}]`)))
    })
    return { ok: errors.length === 0, errors, gradingUse: 'practice_only' }
  },
}

// ---------------------------------------------------------------- A9 motion director → MotionLessonSpec
export function specFromDirection(output, context) {
  const scenes = output.scenes.map((scene) => {
    let props
    try { props = JSON.parse(scene.propsJson) } catch { props = { __invalid: 'propsJson is not JSON' } }
    const durationInFrames = Math.round(scene.durationSeconds * FPS)
    return { id: scene.id, component: scene.component, durationInFrames, description: scene.description, props,
      captions: scene.captions.map((caption) => ({ from: Math.round(caption.fromSeconds * FPS), to: Math.min(durationInFrames, Math.round(caption.toSeconds * FPS)), text: caption.text })) }
  })
  const draft = {
    schema: MOTION_SCHEMA, id: `draft-${context.kind === 'revision-reel' ? 'reel' : 'explainer'}-${sha([context.binding, output.title]).slice(0, 10)}`, version: 1,
    kind: context.kind, title: output.title, summary: output.summary, binding: context.binding, misconceptionIds: context.misconceptionIds,
    reviewTopic: context.reviewTopic ?? null, audience: context.audience, locale: 'en-IN', aspect: context.kind === 'revision-reel' ? '9:16' : '16:9', fps: FPS,
    simulators: context.simulators, facts: computeFacts(context.simulators), scenes,
    provenance: { origin: 'model-draft', model: context.model, promptVersion: context.promptVersion, sources: ['CAPABLE payments simulator'], reviewer: null, reviewStatus: 'draft' },
    narration: { mode: 'silent-captions', voice: null },
  }
  return draft
}

const A9 = {
  buildInput({ objective, misconception, kind, simulators }) {
    const window = LIMITS[kind]
    return { objective, misconception, kind, aspect: kind === 'revision-reel' ? '9:16' : '16:9', durationSeconds: { min: window.minFrames / FPS, max: window.maxFrames / FPS },
      components: COMPONENT_IDS, componentHints: COMPONENT_HINTS,
      simulators: Object.fromEntries(Object.entries(simulators).map(([alias, entry]) => [alias, { id: entry.id, facts: computeFacts({ [alias]: entry })[alias] }])) }
  },
  validate(output, context) {
    const spec = specFromDirection(output, context)
    const result = validateLesson(spec)
    return { ok: result.ok, errors: result.errors, spec: result.ok ? spec : null }
  },
}

export const COMPONENT_HINTS = {
  'title-card': 'kicker, title, subtitle?', 'packet-flow': 'title, trace ("alias.traceId"), route (payment|refund)', ledger: 'title, trace, highlight (duplicates|refunds|none)',
  'split-compare': 'title, left (trace), right (trace), metric (credited|refunded), leftVerdict, rightVerdict', 'backoff-timeline': 'title, source (backoff alias)',
  'code-diff': 'title, file, before (lines), after (lines), note', 'test-console': 'title, source (refund alias)', 'number-line': 'title, source (refund alias)',
  'state-machine': 'title, source (timeout alias)', 'incident-trace': 'title, lines [{time, text, tone}], pin', dag: 'title, nodes [{id,label}], edges [[from,to]]',
  architecture: 'title, stops [{label, kind, detail}]', prediction: 'question, choices, answerIndex, explanation, thinkFrames (60-240)', summary: 'title, points',
}

// ---------------------------------------------------------------- A10 offline assessment drafter
const A10 = {
  buildInput({ capability, roleTitle, existingFamilies }) {
    return { capability: { id: capability.id, title: capability.title }, roleTitle, existingFamilies }
  },
  validate(output, { capability }) {
    const errors = []
    const family = output.family
    if (family.capabilityId !== capability.id) errors.push('family.capabilityId must match the requested capability.')
    for (const [key, value] of [['scenario', family.scenario], ['referenceBehavior', family.referenceBehavior]]) errors.push(...textIssues(value, `family.${key}`))
    if (/\b(?:answer|solution)\s*(?:is|=|:)|\bseed\b|\bcanary\b|\bhidden test\b/i.test(JSON.stringify(family))) errors.push('family includes answer, seed, canary or hidden-test material.')
    if (family.rubric.length < 2) errors.push('family.rubric needs at least two observable criteria.')
    return { ok: errors.length === 0, errors, status: 'draft_needs_sme_and_oracle_tests', registered: false }
  },
}

// ---------------------------------------------------------------- Mentor explainer (practice only)
const MENTOR = {
  buildInput({ unit, question }) {
    return { question, passages: { objective: unit.objectives, misconception: unit.misconceptions ?? [], recall: unit.recall ? [unit.recall] : [], notes: unit.notes ? [unit.notes] : [] } }
  },
  validate(output, { unit }) {
    const passages = { objective: unit.objectives, misconception: unit.misconceptions ?? [], recall: unit.recall ? [unit.recall] : [], notes: unit.notes ? [unit.notes] : [] }
    const errors = []
    output.citations.forEach((citation, index) => { if (!passages[citation.field]?.[citation.index]) errors.push(`citations[${index}] names a passage that was not provided.`) })
    errors.push(...textIssues(output.answer, 'answer'))
    if (!output.citations.length && !output.escalateToMentor) errors.push('An uncited answer must escalate to a human mentor.')
    return { ok: errors.length === 0, errors, practiceOnly: true }
  },
}

export const STAGE_CONTRACTS = { A1, A2, A3, A6, A8, A9, A10, MENTOR }
