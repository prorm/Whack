// Synthetic fixture outputs for the reel stages. HAND-AUTHORED or derived deterministically from the input; never model
// output. The client records them as mode "fixture", model "fixture:synthetic", zero cost. Used for tests and rehearsal.
const json = (value) => JSON.stringify(value)
const cap = (fromSeconds, toSeconds, text) => ({ fromSeconds, toSeconds, text })
const scene = (id, component, durationSeconds, description, props, captions = [], cameraMove = 'none', cameraStrength = 0) =>
  ({ id, component, durationSeconds, description, propsJson: json(props), cameraMove, cameraStrength, captions })

const PROOF = {
  refund: (a) => scene('balance', 'number-line', 7, 'Number line of the capture, the first refund and what is left.', { title: 'What is left to refund', source: a },
    [cap(0.3, 3.2, 'Captured {{refund.capture}}.'), cap(3.4, 6.8, 'Left after one refund: {{refund.remainingAfterFirst}}.')], 'push-in', 1),
  pay: (a) => scene('deliveries', 'packet-flow', 7, 'The same event delivered again and again to a handler with no memory.', { title: 'Same event, three deliveries', trace: `${a}.naive`, route: 'payment' },
    [cap(0.3, 3.2, '{{pay.amount}}, delivered {{pay.deliveries}} times.'), cap(3.4, 6.8, 'Each retry carries evt_1.')], 'push-in', 1),
  wait: (a) => scene('schedule', 'backoff-timeline', 7, 'Retry delays doubling from the base delay until they reach the cap.', { title: 'Double, then cap', source: a },
    [cap(0.3, 3.2, 'Start at {{wait.base}}, then double.'), cap(3.4, 6.8, 'Stop growing at {{wait.cap}}.')], 'push-in', 1),
}
const COUNTER = {
  refund: (cast) => scene('what-if', 'counterfactual', 7, 'Replay with the capture-only guard (over-refund), then with the balance guard (rejected).',
    { title: 'If the guard checks the capture only', wrong: 'refund.suggested', right: 'refund.fixed', metric: 'refunded', wrongVerdict: 'Refunded {{refund.suggestedRefunded}}',
      rightVerdict: 'Stops at {{refund.fixedRefunded}}', cast, intensity: 1 }, [cap(0.3, 3.2, 'Capture-only: {{refund.suggestedRefunded}} out.'), cap(3.4, 6.8, 'Balance guard: rejected.')]),
  pay: (cast) => scene('what-if', 'counterfactual', 7, 'Replay without deduplication (credited every delivery), then deduplicated by event ID (credited once).',
    { title: 'If every delivery counts', wrong: 'pay.naive', right: 'pay.idempotent', metric: 'credited', wrongVerdict: 'Credited {{pay.naiveTotal}}',
      rightVerdict: 'Credited {{pay.idempotentTotal}}', cast, intensity: 1 }, [cap(0.3, 3.2, 'Every delivery: {{pay.naiveTotal}}.'), cap(3.4, 6.8, 'Once per event ID: {{pay.idempotentTotal}}.')]),
  wait: (cast) => scene('what-if', 'counterfactual', 7, 'Replay with delays that keep doubling, then with the cap from the simulator.',
    { title: 'If the delay never stops doubling', backoff: 'wait', wrongVerdict: 'Waits keep doubling', rightVerdict: 'Capped at {{wait.cap}}', cast, intensity: 1 },
    [cap(0.3, 3.2, 'No cap: the waits explode.'), cap(3.4, 6.8, 'Capped: every wait stops at {{wait.cap}}.')]),
}
const TAKEAWAY = {
  refund: 'Compare with capture minus every refund.', pay: 'Credit each event ID once.', wait: 'Double the delay, then hold at the cap.',
}

export const REEL_SYNTHETIC = {
  RW1: writer, RW2: writer,
  RC1: critic, RC2: critic,
  RH(payload) {
    return { hooks: [
      { text: 'This guard passed every test. Then the ledger spoke.', component: 'kinetic-caption', angle: 'confident claim' },
      { text: 'Pager at 2 a.m.: refunds exceed capture.', component: 'chat-thread', angle: 'pager alert' },
      { text: 'Bob: "It checks the capture. Ship it."', component: 'character-stage', angle: 'character' },
      { text: 'One order. Two refunds. One bug.', component: 'kinetic-caption', angle: 'tiny story' },
      { text: `What does ${payload.script.title} cost you?`.slice(0, 80), component: 'kinetic-caption', angle: 'question' },
    ] }
  },
}

function writer(payload) {
  const alias = payload.simulatorAlias
  const format = payload.format
  const scenes = []
  if (format === 'roast') scenes.push(scene('hook', 'character-stage', 3, 'Bob announces a confident fix; Alice looks up.',
    { cast: 'bob-alice', lines: [{ speaker: 'bob', text: 'Fixed it in four minutes. Ship it.', expression: 'smug' }], reaction: 'none', intensity: 1, entrance: 'pop' },
    [cap(0.2, 2.8, 'Bob is very sure.')], 'punch', 1))
  else if (format === 'pov') scenes.push(scene('hook', 'kinetic-caption', 2.5, 'Kinetic hook: an on-call page about this bug.', { text: 'POV: the pager says the ledger is wrong.', emphasis: ['wrong'], style: 'punch' }))
  else scenes.push(scene('hook', 'kinetic-caption', 2.5, 'Kinetic title for the concept.', { text: `${payload.concept.title}: one rule.`, emphasis: [], style: 'calm' }))
  if (format !== 'clean') scenes.push(scene('chat', 'chat-thread', 5, 'Team chat about the symptom.', { channel: '#oncall', messages: [
    { speaker: 'ci-bot', text: 'Visible tests passed.', tone: 'ok' }, { speaker: 'ops', text: 'Ledger alert on order 9.', tone: 'bad' },
    { speaker: 'alice', text: 'Let us check the numbers.', tone: 'info' }] }, [cap(0.3, 4.8, 'Green tests, red ledger.')]))
  scenes.push(PROOF[alias](alias))
  scenes.push(scene('predict', 'prediction', 7, 'Prediction pause.', { explanation: payload.concept.misconception.correction, thinkFrames: 120 },
    [cap(0.2, 3.8, 'Pause. Pick an answer.'), cap(4.1, 6.8, 'Now watch both answers play out.')]))
  scenes.push(COUNTER[alias](format === 'roast' ? 'bob' : format === 'pov' ? 'alice' : 'none'))
  scenes.push(scene('fix', 'kinetic-caption', 3.5, 'Takeaway.', { text: TAKEAWAY[alias], emphasis: [], style: 'calm' }))
  if (format === 'clean') scenes.push(scene('recap', 'summary', 4, 'Rules to remember.', { title: 'Remember', points: [TAKEAWAY[alias], payload.concept.misconception.correction.slice(0, 90)] },
    [cap(0.3, 3.8, 'One rule to keep.')]))
  return { title: `Synthetic fixture: ${payload.concept.title} (${format})`, summary: `Synthetic fixture reel about ${payload.concept.title.toLowerCase()}.`, scenes }
}

function critic(payload) {
  const scenes = payload.script.scenes
  const has = (component) => scenes.some((item) => item.component === component)
  const scores = { hook: has('character-stage') ? 12 : 10, comedy: has('character-stage') ? 11 : has('chat-thread') ? 9 : 6, clarity: 20, visual: has('counterfactual') ? 12 : 8,
    prediction: 12, takeaway: has('summary') || has('kinetic-caption') ? 8 : 6, pacing: 4 }
  const total = Object.values(scores).reduce((n, value) => n + value, 0)
  return { scores, total, verdict: 'Synthetic fixture critique: deterministic heuristic, not a model judgement.',
    issues: [{ sceneId: scenes[0].sceneId, problem: 'Synthetic fixture note: the hook could name the stakes sooner.', fix: 'Lead with the consequence in the first two words.', severity: 'minor' }] }
}
