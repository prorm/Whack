// Layer A: deterministic hard gates for a reel. Any failed gate rejects the reel, whatever a critic or a human thought
// of its entertainment value. Pure functions here; the QA CLI supplies render measurements and audio analysis.
import { contentHash, durationInFrames, FPS, LIMITS, validateLesson, type MotionLessonSpec } from './spec.ts'
import { checkVariant, type VariantSidecar } from './variants.ts'

export interface Gate { id: string; ok: boolean; detail: string; applicable?: boolean }
const gate = (id: string, ok: boolean, detail: string, applicable = true): Gate => ({ id, ok: applicable ? ok : true, detail, applicable })

const HOOK_COMPONENTS = new Set(['kinetic-caption', 'character-stage', 'chat-thread', 'title-card', 'reaction-burst'])
const PROOF: Record<string, string[]> = {
  'payments.cumulative-refunds': ['number-line', 'ledger', 'split-compare', 'code-diff', 'incident-trace'],
  'payments.duplicate-retries': ['packet-flow', 'ledger', 'split-compare', 'code-diff', 'incident-trace'],
  'payments.capped-backoff': ['backoff-timeline', 'code-diff', 'incident-trace'],
}
const SHARED = ['title-card', 'kinetic-caption', 'character-stage', 'chat-thread', 'reaction-burst', 'prediction', 'counterfactual', 'summary']

/** Script-level rules a reel must meet before any render (also used on model drafts). */
export function scriptGates(spec: MotionLessonSpec, conceptId: string): string[] {
  const errors: string[] = []
  const first = spec.scenes[0]
  if (!first || !HOOK_COMPONENTS.has(first.component) || first.durationInFrames > 3 * FPS) errors.push('The first scene must be a hook (kinetic-caption, character-stage, chat-thread, title-card or reaction-burst) lasting at most 3 seconds.')
  const allowed = new Set([...SHARED, ...(PROOF[conceptId] ?? [])])
  spec.scenes.forEach((scene, index) => { if (!allowed.has(scene.component)) errors.push(`scenes[${index}].component ${scene.component} does not fit this concept.`) })
  if (spec.scenes.filter((scene) => scene.component === 'prediction').length !== 1) errors.push('Use exactly one prediction scene.')
  const predictionIndex = spec.scenes.findIndex((scene) => scene.component === 'prediction')
  if (spec.scenes[predictionIndex + 1]?.component !== 'counterfactual') errors.push('Put the counterfactual scene immediately after the prediction.')
  return errors
}

export function staticGates(spec: MotionLessonSpec, sidecar: VariantSidecar | null): Gate[] {
  const validation = validateLesson(spec)
  const gates: Gate[] = [gate('validator', validation.ok, validation.ok ? 'Schema, trusted components, bounded props, simulator facts and money placeholders pass.' : validation.errors.slice(0, 6).join(' | '))]
  if (!validation.ok) return gates
  const seconds = durationInFrames(spec) / FPS
  const window = LIMITS['revision-reel']
  gates.push(gate('duration', spec.kind === 'revision-reel' && durationInFrames(spec) >= window.minFrames && durationInFrames(spec) <= window.maxFrames, `${seconds.toFixed(1)} s (20–35 s)`))
  const script = sidecar ? scriptGates(spec, sidecar.conceptId) : []
  gates.push(gate('hook-within-3s', !script.some((error) => error.startsWith('The first scene')), `${spec.scenes[0].component}, ${(spec.scenes[0].durationInFrames / FPS).toFixed(1)} s`))
  gates.push(gate('prediction-and-counterfactual', !script.some((error) => /prediction|counterfactual/.test(error)) && spec.scenes.some((scene) => scene.component === 'prediction' && Array.isArray((scene.props as { branches?: unknown[] }).branches)),
    'One prediction with server-bound branches, followed by its counterfactual.'))
  if (sidecar) {
    const errors = checkVariant(spec, sidecar)
    gates.push(gate('concept-and-misconception', !errors.some((error) => /concept|misconception|reviewTopic|course unit|fact pack|prediction must/i.test(error)), errors.filter((error) => /concept|misconception|reviewTopic|course unit|fact pack|prediction must/i.test(error)).join(' | ') || `${sidecar.conceptId} · ${sidecar.misconceptionId}`))
    const tone = errors.filter((error) => error.startsWith('tone:'))
    gates.push(gate('tone-lint', tone.length === 0, tone.join(' | ') || `tone level ${sidecar.toneLevel} clean`))
  } else gates.push(gate('concept-and-misconception', false, 'No variant sidecar: the concept and misconception assignment are unknown.'))
  gates.push(gate('provenance-and-hash', Boolean(spec.provenance.origin) && (spec.provenance.origin !== 'model-draft' || Boolean(spec.provenance.model && spec.provenance.promptVersion)),
    `${spec.provenance.origin}${spec.provenance.model ? ` · ${spec.provenance.model}` : ''} · ${contentHash(spec).slice(0, 12)}`))
  return gates
}

export interface QaBox { text: string; x: number; y: number; w: number; h: number; fontSize: number; opacity: number; clipped: boolean; caption: boolean }
export interface QaFrame { frame: number; width: number; height: number; boxes: QaBox[] }
export const SAFE_MARGIN = 40
export const MIN_FONT_PX = 18

/** Layout from the headless render: inside the safe area, no clipped text, no overlapping readable text, legible size. */
export function layoutGates(frames: QaFrame[]): Gate[] {
  const outside: string[] = [], clipped: string[] = [], overlaps: string[] = [], tiny: string[] = []
  for (const { frame, width, height, boxes } of frames) {
    const readable = boxes.filter((box) => box.opacity >= 0.5)
    for (const box of readable) {
      if (box.x < SAFE_MARGIN || box.y < SAFE_MARGIN || box.x + box.w > width - SAFE_MARGIN || box.y + box.h > height - SAFE_MARGIN) outside.push(`f${frame} "${box.text.slice(0, 30)}"`)
      if (box.clipped) clipped.push(`f${frame} "${box.text.slice(0, 30)}"`)
      if (box.fontSize < MIN_FONT_PX) tiny.push(`f${frame} ${box.fontSize}px "${box.text.slice(0, 20)}"`)
    }
    for (let i = 0; i < readable.length; i++) for (let j = i + 1; j < readable.length; j++) {
      const a = readable[i], b = readable[j]
      const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
      const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
      if (ix * iy > 0.2 * Math.min(a.w * a.h, b.w * b.h)) overlaps.push(`f${frame} "${a.text.slice(0, 20)}" × "${b.text.slice(0, 20)}"`)
    }
  }
  const list = (items: string[]) => items.length ? items.slice(0, 6).join('; ') + (items.length > 6 ? ` (+${items.length - 6})` : '') : 'none'
  return [
    gate('layout-safe-area', outside.length === 0, `Outside the ${SAFE_MARGIN}px safe area: ${list(outside)}`),
    gate('layout-no-clipping', clipped.length === 0, `Clipped: ${list(clipped)}`),
    gate('layout-no-overlap', overlaps.length === 0, `Overlapping readable text: ${list(overlaps)}`),
    gate('layout-min-font', tiny.length === 0, `Below ${MIN_FONT_PX}px: ${list(tiny)}`),
  ]
}

export interface AudioMeasure { hasAudio: boolean; integratedLufs: number | null; truePeakDb: number | null }
/** Audio is required only when the reel ships narration. Then: present, about −16 LUFS integrated, true peak ≤ −1 dBTP. */
export function audioGates(audio: AudioMeasure, required: boolean): Gate[] {
  if (!required) return [gate('audio', true, 'Not required: silent-captions reel (captions and transcript always present).', false)]
  return [
    gate('audio-present', audio.hasAudio, audio.hasAudio ? 'Audio stream present.' : 'Narration is required but the render is silent.'),
    gate('audio-loudness', audio.integratedLufs !== null && Math.abs(audio.integratedLufs + 16) <= 2, `Integrated ${audio.integratedLufs ?? 'n/a'} LUFS (target −16 ±2).`),
    gate('audio-true-peak', audio.truePeakDb !== null && audio.truePeakDb <= -1, `True peak ${audio.truePeakDb ?? 'n/a'} dBTP (≤ −1).`),
  ]
}

/** Caption and narration alignment: every caption cue starts within 150 ms of a narrated word. */
export function alignmentGate(cues: { start: number; text: string }[], words: { start: number }[] | null): Gate {
  if (!words) return gate('caption-narration-alignment', true, 'Not applicable: no narration timings.', false)
  const misses = cues.filter((cue) => !words.some((word) => Math.abs(word.start * FPS - cue.start) * (1000 / FPS) <= 150))
  return gate('caption-narration-alignment', misses.length === 0, misses.length ? `${misses.length} cue(s) start more than 150 ms from any narrated word.` : 'Every cue starts within 150 ms of narration.')
}
