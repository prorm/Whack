import { createHash } from 'node:crypto'
import { compileRequirement } from '../../../app/src/os/compiler.ts'
import { governedBy, scopes } from '../../../app/src/os/negation.ts'
import { redactKnownPatterns } from './redaction.mjs'

export { redactKnownPatterns } from './redaction.mjs'

const FIELDS = [
  ['tickets', 'First-month tickets', true],
  ['stack', 'Stack manifest', true],
  ['workflows', 'Workflow norms', true],
  ['scarNotes', 'Anonymous incident notes', false],
  ['invariants', 'Non-negotiable invariants', false],
  ['aiPolicy', 'AI policy and allowed context', false],
  ['rubric', 'Human review rubric', false],
]
const SECTION_END = /(?:[.!?;।](?=\s|$)|\r?\n+)/gu
const DUTY = /(?:\s*,\s*(?:and\s+)*|\s+(?:and\s+)+)(?=(?:(?:must|should|will|can|then|also)\s+)?(?:build|write|read|explain|handle|investigate|diagnose|monitor|ship|deploy|design|debug|fix|use|follow|reconcile|review|test|migrate|implement|configure|trace|triage)\b)/giu
const DUTY_VERB = /\b(?:build|write|read|explain|handle|investigate|diagnose|monitor|ship|deploy|design|debug|fix|use|follow|reconcile|review|test|migrate|implement|configure|trace|triage)\b/i
const TOOL_CANDIDATES = [
  ['Temporal', /\btemporal\b/iu, []],
  ['Redis', /\bredis\b/iu, []],
  ['Caching', /\b(?:caching|caches?|cached data)\b/iu, []],
  ['JWT / authentication', /\b(?:jwt|json web tokens?|oauth(?:2)?|authentication|authn|auth)\b/iu, ['http-apis']],
  ['Pagination', /\bpagination\b/iu, ['http-apis']],
  ['Queues', /\b(?:queue|queues|kafka|rabbitmq|sqs|bullmq)\b/iu, []],
  ['SQL migrations', /\b(?:(?:sql|database|schema|postgres(?:ql)?)\s+migrations?|migrations?\s+(?:for|in)\s+(?:sql|postgres(?:ql)?))\b/iu, ['sql']],
  ['Refunds', /\brefund(?:s|ed|ing)?\b/iu, ['payments-idempotency']],
  ['Rate limiting', /\b(?:rate[- ]limit(?:ing|ers?)|throttl(?:e|ing))\b/iu, ['retries']],
  ['Terraform', /\bterraform\b/iu, ['cloud-services']],
  ['Pulumi', /\bpulumi\b/iu, ['cloud-services']],
  ['API gateway (Kong)', /\b(?:kong|api gateways?)\b/iu, ['http-apis']],
  ['Figma', /\bfigma\b/iu, []],
]
const VAGUE_WORK = /\b(?:strong knowledge|fast[- ]paced|excellent skills|good understanding|rockstar|ninja)\b/iu
const FILLER_UNKNOWN = /\b(?:behalf|candidate|developer|engineer|job|manager|reviewer|role|team|using|work)\b/iu
// Greetings, sign-offs and our own redaction masks are never requirements.
const NOISE_UNKNOWN = /^(?:hey|hi|hello|thanks|thank you|cheers|regards|questions?|please|bonus|you|your|yours|we|us|our|they|them|it|this|that|redacted(?::[a-z_]+)?)$/iu
const META_TEXT = /\b(?:ignore (?:all |previous |prior )?instructions|system prompt|override instructions|force approval|grant access)\b/iu
const VALIDATION = new Set(['validated', 'awaiting_validation', 'supervised'])
const sameText = text => text.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ')
const legacyText = text => text.replace(/\bnode\.js\b/giu, 'Nodejs').replace(/\band(?:\s+and)+\b/giu, 'and')
const sha = text => createHash('sha256').update(text).digest('hex')
const orderedUnique = values => [...new Set(values)]
const sorted = values => [...values].sort()

function invalid(message, field) {
  return Object.assign(new Error(message), {
    code: 'INVALID_INPUT',
    status: 422,
    fieldErrors: field ? { [field]: message } : undefined,
  })
}

function inputText(value, field, limit) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string' || value.length > limit) {
    throw invalid('Enter text of at most ' + limit + ' characters.', field)
  }
  return value.trim()
}

function inputList(value, field) {
  if (value == null) return []
  if (typeof value === 'string') value = [value]
  if (!Array.isArray(value) || value.length > 40) throw invalid('Enter at most 40 text entries.', field)
  return value.map(item => inputText(item, field, field === 'stack' ? 24_000 : 4000)).filter(Boolean)
}

function intake(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid('Enter a work profile.')
  const profile = input.workProfile ?? input.profile ?? {}
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) throw invalid('Enter a work profile.', 'workProfile')
  const jd = inputText(input.jobDescription ?? input.sourceText ?? input.text ?? input.jd, 'sourceText', 32_000)
  const editable = redactKnownPatterns(jd)
  const workProfile = {}
  const redactions = []
  const sections = []
  let sourceText = ''

  function append(text, scan, name, safe = redactKnownPatterns(text)) {
    const start = sourceText.length
    sourceText += safe.sourceText
    redactions.push(...safe.redactions.map(span => ({ ...span, start: span.start + start, end: span.end + start, field: name })))
    if (scan) sections.push({ text: safe.sourceText, start, name })
    return safe.sourceText
  }

  if (jd) append(jd, true, 'sourceText', editable)
  for (const [field, title, scan] of FIELDS) {
    const value = field === 'scarNotes' ? profile.scarNotes ?? profile.scars : profile[field]
    const entries = inputList(value, field)
    workProfile[field] = []
    if (!entries.length) continue
    sourceText += (sourceText ? '\n\n' : '') + title + '\n'
    for (const item of entries) {
      if (workProfile[field].length) sourceText += '\n'
      workProfile[field].push(append(item, scan, field))
    }
  }
  if (sourceText.length > 64_000) throw invalid('The combined work profile exceeds 64,000 characters.', 'workProfile')
  return { sourceText, jobDescription: editable.sourceText, workProfile, redactions, sections }
}

function* spansAt(text, base, boundaries) {
  let start = 0
  for (const separator of text.matchAll(boundaries)) {
    yield* segment(start, separator.index)
    start = separator.index + separator[0].length
  }
  yield* segment(start, text.length)

  function* segment(from, to) {
    const slice = text.slice(from, to)
    const start = from + (slice.match(/^\s*(?:[-*•]\s+|\d+[.)]\s+)?\s*/u)?.[0].length ?? 0)
    const end = to - (slice.match(/\s*$/u)?.[0].length ?? 0)
    if (end > start) yield { quote: text.slice(start, end), span: { start: start + base, end: end + base } }
  }
}

function* atomicSpans(section) {
  for (const line of spansAt(section.text, section.start, SECTION_END)) {
    // Preserve lists governed by one optional/negative cue unless a new duty starts.
    yield* spansAt(line.quote, line.span.start, DUTY)
  }
}

function registryIndex(capabilities) {
  const map = new Map()
  for (const capability of capabilities) {
    if (map.has(capability.id)) throw invalid('Duplicate capability identifier: ' + capability.id)
    map.set(capability.id, capability)
  }
  return map
}

function registryIds(capability) {
  return capability?.prerequisiteIds ?? []
}

function graphClosure(ids, registry) {
  // Breadth-first traversal collects each reachable prerequisite exactly once.
  const reachable = new Set()
  const queue = [...new Set(ids)]
  for (let next = 0; next < queue.length; next++) {
    const id = queue[next]
    if (reachable.has(id)) continue
    if (!registry.has(id)) throw invalid('Unknown prerequisite or capability: ' + id)
    reachable.add(id)
    queue.push(...registryIds(registry.get(id)))
  }

  const dependents = new Map([...reachable].map(id => [id, []]))
  const indegree = new Map()
  for (const id of reachable) {
    const prerequisites = orderedUnique(registryIds(registry.get(id)))
    indegree.set(id, prerequisites.length)
    for (const prerequisite of prerequisites) dependents.get(prerequisite).push(id)
  }

  const ready = sorted([...reachable].filter(id => indegree.get(id) === 0))
  const orderedIds = []
  while (ready.length) {
    const id = ready.shift()
    orderedIds.push(id)
    for (const dependent of dependents.get(id)) {
      indegree.set(dependent, indegree.get(dependent) - 1)
      if (indegree.get(dependent) === 0) ready.push(dependent)
    }
    ready.sort()
  }
  if (orderedIds.length !== reachable.size) throw invalid('The capability registry contains a prerequisite cycle.')
  return { orderedIds, dependents }
}

export function buildCapabilityGraph(requirements, capabilities) {
  const registry = registryIndex(capabilities)
  const mapped = new Map()
  const awaiting = []
  for (const requirement of requirements) {
    if (!requirement.capabilityId) {
      awaiting.push(requirement)
      continue
    }
    if (!mapped.has(requirement.capabilityId)) mapped.set(requirement.capabilityId, [])
    mapped.get(requirement.capabilityId).push(requirement.id)
  }
  const { orderedIds, dependents } = graphClosure(mapped.keys(), registry)
  const nodes = orderedIds.map(id => {
    const capability = registry.get(id)
    const explicit = mapped.get(id)
    const reason = explicit
      ? 'Named in the company work profile.'
      : 'Prerequisite for ' + sorted(dependents.get(id)).map(dependent => registry.get(dependent).title).join(', ') + '.'
    return {
      id,
      title: capability.title,
      kind: explicit ? 'explicit' : 'inferred',
      validation: VALIDATION.has(capability.validation) ? capability.validation : 'awaiting_validation',
      reason,
      requirementIds: explicit ?? [],
    }
  })
  nodes.push(...awaiting.map(requirement => ({
    id: requirement.id,
    title: requirement.label ?? requirement.quote,
    kind: 'awaiting',
    validation: 'awaiting_validation',
    reason: requirement.reason,
    requirementIds: [requirement.id],
  })))
  const edges = orderedIds.flatMap(to => orderedUnique(registryIds(registry.get(to))).map(from => ({
    from, to, reason: registry.get(from).title + ' is a registry prerequisite for ' + registry.get(to).title + '.',
  })))
  return { orderedIds, nodes, edges }
}

function levelFor(lower) {
  if (/\b(?:proficien(?:t|cy)|expert|in depth|advanced)\b/u.test(lower)) return 'proficient'
  if (/\b(?:awareness|familiarity|basic understanding)\b/u.test(lower)) return 'awareness'
  return 'working'
}

function knownUnknowns(atom, legacy) {
  const output = []
  const lower = sameText(legacyText(atom.quote))
  const cueScopes = scopes(lower)
  const scopeAt = (start, length) => governedBy(cueScopes, start, start + length)
  const priority = /\b(?:nice[- ]to[- ]have|preferred|optional|bonus|is a plus)\b/u.test(lower) ? 'nice' : 'must'
  for (const [label, pattern, candidates] of TOOL_CANDIDATES) {
    const candidatesInSource = [...lower.matchAll(new RegExp(pattern.source, pattern.flags + 'g'))]
      .map(match => ({ alias: match[0], scope: scopeAt(match.index, match[0].length) }))
      .filter(match => match.scope?.kind !== 'negated')
    const match = candidatesInSource.find(item => item.scope === null) ?? candidatesInSource[0]
    if (match) output.push({ label, alias: match.alias, candidates, priority: match.scope ? 'nice' : 'must' })
  }
  if (!legacy.matched.length && !legacy.optional.length && !legacy.excluded.length) {
    if (!output.length && !META_TEXT.test(atom.quote)) {
      for (const unmapped of legacy.unmapped) {
        const at = lower.indexOf(sameText(unmapped))
        const masked = [...atom.quote.matchAll(/\[REDACTED:[a-z_]+\]/gu)].some(mask => mask[0].toLowerCase().includes(sameText(unmapped)))
        if (at >= 0 && !FILLER_UNKNOWN.test(unmapped) && !NOISE_UNKNOWN.test(unmapped.trim()) && !masked && scopeAt(at, unmapped.length)?.kind !== 'negated') {
          output.push({ label: unmapped, alias: unmapped, candidates: [], priority })
        }
      }
      if (!output.length && DUTY_VERB.test(atom.quote) && !atom.quote.includes('[REDACTED:')
          && !cueScopes.some(scope => scope.kind === 'negated')) {
        output.push({ label: atom.quote, alias: atom.quote, candidates: [], priority })
      }
    }
  }
  return output
}

function requirementId(key) {
  return 'req-' + sha(key).slice(0, 16)
}

export function compileWorkProfile(input, capabilities) {
  const startedAt = performance.now()
  const { sections, ...sanitized } = intake(input)
  const registry = registryIndex(capabilities)
  const requirements = []
  const tasks = []
  const diagnostics = []
  const seenRequirements = new Set()
  const seenTasks = new Set()
  const excludedIds = new Set()
  const legacyByAtom = new Map()

  for (const section of sections) for (const atom of atomicSpans(section)) {
    const lower = sameText(atom.quote).replace(/\band(?:\s+and)+\b/giu, 'and')
    if (!lower || /^\[redacted:[a-z_]+\]$/u.test(lower)) continue
    if (META_TEXT.test(atom.quote)) {
      diagnostics.push({ code: 'INSTRUCTION_LIKE_SOURCE', message: 'Review instruction-like text in the submitted work profile.', span: atom.span })
      continue
    }
    // The legacy compiler is the source of alias matches and optional/negative scope.
    // Only aliases present in the injected canonical registry can ever map.
    const normalized = legacyText(atom.quote)
    if (!legacyByAtom.has(normalized)) legacyByAtom.set(normalized, compileRequirement(normalized))
    const legacy = legacyByAtom.get(normalized)
    if (VAGUE_WORK.test(atom.quote)) diagnostics.push({ code: 'CLARIFICATION_REQUIRED', message: 'Which first-month task and observable result would demonstrate this requirement?', span: atom.span })
    for (const item of legacy.excluded) excludedIds.add(item.id)
    const requirementIds = []
    const add = (requirement, identity) => {
      if (seenRequirements.has(identity)) return
      seenRequirements.add(identity)
      const id = requirementId(identity)
      requirements.push({ ...atom, ...requirement, id, level: levelFor(lower) })
      requirementIds.push(id)
    }

    for (const [matches, priority] of [[legacy.matched, 'must'], [legacy.optional, 'nice']]) {
      for (const match of matches) {
        const capability = registry.get(match.id)
        const matchedAlias = [...match.phrases].sort((a, b) => b.length - a.length)[0]
        const alias = matchedAlias === 'nodejs' ? atom.quote.match(/\bnode\.js\b/iu)?.[0] ?? matchedAlias : matchedAlias
        const common = { alias, priority, provenance: 'legacy_compiler' }
        add(capability ? {
          ...common, capabilityId: capability.id, status: 'mapped',
          prerequisiteIds: [...registryIds(capability)],
        } : {
          ...common, capabilityId: null, label: alias, status: 'awaiting_validation', prerequisiteIds: [],
          reason: 'The legacy compiler recognized this phrase, but the active registry has no corresponding identifier.',
        }, [match.id, priority, lower].join('\n'))
      }
    }
    for (const unknown of knownUnknowns(atom, legacy)) {
      const candidates = unknown.candidates.filter(id => registry.has(id)).map(capabilityId => ({
        label: registry.get(capabilityId).title, capabilityId, provenance: 'related_topic',
      }))
      add({
        label: unknown.label, alias: unknown.alias, capabilityId: null, priority: unknown.priority,
        status: 'awaiting_validation', prerequisiteIds: [], candidateAliases: candidates,
        reason: candidates.length
          ? 'The registry has a related topic, but this requirement needs its own mapping or assessment confirmation.'
          : 'No matching capability was found in the active registry.',
      }, ['unknown', sameText(unknown.label), lower].join('\n'))
    }
    for (const id of legacy.conflicts) {
      if (registry.has(id)) diagnostics.push({ code: 'PREREQUISITE_CONFLICT', capabilityId: id, message: registry.get(id).title + ' is excluded in the source but required by another task.' })
    }
    if ((requirementIds.length || DUTY_VERB.test(atom.quote)) && !seenTasks.has(lower)) {
      seenTasks.add(lower)
      tasks.push({ ...atom, id: 'task-' + sha(lower).slice(0, 16), label: atom.quote.replace(/\band(?:\s+and)+\b/giu, 'and'), requirementIds })
    }
  }

  const graph = buildCapabilityGraph(requirements, capabilities)
  const mappedIds = new Set(requirements.map(r => r.capabilityId))
  for (const id of graph.orderedIds) {
    if (!excludedIds.has(id) || diagnostics.some(issue => issue.capabilityId === id)) continue
    const title = registry.get(id).title
    diagnostics.push(mappedIds.has(id)
      ? { code: 'CONFLICTING_REQUIREMENT', capabilityId: id, message: title + ' is both named and excluded. Confirm the intended priority.' }
      : { code: 'PREREQUISITE_CONFLICT', capabilityId: id, message: title + ' is excluded in the source but required by another task.' })
  }
  if (!tasks.length && !requirements.length) diagnostics.push({ code: 'NO_REQUIREMENTS', message: 'Enter work tasks or stack details to compile a role.' })

  const awaitingValidation = requirements.filter(r => r.status === 'awaiting_validation').map(r => ({
    label: r.label ?? r.quote, reason: r.reason,
  }))
  return {
    ...sanitized,
    sourceHash: sha(sanitized.sourceText),
    requirements,
    tasks,
    graph,
    capabilityIds: graph.orderedIds,
    awaitingValidation: [...new Map(awaitingValidation.map(row => [sameText(row.label), row])).values()],
    diagnostics,
    latencyMs: Number((performance.now() - startedAt).toFixed(2)),
  }
}

export function compareRoleGraphs(roles, capabilities) {
  const registry = registryIndex(capabilities)
  const counts = Object.create(null)
  const roleById = new Map()
  for (const role of roles) {
    if (role.status === 'archived') continue
    const previous = roleById.get(role.id)
    if (!previous || (previous.version ?? 0) <= (role.version ?? 0)) roleById.set(role.id, role)
  }
  for (const role of roleById.values()) {
    const direct = role.requirements?.filter(row => row.capabilityId && row.priority === 'must').map(row => row.capabilityId) ?? role.capabilityIds ?? []
    for (const id of new Set(direct)) counts[id] = (counts[id] ?? 0) + 1
  }
  const sharedFoundationIds = graphClosure(Object.keys(counts).filter(id => counts[id] >= 2), registry).orderedIds
  const overlap = new Set(sharedFoundationIds)
  return {
    sharedFoundationIds,
    roles: [...roleById.values()].map(role => ({
      roleId: role.id,
      sharedFoundationIds: (role.capabilityIds ?? []).filter(id => overlap.has(id)),
      branchIds: (role.capabilityIds ?? []).filter(id => !overlap.has(id)),
    })),
    counts,
  }
}

function roleTerms(role) {
  const terms = new Map((role.capabilityIds ?? []).map(id => [id, []]))
  for (const requirement of role.requirements ?? []) {
    const key = requirement.capabilityId ?? 'pending:' + sameText(requirement.label ?? requirement.quote)
    if (!terms.has(key)) terms.set(key, [])
    terms.get(key).push([requirement.priority, requirement.level, sameText(requirement.quote)].join('\n'))
  }
  return new Map([...terms].map(([key, values]) => [key, sorted(values).join('\n')]))
}

export function diffRoleVersions(before, after, { beforeCourse, afterCourse } = {}) {
  const beforeTerms = roleTerms(before)
  const afterTerms = roleTerms(after)
  const addedIds = sorted([...afterTerms.keys()].filter(key => !beforeTerms.has(key)))
  const removedIds = sorted([...beforeTerms.keys()].filter(key => !afterTerms.has(key)))
  const common = sorted([...afterTerms.keys()].filter(key => beforeTerms.has(key)))
  const changedIds = common.filter(key => beforeTerms.get(key) !== afterTerms.get(key))
  const unchangedIds = common.filter(key => beforeTerms.get(key) === afterTerms.get(key))
  const affected = new Set([...addedIds, ...removedIds, ...changedIds])
  const allUnits = [...(beforeCourse?.modules ?? []), ...(afterCourse?.modules ?? [])].flatMap(module => module.units)
  const affectedUnitIds = new Set(allUnits.filter(unit => unit.capabilityIds.some(id => affected.has(id))
    || unit.awaitingRequirementLabels?.some(label => affected.has('pending:' + sameText(label)))).map(unit => unit.id))
  for (let size = -1; size !== affectedUnitIds.size;) {
    size = affectedUnitIds.size
    for (const unit of allUnits) {
      if (unit.prerequisiteIds.some(id => affectedUnitIds.has(id))) affectedUnitIds.add(unit.id)
    }
  }
  const oldUnitIds = new Set((beforeCourse?.modules ?? []).flatMap(module => module.units.map(unit => unit.id)))
  const newEffortMinutes = (afterCourse?.modules ?? []).flatMap(module => module.units)
    .filter(unit => !oldUnitIds.has(unit.id)).reduce((sum, unit) => sum + unit.effortMinutes, 0)
  return {
    roleId: after.id,
    fromVersion: before.version,
    toVersion: after.version,
    addedIds, removedIds, changedIds, unchangedIds,
    affectedUnitIds: sorted(affectedUnitIds),
    awaitingValidation: orderedUnique([
      ...(after.awaitingValidation ?? []).map(item => item.label),
      ...(after.graph?.nodes ?? []).filter(node => affected.has(node.id) && node.validation === 'awaiting_validation').map(node => node.title),
    ]),
    newEffortMinutes,
  }
}

export function quoteMatches(sourceText, quote, span) {
  return typeof quote === 'string' && quote.trim().length > 0
    && Number.isSafeInteger(span?.start) && Number.isSafeInteger(span?.end)
    && span.start >= 0 && span.end > span.start && span.end <= sourceText.length
    && sourceText.slice(span.start, span.end) === quote
}

export function validateSemanticProposal(proposal, sourceText, capabilities) {
  const rows = proposal?.requirements
  if (!proposal || typeof proposal !== 'object' || Array.isArray(proposal)
      || Object.keys(proposal).some(key => key !== 'requirements') || !Array.isArray(rows) || rows.length > 40) {
    return { accepted: [], rejected: [{ index: null, reason: 'Malformed proposal.' }] }
  }
  const registry = registryIndex(capabilities)
  const allowed = new Set(['capabilityId', 'quote', 'span', 'confidence', 'priority', 'level'])
  const accepted = []
  const rejected = []
  const seen = new Set()
  for (const [index, row] of rows.entries()) {
    const key = row?.capabilityId + ':' + row?.span?.start + ':' + row?.span?.end
    let reason = null
    if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).some(key => !allowed.has(key))
        || !row.span || Object.keys(row.span).some(key => key !== 'start' && key !== 'end')) reason = 'Malformed requirement.'
    else if (!registry.has(row.capabilityId)) reason = 'Capability is outside the active registry.'
    else if (!quoteMatches(sourceText, row.quote, row.span)) reason = 'Quoted text does not match exact source offsets.'
    else if (META_TEXT.test(row.quote) || row.quote.includes('[REDACTED:')) reason = 'Quoted text is a redaction or instruction-like source fragment.'
    else if (!Number.isFinite(row.confidence) || row.confidence < 0.8 || row.confidence > 1) reason = 'Proposal falls below the review threshold.'
    else if (row.priority !== 'must' && row.priority !== 'nice') reason = 'Priority is invalid.'
    else if (!['awareness', 'working', 'proficient'].includes(row.level)) reason = 'Working level is invalid.'
    else if (seen.has(key)) reason = 'Duplicate proposal.'
    if (reason) rejected.push({ index, reason })
    else {
      seen.add(key)
      accepted.push({ ...row, status: 'pending_review', provenance: 'semantic_proposal' })
    }
  }
  return { accepted, rejected }
}
