// MotionLessonSpec: the versioned, declarative contract between curriculum, model drafts, reviewers and the
// trusted renderer. A spec names whitelisted scene components and typed props. It never carries executable
// source. Every number a scene shows or a caption says comes from a deterministic simulator, and the validator
// recomputes those facts before anything renders.
import { canonicalJson, sha256Hex } from './sha256.ts'
import { simulate, SIMULATORS, type Facts } from './simulate.ts'

export const MOTION_SCHEMA = 'capable.motion-lesson/1'
export const FPS = 30
export const LIMITS = {
  explainer: { minFrames: 60 * FPS, maxFrames: 150 * FPS },
  'revision-reel': { minFrames: 20 * FPS, maxFrames: 35 * FPS },
  scenes: { min: 2, max: 16, minFrames: 45, maxFrames: 1200 },
  captions: { maxPerScene: 12, maxChars: 96, minFrames: 24 },
  text: { title: 90, short: 60, line: 120, long: 220 },
  bytes: 96_000,
} as const

export type Aspect = '16:9' | '9:16'
export type LessonKind = keyof Pick<typeof LIMITS, 'explainer' | 'revision-reel'>
export interface Caption { from: number; to: number; text: string }
export interface SceneSpec {
  id: string
  component: ComponentId
  durationInFrames: number
  /** Accessible description of what the scene shows, used in the transcript. */
  description: string
  props: Record<string, unknown>
  captions: Caption[]
  /** Optional bounded camera move (reel engine). Absent on every pre-existing lesson, so their content hashes are unchanged. */
  camera?: CameraMove
}
export const CAMERA_MOVES = ['none', 'push-in', 'pull-out', 'pan-left', 'pan-right', 'punch'] as const
export interface CameraMove { move: typeof CAMERA_MOVES[number]; strength: 0 | 1 | 2 }
export interface MotionLessonSpec {
  schema: typeof MOTION_SCHEMA
  id: string
  version: number
  kind: LessonKind
  title: string
  summary: string
  binding: { courseId: string; unitId: string; objectiveId: string; capabilityIds: string[] }
  misconceptionIds: string[]
  /** FSRS topic a revision reel reinforces. Reels never schedule or award anything themselves. */
  reviewTopic: string | null
  audience: { level: 'foundation' | 'working' | 'applied'; prerequisites: string[] }
  locale: 'en-IN'
  aspect: Aspect
  fps: typeof FPS
  simulators: Record<string, { id: string; params: Record<string, unknown> }>
  facts: Record<string, Facts>
  scenes: SceneSpec[]
  provenance: {
    origin: 'authored' | 'model-draft' | 'adapted-storyboard'
    model: string | null
    promptVersion: string | null
    sources: string[]
    reviewer: string | null
    reviewStatus: 'draft' | 'approved' | 'changes_requested'
  }
  narration: { mode: 'silent-captions' | 'recorded' | 'browser-tts'; voice: string | null }
}

// ---------------------------------------------------------------- whitelisted components and their props
type Field = (
  | { t: 'text'; max: number }
  | { t: 'enum'; values: readonly string[] }
  | { t: 'int'; min: number; max: number }
  | { t: 'texts'; maxItems: number; max: number; minItems?: number }
  | { t: 'code'; maxItems: number; max: number }
  | { t: 'trace' }
  | { t: 'source'; simulator: string }
  | { t: 'records'; maxItems: number; minItems?: number; fields: Record<string, Field> }
  | { t: 'edges'; maxItems: number }
) & { optional?: boolean }

const TONES = ['ok', 'bad', 'retry', 'lost', 'info'] as const
// Reel engine cast and reactions. Bob and Alice are original, fictional characters drawn in SVG by the trusted renderer.
export const CAST = ['bob', 'alice'] as const
export const EXPRESSIONS = ['neutral', 'smug', 'confident', 'worried', 'panic', 'facepalm', 'calm', 'pointing', 'relieved', 'cheer'] as const
export const REACTIONS = ['none', 'sweat', 'shock', 'facepalm', 'cheer', 'nod'] as const
export const CHAT_SPEAKERS = ['bob', 'alice', 'pager', 'ci-bot', 'ops'] as const
const COMPONENTS = {
  'title-card': { kicker: { t: 'text', max: 40 }, title: { t: 'text', max: 90 }, subtitle: { t: 'text', max: 160, optional: true } },
  'packet-flow': { title: { t: 'text', max: 60 }, trace: { t: 'trace' }, route: { t: 'enum', values: ['payment', 'refund'] } },
  ledger: { title: { t: 'text', max: 60 }, trace: { t: 'trace' }, highlight: { t: 'enum', values: ['duplicates', 'refunds', 'none'] } },
  'split-compare': { title: { t: 'text', max: 60 }, left: { t: 'trace' }, right: { t: 'trace' }, metric: { t: 'enum', values: ['credited', 'refunded'] },
    leftVerdict: { t: 'text', max: 40 }, rightVerdict: { t: 'text', max: 40 } },
  'backoff-timeline': { title: { t: 'text', max: 60 }, source: { t: 'source', simulator: 'payments.backoff/1' } },
  'code-diff': { title: { t: 'text', max: 60 }, file: { t: 'text', max: 40 }, before: { t: 'code', maxItems: 10, max: 72 },
    after: { t: 'code', maxItems: 10, max: 72 }, note: { t: 'text', max: 120 } },
  'test-console': { title: { t: 'text', max: 60 }, source: { t: 'source', simulator: 'payments.refund-invariant/1' } },
  'number-line': { title: { t: 'text', max: 60 }, source: { t: 'source', simulator: 'payments.refund-invariant/1' } },
  'state-machine': { title: { t: 'text', max: 60 }, source: { t: 'source', simulator: 'payments.timeout-vs-failed/1' } },
  'incident-trace': { title: { t: 'text', max: 60 }, lines: { t: 'records', maxItems: 6, minItems: 2, fields: {
    time: { t: 'text', max: 8 }, text: { t: 'text', max: 90 }, tone: { t: 'enum', values: TONES } } }, pin: { t: 'int', min: 0, max: 5 } },
  dag: { title: { t: 'text', max: 60 }, nodes: { t: 'records', maxItems: 8, minItems: 2, fields: { id: { t: 'text', max: 24 }, label: { t: 'text', max: 32 } } },
    edges: { t: 'edges', maxItems: 12 } },
  architecture: { title: { t: 'text', max: 60 }, stops: { t: 'records', maxItems: 5, minItems: 2, fields: {
    label: { t: 'text', max: 24 }, kind: { t: 'enum', values: ['client', 'gateway', 'service', 'queue', 'database'] }, detail: { t: 'text', max: 90 } } } },
  prediction: { question: { t: 'text', max: 140 }, choices: { t: 'texts', maxItems: 4, minItems: 2, max: 60 },
    answerIndex: { t: 'int', min: 0, max: 3 }, explanation: { t: 'text', max: 200 }, thinkFrames: { t: 'int', min: 60, max: 240 },
    // Optional counterfactual branches: a wrong choice names the misconception it reveals and the later counterfactual scene that replays it.
    branches: { t: 'records', maxItems: 3, minItems: 1, optional: true, fields: {
      choice: { t: 'int', min: 0, max: 3 }, scene: { t: 'text', max: 80 }, misconceptionId: { t: 'text', max: 80 } } } },
  summary: { title: { t: 'text', max: 60 }, points: { t: 'texts', maxItems: 4, minItems: 2, max: 96 } },
  // ---- reel engine components (additive; every prop is bounded, none carries free-form transforms or code) ----
  'character-stage': { title: { t: 'text', max: 60, optional: true }, cast: { t: 'enum', values: ['bob', 'alice', 'bob-alice'] },
    lines: { t: 'records', maxItems: 4, minItems: 1, fields: { speaker: { t: 'enum', values: CAST }, text: { t: 'text', max: 90 }, expression: { t: 'enum', values: EXPRESSIONS } } },
    reaction: { t: 'enum', values: REACTIONS }, intensity: { t: 'int', min: 0, max: 2 }, entrance: { t: 'enum', values: ['slide', 'pop', 'none'] } },
  'chat-thread': { channel: { t: 'text', max: 32 }, messages: { t: 'records', maxItems: 6, minItems: 2, fields: {
    speaker: { t: 'enum', values: CHAT_SPEAKERS }, text: { t: 'text', max: 90 }, tone: { t: 'enum', values: TONES } } } },
  'reaction-burst': { kind: { t: 'enum', values: ['error', 'sweat', 'confetti'] }, intensity: { t: 'int', min: 0, max: 2 }, label: { t: 'text', max: 40 } },
  'kinetic-caption': { text: { t: 'text', max: 120 }, emphasis: { t: 'texts', maxItems: 4, minItems: 0, max: 24 }, style: { t: 'enum', values: ['punch', 'calm'] } },
  counterfactual: { title: { t: 'text', max: 60 }, wrong: { t: 'trace', optional: true }, right: { t: 'trace', optional: true },
    metric: { t: 'enum', values: ['credited', 'refunded'], optional: true }, backoff: { t: 'source', simulator: 'payments.backoff/1', optional: true },
    wrongVerdict: { t: 'text', max: 40 }, rightVerdict: { t: 'text', max: 40 }, cast: { t: 'enum', values: ['none', 'bob', 'alice', 'bob-alice'] },
    intensity: { t: 'int', min: 0, max: 2 } },
} as const satisfies Record<string, Record<string, Field>>
export type ComponentId = keyof typeof COMPONENTS
export const COMPONENT_IDS = Object.keys(COMPONENTS) as ComponentId[]
/** The fourteen components that existed before the reel engine. The locked A9 prompt schema keeps naming exactly these. */
export const CORE_COMPONENT_IDS = COMPONENT_IDS.slice(0, 14)
export const REEL_COMPONENT_IDS = COMPONENT_IDS.slice(14)

// ---------------------------------------------------------------- text and facts
const PLACEHOLDER = /\{\{([a-z][a-zA-Z0-9]{0,23})\.([a-z][a-zA-Z0-9]{0,31})\}\}/g
const FORBIDDEN_TEXT: [RegExp, string][] = [
  [/https?:|www\.|javascript:|data:/i, 'URLs are not allowed in lesson text.'],
  [/<\/?[a-z]/i, 'Markup is not allowed in lesson text.'],
  [/₹\s?\d|\bRs\.?\s?\d|\bINR\s?\d/i, 'Money figures must come from a simulator placeholder.'],
  [/[\u0000-\u0008\u000b-\u001f\u007f‪-‮⁦-⁩]/, 'Control or bidirectional characters are not allowed.'],
]
const FORBIDDEN_CODE = /\b(?:eval|Function|require|import|fetch|XMLHttpRequest|WebSocket|process\.env|child_process)\b\s*\(|<script|javascript:/i

export function resolveText(text: string, facts: Record<string, Facts>): string {
  return text.replace(PLACEHOLDER, (_, alias: string, key: string) => {
    const value = facts[alias]?.[key]
    if (value === undefined) throw new RangeError(`Unknown fact ${alias}.${key}.`)
    return String(value)
  })
}

export function computeFacts(simulators: MotionLessonSpec['simulators']): Record<string, Facts> {
  return Object.fromEntries(Object.entries(simulators).map(([alias, { id, params }]) => [alias, simulate(id, params)]))
}

// ---------------------------------------------------------------- validation
const ID = /^[a-z0-9][a-z0-9-]{2,79}$/
const REF = /^[a-zA-Z0-9._:-]{1,120}$/
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

export interface ValidationResult { ok: boolean; errors: string[] }

export function validateLesson(input: unknown): ValidationResult {
  const errors: string[] = []
  const fail = (message: string) => { if (errors.length < 50) errors.push(message) }
  if (!isObject(input)) return { ok: false, errors: ['The lesson must be a JSON object.'] }
  let size = 0
  try { size = new TextEncoder().encode(JSON.stringify(input)).length } catch { fail('The lesson is not serializable.') }
  if (size > LIMITS.bytes) fail('The lesson exceeds the size limit.')
  const keys = ['schema', 'id', 'version', 'kind', 'title', 'summary', 'binding', 'misconceptionIds', 'reviewTopic', 'audience', 'locale', 'aspect', 'fps',
    'simulators', 'facts', 'scenes', 'provenance', 'narration']
  exactKeys(input, keys, 'lesson', fail)
  const spec = input as unknown as MotionLessonSpec
  if (spec.schema !== MOTION_SCHEMA) fail(`schema must be ${MOTION_SCHEMA}.`)
  if (typeof spec.id !== 'string' || !ID.test(spec.id)) fail('id must be lowercase letters, digits and hyphens.')
  if (!Number.isSafeInteger(spec.version) || spec.version < 1 || spec.version > 10_000) fail('version must be a positive integer.')
  if (spec.kind !== 'explainer' && spec.kind !== 'revision-reel') fail('kind must be explainer or revision-reel.')
  checkText(spec.title, LIMITS.text.title, 'title', fail)
  checkText(spec.summary, LIMITS.text.long, 'summary', fail)
  if (spec.locale !== 'en-IN') fail('Only the en-IN locale has reviewed content.')
  if (spec.aspect !== '16:9' && spec.aspect !== '9:16') fail('aspect must be 16:9 or 9:16.')
  if (spec.kind === 'explainer' && spec.aspect !== '16:9') fail('Explainers render at 16:9.')
  if (spec.kind === 'revision-reel' && spec.aspect !== '9:16') fail('Revision reels render at 9:16.')
  if (spec.fps !== FPS) fail(`fps must be ${FPS}.`)
  if (!isObject(spec.binding)) fail('binding is required.')
  else {
    exactKeys(spec.binding, ['courseId', 'unitId', 'objectiveId', 'capabilityIds'], 'binding', fail)
    for (const key of ['courseId', 'unitId', 'objectiveId'] as const) if (typeof spec.binding[key] !== 'string' || !REF.test(spec.binding[key])) fail(`binding.${key} is invalid.`)
    checkRefs(spec.binding.capabilityIds, 'binding.capabilityIds', 1, 8, fail)
  }
  checkRefs(spec.misconceptionIds, 'misconceptionIds', 1, 6, fail)
  if (spec.reviewTopic !== null && (typeof spec.reviewTopic !== 'string' || !REF.test(spec.reviewTopic))) fail('reviewTopic is invalid.')
  if (spec.kind === 'revision-reel' && !spec.reviewTopic) fail('A revision reel must name the concept it revises.')
  if (!isObject(spec.audience) || !['foundation', 'working', 'applied'].includes(spec.audience.level)) fail('audience.level is invalid.')
  else { exactKeys(spec.audience, ['level', 'prerequisites'], 'audience', fail); checkRefs(spec.audience.prerequisites, 'audience.prerequisites', 0, 8, fail) }

  // Simulators and facts: the facts in the spec must equal a fresh deterministic run.
  let facts: Record<string, Facts> = {}
  if (!isObject(spec.simulators) || !Object.keys(spec.simulators).length || Object.keys(spec.simulators).length > 4) fail('Name one to four simulators.')
  else {
    for (const [alias, entry] of Object.entries(spec.simulators)) {
      if (!/^[a-z][a-zA-Z0-9]{0,23}$/.test(alias)) fail(`Simulator alias ${alias} is invalid.`)
      if (!isObject(entry) || typeof entry.id !== 'string' || !Object.hasOwn(SIMULATORS, entry.id) || !isObject(entry.params)) { fail(`Simulator ${alias} is not whitelisted.`); continue }
      exactKeys(entry, ['id', 'params'], `simulators.${alias}`, fail)
    }
    try { facts = computeFacts(spec.simulators) } catch (error) { fail(`Simulator input rejected: ${(error as Error).message}`) }
    if (canonicalJson(facts) !== canonicalJson(spec.facts)) fail('facts differ from the deterministic simulator output.')
  }

  // Scenes, props, captions and timeline.
  let total = 0
  let predictions = 0
  if (!Array.isArray(spec.scenes) || spec.scenes.length < LIMITS.scenes.min || spec.scenes.length > LIMITS.scenes.max) {
    fail(`Use ${LIMITS.scenes.min} to ${LIMITS.scenes.max} scenes.`)
  } else {
    const ids = new Set<string>()
    for (const [index, scene] of spec.scenes.entries()) {
      const where = `scenes[${index}]`
      if (!isObject(scene)) { fail(`${where} must be an object.`); continue }
      const sceneKeys = ['id', 'component', 'durationInFrames', 'description', 'props', 'captions']
      exactKeys(scene, Object.hasOwn(scene, 'camera') ? [...sceneKeys, 'camera'] : sceneKeys, where, fail)
      if (Object.hasOwn(scene, 'camera')) {
        const camera = scene.camera
        if (!isObject(camera)) fail(`${where}.camera must be an object.`)
        else {
          exactKeys(camera, ['move', 'strength'], `${where}.camera`, fail)
          if (!(CAMERA_MOVES as readonly string[]).includes(camera.move as string)) fail(`${where}.camera.move must be one of ${CAMERA_MOVES.join(', ')}.`)
          if (![0, 1, 2].includes(camera.strength as number)) fail(`${where}.camera.strength must be 0, 1 or 2.`)
        }
      }
      if (typeof scene.id !== 'string' || !ID.test(scene.id) || ids.has(scene.id)) fail(`${where}.id is invalid or repeated.`)
      ids.add(scene.id)
      if (!Number.isSafeInteger(scene.durationInFrames) || scene.durationInFrames < LIMITS.scenes.minFrames || scene.durationInFrames > LIMITS.scenes.maxFrames) {
        fail(`${where}.durationInFrames must be ${LIMITS.scenes.minFrames}–${LIMITS.scenes.maxFrames}.`)
      } else total += scene.durationInFrames
      checkText(scene.description, LIMITS.text.long, `${where}.description`, fail, facts)
      if (typeof scene.component !== 'string' || !Object.hasOwn(COMPONENTS, scene.component)) { fail(`${where}.component is not whitelisted.`); continue }
      if (scene.component === 'prediction') predictions++
      checkProps(scene.component as ComponentId, scene.props, `${where}.props`, spec, facts, fail)
      if (scene.component === 'prediction' && isObject(scene.props)) {
        const props = scene.props as { choices?: unknown[]; answerIndex?: number; thinkFrames?: number }
        if (Array.isArray(props.choices) && typeof props.answerIndex === 'number' && props.answerIndex >= props.choices.length) fail(`${where}.props.answerIndex is out of range.`)
        if (typeof props.thinkFrames === 'number' && props.thinkFrames + 60 > scene.durationInFrames) fail(`${where} needs time to reveal after the pause.`)
        checkBranches(scene.props, index, where, spec, fail)
      }
      if (isObject(scene.props)) checkSceneSemantics(scene.component as ComponentId, scene.props, where, fail)
      if (!Array.isArray(scene.captions) || scene.captions.length > LIMITS.captions.maxPerScene) { fail(`${where}.captions is invalid.`); continue }
      let cursor = 0
      for (const [captionIndex, caption] of scene.captions.entries()) {
        const at = `${where}.captions[${captionIndex}]`
        if (!isObject(caption)) { fail(`${at} must be an object.`); continue }
        exactKeys(caption, ['from', 'to', 'text'], at, fail)
        if (!Number.isSafeInteger(caption.from) || !Number.isSafeInteger(caption.to) || caption.from < cursor || caption.to - caption.from < LIMITS.captions.minFrames
          || caption.to > (scene.durationInFrames as number)) fail(`${at} timing must be ordered, non-overlapping and inside the scene.`)
        else cursor = caption.to
        checkText(caption.text, LIMITS.captions.maxChars, `${at}.text`, fail, facts)
      }
    }
  }
  if (spec.kind === 'explainer' || spec.kind === 'revision-reel') {
    const limit = LIMITS[spec.kind]
    if (total < limit.minFrames || total > limit.maxFrames) fail(`The ${spec.kind} must last ${limit.minFrames / FPS}–${limit.maxFrames / FPS} seconds; it lasts ${(total / FPS).toFixed(1)}.`)
  }
  if (predictions < 1) fail('Include at least one prediction moment.')

  if (!isObject(spec.provenance)) fail('provenance is required.')
  else {
    exactKeys(spec.provenance, ['origin', 'model', 'promptVersion', 'sources', 'reviewer', 'reviewStatus'], 'provenance', fail)
    if (!['authored', 'model-draft', 'adapted-storyboard'].includes(spec.provenance.origin)) fail('provenance.origin is invalid.')
    if (spec.provenance.origin === 'model-draft' && (!spec.provenance.model || !spec.provenance.promptVersion)) fail('A model draft records its model and prompt version.')
    if (!['draft', 'approved', 'changes_requested'].includes(spec.provenance.reviewStatus)) fail('provenance.reviewStatus is invalid.')
    if (spec.provenance.reviewStatus === 'approved' && !spec.provenance.reviewer) fail('An approved lesson names its human reviewer.')
    if (!Array.isArray(spec.provenance.sources) || spec.provenance.sources.length > 6 || spec.provenance.sources.some((item) => typeof item !== 'string' || item.length > 160 || /https?:/i.test(item))) {
      fail('provenance.sources lists up to six internal source descriptions.')
    }
  }
  if (!isObject(spec.narration) || !['silent-captions', 'recorded', 'browser-tts'].includes(spec.narration.mode)) fail('narration.mode is invalid.')
  else if (spec.narration.mode === 'recorded') fail('Recorded narration requires an approved recording that matches the exact script; none is registered.')
  return { ok: errors.length === 0, errors }
}

function exactKeys(value: Record<string, unknown>, expected: string[], where: string, fail: (message: string) => void) {
  for (const key of Object.keys(value)) if (!expected.includes(key)) fail(`${where} has unknown field ${key}.`)
  for (const key of expected) if (!Object.hasOwn(value, key)) fail(`${where} is missing ${key}.`)
}

function checkRefs(value: unknown, where: string, min: number, max: number, fail: (message: string) => void) {
  if (!Array.isArray(value) || value.length < min || value.length > max || value.some((item) => typeof item !== 'string' || !REF.test(item))) {
    fail(`${where} must list ${min}–${max} identifiers.`)
  }
}

function checkText(value: unknown, max: number, where: string, fail: (message: string) => void, facts?: Record<string, Facts>) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) { fail(`${where} must be 1–${max} characters.`); return }
  for (const [pattern, message] of FORBIDDEN_TEXT) if (pattern.test(value.replace(PLACEHOLDER, ''))) fail(`${where}: ${message}`)
  if (facts) {
    try {
      const resolved = resolveText(value, facts)
      if (resolved.length > max + 24) fail(`${where} overflows once facts are filled in.`)
    } catch (error) { fail(`${where}: ${(error as Error).message}`) }
  } else if (new RegExp(PLACEHOLDER.source).test(value)) fail(`${where} cannot use fact placeholders.`)
}

function checkProps(component: ComponentId, props: unknown, where: string, spec: MotionLessonSpec, facts: Record<string, Facts>, fail: (message: string) => void) {
  if (!isObject(props)) { fail(`${where} must be an object.`); return }
  const fields = COMPONENTS[component] as Record<string, Field>
  for (const key of Object.keys(props)) if (!Object.hasOwn(fields, key)) fail(`${where} has unknown prop ${key}.`)
  for (const [key, field] of Object.entries(fields)) checkField(field, props[key], `${where}.${key}`, spec, facts, fail)
}

function checkField(field: Field, value: unknown, where: string, spec: MotionLessonSpec, facts: Record<string, Facts>, fail: (message: string) => void) {
  if (value === undefined && field.optional) return
  switch (field.t) {
    case 'text':
      return checkText(value, field.max, where, fail, facts)
    case 'enum':
      if (!field.values.includes(value as string)) fail(`${where} must be one of ${field.values.join(', ')}.`)
      return
    case 'int':
      if (!Number.isSafeInteger(value) || (value as number) < field.min || (value as number) > field.max) fail(`${where} must be an integer from ${field.min} to ${field.max}.`)
      return
    case 'texts':
      if (!Array.isArray(value) || value.length > field.maxItems || value.length < (field.minItems ?? 1)) { fail(`${where} must list up to ${field.maxItems} items.`); return }
      value.forEach((item, index) => checkText(item, field.max, `${where}[${index}]`, fail, facts))
      return
    case 'code':
      if (!Array.isArray(value) || value.length < 1 || value.length > field.maxItems) { fail(`${where} must list 1–${field.maxItems} lines.`); return }
      value.forEach((line, index) => {
        if (typeof line !== 'string' || line.length > field.max || !/^[\x20-\x7e₹]*$/.test(line)) fail(`${where}[${index}] must be printable display code up to ${field.max} characters.`)
        else if (FORBIDDEN_CODE.test(line)) fail(`${where}[${index}] contains a disallowed call.`)
      })
      return
    case 'trace': {
      const [alias, trace] = typeof value === 'string' ? value.split('.') : []
      if (!alias || !trace || !Object.hasOwn(spec.simulators ?? {}, alias) || !traceIds(spec.simulators[alias].id).includes(trace)) fail(`${where} must name a simulator trace.`)
      return
    }
    case 'source':
      if (typeof value !== 'string' || spec.simulators?.[value]?.id !== field.simulator) fail(`${where} must name a ${field.simulator} simulator.`)
      return
    case 'records':
      if (!Array.isArray(value) || value.length > field.maxItems || value.length < (field.minItems ?? 1)) { fail(`${where} must list up to ${field.maxItems} records.`); return }
      value.forEach((record, index) => {
        if (!isObject(record)) { fail(`${where}[${index}] must be an object.`); return }
        exactKeys(record, Object.keys(field.fields), `${where}[${index}]`, fail)
        for (const [key, inner] of Object.entries(field.fields)) checkField(inner, record[key], `${where}[${index}].${key}`, spec, facts, fail)
      })
      return
    case 'edges':
      if (!Array.isArray(value) || value.length > field.maxItems || value.some((edge) => !Array.isArray(edge) || edge.length !== 2 || edge.some((id) => typeof id !== 'string' || id.length > 24))) {
        fail(`${where} must list up to ${field.maxItems} [from, to] pairs.`)
      }
      return
  }
}

/** Counterfactual branches: each names a wrong choice, a declared misconception and a later counterfactual scene. */
function checkBranches(props: Record<string, unknown>, sceneIndex: number, where: string, spec: MotionLessonSpec, fail: (message: string) => void) {
  const branches = props.branches
  if (branches === undefined || !Array.isArray(branches)) return
  const choices = Array.isArray(props.choices) ? props.choices.length : 0
  const seen = new Set<number>()
  for (const [index, branch] of branches.entries()) {
    if (!isObject(branch)) continue
    const at = `${where}.props.branches[${index}]`
    const choice = branch.choice as number
    if (choice === props.answerIndex || choice >= choices || seen.has(choice)) fail(`${at}.choice must name a distinct wrong choice.`)
    seen.add(choice)
    if (!Array.isArray(spec.misconceptionIds) || !spec.misconceptionIds.includes(branch.misconceptionId as string)) fail(`${at}.misconceptionId must be one of the lesson's misconceptionIds.`)
    const target = Array.isArray(spec.scenes) ? spec.scenes.findIndex((scene) => isObject(scene) && scene.id === branch.scene) : -1
    if (target <= sceneIndex || (spec.scenes[target] as SceneSpec).component !== 'counterfactual') fail(`${at}.scene must name a later counterfactual scene.`)
  }
}

/** Cross-prop rules for the reel components that a per-field check cannot express. */
function checkSceneSemantics(component: ComponentId, props: Record<string, unknown>, where: string, fail: (message: string) => void) {
  if (component === 'counterfactual') {
    const ledger = props.wrong !== undefined || props.right !== undefined || props.metric !== undefined
    const backoff = props.backoff !== undefined
    if (ledger === backoff) fail(`${where}.props must use either wrong/right traces with a metric, or a backoff source.`)
    else if (ledger && (props.wrong === undefined || props.right === undefined || props.metric === undefined)) fail(`${where}.props needs wrong, right and metric together.`)
    else if (ledger && props.wrong === props.right) fail(`${where}.props.wrong and right must differ.`)
  }
  if (component === 'kinetic-caption' && Array.isArray(props.emphasis) && typeof props.text === 'string') {
    const words = props.text.toLowerCase()
    for (const word of props.emphasis) if (typeof word === 'string' && !words.includes(word.toLowerCase())) fail(`${where}.props.emphasis word "${word}" is not in the text.`)
  }
  if (component === 'character-stage' && Array.isArray(props.lines) && typeof props.cast === 'string' && props.cast !== 'bob-alice') {
    if (props.lines.some((line) => isObject(line) && line.speaker !== props.cast)) fail(`${where}.props.lines may only use speakers on stage.`)
  }
}

export function traceIds(simulator: string): string[] {
  return ({
    'payments.webhook-retry/1': ['naive', 'idempotent', 'distinct'],
    'payments.refund-invariant/1': ['fixed', 'suggested'],
    'payments.key-scope/1': ['byEvent', 'byOrder'],
  } as Record<string, string[]>)[simulator] ?? []
}

// ---------------------------------------------------------------- derived artifacts
export function durationInFrames(spec: MotionLessonSpec): number {
  return spec.scenes.reduce((sum, scene) => sum + scene.durationInFrames, 0)
}

export function sceneStarts(spec: MotionLessonSpec): number[] {
  let at = 0
  return spec.scenes.map((scene) => { const start = at; at += scene.durationInFrames; return start })
}

export function dimensions(aspect: Aspect) {
  return aspect === '16:9' ? { width: 1920, height: 1080 } : { width: 1080, height: 1920 }
}

/** Content hash over everything except review state, so approval does not change the rendered identity. */
export function contentHash(spec: MotionLessonSpec): string {
  const { provenance, ...content } = spec
  return sha256Hex(canonicalJson({ ...content, provenance: { ...provenance, reviewer: null, reviewStatus: null } }))
}

export function captionCues(spec: MotionLessonSpec, { narrateKinetic = false } = {}) {
  const starts = sceneStarts(spec)
  return spec.scenes.flatMap((scene, index) => {
    if (narrateKinetic && scene.component === 'kinetic-caption') return [{
      start: starts[index], end: starts[index] + scene.durationInFrames, text: resolveText(scene.props.text as string, spec.facts),
    }]
    return scene.captions.map((caption) => ({ start: starts[index] + caption.from, end: starts[index] + caption.to, text: resolveText(caption.text, spec.facts) }))
  })
}

const stamp = (frame: number) => {
  const ms = Math.round((frame / FPS) * 1000)
  const pad = (value: number, size = 2) => String(value).padStart(size, '0')
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`
}

export function toVtt(spec: MotionLessonSpec): string {
  return 'WEBVTT\n\n' + captionCues(spec).map((cue, index) => `${index + 1}\n${stamp(cue.start)} --> ${stamp(cue.end)}\n${cue.text}`).join('\n\n') + '\n'
}

/** Accessible transcript: what each scene shows, what the captions say, and every prediction with its answer. */
export function transcript(spec: MotionLessonSpec): string {
  const starts = sceneStarts(spec)
  return spec.scenes.map((scene, index) => {
    const lines = [`[${stamp(starts[index]).slice(3, 8)}] ${resolveText(scene.description, spec.facts)}`]
    for (const caption of scene.captions) lines.push(resolveText(caption.text, spec.facts))
    if (scene.component === 'prediction') {
      const props = scene.props as { question: string; choices: string[]; answerIndex: number; explanation: string }
      lines.push(`Predict: ${resolveText(props.question, spec.facts)} Choices: ${props.choices.map((choice) => resolveText(choice, spec.facts)).join(' / ')}.`)
      lines.push(`Answer: ${resolveText(props.choices[props.answerIndex], spec.facts)}. ${resolveText(props.explanation, spec.facts)}`)
    }
    return lines.join('\n')
  }).join('\n\n')
}

export function predictionPauses(spec: MotionLessonSpec) {
  const starts = sceneStarts(spec)
  return spec.scenes.flatMap((scene, index) => scene.component === 'prediction'
    ? [{ sceneId: scene.id, frame: starts[index] + (scene.props as { thinkFrames: number }).thinkFrames - 1, ...(scene.props as {
      question: string; choices: string[]; answerIndex: number; explanation: string; branches?: { choice: number; scene: string; misconceptionId: string }[]
    }) }]
    : [])
}
