// Reel engine stage contracts: what each reel stage receives, and the deterministic checks its output must pass.
// The writer only proposes scenes. The server binds identity, course unit, misconception, simulator, the fact-pack
// prediction and its counterfactual branch, then runs the motion validator, the variant checks and the tone lint.
// Any failure goes back to the same model as a bounded repair; nothing a model scores can override these checks.
import { createHash } from 'node:crypto'
import { CONCEPTS, factPack } from '../../../../app/src/capx/motion/concepts.ts'
import { GOLDEN_REELS } from '../../../../app/src/capx/motion/reels.ts'
import { computeFacts, FPS, LIMITS, MOTION_SCHEMA, resolveText, traceIds, transcript } from '../../../../app/src/capx/motion/spec.ts'
import { TONE_LEVELS } from '../../../../app/src/capx/motion/tone.ts'
import { scriptGates } from '../../../../app/src/capx/motion/qa.ts'
import { checkVariant, sidecarFor } from '../../../../app/src/capx/motion/variants.ts'
import { COMPONENT_HINTS } from './stages.mjs'

const sha = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const PROOF = {
  'payments.cumulative-refunds': ['number-line', 'ledger', 'split-compare', 'code-diff', 'incident-trace'],
  'payments.duplicate-retries': ['packet-flow', 'ledger', 'split-compare', 'code-diff', 'incident-trace'],
  'payments.capped-backoff': ['backoff-timeline', 'code-diff', 'incident-trace'],
}
const SHARED = ['title-card', 'kinetic-caption', 'character-stage', 'chat-thread', 'reaction-burst', 'prediction', 'counterfactual', 'summary']
export const REEL_HINTS = {
  ...COMPONENT_HINTS,
  prediction: 'explanation, thinkFrames (120). The server supplies question, choices, answerIndex and branches.',
  'character-stage': 'title?, cast (bob|alice|bob-alice), lines [{speaker (bob|alice), text ≤90, expression (neutral|smug|confident|worried|panic|facepalm|calm|pointing|relieved|cheer)}] (1-4), reaction (none|sweat|shock|facepalm|cheer|nod), intensity (0-2), entrance (slide|pop|none)',
  'chat-thread': 'channel ≤32, messages [{speaker (bob|alice|pager|ci-bot|ops), text ≤90, tone (ok|bad|retry|lost|info)}] (2-6)',
  'reaction-burst': 'kind (error|sweat|confetti), intensity (0-2), label ≤40',
  'kinetic-caption': 'text ≤120, emphasis [words from the text] (0-4), style (punch|calm)',
  counterfactual: 'title ≤60, then EITHER wrong (trace ref), right (trace ref), metric (credited|refunded) OR backoff (backoff alias); wrongVerdict ≤40, rightVerdict ≤40, cast (none|bob|alice|bob-alice), intensity (0-2)',
}

/** The golden reel of a format, in the writer's output shape: a few-shot exemplar for quality and pacing. */
export function exemplarFor(format) {
  const entry = Object.values(GOLDEN_REELS).find((item) => item.format === format) ?? GOLDEN_REELS['reel-refunds-clean']
  const spec = entry.build()
  return { title: spec.title, summary: spec.summary, scenes: spec.scenes.map((scene) => ({ id: scene.id, component: scene.component, durationSeconds: scene.durationInFrames / FPS,
    description: scene.description, propsJson: JSON.stringify(scene.component === 'prediction' ? { explanation: scene.props.explanation, thinkFrames: scene.props.thinkFrames } : scene.props),
    cameraMove: scene.camera?.move ?? 'none', cameraStrength: scene.camera?.strength ?? 0,
    captions: scene.captions.map((caption) => ({ fromSeconds: caption.from / FPS, toSeconds: caption.to / FPS, text: caption.text })) })) }
}

/** Builds the bound MotionLessonSpec from a writer draft. The model never chooses ids, bindings, facts or the answer. */
export function specFromReelDraft(output, context) {
  const concept = CONCEPTS[context.conceptId]
  const pack = factPack(context.conceptId, context.misconceptionId)
  const simulators = { [concept.simulator.alias]: { id: concept.simulator.id, params: { ...concept.simulator.params } } }
  const scenes = output.scenes.map((scene) => {
    let props
    try { props = JSON.parse(scene.propsJson) } catch { props = { __invalid: 'propsJson is not JSON' } }
    const durationInFrames = Math.round(scene.durationSeconds * FPS)
    const built = { id: scene.id, component: scene.component, durationInFrames, description: scene.description, props,
      captions: scene.captions.map((caption) => ({ from: Math.round(caption.fromSeconds * FPS), to: Math.min(durationInFrames, Math.round(caption.toSeconds * FPS)), text: caption.text })) }
    if (scene.cameraMove && scene.cameraMove !== 'none' && scene.cameraStrength > 0) built.camera = { move: scene.cameraMove, strength: scene.cameraStrength }
    return built
  })
  const predictionIndex = scenes.findIndex((scene) => scene.component === 'prediction')
  if (predictionIndex >= 0) {
    const scene = scenes[predictionIndex]
    const counterfactual = scenes.slice(predictionIndex + 1).find((item) => item.component === 'counterfactual')
    const think = Number.isSafeInteger(scene.props?.thinkFrames) ? Math.min(scene.props.thinkFrames, scene.durationInFrames - 60) : 120
    const explanation = typeof scene.props?.explanation === 'string' && scene.props.explanation.trim() ? scene.props.explanation : pack.prediction.explanation
    scene.props = { question: pack.prediction.question, choices: [...pack.prediction.choices], answerIndex: pack.prediction.answerIndex, explanation, thinkFrames: Math.max(60, think),
      branches: pack.prediction.branches.map((branch) => ({ choice: branch.choice, misconceptionId: branch.misconceptionId, scene: counterfactual?.id ?? 'missing-counterfactual' })) }
  }
  const id = `draft-reel-${context.format}-${sha([context.conceptId, context.misconceptionId, context.format, output.title, context.stage]).slice(0, 10)}`
  return {
    schema: MOTION_SCHEMA, id, version: 1, kind: 'revision-reel', title: output.title, summary: output.summary, binding: { ...concept.binding, capabilityIds: [...concept.binding.capabilityIds] },
    misconceptionIds: [context.misconceptionId], reviewTopic: concept.reviewTopic, audience: { level: 'working', prerequisites: [] }, locale: 'en-IN', aspect: '9:16', fps: FPS,
    simulators, facts: computeFacts(simulators), scenes,
    provenance: { origin: 'model-draft', model: context.model, promptVersion: context.promptVersion, sources: ['CAPABLE payments simulator', `Reel fact pack ${context.conceptId}`], reviewer: null, reviewStatus: 'draft' },
    narration: { mode: 'silent-captions', voice: null },
  }
}

const writerContract = (stage) => ({
  buildInput({ conceptId, misconceptionId, format, toneLevel, repair }) {
    const concept = CONCEPTS[conceptId]
    const pack = factPack(conceptId, misconceptionId)
    const alias = concept.simulator.alias
    const allowed = [...SHARED, ...PROOF[conceptId]]
    return {
      format, toneLevel, tonePolicy: TONE_LEVELS[toneLevel],
      durationSeconds: { min: LIMITS['revision-reel'].minFrames / FPS, max: LIMITS['revision-reel'].maxFrames / FPS }, aspect: '9:16 portrait',
      concept: { title: concept.title, misconception: pack.misconception, reasoning: pack.reasoning },
      facts: pack.facts, simulatorAlias: alias, traceRefs: traceIds(concept.simulator.id).map((trace) => `${alias}.${trace}`),
      prediction: { question: pack.prediction.question, choices: pack.prediction.choices, answer: pack.prediction.choices[pack.prediction.answerIndex],
        wrongChoiceReveals: pack.prediction.branches.map((branch) => ({ choice: pack.prediction.choices[branch.choice], misconception: branch.misconceptionId })) },
      allowedComponents: allowed, componentHints: Object.fromEntries(allowed.map((id) => [id, REEL_HINTS[id]])),
      exemplar: exemplarFor(format),
      ...(repair ? { repair } : {}),
    }
  },
  validate(output, context) {
    const spec = specFromReelDraft(output, { ...context, stage })
    const sidecar = sidecarFor(spec, { conceptId: context.conceptId, misconceptionId: context.misconceptionId, format: context.format, toneLevel: context.toneLevel })
    const errors = [...scriptGates(spec, context.conceptId), ...checkVariant(spec, sidecar)]
    return { ok: errors.length === 0, errors: [...new Set(errors)].slice(0, 20), spec: errors.length ? null : spec, sidecar }
  },
})

/** A blind, readable script for critics and human reviewers: no model names, no ids that reveal the writer. */
export function readableScript(spec) {
  return {
    title: spec.title, summary: spec.summary, seconds: Math.round(spec.scenes.reduce((n, scene) => n + scene.durationInFrames, 0) / FPS),
    scenes: spec.scenes.map((scene) => ({ sceneId: scene.id, component: scene.component, seconds: Math.round((scene.durationInFrames / FPS) * 10) / 10,
      shows: resolveText(scene.description, spec.facts), camera: scene.camera?.move ?? 'none',
      onScreen: onScreenText(scene, spec), captions: scene.captions.map((caption) => resolveText(caption.text, spec.facts)) })),
    transcript: transcript(spec),
  }
}

function onScreenText(scene, spec) {
  const r = (text) => resolveText(String(text), spec.facts)
  const p = scene.props
  switch (scene.component) {
    case 'character-stage': return p.lines.map((line) => `${line.speaker} (${line.expression}): ${r(line.text)}`)
    case 'chat-thread': return [`#${r(p.channel).replace(/^#/, '')}`, ...p.messages.map((message) => `${message.speaker}: ${r(message.text)}`)]
    case 'kinetic-caption': return [r(p.text)]
    case 'reaction-burst': return [`[${p.kind}] ${r(p.label)}`]
    case 'counterfactual': return [r(p.title), `wrong → ${r(p.wrongVerdict)}`, `right → ${r(p.rightVerdict)}`]
    case 'prediction': return [r(p.question), ...p.choices.map((choice, i) => `${String.fromCharCode(65 + i)}. ${r(choice)}${i === p.answerIndex ? ' (answer)' : ''}`), r(p.explanation)]
    case 'summary': return [r(p.title), ...p.points.map(r)]
    case 'title-card': return [r(p.kicker), r(p.title), ...(p.subtitle ? [r(p.subtitle)] : [])]
    default: return Object.values(p).filter((value) => typeof value === 'string').map(r)
  }
}

const criticContract = {
  buildInput({ spec }) {
    return { rubric: { hook: 15, comedy: 15, clarity: 25, visual: 15, prediction: 15, takeaway: 10, pacing: 5 }, script: readableScript(spec) }
  },
  validate(output, { spec }) {
    const errors = []
    const sum = Object.values(output.scores).reduce((n, value) => n + value, 0)
    if (sum !== output.total) errors.push(`total must equal the sum of the scores (${sum}).`)
    const ids = new Set(spec.scenes.map((scene) => scene.id))
    output.issues.forEach((issue, index) => { if (!ids.has(issue.sceneId)) errors.push(`issues[${index}].sceneId names no scene in this script.`) })
    return { ok: errors.length === 0, errors, advisory: true }
  },
}

const hooksContract = {
  buildInput({ spec }) { return { script: readableScript(spec), facts: spec.facts } },
  validate(output, { spec }) {
    const errors = []
    output.hooks.forEach((hook, index) => {
      try { if (resolveText(hook.text, spec.facts).length > 96) errors.push(`hooks[${index}] is too long once facts are filled in.`) } catch { errors.push(`hooks[${index}] uses an unknown fact.`) }
      if (/₹\s?\d|https?:|</.test(hook.text)) errors.push(`hooks[${index}] must use placeholders and plain text.`)
    })
    return { ok: errors.length === 0, errors }
  },
}

export const REEL_CONTRACTS = { RW1: writerContract('RW1'), RW2: writerContract('RW2'), RC1: criticContract, RC2: criticContract, RH: hooksContract }
