// Viral payments cuts: pre-rendered 30-second MP4s (remotion/src/viral-reels) described by /reels/manifest.json.
// They are revision only. The feed shows a cut only for a concept the server already chose for this learner, only at
// tone 1 (sarcastic) or above, and the end-card question is practice: checking it awards nothing.
import type { ToneLevel } from './tone.ts'

export interface ViralTransfer { question: string; options: string[]; answerIndex: number; explanation: string }
export interface ViralCut {
  id: string
  /** payments | ml */
  course?: string
  title: string
  conceptId: string
  registryConcept: string | null
  misconceptions: string[]
  registryMisconceptions: string[]
  style: string
  toneLevel: ToneLevel
  src: string | null
  poster: string | null
  captions: string | null
  durationSec: number | null
  bytes: number | null
  sha256: string | null
  voice: string | null
  renderSeconds: number | null
  transfer: ViralTransfer
}
export interface ViralManifest { version: number; generatedAt: string; note: string; reels: ViralCut[] }

export const VIRAL_MANIFEST_URL = '/reels/manifest.json'

/** Cuts that revise this registry concept, in manifest order (the first is the primary cut). */
export function cutsForConcept(manifest: ViralManifest | null | undefined, conceptId: string): ViralCut[] {
  return manifest?.reels.filter((cut) => cut.registryConcept === conceptId) ?? []
}

/** A cut may be offered only when the learner's tone ceiling allows it. */
export const toneAllows = (cut: ViralCut, toneMax: ToneLevel) => cut.toneLevel <= toneMax

/** Local practice check of the end-card question. Nothing is recorded or awarded. */
export function checkPractice(cut: ViralCut, choice: number): { correct: boolean; correctOption: string; explanation: string } {
  const { options, answerIndex, explanation } = cut.transfer
  return { correct: choice === answerIndex, correctOption: options[answerIndex], explanation }
}

let pending: Promise<ViralManifest | null> | null = null
/** Fetch the manifest once per page load. A missing manifest is not an error: the feed simply has no cuts. */
export function loadViralManifest(fetcher: typeof fetch = fetch): Promise<ViralManifest | null> {
  pending ??= fetcher(VIRAL_MANIFEST_URL, { cache: 'no-cache' })
    .then((response) => (response.ok ? response.json() as Promise<ViralManifest> : null))
    .catch(() => null)
  return pending
}
