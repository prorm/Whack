// Stage contracts for the staged AI pipeline: what each stage may see, and the deterministic checks its output must
// pass before a human sees it. Model output is always a proposal. Nothing here publishes, awards or grades.
import { createHash } from 'node:crypto'
import { quoteMatches, validateSemanticProposal } from '../compiler.mjs'
import { computeFacts, validateLesson, CORE_COMPONENT_IDS as COMPONENT_IDS, FPS, LIMITS, MOTION_SCHEMA } from '../../../../app/src/capx/motion/spec.ts'

import { MEASURABLE_VERBS } from './prompts.mjs'
import { looksLikeSecret } from './guard.mjs'
export { MEASURABLE_VERBS }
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
/** Server-side span binding: the quote must occur verbatim in the source; the server picks the occurrence nearest the
 *  model's offset. A quote that is not an exact substring stays unbound and is rejected downstream. */
export function bindQuote(sourceText, quote, start) {
  if (typeof quote !== 'string' || !quote.trim()) return null
  if (Number.isSafeInteger(start) && sourceText.slice(start, start + quote.length) === quote) return { start, end: start + quote.length }
  let best = null
  for (let at = sourceText.indexOf(quote); at !== -1; at = sourceText.indexOf(quote, at + 1)) {
    if (!best || Math.abs(at - (start ?? 0)) < Math.abs(best - (start ?? 0))) best = at
  }
  return best === null ? null : { start: best, end: best + quote.length }
}
const rebind = (sourceText, item) => {
  const span = bindQuote(sourceText, item.quote, item.start)
  return span ? { ...item, ...span } : item
}

const A1 = {
  buildInput({ sourceText, capabilities }) {
    return { sourceText, allowedCapabilities: capabilities.map(({ id, title }) => ({ id, title })).sort((a, b) => a.id.localeCompare(b.id)) }
  },
  validate(raw, { sourceText, capabilities, compiledCapabilityIds = [] }) {
    const output = { ...raw, workUnits: raw.workUnits.map((unit) => rebind(sourceText, unit)), unsupported: raw.unsupported.map((item) => rebind(sourceText, item)) }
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
      else if (!pending.some((other) => other.term.toLowerCase() === item.term.toLowerCase() || (other.start === item.start && other.end === item.end))) {
        pending.push({ term: item.term, quote: item.quote, start: item.start, end: item.end, reason: item.reason, validation: 'awaiting_validation' })
      }
    }
    return { ok: true, accepted, pending, rejected, errors: [] }
  },
}

// ---------------------------------------------------------------- A2 staged curriculum compiler
// A2.1 plans, A2.2 writes bounded batches, A2.3 (assembleOutline + validateOutline) binds every identifier deterministically.
export const UNIT_EFFORT = { min: 10, max: 20 }
export const MODULE_MAX_MINUTES = 90
export const A2_BATCH_SIZE = 4
const FABRICATED_REFERENCE = /\bdoi:|\bisbn\b|\bet al\.|\[\d+\]|\(\s*[A-Z][a-z]+,? (?:19|20)\d{2}\s*\)/i
const SECRETISH = /\bAIza[0-9A-Za-z_-]{20,}|\bsk-(?:ant-)?[A-Za-z0-9_-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY|\bghp_[A-Za-z0-9]{20,}|\bxox[abp]-[A-Za-z0-9-]{10,}/
const isCapstone = (unit) => (unit.contentId ?? '').startsWith('practice-capstone:')
const contentUnitsOf = (course) => unitsOf(course).filter((unit) => !isCapstone(unit))
export const slugify = (value) => String(value ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '')

function contentIssues(value, where) {
  const issues = textIssues(value, where)
  if (typeof value !== 'string') return issues
  if (FABRICATED_REFERENCE.test(value)) issues.push(`${where} cites a reference the platform cannot verify.`)
  if (SECRETISH.test(value) || value.split(/\s+/).some((token) => looksLikeSecret(token))) issues.push(`${where} contains a credential-like value.`)
  return issues
}

/** Deterministic evidence binding: the approved blueprint that tests this unit's capability, or learning-only. */
export function evidenceFor(unit, assessments) {
  if (unit.validation !== 'validated') return 'learning-only'
  for (const [blueprintId, ids] of approvedBlueprints(assessments)) if (unit.capabilityIds.some((id) => ids.has(id))) return `assessment:${blueprintId}`
  return 'learning-only'
}

/** Server-side plan: short refs, prerequisite refs in course order and fixed batches. Pure and stable for a course version. */
export function planCurriculum({ role, course, assessments }) {
  const units = contentUnitsOf(course)
  const refOf = new Map(units.map((unit, index) => [unit.id, `U${index + 1}`]))
  const quotes = (role.requirements ?? []).map((item) => ({ capabilityId: item.capabilityId ?? null, priority: item.priority ?? null,
    quote: String(item.quote ?? item.text ?? item.label ?? '').slice(0, 240) })).filter((item) => item.quote)
  const entries = units.map((unit) => ({
    ref: refOf.get(unit.id), unitId: unit.id, title: unit.title, capabilityIds: unit.capabilityIds, validation: unit.validation,
    prerequisiteRefs: (unit.prerequisiteIds ?? []).map((id) => refOf.get(id)).filter(Boolean),
    prerequisiteTitles: (unit.prerequisiteIds ?? []).map((id) => units.find((item) => item.id === id)?.title).filter(Boolean),
    currentObjectives: unit.objectives, evidence: evidenceFor(unit, assessments) === 'learning-only' ? 'learning-only' : 'assessed',
    workQuotes: quotes.filter((item) => item.capabilityId && unit.capabilityIds.includes(item.capabilityId)).map((item) => item.quote).slice(0, 3),
  }))
  const batches = []
  for (let index = 0; index < entries.length; index += A2_BATCH_SIZE) batches.push(entries.slice(index, index + A2_BATCH_SIZE))
  return { roleTitle: role.title, entries, refOf, batches, quotes: quotes.slice(0, 24) }
}

const A2_1 = {
  buildInput({ role, course, assessments }) {
    const plan = planCurriculum({ role, course, assessments })
    return {
      roleTitle: plan.roleTitle, workProfile: plan.quotes,
      units: plan.entries.map(({ ref, title, capabilityIds, prerequisiteRefs, evidence, validation }) => ({ ref, title, capabilityIds, prerequisiteRefs, evidence, validation })),
      constraints: { unitMinutes: UNIT_EFFORT, moduleMaxMinutes: MODULE_MAX_MINUTES, maxModules: 8 },
    }
  },
  validate(output, { role, course, assessments }) {
    const plan = planCurriculum({ role, course, assessments })
    const known = new Map(plan.entries.map((entry) => [entry.ref, entry]))
    const errors = []
    const order = []
    output.modules.forEach((module, m) => {
      if (!module.unitRefs.length) errors.push(`modules[${m}] has no units.`)
      errors.push(...contentIssues(module.title, `modules[${m}].title`), ...contentIssues(module.purpose, `modules[${m}].purpose`))
      for (const ref of module.unitRefs) {
        if (!known.has(ref)) errors.push(`modules[${m}] names unknown unit ref ${String(ref).slice(0, 8)}.`)
        else if (order.includes(ref)) errors.push(`Unit ref ${ref} appears more than once.`)
        else order.push(ref)
      }
    })
    const missing = plan.entries.map((entry) => entry.ref).filter((ref) => !order.includes(ref))
    if (missing.length) errors.push(`Every unit ref must appear exactly once; missing ${missing.join(', ')}.`)
    order.forEach((ref, index) => {
      const late = known.get(ref).prerequisiteRefs.filter((prerequisite) => order.includes(prerequisite) && !order.slice(0, index).includes(prerequisite))
      if (late.length) errors.push(`${ref} is placed before its prerequisite ${late.join(', ')}.`)
    })
    output.misconceptionPriorities.forEach((item, index) => {
      if (!known.has(item.unitRef)) errors.push(`misconceptionPriorities[${index}].unitRef is unknown.`)
      errors.push(...contentIssues(item.focus, `misconceptionPriorities[${index}].focus`))
    })
    if (output.capstone.successCriteria.length < 2) errors.push('capstone needs at least two observable success criteria.')
    for (const [key, value] of [['strategy', output.strategy], ['rationale', output.rationale], ['capstone.title', output.capstone.title], ['capstone.brief', output.capstone.brief]]) errors.push(...contentIssues(value, key))
    output.capstone.successCriteria.forEach((item, index) => errors.push(...contentIssues(item, `capstone.successCriteria[${index}]`)))
    output.foundationalConcepts.forEach((item, index) => errors.push(...contentIssues(item, `foundationalConcepts[${index}]`)))
    if (output.strategy.trim().length < 80) errors.push('strategy is too short to guide unit writing.')
    return { ok: errors.length === 0, errors }
  },
}

const A2_2 = {
  buildInput({ role, batch, strategy }) {
    return {
      roleTitle: role.title, strategy: strategy.strategy, foundationalConcepts: strategy.foundationalConcepts,
      units: batch.map((entry) => ({ ref: entry.ref, title: entry.title, capabilityIds: entry.capabilityIds, buildsOn: entry.prerequisiteTitles,
        currentObjectives: entry.currentObjectives, evidence: entry.evidence, workProfileQuotes: entry.workQuotes,
        priorityMisconception: strategy.misconceptionPriorities.find((item) => item.unitRef === entry.ref)?.focus ?? null })),
      effortMinutes: UNIT_EFFORT,
    }
  },
  validate(output, { batch }) {
    const refs = batch.map((entry) => entry.ref)
    const errors = []
    const seen = new Set()
    output.units.forEach((unit, index) => {
      const where = `units[${index}]`
      if (!refs.includes(unit.ref)) { errors.push(`${where}.ref must be one of ${refs.join(', ')}.`); return }
      if (seen.has(unit.ref)) errors.push(`${where}.ref ${unit.ref} is repeated.`)
      seen.add(unit.ref)
      if (!unit.objectives.length) errors.push(`${where} needs at least one objective.`)
      unit.objectives.forEach((objective, o) => {
        if (!new RegExp(`\\b${objective.verb}`, 'i').test(objective.text)) errors.push(`${where}.objectives[${o}].text must use its verb "${objective.verb}".`)
        if (objective.text.trim().length < 20) errors.push(`${where}.objectives[${o}].text is too short to be measurable.`)
        errors.push(...contentIssues(objective.text, `${where}.objectives[${o}].text`))
      })
      if (unit.explanation.trim().length < 250) errors.push(`${where}.explanation must teach the concept in at least 250 characters.`)
      if (unit.workedExample.trim().length < 150) errors.push(`${where}.workedExample must show the steps in at least 150 characters.`)
      if (!unit.misconceptions.length) errors.push(`${where} needs at least one misconception.`)
      const names = unit.misconceptions.map((item) => slugify(item.name))
      if (names.some((name) => name.length < 2)) errors.push(`${where}.misconceptions need a short plain-word name.`)
      if (new Set(names).size !== names.length) errors.push(`${where}.misconceptions repeat a name.`)
      if (!unit.predictionQuestions.length) errors.push(`${where} needs at least one prediction question.`)
      unit.predictionQuestions.forEach((question, q) => {
        if (question.choices.length < 2 || new Set(question.choices.map((choice) => choice.trim().toLowerCase())).size !== question.choices.length) errors.push(`${where}.predictionQuestions[${q}] needs two to four distinct choices.`)
        if (question.answerIndex >= question.choices.length) errors.push(`${where}.predictionQuestions[${q}].answerIndex is outside its choices.`)
        for (const [key, value] of [['prompt', question.prompt], ['explanation', question.explanation], ...question.choices.map((choice, c) => [`choices[${c}]`, choice])]) errors.push(...contentIssues(value, `${where}.predictionQuestions[${q}].${key}`))
      })
      if (unit.successCriteria.length < 2) errors.push(`${where} needs at least two observable success criteria.`)
      if (unit.effortMinutes < UNIT_EFFORT.min || unit.effortMinutes > UNIT_EFFORT.max) errors.push(`${where}.effortMinutes must be ${UNIT_EFFORT.min} to ${UNIT_EFFORT.max}.`)
      for (const [key, value] of [['workplaceContext', unit.workplaceContext], ['explanation', unit.explanation], ['workedExample', unit.workedExample], ['applicationTask', unit.applicationTask],
        ...unit.misconceptions.flatMap((item, m) => [[`misconceptions[${m}].text`, item.text], [`misconceptions[${m}].correction`, item.correction]]),
        ...unit.successCriteria.map((item, c) => [`successCriteria[${c}]`, item]), ...unit.resourceSearchConcepts.map((item, c) => [`resourceSearchConcepts[${c}]`, item])]) {
        errors.push(...contentIssues(value, `${where}.${key}`))
      }
    })
    const missing = refs.filter((ref) => !seen.has(ref))
    if (missing.length) errors.push(`Write content for every ref in this batch; missing ${missing.join(', ')}.`)
    return { ok: errors.length === 0, errors }
  },
}

/** Canonical modules are capped at 90 minutes. When proposed efforts overflow a module, scale them down
 *  deterministically (never below the unit minimum) and keep the model's figure as proposedEffortMinutes. */
function fitModuleDurations(course, units) {
  const byId = new Map(units.map((unit) => [unit.unitId, unit]))
  for (const module of course.modules) {
    const fixed = module.units.filter((unit) => !byId.has(unit.id)).reduce((sum, unit) => sum + unit.effortMinutes, 0)
    const entries = module.units.map((unit) => byId.get(unit.id)).filter(Boolean)
    const proposed = entries.reduce((sum, unit) => sum + unit.effortMinutes, 0)
    if (fixed + proposed <= MODULE_MAX_MINUTES || !entries.length) continue
    const factor = (MODULE_MAX_MINUTES - fixed) / proposed
    for (const unit of entries) {
      unit.proposedEffortMinutes = unit.effortMinutes
      unit.effortMinutes = Math.max(UNIT_EFFORT.min, Math.floor(unit.effortMinutes * factor))
    }
    let total = fixed + entries.reduce((sum, unit) => sum + unit.effortMinutes, 0)
    for (const unit of [...entries].sort((x, y) => y.effortMinutes - x.effortMinutes)) {
      while (total > MODULE_MAX_MINUTES && unit.effortMinutes > UNIT_EFFORT.min) { unit.effortMinutes--; total-- }
    }
  }
}

/** A2.3: rebuild the whole outline on canonical IDs. Model text fills content fields only. */
export function assembleOutline({ role, course, assessments, strategy, batches }) {
  const plan = planCurriculum({ role, course, assessments })
  const byRef = new Map(batches.flatMap((batch) => batch.units).map((unit) => [unit.ref, unit]))
  const courseUnits = new Map(unitsOf(course).map((unit) => [unit.id, unit]))
  const units = plan.entries.map((entry) => {
    const written = byRef.get(entry.ref)
    if (!written) return null
    const evidence = evidenceFor(courseUnits.get(entry.unitId), assessments)
    const ids = new Set()
    const misconceptions = written.misconceptions.map((item) => {
      const base = slugify(item.name).slice(0, 46) || 'idea'
      let id = `mc.${base}`
      for (let n = 2; ids.has(id); n++) id = `mc.${base}-${n}`
      ids.add(id)
      return { id, text: item.text.trim(), correction: item.correction.trim() }
    })
    return {
      unitId: entry.unitId,
      objectives: written.objectives.map((objective, index) => ({ objectiveId: `${entry.unitId}-objective-${index + 1}`, verb: objective.verb, text: objective.text.trim(),
        evidence: index === 0 ? evidence : 'learning-only' })),
      misconceptions, applicationTask: written.applicationTask.trim(), effortMinutes: written.effortMinutes,
      lesson: {
        workplaceContext: written.workplaceContext.trim(), explanation: written.explanation.trim(), workedExample: written.workedExample.trim(),
        predictionQuestions: written.predictionQuestions.map((question) => ({ prompt: question.prompt.trim(), choices: question.choices.map((choice) => choice.trim()),
          answerIndex: question.answerIndex, explanation: question.explanation.trim(), misconceptionId: misconceptions[0]?.id ?? null })),
        successCriteria: written.successCriteria.map((item) => item.trim()), resourceSearchConcepts: written.resourceSearchConcepts.map((item) => item.trim()),
      },
    }
  }).filter(Boolean)
  fitModuleDurations(course, units)
  const unitIdOf = new Map(plan.entries.map((entry) => [entry.ref, entry.unitId]))
  return {
    schema: 'capx.outline/2',
    strategy: {
      summary: strategy.strategy.trim(), foundationalConcepts: strategy.foundationalConcepts.map((item) => item.trim()),
      modules: strategy.modules.map((module) => ({ title: module.title.trim(), purpose: module.purpose.trim(), unitIds: module.unitRefs.map((ref) => unitIdOf.get(ref)).filter(Boolean) })),
      misconceptionPriorities: strategy.misconceptionPriorities.filter((item) => unitIdOf.has(item.unitRef)).map((item) => ({ unitId: unitIdOf.get(item.unitRef), focus: item.focus.trim() })),
    },
    units,
    capstone: { title: strategy.capstone.title.trim(), brief: strategy.capstone.brief.trim(), successCriteria: strategy.capstone.successCriteria.map((item) => item.trim()) },
    rationale: strategy.rationale.trim(),
  }
}

/** Full-course checks for an assembled outline, re-run at mentor selection and at publication. */
export function validateOutline(outline, { course, assessments, role = null }) {
  const errors = []
  if (!outline || typeof outline !== 'object' || outline.schema !== 'capx.outline/2' || !Array.isArray(outline.units)) {
    return { ok: false, errors: ['The outline is not an assembled capx.outline/2 document.'], coverage: null }
  }
  const courseUnits = unitsOf(course)
  const contentUnits = contentUnitsOf(course)
  const byId = new Map(courseUnits.map((unit) => [unit.id, unit]))
  const order = new Map(courseUnits.map((unit, index) => [unit.id, index]))
  for (const unit of courseUnits) {
    const late = (unit.prerequisiteIds ?? []).filter((id) => !(order.get(id) < order.get(unit.id)))
    if (late.length) errors.push(`Course order places ${unit.id} before its prerequisite ${late.join(', ')}.`)
  }
  const seen = new Set()
  outline.units.forEach((entry, index) => {
    const where = `units[${index}]`
    const unit = byId.get(entry?.unitId)
    if (!unit || isCapstone(unit)) { errors.push(`${where}.unitId is not a content unit of this course.`); return }
    if (seen.has(unit.id)) errors.push(`${where}.unitId ${unit.id} is repeated.`)
    seen.add(unit.id)
    const objectives = Array.isArray(entry.objectives) ? entry.objectives : []
    if (!objectives.length || objectives.length > 3) errors.push(`${where} needs one to three objectives.`)
    const expected = evidenceFor(unit, assessments)
    objectives.forEach((objective, o) => {
      if (objective.objectiveId !== `${unit.id}-objective-${o + 1}`) errors.push(`${where}.objectives[${o}] has an unstable objective ID.`)
      if (!MEASURABLE_VERBS.includes(objective.verb) || !new RegExp(`\\b${objective.verb}`, 'i').test(objective.text ?? '')) errors.push(`${where}.objectives[${o}] is not measurable.`)
      if (objective.evidence !== (o === 0 ? expected : 'learning-only')) errors.push(`${where}.objectives[${o}].evidence does not match the approved assessments.`)
      errors.push(...contentIssues(objective.text, `${where}.objectives[${o}].text`))
    })
    const misconceptions = Array.isArray(entry.misconceptions) ? entry.misconceptions : []
    if (!misconceptions.length) errors.push(`${where} has no misconceptions.`)
    misconceptions.forEach((item, m) => {
      if (!MISCONCEPTION.test(item.id ?? '')) errors.push(`${where}.misconceptions[${m}].id must look like mc.short-name.`)
      errors.push(...contentIssues(item.text, `${where}.misconceptions[${m}].text`), ...contentIssues(item.correction, `${where}.misconceptions[${m}].correction`))
    })
    if (new Set(misconceptions.map((item) => item.id)).size !== misconceptions.length) errors.push(`${where}.misconceptions repeats an ID.`)
    if (!Number.isSafeInteger(entry.effortMinutes) || entry.effortMinutes < UNIT_EFFORT.min || entry.effortMinutes > UNIT_EFFORT.max) errors.push(`${where}.effortMinutes must be ${UNIT_EFFORT.min} to ${UNIT_EFFORT.max}.`)
    const lesson = entry.lesson ?? {}
    for (const key of ['workplaceContext', 'explanation', 'workedExample']) errors.push(...contentIssues(lesson[key], `${where}.lesson.${key}`))
    errors.push(...contentIssues(entry.applicationTask, `${where}.applicationTask`))
    ;(Array.isArray(lesson.predictionQuestions) ? lesson.predictionQuestions : []).forEach((question, q) => {
      if (!Array.isArray(question.choices) || question.choices.length < 2 || !Number.isSafeInteger(question.answerIndex) || question.answerIndex < 0 || question.answerIndex >= question.choices.length) {
        errors.push(`${where}.lesson.predictionQuestions[${q}] is malformed.`)
      }
    })
  })
  const missing = contentUnits.map((unit) => unit.id).filter((id) => !seen.has(id))
  if (missing.length) errors.push(`The outline is missing units: ${missing.join(', ')}.`)
  const covered = new Set(outline.units.flatMap((entry) => byId.get(entry.unitId)?.capabilityIds ?? []))
  const required = (role?.requirements ?? []).filter((item) => item.priority === 'must' && item.capabilityId).map((item) => item.capabilityId)
  const uncovered = [...new Set(required)].filter((id) => contentUnits.some((unit) => unit.capabilityIds.includes(id)) && !covered.has(id))
  if (uncovered.length) errors.push(`Required capabilities are not covered: ${uncovered.join(', ')}.`)
  for (const module of course.modules) {
    const minutes = module.units.reduce((sum, unit) => sum + (outline.units.find((entry) => entry.unitId === unit.id)?.effortMinutes ?? unit.effortMinutes), 0)
    if (minutes > MODULE_MAX_MINUTES) errors.push(`Module ${module.id} would last ${minutes} minutes; the limit is ${MODULE_MAX_MINUTES}.`)
  }
  const strategy = outline.strategy ?? {}
  for (const module of Array.isArray(strategy.modules) ? strategy.modules : []) {
    if ((module.unitIds ?? []).some((id) => !byId.has(id))) errors.push('The plan names a unit outside this course.')
  }
  for (const [key, value] of [['strategy.summary', strategy.summary], ['capstone.title', outline.capstone?.title], ['capstone.brief', outline.capstone?.brief], ['rationale', outline.rationale]]) {
    errors.push(...contentIssues(value, key))
  }
  return { ok: errors.length === 0, errors, coverage: { proposedUnits: seen.size, courseUnits: contentUnits.length, missingUnitIds: missing } }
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
export function mentorPassages(unit) {
  const lesson = unit.lesson ?? {}
  return {
    objective: Array.isArray(unit.objectives) ? unit.objectives : [],
    misconception: Array.isArray(lesson.misconceptions) ? lesson.misconceptions.map((item) => item.text) : unit.misconceptions ?? [],
    correction: Array.isArray(lesson.misconceptions) ? lesson.misconceptions.map((item) => item.correction ?? '') : [],
    explanation: lesson.explanation ? [lesson.explanation] : [],
    workedExample: lesson.workedExample ? [lesson.workedExample] : [],
    recall: unit.recall ? [unit.recall] : [],
    notes: unit.notes ? [unit.notes] : [],
  }
}

const MENTOR = {
  buildInput({ unit, question }) {
    return { question, unitTitle: unit.title, passages: mentorPassages(unit),
      activities: { read: 'the unit lesson', watch: 'a reviewed video', explain: 'an interactive explainer', practice: 'a practice resource', checkpoint: 'the unit checkpoint', workplace: 'the workplace ticket simulation' } }
  },
  validate(output, { unit }) {
    const passages = mentorPassages(unit)
    const errors = []
    output.citations.forEach((citation, index) => { if (!passages[citation.field]?.[citation.index]) errors.push(`citations[${index}] names a passage that was not provided.`) })
    for (const [key, value] of [['answer', output.answer], ['workedExample', output.workedExample], ['followUpQuestion', output.followUpQuestion]]) errors.push(...textIssues(value, key))
    if (/\b(?:hidden (?:test|seed|case)s?|answer key|seed value|canary)\b/i.test(JSON.stringify(output))) errors.push('The reply mentions private assessment material.')
    if (!output.citations.length && !output.escalateToMentor) errors.push('An uncited answer must escalate to a human mentor.')
    if (!output.escalateToMentor && (output.workedExample.trim().length < 60 || output.followUpQuestion.trim().length < 10)) errors.push('Give a worked example and a follow-up question, or escalate.')
    return { ok: errors.length === 0, errors, practiceOnly: true }
  },
}

export const STAGE_CONTRACTS = { A1, 'A2.1': A2_1, 'A2.2': A2_2, A3, A6, A8, A9, A10, MENTOR }
