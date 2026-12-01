import { computeFacts, FPS, MOTION_SCHEMA, type MotionLessonSpec, type SceneSpec } from './spec.ts'

const frames = (seconds: number) => seconds * FPS
const caption = (seconds: number, text: string) => [{ from: 0, to: frames(seconds), text }]

const counter = { id: 'observability.sampled-counter/1', params: { samples: [
  { time: 0, total: 90 }, { time: 10, total: 110 }, { time: 20, total: 5 }, { time: 30, total: 25 },
] } }
const cache = { id: 'observability.cache-expiry/1', params: { writtenAt: 10, ttl: 30, now: 40 } }

const counterScene: SceneSpec = {
  id: 'counter-trace', component: 'incident-trace', durationInFrames: frames(12),
  description: 'Four counter samples and a restart marker appear in time order.',
  props: { title: 'Read the counter around the rollout', pin: 2, lines: [
    { time: '00s', text: 'First count: {{sample.first}}', tone: 'info' },
    { time: '10s', text: 'Before rollout: {{sample.second}}', tone: 'ok' },
    { time: '20s', text: 'New process started. Its counter restarted at zero.', tone: 'retry' },
    { time: '30s', text: 'Last count: {{sample.last}}', tone: 'ok' },
  ] },
  captions: caption(12, 'Counter readings from different process lifetimes need to be handled separately.'),
}

const counterPrediction: SceneSpec = {
  id: 'predict-reset', component: 'prediction', durationInFrames: frames(8), description: 'Predict which calculation counts requests.',
  props: { question: 'What is the reset-adjusted increase?', choices: ['{{sample.naive}} requests', '{{sample.increase}} requests'],
    answerIndex: 1, explanation: 'A negative subtraction compares unrelated counter lifetimes. Add the new count at the reset.',
    thinkFrames: frames(4) },
  captions: caption(8, 'What is the increase when you account for the new process?'),
}

const cacheScene: SceneSpec = {
  id: 'cache-trace', component: 'incident-trace', durationInFrames: frames(12), description: 'The cache read arrives at the expiry boundary.',
  props: { title: 'Follow a cache entry to its deadline', pin: 1, lines: [
    { time: 'Write', text: 'The entry is stored at {{sample.writtenAt}} s with a TTL of {{sample.ttl}} s.', tone: 'ok' },
    { time: 'Read', text: 'Read at {{sample.now}} s. Deadline: {{sample.expiresAt}} s.', tone: 'retry' },
    { time: 'Load', text: 'Fetch a fresh value from the source of record.', tone: 'info' },
  ] },
  captions: caption(12, 'A read at the expiry deadline must fetch a fresh value.'),
}

const summary = (id: string, seconds: number, title: string, points: string[]): SceneSpec => ({
  id, component: 'summary', durationInFrames: frames(seconds), description: title, props: { title, points },
  captions: caption(seconds, points[0]),
})

export function buildBeaconMotions(courseId: string, units: { id: string; objectiveIds: string[]; capabilityIds: string[] }[]) {
  function make(id: string, title: string, capability: string, simulator: typeof counter | typeof cache,
    scenes: SceneSpec[], topic: string | null): MotionLessonSpec[] {
    const unit = units.find(item => item.capabilityIds.includes(capability))
    if (!unit?.objectiveIds[0]) return []
    const simulators = { sample: simulator }
    return [{ id, title, summary: title, schema: MOTION_SCHEMA, version: 1, fps: FPS, locale: 'en-IN', reviewTopic: topic,
      kind: topic ? 'revision-reel' : 'explainer', aspect: topic ? '9:16' : '16:9',
      binding: { courseId, unitId: unit.id, objectiveId: unit.objectiveIds[0], capabilityIds: [capability] },
      misconceptionIds: [topic === 'obs.cache-expiry' ? 'mc.cache-ttl-renewed-on-read' : 'mc.counter-reset-negative-traffic'],
      audience: { level: 'working', prerequisites: [] }, simulators, facts: computeFacts(simulators), scenes,
      narration: { mode: 'silent-captions', voice: null },
      provenance: { origin: 'authored', model: null, promptVersion: null, sources: ['CAPABLE Beacon Cloud DEMO scenario'],
        reviewer: null, reviewStatus: 'draft' } }]
  }
  const counterSummary = summary('reset-result', 7, 'Add the increase across the reset', [
    'The corrected increase is {{sample.increase}} requests.',
    'Confirm the restart with the log for the same instance.',
  ])
  return [
    ...make('beacon-counter-explainer', 'What a counter reset does to a rate', 'obs-prom-rate', counter, [
      summary('setup', 12, 'The rollout changed the counter', ['A cumulative counter only increases until a reset.', 'Reconstruct the change from samples and logs.']),
      counterScene, counterPrediction, { ...counterSummary, durationInFrames: frames(12) },
      summary('rate', 16, 'Convert increase to requests per second',
        ['{{sample.increase}} requests over {{sample.elapsed}} seconds.', 'Estimated rate: {{sample.rate}} requests per second.', 'Use the observed span for this simplified estimate.']),
    ], null),
    ...make('beacon-counter-reel', 'Spot the counter reset', 'obs-prom-rate', counter, [counterScene, counterPrediction, counterSummary], 'obs.counter-reset'),
    ...make('beacon-cache-reel', 'Read at the expiry boundary', 'obs-cache-ttl-lru', cache, [cacheScene, {
      id: 'predict-expiry', component: 'prediction', durationInFrames: frames(8), description: 'Choose whether the cache can serve the value.',
      props: { question: 'Does a read at the deadline hit?', choices: ['Hit', 'Miss'], answerIndex: 1,
        explanation: 'The deadline is exclusive. At the deadline, reload from the source of record.', thinkFrames: frames(4) },
      captions: caption(8, 'Predict the outcome of a read at the deadline.'),
    }, summary('expiry-result', 7, 'Separate freshness and recency',
      ['At {{sample.expiresAt}} seconds the value is expired.', 'LRU chooses an eviction when the cache needs room.'])], 'obs.cache-expiry'),
  ]
}
