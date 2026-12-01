// Variant families. A family is one concept and one misconception taught through several presentations (roast, POV,
// clean). Variants share the exact fact pack, prediction and transfer pool, so any difference in outcomes is about the
// presentation, never about what was taught. The sidecar is keyed by the spec's content hash and never bloats the spec.
import { CONCEPTS, factPack, factPackHash, factPackPredictionHash, specPredictionHash, type ConceptId } from './concepts.ts'
import { canonicalJson } from './sha256.ts'
import { contentHash, validateLesson, type MotionLessonSpec } from './spec.ts'
import { lintTone, type ToneLevel } from './tone.ts'

export const REEL_FORMATS = ['roast', 'pov', 'clean'] as const
export type ReelFormat = typeof REEL_FORMATS[number]
export interface VariantSidecar {
  schema: 'capable.reel-variant/1'
  artifactHash: string
  lessonId: string
  familyId: string
  conceptId: ConceptId
  misconceptionId: string
  format: ReelFormat
  toneLevel: ToneLevel
  characters: ('bob' | 'alice')[]
  factPackHash: string
  predictionHash: string
  transferPoolId: string
  /** Editorial prior in [0, 1] from the Layer B rubric score (score / 100). Seeds cold-start Thompson sampling. */
  editorialPrior: number
}

export const familyIdOf = (conceptId: ConceptId, misconceptionId: string) => `family:${conceptId}:${misconceptionId}`

/** Characters that actually appear on screen, in a stable order. */
export function charactersIn(spec: MotionLessonSpec): ('bob' | 'alice')[] {
  const found = new Set<string>()
  for (const scene of spec.scenes) {
    const props = scene.props as Record<string, unknown>
    if (scene.component === 'character-stage' || scene.component === 'counterfactual') {
      const cast = String(props.cast ?? '')
      if (cast.includes('bob')) found.add('bob')
      if (cast.includes('alice')) found.add('alice')
    }
    if (scene.component === 'chat-thread' && Array.isArray(props.messages)) {
      for (const message of props.messages as { speaker: string }[]) if (message.speaker === 'bob' || message.speaker === 'alice') found.add(message.speaker)
    }
  }
  return (['bob', 'alice'] as const).filter((name) => found.has(name))
}

export function sidecarFor(spec: MotionLessonSpec, meta: { conceptId: ConceptId; misconceptionId: string; format: ReelFormat; toneLevel: ToneLevel; editorialPrior?: number }): VariantSidecar {
  const pack = factPack(meta.conceptId, meta.misconceptionId)
  return { schema: 'capable.reel-variant/1', artifactHash: contentHash(spec), lessonId: spec.id, familyId: familyIdOf(meta.conceptId, meta.misconceptionId),
    conceptId: meta.conceptId, misconceptionId: meta.misconceptionId, format: meta.format, toneLevel: meta.toneLevel, characters: charactersIn(spec),
    factPackHash: factPackHash(pack), predictionHash: specPredictionHash(spec) ?? '', transferPoolId: pack.transferPoolId,
    editorialPrior: Math.min(1, Math.max(0, meta.editorialPrior ?? 0.6)) }
}

/** Every rule a variant must satisfy before it can be reviewed. Any message is a hard reject. */
export function checkVariant(spec: MotionLessonSpec, sidecar: VariantSidecar): string[] {
  const errors: string[] = []
  const validation = validateLesson(spec)
  if (!validation.ok) errors.push(...validation.errors.map((error) => `spec: ${error}`))
  const concept = CONCEPTS[sidecar.conceptId]
  if (!concept) return [...errors, `Unknown concept ${sidecar.conceptId}.`]
  if (!concept.misconceptions.some((item) => item.id === sidecar.misconceptionId)) errors.push('The misconception does not belong to this concept.')
  if (spec.kind !== 'revision-reel') errors.push('A reel variant must be a revision reel.')
  if (spec.reviewTopic !== concept.reviewTopic) errors.push(`reviewTopic must be ${concept.reviewTopic}.`)
  if (!spec.misconceptionIds.includes(sidecar.misconceptionId)) errors.push('The spec does not declare the assigned misconception.')
  if (canonicalJson(spec.binding) !== canonicalJson(concept.binding)) errors.push('The spec is bound to a different course unit than the concept.')
  if (sidecar.artifactHash !== contentHash(spec)) errors.push('The sidecar names a different artifact hash.')
  const pack = factPack(sidecar.conceptId, sidecar.misconceptionId)
  if (sidecar.factPackHash !== factPackHash(pack)) errors.push('The sidecar fact pack hash does not match the concept.')
  const entry = spec.simulators[concept.simulator.alias]
  if (!entry || entry.id !== concept.simulator.id || canonicalJson(entry.params) !== canonicalJson(concept.simulator.params)) errors.push('The reel must use the fact pack simulator and parameters.')
  const predictionHash = specPredictionHash(spec)
  if (!predictionHash || predictionHash !== factPackPredictionHash(pack) || predictionHash !== sidecar.predictionHash) errors.push('The prediction must match the fact pack question, choices, answer and branches.')
  if (sidecar.format === 'clean' && sidecar.toneLevel !== 0) errors.push('The clean format is tone level 0.')
  const characters = charactersIn(spec)
  if (canonicalJson(characters) !== canonicalJson(sidecar.characters)) errors.push('The sidecar character list does not match the scenes.')
  for (const finding of lintTone(spec, sidecar.toneLevel)) errors.push(`tone: ${finding.rule} at ${finding.where}`)
  return errors
}

/** Variants of one family must teach identical content. */
export function checkFamily(sidecars: VariantSidecar[]): string[] {
  const errors: string[] = []
  const byFamily = new Map<string, VariantSidecar[]>()
  for (const sidecar of sidecars) byFamily.set(sidecar.familyId, [...(byFamily.get(sidecar.familyId) ?? []), sidecar])
  for (const [familyId, members] of byFamily) {
    for (const key of ['conceptId', 'misconceptionId', 'factPackHash', 'predictionHash', 'transferPoolId'] as const) {
      if (new Set(members.map((member) => member[key])).size > 1) errors.push(`${familyId}: variants differ in ${key}.`)
    }
    if (new Set(members.map((member) => member.artifactHash)).size !== members.length) errors.push(`${familyId}: duplicate artifact.`)
  }
  return errors
}
