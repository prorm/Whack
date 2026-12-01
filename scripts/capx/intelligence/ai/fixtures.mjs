// Synthetic fixture transport for the staged AI pipeline. Every response here is HAND-AUTHORED or derived
// deterministically from the input. None of it is model output, and the client records it with mode "fixture",
// zero cost and model "fixture:synthetic". It exists so the full pipeline, validators, gates and UI can be tested
// without credentials. It is refused in production.
import { compileWorkProfile } from '../compiler.mjs'
import { beaconContent } from '../beacon-content.mjs'
import { MEASURABLE_VERBS } from './prompts.mjs'

import { REEL_SYNTHETIC } from './reel-fixtures.mjs'

export const FIXTURE_MODEL = 'fixture:synthetic'
const unitsOf = (course) => course.modules.flatMap((module) => module.units)
const verbFor = (text) => (/\btrace\b/i.test(text) ? 'trace' : /\bcompute|calculate\b/i.test(text) ? 'compute' : /\btest|propose\b/i.test(text) ? 'write' : 'explain')

export const SYNTHETIC = {
  A1(payload, context) {
    const compiled = compileWorkProfile({ title: 'fixture', jobDescription: payload.sourceText }, context.capabilities)
    const requirements = compiled.requirements ?? []
    const workUnits = requirements.filter((item) => item.span && item.capabilityId).slice(0, 12).map((item) => ({
      action: payload.sourceText.slice(item.span.start, item.span.end).slice(0, 160), conditions: [], failureModes: [], tools: [],
      priority: item.priority === 'nice' ? 'nice' : 'must', level: ['awareness', 'working', 'proficient'].includes(item.level) ? item.level : 'working',
      capabilityId: item.capabilityId, quote: payload.sourceText.slice(item.span.start, item.span.end), start: item.span.start, end: item.span.end,
      confidence: 0.9, rationale: 'Synthetic fixture derived from the deterministic compiler span.' }))
    const unsupported = requirements.filter((item) => item.span && !item.capabilityId).slice(0, 8).map((item) => ({
      term: String(item.alias ?? item.quote ?? 'term').slice(0, 80), quote: payload.sourceText.slice(item.span.start, item.span.end),
      start: item.span.start, end: item.span.end, reason: 'No canonical capability and no validated assessment.' }))
    return { workUnits, unsupported }
  },
  'A2.1'(payload) {
    // Group units into ordered modules of up to four refs; the input order already respects prerequisites.
    const modules = []
    payload.units.forEach((unit, index) => {
      if (index % 4 === 0) modules.push({ title: `Synthetic module ${modules.length + 1}`, purpose: 'Synthetic fixture grouping in prerequisite order.', unitRefs: [] })
      modules.at(-1).unitRefs.push(unit.ref)
    })
    return {
      strategy: `Synthetic fixture strategy for ${payload.roleTitle}: start from the work profile, teach each unit through one realistic ticket, and keep every assessment link decided by the server.`,
      modules, foundationalConcepts: ['Observable checks beat plausible explanations.', 'Compare results from the same data and observation window.'],
      misconceptionPriorities: payload.units.slice(0, 3).map((unit) => ({ unitRef: unit.ref, focus: `A plausible ${unit.title.toLowerCase()} answer is accepted without a repeatable check.` })),
      capstone: { title: 'Synthetic capstone: resolve one week-one incident', brief: 'Investigate a synthetic incident end to end, write a regression test and a short report for mentor review.',
        successCriteria: ['The report names the failing invariant and the evidence for it.', 'A check fails before the fix and passes after it.'] },
      rationale: 'Synthetic fixture: the plan restates the deterministic draft so the pipeline can be rehearsed without a model.',
    }
  },
  'A2.2'(payload, context) {
    const beacon = context?.role?.id === 'role-beacon-observability'
    return { units: payload.units.map((unit) => {
      const base = unit.currentObjectives[0] ?? `Explain ${unit.title.toLowerCase()} in a workplace scenario.`
      const firstWord = base.match(/^[a-z]+/i)?.[0].toLowerCase()
      const hasVerb = MEASURABLE_VERBS.includes(firstWord)
      const verb = hasVerb ? firstWord : verbFor(base)
      const content = beacon && beaconContent[unit.capabilityIds?.find(id => Object.hasOwn(beaconContent, id))]
      return {
        ref: unit.ref,
        objectives: [{ verb, text: hasVerb ? base
          : `${verb[0].toUpperCase()}${verb.slice(1)} ${base.replace(/^Given /i, 'given ').replace(/\.$/, '')}.` }],
        workplaceContext: beacon ? `Synthetic fixture: a Beacon Cloud DEMO ticket investigating an unusual service signal with ${unit.title.toLowerCase()}.`
          : `Synthetic fixture: a Paylane DEMO ticket where ${unit.title.toLowerCase()} decides whether a customer is charged correctly.`,
        explanation: content?.explanation ?? `Synthetic fixture explanation for ${unit.title}. A working engineer treats every claim about ${unit.title.toLowerCase()} as something to observe, not assume. Start from the symptom in the ticket, state the rule the system must keep, then find the one observation that would show the rule holding or breaking. Repeat that observation after any change.`,
        workedExample: content?.workedExample ?? (beacon
          ? 'A rollout and a dashboard spike share a timestamp. Compare the affected instances and time windows. Identify a metric or log observation that would distinguish a restart from a real increase in request failures.'
          : 'Synthetic worked example: the ticket reports 2 charges for 1 order. Step 1, list both events. Step 2, compare their keys. Step 3, state which rule allowed the second charge. Step 4, write the check that fails today and passes after the fix.'),
        misconceptions: [{ name: `${unit.title} without a check`.slice(0, 48), text: `A plausible ${unit.title.toLowerCase()} answer is accepted without an observable check.`, correction: 'Name the observation that would prove the answer wrong, then run it.' }],
        predictionQuestions: [{ prompt: `Which evidence best confirms a ${unit.title.toLowerCase()} fix?`, choices: ['A check that failed before and passes after', 'A confident explanation', 'More retries'], answerIndex: 0,
          explanation: 'Only a repeatable observation separates a real fix from a coincidence.' }],
        applicationTask: content?.task ?? `Apply ${unit.title.toLowerCase()} to one synthetic ${beacon ? 'Beacon Cloud' : 'Paylane'} ticket and record the check you ran.`,
        successCriteria: ['States the rule the system must keep.', 'Shows one check that fails before and passes after.'],
        effortMinutes: 15, resourceSearchConcepts: [unit.title.toLowerCase()],
      }
    }) }
  },
  A3(payload) {
    const findings = payload.units.filter((unit) => unit.effortMinutes > 90).map((unit) => ({ unitId: unit.unitId, severity: 'minor', category: 'duration',
      finding: `The effort estimate of ${unit.effortMinutes} minutes may be high for one unit.`, suggestion: 'Split the unit or confirm the estimate with a pilot learner.' }))
    for (const unit of payload.units.filter((item) => item.validation === 'awaiting_validation').slice(0, 3)) {
      findings.push({ unitId: unit.unitId, severity: 'major', category: 'integrity', finding: 'This unit has no validated assessment.', suggestion: 'Keep it learning-only and visible as awaiting validation.' })
    }
    return { findings, verdict: findings.some((item) => item.severity !== 'minor') ? 'needs_changes' : 'ready_for_human_review' }
  },
  A6(payload) {
    return { evaluations: payload.candidates.slice(0, 20).map((item) => ({ resourceId: item.resourceId, relevance: item.title && payload.unit.title && item.title.toLowerCase().includes(payload.unit.title.split(' ')[0].toLowerCase()) ? 0.7 : 0.3,
      level: 'unknown', objectiveIds: payload.unit.objectiveIds.slice(0, 1), concerns: item.language ? [] : ['Language metadata is missing.'],
      recommendation: 'needs_review', rationale: 'Synthetic fixture: metadata only; a reviewer must open the source.' })) }
  },
  A8(payload) {
    const mc = payload.misconceptions[0]?.id ?? 'mc.unknown'
    return { items: [
      { unitId: payload.unit.unitId, kind: 'retrieval', prompt: `Which check confirms the outcome described in: ${payload.unit.objectives[0]?.slice(0, 160) ?? payload.unit.title}?`,
        choices: ['An observable result you can repeat', 'A confident explanation', 'The number of attempts'], answerIndex: 0, misconceptionId: mc, feedback: 'Prefer a repeatable observation over a plausible story.' },
      { unitId: payload.unit.unitId, kind: 'self_explanation', prompt: 'Explain one observation that would change your conclusion.', choices: [], answerIndex: -1, misconceptionId: mc,
        feedback: 'Compare your answer with the unit notes. This is self-reviewed and never graded.' },
    ] }
  },
  A9(payload) {
    // A generated-style revision reel on capped backoff. Distinct from the authored reels: different simulator, scenes and figures.
    const json = (value) => JSON.stringify(value)
    const reel = {
      title: 'Backoff doubles, then stops', summary: 'Retries wait longer each time, up to a cap, so a struggling service can recover.',
      scenes: [
        { id: 'hook', component: 'title-card', durationSeconds: 3, description: 'Title card about capped backoff.', propsJson: json({ kicker: 'Revise · Backoff', title: 'Wait longer, then stop growing', subtitle: 'Retries need room to breathe.' }),
          captions: [{ fromSeconds: 0.2, toSeconds: 3, text: 'A request failed. How long until you retry?' }] },
        { id: 'timeline', component: 'backoff-timeline', durationSeconds: 11, description: 'Retry attempts on a time axis, with gaps doubling until the cap.', propsJson: json({ title: 'Double, then cap', source: 'wait' }),
          captions: [{ fromSeconds: 0.3, toSeconds: 4, text: 'Start at {{wait.base}}, then double each time.' }, { fromSeconds: 4, toSeconds: 8, text: 'Stop growing at the {{wait.cap}} cap.' }, { fromSeconds: 8, toSeconds: 11, text: '{{wait.attempts}} attempts take {{wait.total}}.' }] },
        { id: 'predict', component: 'prediction', durationSeconds: 8, description: 'Prediction about the last delay.', propsJson: json({ question: 'Base {{wait.base}}, cap {{wait.cap}}, {{wait.attempts}} attempts. What is the last delay?', choices: ['{{wait.lastDelay}}', '32 s', '1 s'], answerIndex: 0, explanation: 'The delay doubles until it reaches the cap, then stays there.', thinkFrames: 120 }),
          captions: [{ fromSeconds: 0.2, toSeconds: 4, text: 'Predict before the reveal.' }, { fromSeconds: 4.2, toSeconds: 8, text: 'The cap holds it at {{wait.lastDelay}}.' }] },
        { id: 'recap', component: 'summary', durationSeconds: 4, description: 'Rule to remember.', propsJson: json({ title: 'Remember', points: ['Double the delay after each failure.', 'Cap it so retries stay bounded.'] }),
          captions: [{ fromSeconds: 0.2, toSeconds: 4, text: 'Double, then cap.' }] },
      ],
    }
    if (payload.kind !== 'explainer') return reel
    const factors = [2, 3, 2.5, 2]
    const scenes = reel.scenes.map((scene, index) => ({
      ...scene, durationSeconds: scene.durationSeconds * factors[index],
      captions: scene.captions.map(caption => ({
        ...caption, fromSeconds: caption.fromSeconds * factors[index], toSeconds: caption.toSeconds * factors[index],
      })),
    }))
    scenes[0].propsJson = json({ kicker: 'Explain · Backoff', title: 'Read a capped retry policy', subtitle: 'Trace where exponential growth stops.' })
    scenes[2].propsJson = json({ ...JSON.parse(scenes[2].propsJson), thinkFrames: 180 })
    return { title: 'Tracing a capped retry policy', summary: 'Build a retry schedule, identify the cap and check the last delay before deciding how fast to retry.', scenes }
  },
  A10(payload) {
    return { family: { title: `Synthetic draft: ${payload.capability.title} incident`, capabilityId: payload.capability.id,
      scenario: `A synthetic service shows a ${payload.capability.title.toLowerCase()} fault during week one. The learner receives logs and a failing report.`,
      referenceBehavior: 'A correct response isolates the fault from the logs, states the invariant that broke and demonstrates it with a repeatable check.',
      failureModes: ['Fixes the symptom without a repeatable check.', 'Changes unrelated code.'],
      rubric: [{ criterion: 'Identifies the failing invariant', evidence: 'Names the invariant and the log line that shows it.' }, { criterion: 'Demonstrates the fix', evidence: 'A check that fails before and passes after.' }],
      difficulty: 'working', variantParameters: [{ name: 'amounts', range: 'whole paise, 1,000 to 100,000' }] } }
  },
  MENTOR(payload) {
    const objective = String(payload.passages.objective[0] ?? '').slice(0, 300)
    return { answer: `Synthetic fixture: from the unit objective, ${objective} Start there and check one observable result.`,
      workedExample: 'Synthetic fixture example: two webhook deliveries carry the same event ID; the second must find the stored result and return it without charging again.',
      followUpQuestion: 'Which field tells you two deliveries are the same payment?', recommendedActivity: 'read',
      citations: payload.passages.objective.length ? [{ field: 'objective', index: 0 }] : [], confidence: 'medium', escalateToMentor: !payload.passages.objective.length }
  },
}

/** A transport returns raw model text, exactly as a live call would, so the same parse/validate path runs. */
export function createFixtureTransport(overrides = {}) {
  return async ({ stage, payload, context }) => {
    const author = overrides[stage] ?? SYNTHETIC[stage] ?? REEL_SYNTHETIC[stage]
    if (!author) throw Object.assign(new Error(`No fixture for ${stage}.`), { code: 'FIXTURE_MISSING' })
    const value = author(payload, context)
    return { text: typeof value === 'string' ? value : JSON.stringify(value), usage: null, model: FIXTURE_MODEL }
  }
}
