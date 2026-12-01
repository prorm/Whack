// Learner-curated reel recommender. Two explainable stages:
//   1. which concept to revise (FSRS due-ness, a recent misconception the learner showed, role relevance, recent exposure)
//   2. which approved variant of that concept to show (exact misconception match, estimated learning gain, tone fit,
//      novelty, editorial prior), after hard filters (approved, edition-compatible, tone opt-in, playable, not recent).
// Pure and deterministic given a seed. The server persists every score breakdown, reason and selection propensity.
// Nothing here schedules, rates or awards anything: only an explicit recall rating reaches FSRS.
import { betaSample, mulberry32, seedOf, type Rng } from './rng.ts'
import type { ToneLevel } from './tone.ts'
import type { ReelFormat } from './variants.ts'

export interface RecommenderPolicy {
  version: string
  stage1: { wDue: number; wMiss: number; wRole: number; wSeen: number; missHalfLifeHours: number; seenHalfLifeHours: number }
  stage2: { a: number; b: number; c: number; d: number; e: number; explorationCap: number; topK: number; recentK: number; priorStrength: number }
  session: { maxSameModuleRun: number }
  propensitySamples: number
  minOutcomeN: number
}

export interface ConceptCandidate {
  conceptId: string
  title: string
  module: string
  reviewTopic: string
  /** True when the learner has a review card for the topic (studied or practised, Phase 6.5). */
  studied: boolean
  cardId: string | null
  due: boolean
  /** FSRS retrievability now, from the installed ts-fsrs, or null without a card state. */
  retrievability: number | null
  /** The most recent misconception the learner showed for this concept, if any. */
  misconception: { id: string | null; ageHours: number } | null
  roleRelevance: number
  /** Hours since each recent reel exposure of this concept. */
  exposureAgesHours: number[]
}

export interface Breakdown1 { due: number; misconception: number; role: number; seen: number; priority: number }
export interface RankedConcept { candidate: ConceptCandidate; breakdown: Breakdown1; reason: string }

const decay = (ageHours: number, halfLife: number) => Math.pow(0.5, Math.max(0, ageHours) / halfLife)
const round = (value: number) => Math.round(value * 1000) / 1000

export function scoreConcept(candidate: ConceptCandidate, policy: RecommenderPolicy): RankedConcept {
  const w = policy.stage1
  const due = candidate.due ? 1 - (candidate.retrievability ?? 0.5) : 0
  const miss = candidate.misconception ? decay(candidate.misconception.ageHours, w.missHalfLifeHours) : 0
  const seen = candidate.exposureAgesHours.reduce((sum, age) => sum + decay(age, w.seenHalfLifeHours), 0)
  const breakdown = { due: round(w.wDue * due), misconception: round(w.wMiss * miss), role: round(w.wRole * candidate.roleRelevance), seen: round(-w.wSeen * Math.min(seen, 3)), priority: 0 }
  breakdown.priority = round(breakdown.due + breakdown.misconception + breakdown.role + breakdown.seen)
  const parts: string[] = []
  if (candidate.misconception) parts.push(`you missed this ${ageText(candidate.misconception.ageHours)}`)
  if (candidate.due) parts.push(candidate.retrievability === null ? 'it is due for review' : `it is due: estimated recall ${Math.round((candidate.retrievability) * 100)}%`)
  if (!candidate.due && !candidate.misconception) parts.push('extra practice you asked for')
  if (seen >= 0.5) parts.push('you watched a reel on it recently, so it ranks lower')
  return { candidate, breakdown, reason: capitalise(parts.join('; ')) + '.' }
}

function ageText(hours: number) {
  if (hours < 1) return 'a few minutes ago'
  if (hours < 24) return `${Math.round(hours)} hour${Math.round(hours) === 1 ? '' : 's'} ago`
  const days = Math.round(hours / 24)
  return `${days} day${days === 1 ? '' : 's'} ago`
}
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

// ---------------------------------------------------------------- stage 2
export interface VariantCandidate {
  artifactHash: string
  lessonId: string
  conceptId: string
  misconceptionId: string
  format: ReelFormat
  toneLevel: ToneLevel
  editorialPrior: number
  approved: boolean
  editionCompatible: boolean
  playable: boolean
  /** Fresh-transfer outcomes after viewing this variant: correct answers out of answered items. */
  successes: number
  trials: number
}
export interface LearnerMediaPrefs { toneMax: ToneLevel; preferredFormat: ReelFormat | 'any'; experimentConsent: boolean }
export interface Breakdown2 { misconceptionMatch: number; gain: number; toneFit: number; novelty: number; editorialPrior: number; score: number }
export interface ScoredVariant { variant: VariantCandidate; breakdown: Breakdown2; gainMean: number }
export interface VariantChoice {
  chosen: ScoredVariant | null
  scored: ScoredVariant[]
  filtered: { artifactHash: string; reason: string }[]
  arm: 'exploit' | 'explore' | 'no-consent'
  propensity: number
  reason: string
}

const posterior = (variant: VariantCandidate, strength: number) => {
  const prior = Math.min(0.98, Math.max(0.02, variant.editorialPrior))
  const alpha = 1 + prior * strength + variant.successes
  const beta = 1 + (1 - prior) * strength + Math.max(0, variant.trials - variant.successes)
  return { alpha, beta, mean: alpha / (alpha + beta) }
}

export function hardFilter(variants: VariantCandidate[], prefs: LearnerMediaPrefs, recentHashes: string[], policy: RecommenderPolicy) {
  const recent = new Set(recentHashes.slice(0, policy.stage2.recentK))
  const eligible: VariantCandidate[] = []
  const filtered: { artifactHash: string; reason: string }[] = []
  for (const variant of variants) {
    const reason = !variant.approved ? 'not approved by a human reviewer'
      : !variant.editionCompatible ? 'bound to a different course edition'
        : variant.toneLevel > prefs.toneMax ? 'tone above your setting'
          : !variant.playable ? 'no render or interactive fallback'
            : recent.has(variant.artifactHash) ? `shown in your last ${policy.stage2.recentK} reels` : null
    if (reason) filtered.push({ artifactHash: variant.artifactHash, reason })
    else eligible.push(variant)
  }
  // When every eligible variant was shown recently, allow the least recent rather than showing nothing.
  if (!eligible.length) {
    const recentOnly = variants.filter((variant) => variant.approved && variant.editionCompatible && variant.toneLevel <= prefs.toneMax && variant.playable)
    if (recentOnly.length) {
      const order = recentHashes.slice(0, policy.stage2.recentK)
      const oldest = [...recentOnly].sort((a, b) => order.indexOf(b.artifactHash) - order.indexOf(a.artifactHash))[0]
      return { eligible: [oldest], filtered: filtered.filter((item) => item.artifactHash !== oldest.artifactHash) }
    }
  }
  return { eligible, filtered }
}

function scoreVariants(eligible: VariantCandidate[], shown: string | null, prefs: LearnerMediaPrefs, recentHashes: string[], policy: RecommenderPolicy,
  gainOf: (variant: VariantCandidate) => number): ScoredVariant[] {
  const p = policy.stage2
  const seen = new Set(recentHashes)
  return eligible.map((variant) => {
    const match = shown && variant.misconceptionId === shown ? 1 : 0.5
    const gain = gainOf(variant)
    const toneFit = 0.5 * (variant.toneLevel === prefs.toneMax ? 1 : 0.5) + 0.5 * (prefs.preferredFormat === 'any' ? 0.5 : variant.format === prefs.preferredFormat ? 1 : 0)
    const novelty = seen.has(variant.artifactHash) ? 0.3 : 1
    const breakdown = { misconceptionMatch: round(p.a * match), gain: round(p.b * gain), toneFit: round(p.c * toneFit), novelty: round(p.d * novelty),
      editorialPrior: round(p.e * variant.editorialPrior), score: 0 }
    breakdown.score = round(breakdown.misconceptionMatch + breakdown.gain + breakdown.toneFit + breakdown.novelty + breakdown.editorialPrior)
    return { variant, breakdown, gainMean: round(posterior(variant, p.priorStrength).mean) }
  }).sort((a, b) => b.breakdown.score - a.breakdown.score || a.variant.artifactHash.localeCompare(b.variant.artifactHash))
}

/** One draw of the selection policy. Explores (Thompson sample among the top k) with probability explorationCap. */
function drawOnce(rng: Rng, eligible: VariantCandidate[], shown: string | null, prefs: LearnerMediaPrefs, recentHashes: string[], policy: RecommenderPolicy) {
  const exploit = scoreVariants(eligible, shown, prefs, recentHashes, policy, (variant) => posterior(variant, policy.stage2.priorStrength).mean)
  if (!prefs.experimentConsent || eligible.length < 2) return { pick: exploit[0], scored: exploit, arm: prefs.experimentConsent ? 'exploit' as const : 'no-consent' as const }
  const explore = rng() < policy.stage2.explorationCap
  if (!explore) return { pick: exploit[0], scored: exploit, arm: 'exploit' as const }
  const top = new Set(exploit.slice(0, policy.stage2.topK).map((item) => item.variant.artifactHash))
  const sampled = scoreVariants(eligible.filter((variant) => top.has(variant.artifactHash)), shown, prefs, recentHashes, policy, (variant) => {
    const { alpha, beta } = posterior(variant, policy.stage2.priorStrength)
    return betaSample(rng, alpha, beta)
  })
  return { pick: sampled[0], scored: exploit, arm: 'explore' as const }
}

export function chooseVariant(variants: VariantCandidate[], context: { shownMisconception: string | null; recentHashes: string[]; seed: string },
  prefs: LearnerMediaPrefs, policy: RecommenderPolicy): VariantChoice {
  const { eligible, filtered } = hardFilter(variants, prefs, context.recentHashes, policy)
  if (!eligible.length) return { chosen: null, scored: [], filtered, arm: prefs.experimentConsent ? 'exploit' : 'no-consent', propensity: 0, reason: 'No approved reel fits your settings for this concept.' }
  const rng = mulberry32(seedOf(context.seed))
  const draw = drawOnce(rng, eligible, context.shownMisconception, prefs, context.recentHashes, policy)
  // Monte-Carlo propensity: how often the same policy, re-run with independent seeds, picks this variant.
  let hits = 0
  for (let i = 0; i < policy.propensitySamples; i++) {
    const again = drawOnce(mulberry32(seedOf(`${context.seed}:mc:${i}`)), eligible, context.shownMisconception, prefs, context.recentHashes, policy)
    if (again.pick.variant.artifactHash === draw.pick.variant.artifactHash) hits++
  }
  // The realised draw counts as one sample, so the estimate is never zero for the variant that was actually shown.
  const propensity = round((hits + 1) / (policy.propensitySamples + 1))
  const chosen = draw.scored.find((item) => item.variant.artifactHash === draw.pick.variant.artifactHash) ?? draw.pick
  return { chosen, scored: draw.scored, filtered, arm: draw.arm, propensity, reason: variantReason(chosen, context.shownMisconception, prefs, draw.arm) }
}

function variantReason(choice: ScoredVariant, shown: string | null, prefs: LearnerMediaPrefs, arm: VariantChoice['arm']) {
  const parts: string[] = []
  if (shown && choice.variant.misconceptionId === shown) parts.push('it targets the exact mistake you made')
  else parts.push('it revises the same concept')
  const style = { roast: 'a roast-style comedy reel', pov: 'a point-of-view story reel', clean: 'a calm, clean reel' }[choice.variant.format]
  parts.push(prefs.preferredFormat === choice.variant.format ? `${style}, the style you chose` : style)
  if (choice.variant.trials >= 1) parts.push(`${choice.variant.successes} of ${choice.variant.trials} learners solved a fresh problem after it`)
  if (arm === 'explore') parts.push('picked from the top reels at random to compare styles (you agreed to this)')
  return capitalise(parts.join('; ')) + '.'
}

// ---------------------------------------------------------------- session builder
export interface SessionItem { ranked: RankedConcept; extra: boolean }

/**
 * Due and recently-missed concepts first, capped by the learner's remaining daily limit, interleaved so no more than
 * `maxSameModuleRun` consecutive items share a module. Non-due extras only when the learner asked for them.
 */
export function buildSession(candidates: ConceptCandidate[], options: { remaining: number; includeExtras: boolean }, policy: RecommenderPolicy): SessionItem[] {
  const ranked = candidates.filter((candidate) => candidate.studied).map((candidate) => scoreConcept(candidate, policy))
    .sort((a, b) => b.breakdown.priority - a.breakdown.priority || a.candidate.conceptId.localeCompare(b.candidate.conceptId))
  const urgent = ranked.filter((item) => item.candidate.due || item.candidate.misconception)
  const extras = options.includeExtras ? ranked.filter((item) => !item.candidate.due && !item.candidate.misconception) : []
  const pool = [...urgent.map((ranked) => ({ ranked, extra: false })), ...extras.map((ranked) => ({ ranked, extra: true }))]
  const session: SessionItem[] = []
  const limit = Math.max(0, options.remaining)
  while (pool.length && session.length < limit) {
    const run = session.slice(-policy.session.maxSameModuleRun).map((item) => item.ranked.candidate.module)
    const blocked = run.length === policy.session.maxSameModuleRun && run.every((module) => module === run[0]) ? run[0] : null
    const index = Math.max(0, pool.findIndex((item) => item.ranked.candidate.module !== blocked))
    session.push(pool.splice(index, 1)[0])
  }
  return session
}
