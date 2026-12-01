// Golden reels: three hand-authored presentations of one fact pack (cumulative refunds, capture-only misconception).
// Clean, roast and POV share the same simulator, prediction, answer and counterfactual branch. They set the quality bar
// for the generation factory and serve as its few-shot exemplars. Origin is "authored"; a human reviewer still approves
// each exact artifact before any learner sees it in the recommended feed.
import { CONCEPTS, factPack } from './concepts.ts'
import { computeFacts, FPS, MOTION_SCHEMA, type MotionLessonSpec, type SceneSpec } from './spec.ts'
import type { ToneLevel } from './tone.ts'
import type { ReelFormat } from './variants.ts'

const s = (seconds: number) => Math.round(seconds * FPS)
const cap = (from: number, to: number, text: string) => ({ from: s(from), to: s(to), text })
const concept = CONCEPTS['payments.cumulative-refunds']
const MISCONCEPTION = 'mc.refund-vs-capture-only'

function reel(id: string, title: string, summary: string, scenes: SceneSpec[], format: ReelFormat): MotionLessonSpec {
  const simulators = { [concept.simulator.alias]: { id: concept.simulator.id, params: { ...concept.simulator.params } } }
  return {
    schema: MOTION_SCHEMA, id, version: 1, kind: 'revision-reel', title, summary, binding: { ...concept.binding, capabilityIds: [...concept.binding.capabilityIds] },
    misconceptionIds: [MISCONCEPTION], reviewTopic: concept.reviewTopic, audience: { level: 'working', prerequisites: [] }, locale: 'en-IN', aspect: '9:16', fps: FPS,
    simulators, facts: computeFacts(simulators), scenes,
    provenance: { origin: 'authored', model: null, promptVersion: null, sources: ['CAPABLE payments simulator', `Reel engine golden exemplar (${format}, authored)`], reviewer: null, reviewStatus: 'draft' },
    narration: { mode: 'silent-captions', voice: null },
  }
}

/** The shared prediction: identical in every variant (the fact pack's question, choices, answer and branch). */
function prediction(branchScene: string, explanation = concept.prediction.explanation): SceneSpec {
  const p = factPack('payments.cumulative-refunds', MISCONCEPTION).prediction
  return { id: 'predict', component: 'prediction', durationInFrames: s(7), description: 'Prediction pause: the learner chooses how the refund API should answer the second request.',
    props: { question: p.question, choices: [...p.choices], answerIndex: p.answerIndex, explanation, thinkFrames: 120,
      branches: p.branches.map((branch) => ({ choice: branch.choice, scene: branchScene, misconceptionId: branch.misconceptionId })) },
    captions: [cap(0.2, 3.8, 'Pause. Pick an answer.'), cap(4.1, 6.8, 'Only {{refund.remainingAfterFirst}} was left.')] }
}

const numberLine = (title: string): SceneSpec => ({ id: 'balance', component: 'number-line', durationInFrames: s(7), camera: { move: 'push-in', strength: 1 },
  description: 'Number line: the capture, the first refund, the balance left, and a second request that overshoots it.',
  props: { title, source: 'refund' },
  captions: [cap(0.3, 2.3, 'Captured {{refund.capture}}.'), cap(2.4, 4.3, 'Refunded {{refund.firstRefund}}.'), cap(4.4, 6.8, 'Left: {{refund.remainingAfterFirst}}. Request: {{refund.secondRefund}}.')] })

// ---------------------------------------------------------------- clean (tone 0, default)
export function refundCleanReel(): MotionLessonSpec {
  return reel('reel-refunds-clean', 'Refunds add up', 'Two partial refunds against one capture: compare each request with what is left, not with the capture.', [
    { id: 'hook', component: 'kinetic-caption', durationInFrames: s(2.5), description: 'Kinetic title: refunds add up, so the guard must too.',
      props: { text: 'Refunds add up. Does your guard?', emphasis: ['add up'], style: 'calm' }, captions: [] },
    numberLine('Capture minus every refund'),
    prediction('what-if'),
    { id: 'what-if', component: 'counterfactual', durationInFrames: s(7.5), camera: { move: 'none', strength: 0 },
      description: 'Counterfactual: the capture-only guard accepts the second refund and refunds more than was captured; replayed with the balance guard, the request is rejected.',
      props: { title: 'If the guard checks the capture only', wrong: 'refund.suggested', right: 'refund.fixed', metric: 'refunded',
        wrongVerdict: 'Refunded {{refund.suggestedRefunded}}', rightVerdict: 'Stops at {{refund.fixedRefunded}}', cast: 'none', intensity: 0 },
      captions: [cap(0.3, 3.4, 'Capture-only guard: {{refund.suggestedRefunded}} refunded.'), cap(3.5, 5.4, 'That is {{refund.overRefund}} over the capture.'),
        cap(5.5, 7.3, 'Balance guard: HTTP 422.')] },
    { id: 'recap', component: 'summary', durationInFrames: s(4.5), description: 'Two rules to remember.',
      props: { title: 'Remember', points: ['Remaining = capture − every refund.', 'Test two partial refunds, not one.'] },
      captions: [cap(0.3, 4.3, 'Check the balance, not the capture.')] },
  ], 'clean')
}

// ---------------------------------------------------------------- roast (tone 1: the joke is on fictional Bob's assumption)
export function refundRoastReel(): MotionLessonSpec {
  return reel('reel-refunds-roast', 'Bob ships a refund guard', 'Bob trusts a capture-only refund guard because the tests are green. Alice shows the ledger.', [
    { id: 'hook', component: 'character-stage', durationInFrames: s(3), camera: { move: 'punch', strength: 1 },
      description: 'Bob, an overconfident junior engineer, announces a refund guard he wrote in four minutes. Alice looks up from her desk.',
      props: { cast: 'bob-alice', lines: [{ speaker: 'bob', text: 'Refund guard done. It checks the capture. Ship it.', expression: 'smug' }],
        reaction: 'none', intensity: 1, entrance: 'pop' },
      captions: [cap(0.2, 2.8, 'Bob wrote a refund guard in four minutes.')] },
    { id: 'chat', component: 'chat-thread', durationInFrames: s(5), description: 'Team chat: CI reports green tests while operations reports a second refund on order 9.',
      props: { channel: '#payments-oncall', messages: [
        { speaker: 'ci-bot', text: 'All 2 visible tests passed.', tone: 'ok' },
        { speaker: 'bob', text: 'Green. I am basically a payments architect now.', tone: 'info' },
        { speaker: 'ops', text: 'Order 9 just got a second refund approved.', tone: 'retry' },
        { speaker: 'alice', text: 'Green tests. Interesting ledger.', tone: 'bad' }] },
      captions: [cap(0.2, 2.4, 'The tests are green.'), cap(2.5, 4.8, 'The ledger is about to disagree.')] },
    numberLine('What is actually left'),
    prediction('meltdown'),
    { id: 'meltdown', component: 'counterfactual', durationInFrames: s(6), camera: { move: 'none', strength: 0 },
      description: "Counterfactual: Bob's capture-only guard approves the request, the refunded total passes the capture and the ledger alarm fires; rewound with the balance guard, it stops.",
      props: { title: "Bob's guard, live in production", wrong: 'refund.suggested', right: 'refund.fixed', metric: 'refunded',
        wrongVerdict: 'Refunded {{refund.suggestedRefunded}}', rightVerdict: 'Stops at {{refund.fixedRefunded}}', cast: 'bob', intensity: 2 },
      captions: [cap(0.2, 3.0, '{{refund.suggestedRefunded}} refunded on a {{refund.capture}} order.'), cap(3.1, 5.8, 'The shop now pays people to shop.')] },
    { id: 'lesson', component: 'character-stage', durationInFrames: s(3.5), description: 'Alice points at the remaining balance. Bob facepalms.',
      props: { cast: 'bob-alice', lines: [{ speaker: 'alice', text: "Compare with what's left, not what was captured.", expression: 'pointing' },
        { speaker: 'bob', text: 'So the tests were... optimistic.', expression: 'facepalm' }], reaction: 'facepalm', intensity: 1, entrance: 'none' },
      captions: [cap(0.2, 3.3, 'Remaining = capture minus every refund.')] },
  ], 'roast')
}

// ---------------------------------------------------------------- POV (tone 1: on-call story, no insults)
export function refundPovReel(): MotionLessonSpec {
  return reel('reel-refunds-pov', 'POV: 2 a.m. refund page', 'An on-call page at 2 a.m.: a refund guard that only checks the capture has refunded more than the order was worth.', [
    { id: 'hook', component: 'kinetic-caption', durationInFrames: s(2.5), description: 'Kinetic hook: it is 2 a.m. and the ledger refunded more than it captured.',
      props: { text: 'POV: 2 a.m. The ledger refunded MORE than it captured.', emphasis: ['more'], style: 'punch' }, captions: [] },
    { id: 'page', component: 'chat-thread', durationInFrames: s(5), description: 'On-call channel: a pager alert, an operations note with the amounts, and the team asking how the guard was reviewed.',
      props: { channel: '#oncall', messages: [
        { speaker: 'pager', text: 'SEV-2: refunds exceed capture on order 9', tone: 'bad' },
        { speaker: 'ops', text: 'Customer got {{refund.suggestedRefunded}} back on a {{refund.capture}} order.', tone: 'bad' },
        { speaker: 'alice', text: 'Who reviewed the refund guard?', tone: 'info' },
        { speaker: 'bob', text: 'The tests did?', tone: 'retry' }] },
      captions: [cap(0.2, 2.4, 'Pager. Order 9.'), cap(2.5, 4.8, '{{refund.suggestedRefunded}} refunded on {{refund.capture}}.')] },
    numberLine('Rewind: what was left?'),
    prediction('replay'),
    { id: 'replay', component: 'counterfactual', durationInFrames: s(6.5), camera: { move: 'none', strength: 0 },
      description: 'Counterfactual: replay the night with the capture-only guard (over-refund) and then with the balance guard (rejected).',
      props: { title: 'Replay the night, two guards', wrong: 'refund.suggested', right: 'refund.fixed', metric: 'refunded',
        wrongVerdict: 'Refunded {{refund.suggestedRefunded}}', rightVerdict: 'Stops at {{refund.fixedRefunded}}', cast: 'alice', intensity: 1 },
      captions: [cap(0.2, 3.2, 'Capture-only: over by {{refund.overRefund}}.'), cap(3.3, 6.3, 'Balance guard: 422. Back to sleep.')] },
    { id: 'fix', component: 'kinetic-caption', durationInFrames: s(3), description: 'Kinetic takeaway: compare with the capture minus every refund.',
      props: { text: 'Fix: compare with capture minus every refund.', emphasis: ['minus every refund'], style: 'calm' }, captions: [] },
  ], 'pov')
}

export const GOLDEN_REELS = {
  'reel-refunds-clean': { build: refundCleanReel, format: 'clean' as ReelFormat, toneLevel: 0 as ToneLevel },
  'reel-refunds-roast': { build: refundRoastReel, format: 'roast' as ReelFormat, toneLevel: 1 as ToneLevel },
  'reel-refunds-pov': { build: refundPovReel, format: 'pov' as ReelFormat, toneLevel: 1 as ToneLevel },
} as const
export type GoldenReelId = keyof typeof GOLDEN_REELS
export const GOLDEN_REEL_IDS = Object.keys(GOLDEN_REELS) as GoldenReelId[]
export const GOLDEN_CONCEPT = 'payments.cumulative-refunds' as const
export const GOLDEN_MISCONCEPTION = MISCONCEPTION
