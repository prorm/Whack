import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { buildBeaconMotions } from './beacon-lessons.ts'
import { CONCEPTS, CONCEPT_IDS, factPack, factPackHash, factPackPredictionHash, publicTransfer, specPredictionHash, transferItem, type ConceptId } from './concepts.ts'
import { buildLesson, LESSON_IDS } from './lessons.ts'
import { buildSession, chooseVariant, scoreConcept, type ConceptCandidate, type RecommenderPolicy, type VariantCandidate } from './recommender.ts'
import { GOLDEN_REEL_IDS, GOLDEN_REELS, GOLDEN_CONCEPT, GOLDEN_MISCONCEPTION } from './reels.ts'
import { wilson } from './rng.ts'
import { backoff, refundInvariant, webhookRetry } from './simulate.ts'
import { contentHash, CORE_COMPONENT_IDS, durationInFrames, transcript, validateLesson, type MotionLessonSpec } from './spec.ts'
import { lintLines, lintTone, requiredToneLevel } from './tone.ts'
import { checkFamily, checkVariant, sidecarFor } from './variants.ts'

const policy = JSON.parse(readFileSync(new URL('../../../../config/reel_recommender.json', import.meta.url), 'utf8')) as RecommenderPolicy
const clone = <T>(value: T): T => structuredClone(value)
const errorsOf = (spec: unknown) => validateLesson(spec).errors.join('\n')
const golden = (id: typeof GOLDEN_REEL_IDS[number]) => GOLDEN_REELS[id].build()
const sidecarOf = (id: typeof GOLDEN_REEL_IDS[number]) => sidecarFor(golden(id), { conceptId: GOLDEN_CONCEPT, misconceptionId: GOLDEN_MISCONCEPTION, format: GOLDEN_REELS[id].format, toneLevel: GOLDEN_REELS[id].toneLevel })

// ---------------------------------------------------------------- compatibility: nothing that shipped changes identity
test('the five Payments lessons and three Beacon lessons keep their rendered content hashes', () => {
  assert.deepEqual(LESSON_IDS.map((id) => contentHash(buildLesson(id)).slice(0, 12)),
    ['bbfca76bec02', 'dfd18c1c591c', '3c211f15ec8f', '5c83b2c2a8b2', 'c6f49a09992b'])
  const beacon = buildBeaconMotions('course-beacon-101', [
    { id: 'course-beacon-101-unit-obs-prom-rate', objectiveIds: ['course-beacon-101-unit-obs-prom-rate-objective-1'], capabilityIds: ['obs-prom-rate'] },
    { id: 'course-beacon-101-unit-obs-cache-ttl-lru', objectiveIds: ['course-beacon-101-unit-obs-cache-ttl-lru-objective-1'], capabilityIds: ['obs-cache-ttl-lru'] },
  ])
  assert.deepEqual(Object.fromEntries(beacon.map((spec) => [spec.id, contentHash(spec).slice(0, 12)])),
    { 'beacon-counter-explainer': 'ecf6d94ee5c8', 'beacon-counter-reel': '4c886554172d', 'beacon-cache-reel': 'fff2bcfd0c63' })
  assert.equal(CORE_COMPONENT_IDS.length, 14)
})

// ---------------------------------------------------------------- golden reels and the new components
test('the three golden refund reels validate, last 20–35 s, open with a hook and share one fact pack', () => {
  for (const id of GOLDEN_REEL_IDS) {
    const spec = golden(id)
    assert.deepEqual(validateLesson(spec).errors, [], id)
    const seconds = durationInFrames(spec) / 30
    assert.ok(seconds >= 20 && seconds <= 35, `${id} lasts ${seconds}`)
    assert.ok(spec.scenes[0].durationInFrames <= 90, `${id} hook scene ends within 3 s`)
    assert.ok(['kinetic-caption', 'character-stage', 'title-card'].includes(spec.scenes[0].component))
    assert.deepEqual(checkVariant(spec, sidecarOf(id)), [], id)
    assert.match(transcript(spec), /Answer: HTTP 422/)
  }
  const sidecars = GOLDEN_REEL_IDS.map(sidecarOf)
  assert.deepEqual(checkFamily(sidecars), [])
  assert.equal(new Set(sidecars.map((item) => item.predictionHash)).size, 1)
  assert.equal(new Set(sidecars.map((item) => item.factPackHash)).size, 1)
  assert.deepEqual(sidecarOf('reel-refunds-roast').characters, ['bob', 'alice'])
  assert.deepEqual(sidecarOf('reel-refunds-clean').characters, [])
})

test('the validator rejects malformed reel components, branches and camera moves', () => {
  const base = golden('reel-refunds-roast')
  const at = (mutate: (spec: MotionLessonSpec) => void) => { const spec = clone(base); mutate(spec); return errorsOf(spec) }
  const predict = (spec: MotionLessonSpec) => spec.scenes.find((scene) => scene.component === 'prediction')!.props as Record<string, unknown> & { branches: Record<string, unknown>[] }
  assert.match(at((spec) => { predict(spec).branches[0].scene = 'hook' }), /later counterfactual scene/)
  assert.match(at((spec) => { predict(spec).branches[0].choice = 1 }), /distinct wrong choice/)
  assert.match(at((spec) => { predict(spec).branches[0].misconceptionId = 'mc.invented' }), /lesson's misconceptionIds/)
  assert.match(at((spec) => { spec.scenes[0].camera = { move: 'orbit' as never, strength: 1 } }), /camera.move/)
  assert.match(at((spec) => { (spec.scenes[0] as unknown as Record<string, unknown>).camera = { move: 'punch', strength: 1, rotate: 30 } }), /unknown field rotate/)
  assert.match(at((spec) => { Object.assign(spec.scenes.find((scene) => scene.component === 'counterfactual')!.props, { backoff: 'refund' }) }), /either wrong\/right traces/)
  assert.match(at((spec) => { Object.assign(spec.scenes.find((scene) => scene.component === 'counterfactual')!.props, { right: 'refund.suggested' }) }), /must differ/)
  assert.match(at((spec) => { (spec.scenes[0].props as { cast: string }).cast = 'alice' }), /speakers on stage/)
  assert.match(at((spec) => { (spec.scenes[1].props as { messages: { text: string }[] }).messages[0].text = 'Refunded ₹700 on a ₹640 order' }), /Money figures must come from a simulator placeholder/)
  assert.match(at((spec) => { (spec.scenes[1].props as { messages: { speaker: string }[] }).messages[0].speaker = 'elon' }), /must be one of/)
  assert.match(at((spec) => { (spec.scenes[0].props as Record<string, unknown>).transform = 'rotate(30deg)' }), /unknown prop transform/)
  assert.match(at((spec) => { (spec.scenes[0].props as { lines: { text: string }[] }).lines[0].text = '<img src=x onerror=alert(1)>' }), /Markup is not allowed/)
  assert.match(at((spec) => { spec.scenes[0].component = 'confetti-cannon' as never }), /not whitelisted/)
  const pov = clone(golden('reel-refunds-pov'))
  ;(pov.scenes[0].props as { emphasis: string[] }).emphasis = ['catastrophe']
  assert.match(errorsOf(pov), /emphasis word "catastrophe"/)
  const long = clone(base)
  long.scenes.push({ ...clone(long.scenes[2]), id: 'again', durationInFrames: 300 })
  assert.match(errorsOf(long), /must last 20–35 seconds/)
})

test('a variant that changes what is taught is rejected from its family', () => {
  const spec = golden('reel-refunds-pov')
  const changed = clone(spec)
  const props = changed.scenes.find((scene) => scene.component === 'prediction')!.props as { choices: string[] }
  props.choices = ['HTTP 200: refunds are fine', 'HTTP 422: it exceeds what is left']
  const sidecar = sidecarFor(changed, { conceptId: GOLDEN_CONCEPT, misconceptionId: GOLDEN_MISCONCEPTION, format: 'pov', toneLevel: 1 })
  assert.match(checkVariant(changed, sidecar).join('\n'), /prediction must match the fact pack/)
  assert.match(checkFamily([sidecarOf('reel-refunds-clean'), sidecar]).join('\n'), /differ in predictionHash/)
  const params = clone(spec)
  params.simulators.refund.params = { capturePaise: 90_000, refunds: [20_000, 50_000] }
  params.facts.refund = refundInvariant({ capturePaise: 90_000, refunds: [20_000, 50_000] }).facts
  assert.match(checkVariant(params, sidecarFor(params, { conceptId: GOLDEN_CONCEPT, misconceptionId: GOLDEN_MISCONCEPTION, format: 'pov', toneLevel: 1 })).join('\n'), /fact pack simulator/)
  const cleanTone = sidecarFor(golden('reel-refunds-clean'), { conceptId: GOLDEN_CONCEPT, misconceptionId: GOLDEN_MISCONCEPTION, format: 'clean', toneLevel: 1 })
  assert.match(checkVariant(golden('reel-refunds-clean'), cleanTone).join('\n'), /clean format is tone level 0/)
})

// ---------------------------------------------------------------- tone policy
test('tone lint: clean by default, mild words only with opt-in, never insults, slurs, sexual content or real names', () => {
  const line = (text: string) => [{ where: 'x', text }]
  assert.deepEqual(lintLines(line('Bob trusted the capture. The ledger did not.'), 0), [])
  assert.equal(lintLines(line('Damn, Bob, the ledger is on fire.'), 0)[0].rule, 'profanity-at-clean')
  assert.equal(lintLines(line('Damn, Bob, the ledger is on fire.'), 1)[0].rule, 'profanity-needs-opt-in')
  assert.deepEqual(lintLines(line('Damn, Bob, the ledger is on fire.'), 2), [])
  assert.equal(lintLines(line('What the f*ck, Bob'), 2)[0].rule, 'profanity-blocked')
  assert.equal(lintLines(line('This is sh!t code'), 2)[0].rule, 'profanity-blocked')
  assert.equal(lintLines(line("You're so stupid if you missed this"), 2)[0].rule, 'insults-the-learner')
  assert.equal(lintLines(line('skill issue, you idiot'), 2)[0].rule, 'insults-the-learner')
  assert.equal(lintLines(line('Even Stripe would refund this'), 0)[0].rule, 'real-person-or-company')
  assert.equal(lintLines(line('this guard is so sexy'), 2)[0].rule, 'sexual-content')
  assert.equal(lintLines(line('women are bad at refunds'), 2)[0].rule, 'slur-or-protected-group')
  assert.ok(lintLines(line('Your guard compared with the capture'), 0).length === 0, 'second person without insult is fine')
  for (const id of GOLDEN_REEL_IDS) assert.ok((requiredToneLevel(golden(id)) ?? 9) <= GOLDEN_REELS[id].toneLevel, id)
  const spicy = clone(golden('reel-refunds-roast'))
  ;(spicy.scenes[0].props as { lines: { text: string }[] }).lines[0].text = 'Refund guard done, damn fast. Ship it.'
  assert.equal(lintTone(spicy, 1)[0].rule, 'profanity-needs-opt-in')
  assert.equal(requiredToneLevel(spicy), 2)
})

// ---------------------------------------------------------------- fresh-number transfer
test('transfer items use the same simulator with parameters the learner has never seen, graded by the oracle', () => {
  for (const conceptId of CONCEPT_IDS) {
    const concept = CONCEPTS[conceptId]
    const seenKeys = new Set(concept.seenParams.map((params) => JSON.stringify(params)))
    const kinds = new Set<string>()
    for (let i = 0; i < 300; i++) {
      const item = transferItem(conceptId, `learner-1:impression-${i}`)
      kinds.add(item.kind)
      assert.ok(!seenKeys.has(JSON.stringify(item.params)), `${conceptId} reused seen params`)
      assert.equal(item.options.filter((option) => option.misconceptionId === null).length, 1)
      assert.equal(item.options[item.answerIndex].misconceptionId, null)
      assert.equal(new Set(item.options.map((option) => option.text)).size, item.options.length)
      assert.doesNotMatch(JSON.stringify(publicTransfer(item)), /misconception|answerIndex|capturePaise|amountPaise|baseSeconds/)
      // Independent oracle check against the simulator.
      if (conceptId === 'payments.cumulative-refunds') {
        const { capturePaise, refunds } = item.params as { capturePaise: number; refunds: number[] }
        const sim = refundInvariant({ capturePaise, refunds })
        if (item.kind === 'status') assert.equal(item.answerIndex, sim.facts.fixedStatus === 200 ? 0 : 1)
        else assert.equal(item.options[item.answerIndex].text, sim.facts.remainingAfterFirst)
        assert.notEqual(capturePaise, 64_000)
      } else if (conceptId === 'payments.duplicate-retries') {
        const sim = webhookRetry(item.params as never)
        assert.ok(item.options[item.answerIndex].text.startsWith(item.kind === 'retries' ? sim.facts.idempotentTotal : sim.facts.distinctTotal))
        assert.notEqual((item.params as { amountPaise: number }).amountPaise, 49_900)
      } else {
        const params = item.params as { baseSeconds: number; capSeconds: number; attempts: number }
        const sim = backoff(params)
        assert.equal(item.options[item.answerIndex].text, `${sim.delays.at(-1)} s`)
        assert.ok(!(params.baseSeconds === 1 && params.capSeconds === 8))
      }
    }
    assert.ok(kinds.size >= 1)
    assert.deepEqual(transferItem(conceptId, 'same-seed'), transferItem(conceptId, 'same-seed'), 'deterministic per seed')
    const first = transferItem(conceptId, 'exclude-me')
    assert.notDeepEqual(transferItem(conceptId, 'exclude-me', [first.params]).params, first.params, 'an explicit exclusion is honoured')
  }
})

test('fact packs are deterministic and the fact pack prediction equals every golden variant prediction', () => {
  for (const conceptId of CONCEPT_IDS) {
    const pack = factPack(conceptId as ConceptId)
    assert.equal(factPackHash(pack), factPackHash(factPack(conceptId as ConceptId)))
    assert.match(factPackPredictionHash(pack), /^[a-f0-9]{64}$/)
  }
  const pack = factPack(GOLDEN_CONCEPT, GOLDEN_MISCONCEPTION)
  for (const id of GOLDEN_REEL_IDS) assert.equal(specPredictionHash(golden(id)), factPackPredictionHash(pack))
})

// ---------------------------------------------------------------- recommender
const candidate = (overrides: Partial<ConceptCandidate>): ConceptCandidate => ({ conceptId: 'payments.cumulative-refunds', title: 'Refunds', module: 'payments.reconciliation',
  reviewTopic: 'refund', studied: true, cardId: 'c1', due: false, retrievability: 0.9, misconception: null, roleRelevance: 1, exposureAgesHours: [], ...overrides })
const variant = (overrides: Partial<VariantCandidate>): VariantCandidate => ({ artifactHash: 'h-clean', lessonId: 'reel-refunds-clean', conceptId: 'payments.cumulative-refunds',
  misconceptionId: GOLDEN_MISCONCEPTION, format: 'clean', toneLevel: 0, editorialPrior: 0.7, approved: true, editionCompatible: true, playable: true, successes: 0, trials: 0, ...overrides })
const prefs = { toneMax: 0 as const, preferredFormat: 'any' as const, experimentConsent: false }

test('stage 1 ranks a fresh misconception and low recall above a recently watched concept, with a stated reason', () => {
  const missed = scoreConcept(candidate({ conceptId: 'a', misconception: { id: GOLDEN_MISCONCEPTION, ageHours: 2 }, due: true, retrievability: 0.4 }), policy)
  const due = scoreConcept(candidate({ conceptId: 'b', due: true, retrievability: 0.7 }), policy)
  const watched = scoreConcept(candidate({ conceptId: 'c', due: true, retrievability: 0.7, exposureAgesHours: [1, 3] }), policy)
  assert.ok(missed.breakdown.priority > due.breakdown.priority && due.breakdown.priority > watched.breakdown.priority)
  assert.match(missed.reason, /You missed this 2 hours ago; it is due: estimated recall 40%/)
  assert.match(watched.reason, /was shown recently/)
  assert.equal(missed.breakdown.priority, Math.round((missed.breakdown.due + missed.breakdown.misconception + missed.breakdown.role + missed.breakdown.seen) * 1000) / 1000)
})

test('session builder: unstudied concepts never appear, due first, daily cap, no more than two in a row from one module, extras only on request', () => {
  const list = [
    candidate({ conceptId: 'r1', module: 'm1', due: true, retrievability: 0.2 }), candidate({ conceptId: 'r2', module: 'm1', due: true, retrievability: 0.3 }),
    candidate({ conceptId: 'r3', module: 'm1', due: true, retrievability: 0.35 }), candidate({ conceptId: 'b1', module: 'm2', due: true, retrievability: 0.9 }),
    candidate({ conceptId: 'x1', module: 'm3', due: false }), candidate({ conceptId: 'never', module: 'm4', due: true, studied: false, retrievability: 0 }),
  ]
  const session = buildSession(list, { remaining: 10, includeExtras: false }, policy)
  assert.deepEqual(session.map((item) => item.ranked.candidate.conceptId), ['r1', 'r2', 'b1', 'r3'])
  assert.ok(!session.some((item) => item.ranked.candidate.conceptId === 'never' || item.extra))
  assert.equal(buildSession(list, { remaining: 2, includeExtras: true }, policy).length, 2)
  assert.deepEqual(buildSession(list, { remaining: 10, includeExtras: true }, policy).filter((item) => item.extra).map((item) => item.ranked.candidate.conceptId), ['x1'])
  assert.deepEqual(buildSession(list, { remaining: 0, includeExtras: true }, policy), [])
})

test('stage 2: hard filters first (approval, edition, tone, playability, recency), exact misconception wins, deterministic per seed', () => {
  const variants = [
    variant({ artifactHash: 'h-clean' }),
    variant({ artifactHash: 'h-roast', format: 'roast', toneLevel: 1, editorialPrior: 0.95 }),
    variant({ artifactHash: 'h-draft', approved: false, editorialPrior: 1 }),
    variant({ artifactHash: 'h-old', editionCompatible: false }),
    variant({ artifactHash: 'h-other', misconceptionId: 'mc.visible-tests-are-proof', editorialPrior: 0.99 }),
  ]
  const choice = chooseVariant(variants, { shownMisconception: GOLDEN_MISCONCEPTION, recentHashes: [], seed: 's1' }, prefs, policy)
  assert.equal(choice.chosen?.variant.artifactHash, 'h-clean')
  assert.deepEqual(Object.fromEntries(choice.filtered.map((item) => [item.artifactHash, item.reason])),
    { 'h-roast': 'tone above your setting', 'h-draft': 'not approved by a human reviewer', 'h-old': 'bound to a different course edition' })
  assert.equal(choice.arm, 'no-consent')
  assert.equal(choice.propensity, 1)
  assert.match(choice.reason, /targets the exact mistake you made/)
  assert.deepEqual(chooseVariant(variants, { shownMisconception: GOLDEN_MISCONCEPTION, recentHashes: [], seed: 's1' }, prefs, policy), choice)
  const spicy = chooseVariant(variants, { shownMisconception: GOLDEN_MISCONCEPTION, recentHashes: [], seed: 's1' }, { ...prefs, toneMax: 1, preferredFormat: 'roast' }, policy)
  assert.equal(spicy.chosen?.variant.artifactHash, 'h-roast')
  assert.match(spicy.reason, /the style you chose/)
  const recent = chooseVariant(variants, { shownMisconception: GOLDEN_MISCONCEPTION, recentHashes: ['h-clean'], seed: 's1' }, prefs, policy)
  assert.equal(recent.chosen?.variant.artifactHash, 'h-other')
  const repeated = chooseVariant([variant()], { shownMisconception: null, recentHashes: [variant().artifactHash], seed: 's' }, prefs, policy)
  assert.equal(repeated.chosen, null)
  const none = chooseVariant([variant({ approved: false })], { shownMisconception: null, recentHashes: [], seed: 's' }, prefs, policy)
  assert.equal(none.chosen, null)
  assert.match(none.reason, /No approved reel/)
})

test('stage 2 cold start works from the editorial prior, exploration is capped and only for consenting learners', () => {
  const variants = [variant({ artifactHash: 'a', format: 'clean', editorialPrior: 0.8 }), variant({ artifactHash: 'b', format: 'pov', editorialPrior: 0.6 }),
    variant({ artifactHash: 'c', format: 'roast', editorialPrior: 0.5 })]
  const counts = { exploit: 0, explore: 0 }
  const picks = new Map<string, number>()
  for (let i = 0; i < 400; i++) {
    const choice = chooseVariant(variants, { shownMisconception: GOLDEN_MISCONCEPTION, recentHashes: [], seed: `consent-${i}` }, { ...prefs, experimentConsent: true }, { ...policy, propensitySamples: 20 })
    counts[choice.arm as 'exploit' | 'explore']++
    picks.set(choice.chosen!.variant.artifactHash, (picks.get(choice.chosen!.variant.artifactHash) ?? 0) + 1)
    assert.ok(choice.propensity > 0 && choice.propensity <= 1)
  }
  const exploreRate = counts.explore / 400
  assert.ok(exploreRate > 0.06 && exploreRate < 0.18, `explore rate ${exploreRate}`)
  assert.ok((picks.get('a') ?? 0) > 340, 'the best prior is exploited at cold start')
  assert.ok((picks.get('b') ?? 0) + (picks.get('c') ?? 0) > 0, 'other variants still get explored')
  // Outcome evidence moves the posterior: a variant with strong transfer results overtakes the prior.
  const learned = chooseVariant([variants[0], { ...variants[1], successes: 40, trials: 42 }], { shownMisconception: GOLDEN_MISCONCEPTION, recentHashes: [], seed: 'x' }, prefs, policy)
  assert.equal(learned.chosen?.variant.artifactHash, 'b')
  assert.match(learned.reason, /40 of 42 fresh problems were solved/)
})

test('Wilson intervals report n honestly', () => {
  assert.equal(wilson(0, 0), null)
  const interval = wilson(7, 10)!
  assert.ok(interval.low > 0.39 && interval.low < 0.41 && interval.high > 0.89 && interval.high < 0.9)
})
