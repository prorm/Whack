// Authored explainers for every Paylane (Backend & Payments) module that had none. Same MotionLessonSpec contract,
// same trusted renderer and validator as lessons.ts: whitelisted scenes, typed props, every money figure from a
// simulator. Each caption is also the narration line; `timing` (seconds per spoken line, measured from the recorded
// voice) sets caption and scene lengths so voice and captions stay in step. Without timing, lengths are estimated.
import { computeFacts, FPS, MOTION_SCHEMA, resolveText, type ComponentId, type MotionLessonSpec, type SceneSpec } from './spec.ts'

const s = (seconds: number) => Math.round(seconds * FPS)
type Line = string | { text: string; reveal: true }
interface SceneDef { id: string; component: ComponentId; description: string; props: Record<string, unknown>; lines: Line[]; min: number; think?: number }
interface ExplainerDef {
  module: string; title: string; summary: string; capabilityIds: string[]; misconceptionIds: string[]; prerequisites: string[]
  level: 'foundation' | 'working' | 'applied'; simulators: MotionLessonSpec['simulators']; scenes: SceneDef[]
}

/** The text the narrator says for a caption: facts filled in, unit shorthand spelled out. */
export const spokenLine = (text: string) => text.replace(/\b1 s\b/g, '1 second').replace(/(\d) s\b/g, '$1 seconds').replace(/\bms\b/g, 'milliseconds')
  .replace(/\bPaylane\b/g, 'Pay lane')
const estimate = (spoken: string) => spoken.length / 14 + 0.3

const predict = (question: string, choices: string[], answerIndex: number, explanation: string, reveal: string): SceneDef => ({
  id: 'predict', component: 'prediction', min: 10, think: 5,
  description: 'Prediction pause: the learner chooses an answer before it is revealed.',
  props: { question, choices, answerIndex, explanation, thinkFrames: s(5) },
  lines: ['Pause and predict.', { text: reveal, reveal: true }],
})

const DEFS: Record<string, ExplainerDef> = {
  intro: {
    module: 'intro', title: 'Build a payment backend that never loses or doubles money', level: 'foundation', prerequisites: [],
    capabilityIds: ['programming', 'http-apis', 'payments-idempotency'],
    summary: 'How one employer\'s job post became this course, what you will build across twelve modules, and why only unseen graded work counts as proof.',
    misconceptionIds: ['mc.watching-is-proof'], simulators: { pay: { id: 'payments.webhook-retry/1', params: {} } },
    scenes: [
      { id: 'hook', component: 'title-card', min: 6, description: 'Title card: a course compiled from one employer\'s own words.',
        props: { kicker: 'Paylane (DEMO) · Backend Engineer', title: 'A payment backend that never loses or doubles money', subtitle: 'A course compiled from one employer\'s own words.' },
        lines: ['Paylane described the work it needs, in its own words.', 'CAPABLE turned that job post into this course.'] },
      { id: 'compile', component: 'dag', min: 13, description: 'From the job post to skills, twelve modules, labs, an unseen test and signed proof.',
        props: { title: 'From job post to proof', nodes: [
          { id: 'post', label: 'Job post' }, { id: 'skills', label: 'Eight skills' }, { id: 'course', label: 'Twelve modules' },
          { id: 'labs', label: 'Labs and AI pair' }, { id: 'test', label: 'Unseen test' }, { id: 'proof', label: 'Signed proof' },
        ], edges: [['post', 'skills'], ['skills', 'course'], ['course', 'labs'], ['labs', 'test'], ['test', 'proof']] },
        lines: ['The job post became eight skills.', 'Twelve modules teach them, in the right order.', 'Labs let you practise on real incidents.'] },
      { id: 'bug', component: 'packet-flow', min: 12, description: 'The incident at the heart of the course: one payment event redelivered and credited every time.',
        props: { title: 'The bug you will learn to stop', trace: 'pay.naive', route: 'payment' },
        lines: ['Your first incident: one tap, charged {{pay.naiveTotal}}.', 'By module seven, you will know exactly how to stop it.'] },
      predict('What earns you a skill on your Proof Passport?', ['Passing an unseen task, graded by code', 'Watching every video', 'Finishing every reel'], 0,
        'Lessons and reels help you learn. Only unseen work, graded by code, is evidence.', 'Only unseen work, graded by code, counts as proof.'),
      { id: 'recap', component: 'summary', min: 9, description: 'What the course gives the learner.',
        props: { title: 'Your path', points: ['Twelve modules, from Node.js to safe AI use.', 'Revision reels bring back what you studied.', 'An unseen test proves it, graded by code.', 'Signed proof you own, and can revoke.'] },
        lines: ['Learn it, revise it, then prove it.', 'Let us start with module one.'] },
    ],
  },
  m01: {
    module: 'm01', title: 'One thread, many customers: backend and Node.js', level: 'foundation', prerequisites: [], capabilityIds: ['programming'],
    summary: 'What a backend does for a payment app, why one blocking loop stalls every request in Node.js, and why secrets live in the environment.',
    misconceptionIds: ['mc.blocking-event-loop', 'mc.secrets-in-code'], simulators: { pay: { id: 'payments.webhook-retry/1', params: {} } },
    scenes: [
      { id: 'hook', component: 'title-card', min: 5, description: 'Title card: one thread serves every customer.',
        props: { kicker: 'Backend · Node.js', title: 'One thread, many customers', subtitle: 'What a backend does, and why one blocking loop stalls every request.' },
        lines: ['Every tap in a payment app becomes a request to a backend.', 'Node.js answers all of them on one thread.'] },
      { id: 'tour', component: 'architecture', min: 12, description: 'A tour from the phone to the API, the database and the payment provider.',
        props: { title: 'One request, end to end', stops: [
          { label: 'Phone app', kind: 'client', detail: 'Sends POST /payments with a JSON body.' },
          { label: 'Express API', kind: 'service', detail: 'Validates the request and coordinates the work.' },
          { label: 'PostgreSQL', kind: 'database', detail: 'Stores the order and its status.' },
          { label: 'Payment provider', kind: 'gateway', detail: 'Charges {{pay.amount}} to the card.' },
        ] },
        lines: ['A request travels from the phone to our API.', 'The API talks to the database and the payment provider.', 'Then it answers the phone.'] },
      { id: 'block', component: 'code-diff', min: 13, description: 'Code diff: a busy-wait loop blocks the event loop; awaiting the provider call frees it.',
        props: { title: 'Block or await', file: 'payments.js',
          before: ["app.post('/payments', (req, res) => {", '  const end = Date.now() + 3000', '  while (Date.now() < end) {} // busy wait', '  res.json({ ok: true })', '})'],
          after: ["app.post('/payments', async (req, res) => {", '  const charge = await provider.charge(req.body)', '  res.json({ id: charge.id })', '})'],
          note: 'await frees the event loop while the provider works. A busy loop freezes it for everyone.' },
        lines: ['A three second loop holds the only thread.', 'Every other customer waits.', 'With await, Node serves others while the provider works.'] },
      predict('A handler runs a 3-second synchronous loop. What happens to the other requests?',
        ['They wait: the one thread is busy', 'Node starts a thread for each', 'Only the same route waits'], 0,
        'Node serves every request on one event-loop thread, so synchronous work blocks all of them.', 'They all wait. One busy loop blocks everyone.'),
      { id: 'secrets', component: 'code-diff', min: 11, description: 'Code diff: a hard-coded provider key moves to an environment variable that is checked at startup.',
        props: { title: 'Secrets live in the environment', file: 'config.js',
          before: ["const PROVIDER_KEY = 'sk_live_51H8...'"],
          after: ['const PROVIDER_KEY = process.env.PROVIDER_KEY', "if (!PROVIDER_KEY) throw new Error('PROVIDER_KEY is missing')"],
          note: 'Keys come from the environment or a secret store, never from source code or the app.' },
        lines: ['One more rule: never put a payment key in code.', 'Read it from the environment, and fail fast if it is missing.'] },
      { id: 'recap', component: 'summary', min: 8, description: 'Summary of the module.',
        props: { title: 'What to remember', points: ['A backend answers requests and owns the truth.', 'Never block the event loop. Await slow work.', 'Secrets come from the environment.', 'Next: the API that payments talk to.'] },
        lines: ['Await slow work, and keep secrets out of code.', 'Next, the API itself.'] },
    ],
  },
  m02: {
    module: 'm02', title: 'Say exactly what happened: HTTP and REST APIs', level: 'foundation', prerequisites: ['programming'], capabilityIds: ['http-apis'],
    summary: 'How a request flows through Express middleware, why validation runs at the edge, and which status code tells the truth.',
    misconceptionIds: ['mc.missing-is-success', 'mc.validate-late'], simulators: { pay: { id: 'payments.webhook-retry/1', params: {} } },
    scenes: [
      { id: 'hook', component: 'title-card', min: 5, description: 'Title card: a payments API must answer clearly.',
        props: { kicker: 'Backend · HTTP APIs', title: 'Say exactly what happened', subtitle: 'Methods, status codes and validation for a payments API.' },
        lines: ['A payments API must answer clearly.', 'The status code tells the client what happened.'] },
      { id: 'pipeline', component: 'dag', min: 12, description: 'A request flows through authentication, validation and the controller; errors go to one central handler.',
        props: { title: 'One request through Express', nodes: [
          { id: 'req', label: 'POST /refunds' }, { id: 'auth', label: 'Auth middleware' }, { id: 'validate', label: 'Validate body' },
          { id: 'controller', label: 'Refund controller' }, { id: 'errors', label: 'Error handler' }, { id: 'res', label: 'Response' },
        ], edges: [['req', 'auth'], ['auth', 'validate'], ['validate', 'controller'], ['controller', 'res'], ['validate', 'errors'], ['errors', 'res']] },
        lines: ['A request passes through middleware in order.', 'Validation runs before any business logic.', 'Errors go to one central handler.'] },
      { id: 'validate', component: 'code-diff', min: 12, description: 'Code diff: a validation middleware rejects a negative refund before the controller runs.',
        props: { title: 'Validate at the edge', file: 'refunds.js',
          before: ["router.post('/refunds', async (req, res) => {", '  const refund = await refunds.create(req.body)', '  res.json(refund)', '})'],
          after: ["router.post('/refunds', validate(refundSchema), async (req, res) => {", '  const refund = await refunds.create(req.body)', '  res.status(201).json(refund)', '})',
            '// refundSchema: amount is a positive whole number of paise'],
          note: 'Bad input gets 400 or 422 before it ever touches money.' },
        lines: ['A refund of minus five hundred must never reach the database.', 'Validation rejects it first, with a 422.'] },
      { id: 'codes', component: 'incident-trace', min: 11, description: 'An access log where each line shows a status code that matches what really happened.',
        props: { title: 'Status codes tell the story', pin: 2, lines: [
          { time: '10:02:01', text: 'GET /payments/pay_101  ->  200 OK', tone: 'ok' },
          { time: '10:02:04', text: 'POST /refunds amount=-500  ->  422 Unprocessable', tone: 'bad' },
          { time: '10:02:09', text: 'GET /payments/pay_999  ->  404 Not Found', tone: 'info' },
          { time: '10:02:12', text: 'POST /payments without a token  ->  401 Unauthorized', tone: 'bad' },
          { time: '10:02:15', text: 'Provider down  ->  503, retry later', tone: 'retry' },
        ] },
        lines: ['Two hundred means done. 422 means your input is wrong.', '404 means it does not exist. 503 means try again later.'] },
      predict('A client asks for /payments/pay_999 and it does not exist. Which status?', ['404 Not Found', '200 with an empty body', '500 Internal Server Error'], 0,
        'A missing resource is a 404: not a server error, and not a silent success.', '404. Missing is not success, and it is not a crash.'),
      { id: 'recap', component: 'summary', min: 8, description: 'Summary of the module.',
        props: { title: 'What to remember', points: ['Validate at the edge. Answer 400 or 422.', 'Use the status code that matches reality.', 'Handle errors in one place.', 'Next: store payments safely in PostgreSQL.'] },
        lines: ['Validate early, and answer honestly.', 'Next, the database.'] },
    ],
  },
  m03: {
    module: 'm03', title: 'Money is an integer: PostgreSQL for payments', level: 'foundation', prerequisites: ['http-apis'], capabilityIds: ['sql'],
    summary: 'Why money is stored as whole paise, how constraints make the database refuse bad or duplicate rows, and why queries are parameterized.',
    misconceptionIds: ['mc.float-money', 'mc.no-unique-event'], simulators: { pay: { id: 'payments.webhook-retry/1', params: {} } },
    scenes: [
      { id: 'hook', component: 'title-card', min: 5, description: 'Title card: money is an integer.',
        props: { kicker: 'Backend · PostgreSQL', title: 'Money is an integer', subtitle: 'Store paise, not floats, and let constraints refuse bad data.' },
        lines: ['Your database is the source of truth for money.', 'So store it exactly.'] },
      { id: 'schema', component: 'code-diff', min: 13, description: 'Schema diff: a float amount becomes a positive BIGINT of paise, and the provider event ID becomes unique.',
        props: { title: 'A payments table you can trust', file: 'schema.sql',
          before: ['CREATE TABLE payments (', '  id TEXT PRIMARY KEY,', '  amount FLOAT,', '  provider_event_id TEXT', ');'],
          after: ['CREATE TABLE payments (', '  id TEXT PRIMARY KEY,', '  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),', '  provider_event_id TEXT UNIQUE NOT NULL', ');'],
          note: 'Whole paise are exact. UNIQUE makes the database itself refuse a duplicate event.' },
        lines: ['Binary floats cannot store most decimal amounts exactly.', 'Store whole paise in a big integer instead.', 'A check constraint refuses zero or negative amounts.'] },
      { id: 'dupes', component: 'ledger', min: 10, description: 'A ledger without a unique key stores the same provider event once per delivery.',
        props: { title: 'Without a unique key', trace: 'pay.naive', highlight: 'duplicates' },
        lines: ['Without a unique key, one event can be stored again and again.', '{{pay.deliveries}} rows, {{pay.naiveTotal}}, for one {{pay.amount}} payment.'] },
      { id: 'params', component: 'code-diff', min: 10, description: 'Code diff: string-built SQL becomes a parameterized query.',
        props: { title: 'Never paste input into SQL', file: 'payments.js',
          before: ["db.query(`SELECT * FROM payments WHERE id = '${id}'`)"],
          after: ["db.query('SELECT * FROM payments WHERE id = $1', [id])"],
          note: 'Placeholders stop SQL injection: the driver sends data separately from the SQL.' },
        lines: ['Never paste user input into SQL.', 'Use placeholders, so data stays apart from code.'] },
      predict('Which constraint stops the same provider event being stored twice?', ['UNIQUE (provider_event_id)', 'NOT NULL (amount)', 'An index on created_at'], 0,
        'A unique constraint makes the database refuse the duplicate, even under concurrency.', 'Unique on the event ID. The database itself says no.'),
      { id: 'recap', component: 'summary', min: 8, description: 'Summary of the module.',
        props: { title: 'What to remember', points: ['Store money as whole paise in BIGINT.', 'Constraints are your last line of defence.', 'Always use parameterized queries.', 'Next: who may see a payment.'] },
        lines: ['Exact money, strict constraints, safe queries.', 'Next, security.'] },
    ],
  },
  m04: {
    module: 'm04', title: 'Logged in is not allowed: API security', level: 'working', prerequisites: ['http-apis'], capabilityIds: ['api-security'],
    summary: 'Authentication versus authorization, checking record ownership on every request, and keeping card data out of logs.',
    misconceptionIds: ['mc.authn-is-authz', 'mc.log-sensitive-data'], simulators: { pay: { id: 'payments.webhook-retry/1', params: {} } },
    scenes: [
      { id: 'hook', component: 'title-card', min: 5, description: 'Title card: logged in is not the same as allowed.',
        props: { kicker: 'Backend · Security', title: 'Logged in is not allowed', subtitle: 'Authentication, authorization, and keeping secrets out of logs.' },
        lines: ['Authentication asks: who are you?', 'Authorization asks: may you do this?'] },
      { id: 'log', component: 'incident-trace', min: 12, description: 'An access log where a logged-in user reads another user\'s payment and a card number is written to a log.',
        props: { title: 'An access log that should worry you', pin: 1, lines: [
          { time: '11:20:03', text: 'user_A  GET /payments/pay_A  ->  200', tone: 'ok' },
          { time: '11:20:07', text: 'user_A  GET /payments/pay_B  ->  200   (not theirs)', tone: 'bad' },
          { time: '11:20:09', text: 'full card number written to app.log', tone: 'bad' },
          { time: '11:20:15', text: '50 login attempts in 10 s from one address', tone: 'retry' },
        ] },
        lines: ['User A is logged in, and reads user B\'s payment.', 'That is a broken authorization check.', 'And a full card number just landed in a log.'] },
      { id: 'owner', component: 'code-diff', min: 12, description: 'Code diff: the handler loads the payment and refuses it unless it belongs to the caller.',
        props: { title: 'Check ownership, not just login', file: 'payments.js',
          before: ["router.get('/payments/:id', requireLogin, async (req, res) => {", '  res.json(await payments.find(req.params.id))', '})'],
          after: ["router.get('/payments/:id', requireLogin, async (req, res) => {", '  const p = await payments.find(req.params.id)',
            '  if (!p || p.userId !== req.user.id) return res.status(404).end()', '  res.json(p)', '})'],
          note: 'Answer 404 for someone else\'s record, so you do not even reveal that it exists.' },
        lines: ['Load the record, then check it belongs to the caller.', 'If not, answer as if it does not exist.'] },
      predict('User A is logged in and requests user B\'s payment. What must happen?', ['403 or 404: authorization fails', '200: A is logged in', '401: A must log in again'], 0,
        'Being logged in is not permission to read someone else\'s record.', 'Refuse it. Logged in is not the same as allowed.'),
      { id: 'redact', component: 'code-diff', min: 9, description: 'Code diff: card data is redacted before the request is logged.',
        props: { title: 'Redact before you log', file: 'logger.js',
          before: ['log.info({ body: req.body })'], after: ['log.info({ body: redact(req.body, ["card", "cvv", "phone"]) })'],
          note: 'Customer data must never reach a log in the first place.' },
        lines: ['Redact card and personal data before anything is logged.'] },
      { id: 'recap', component: 'summary', min: 8, description: 'Summary of the module.',
        props: { title: 'What to remember', points: ['Authenticate who. Authorize what.', 'Check ownership on every record.', 'Hash passwords and rate-limit logins.', 'Redact card data before logging.'] },
        lines: ['Check ownership every time, and redact before you log.', 'Next, how payments really move.'] },
    ],
  },
  m05: {
    module: 'm05', title: 'Authorized is not paid: how card payments move', level: 'working', prerequisites: ['http-apis'], capabilityIds: ['payments-idempotency'],
    summary: 'The parties in a card payment, authorization versus capture, the states a payment can be in, and why only the provider\'s event is the truth.',
    misconceptionIds: ['mc.authorization-is-payment', 'mc.trust-client-status'], simulators: { tvf: { id: 'payments.timeout-vs-failed/1', params: {} } },
    scenes: [
      { id: 'hook', component: 'title-card', min: 5, description: 'Title card: authorized is not paid.',
        props: { kicker: 'Payments · Fundamentals', title: 'Authorized is not paid', subtitle: 'Who moves the money, and which status you can trust.' },
        lines: ['Before you write payment code, know who moves the money.', 'And which message you can trust.'] },
      { id: 'parties', component: 'architecture', min: 13, description: 'A tour of the parties in one card payment: customer, gateway, acquirer, issuer and the merchant ledger.',
        props: { title: 'The parties in one card payment', stops: [
          { label: 'Customer', kind: 'client', detail: 'Taps Pay for {{tvf.amount}} in the app.' },
          { label: 'Gateway', kind: 'gateway', detail: 'Takes the card details for the merchant.' },
          { label: 'Acquirer', kind: 'service', detail: 'The merchant\'s bank.' },
          { label: 'Issuer', kind: 'service', detail: 'The customer\'s bank approves or declines.' },
          { label: 'Merchant ledger', kind: 'database', detail: 'Records only verified captures.' },
        ] },
        lines: ['The customer pays through a gateway.', 'The merchant\'s bank asks the customer\'s bank.', 'The issuer approves or declines.', 'Only a capture actually moves money.'] },
      { id: 'states', component: 'state-machine', min: 12, description: 'State diagram: a payment request can be captured, declined, or end in an unknown timeout state.',
        props: { title: 'Every payment has a state', source: 'tvf' },
        lines: ['A request can be captured, declined, or time out.', 'A timeout is unknown, not failed.', 'Retry with a new key, and one tap could cost {{tvf.newKeyTotal}}.'] },
      predict('A card was authorized but never captured. Did the merchant receive money?', ['No: the funds were only reserved', 'Yes: authorization is payment', 'Yes, after settlement'], 0,
        'Only a capture moves money. An uncaptured authorization eventually expires.', 'No. Authorization reserves the money. Capture moves it.'),
      { id: 'truth', component: 'code-diff', min: 11, description: 'Code diff: an order is marked paid only from a verified provider event, not from the app.',
        props: { title: 'Trust the provider, not the app', file: 'orders.js',
          before: ['// the app says the payment is done', "app.post('/orders/:id/paid', async (req, res) => {", '  await orders.markPaid(req.params.id)', '})'],
          after: ['// only a verified provider event marks an order paid', 'async function onCaptured(event) {', '  await orders.markPaid(event.orderId, event.id)', '}'],
          note: 'The app can be wrong or tampered with. The provider\'s signed event is the truth.' },
        lines: ['The app saying done is not proof.', 'Mark an order paid only from a verified provider event.'] },
      { id: 'recap', component: 'summary', min: 8, description: 'Summary of the module.',
        props: { title: 'What to remember', points: ['Customer, gateway, acquirer, issuer, merchant.', 'Authorization reserves. Capture moves money.', 'A timeout is unknown, never failed.', 'Next: receiving provider events safely.'] },
        lines: ['Capture moves money, and the provider holds the truth.', 'Next, webhooks.'] },
    ],
  },
  m06: {
    module: 'm06', title: 'Read the event before you credit: webhooks', level: 'working', prerequisites: ['payments-idempotency'], capabilityIds: ['payments-idempotency'],
    summary: 'Verifying a webhook, matching the exact event type, and expecting the same event to be delivered more than once.',
    misconceptionIds: ['mc.prefix-match-event-type', 'mc.retry-is-new-payment'], simulators: { pay: { id: 'payments.webhook-retry/1', params: {} } },
    scenes: [
      { id: 'hook', component: 'title-card', min: 5, description: 'Title card: read the event before you credit.',
        props: { kicker: 'Payments · Webhooks', title: 'Read the event before you credit', subtitle: 'Verify it, match the exact type, and expect duplicates.' },
        lines: ['A webhook is the provider calling you.', 'Treat every call as untrusted until you check it.'] },
      { id: 'flow', component: 'dag', min: 12, description: 'A safe webhook handler: verify the signature, check the exact type, check for a repeat, credit once, reply 200.',
        props: { title: 'A safe webhook handler', nodes: [
          { id: 'in', label: 'POST /webhook' }, { id: 'sig', label: 'Verify signature' }, { id: 'type', label: 'Exact type check' },
          { id: 'seen', label: 'Seen this event?' }, { id: 'credit', label: 'Credit ledger once' }, { id: 'ack', label: 'Reply 200' },
        ], edges: [['in', 'sig'], ['sig', 'type'], ['type', 'seen'], ['seen', 'credit'], ['credit', 'ack'], ['seen', 'ack']] },
        lines: ['First, verify the signature on the raw body.', 'Then match the exact event type.', 'Then check whether you have seen this event before.'] },
      { id: 'prefix', component: 'code-diff', min: 12, description: 'Code diff: a prefix match on the event type becomes an exact match on payment.captured.',
        props: { title: 'Prefix matching books failures as money', file: 'webhook.js',
          before: ["if (event.type.startsWith('payment.')) {", '  await ledger.credit(event.orderId, event.amount)', '}'],
          after: ["if (event.type !== 'payment.captured') return reply(200)", 'await ledger.creditOnce(event.id, event.orderId, event.amount)'],
          note: 'payment.failed also starts with payment. Only a capture moves money.' },
        lines: ['This handler credits anything that starts with payment.', 'So a declined card becomes income.', 'Match payment captured, exactly.'] },
      { id: 'retries', component: 'packet-flow', min: 12, description: 'Animated deliveries: the provider redelivers one event until it hears 200, and a handler with no memory credits each one.',
        props: { title: 'Providers deliver at least once', trace: 'pay.naive', route: 'payment' },
        lines: ['The provider retries until it hears OK.', 'That is {{pay.deliveries}} deliveries of one event.', 'Credit each one, and you book {{pay.naiveTotal}}.'] },
      predict('The same event ID arrives three times. How many ledger credits?', ['One', 'Three', 'Zero: drop every duplicate'], 0,
        'Store the event ID and apply it once, and still answer 200 to every repeat.', 'One credit, and a 200 reply to every repeat.'),
      { id: 'recap', component: 'summary', min: 8, description: 'Summary of the module.',
        props: { title: 'What to remember', points: ['Verify the signature on the raw body.', 'Match the exact event type.', 'Expect duplicates and out-of-order events.', 'Next: idempotency, in depth.'] },
        lines: ['Verify, match exactly, and credit once.', 'Next, idempotency in depth.'] },
    ],
  },
  m08: {
    module: 'm08', title: 'A timeout is not a failure: retries and backoff', level: 'working', prerequisites: ['payments-idempotency'], capabilityIds: ['retries'],
    summary: 'Why a timeout is an unknown outcome, how to retry safely with the same idempotency key, and how capped exponential backoff with jitter avoids a retry storm.',
    misconceptionIds: ['mc.timeout-is-failure', 'mc.retry-storm'],
    simulators: { tvf: { id: 'payments.timeout-vs-failed/1', params: {} }, wait: { id: 'payments.backoff/1', params: { baseSeconds: 1, capSeconds: 8, attempts: 6 } } },
    scenes: [
      { id: 'hook', component: 'title-card', min: 5, description: 'Title card: a timeout is not a failure.',
        props: { kicker: 'Reliability · Retries', title: 'A timeout is not a failure', subtitle: 'Ambiguous outcomes, safe retries, and backoff with a cap.' },
        lines: ['Your call to the provider timed out.', 'Did the payment happen? You do not know yet.'] },
      { id: 'states', component: 'state-machine', min: 12, description: 'State diagram: captured and declined are answers; a timeout is an unknown state.',
        props: { title: 'Three outcomes, one unknown', source: 'tvf' },
        lines: ['Captured and declined are answers.', 'A timeout is not an answer.', 'Retry with a new key, and {{tvf.amount}} can become {{tvf.newKeyTotal}}.'] },
      predict('The provider call timed out after 10 s. What do you know?', ['Nothing yet: reconcile first', 'The payment failed', 'The payment succeeded'], 0,
        'The provider may have processed it. Query it, or retry with the same key.', 'Nothing yet. Check, or retry with the same key.'),
      { id: 'backoff', component: 'backoff-timeline', min: 12, description: 'A timeline of retries whose delays double until they reach a cap, then stop.',
        props: { title: 'Back off, then stop', source: 'wait' },
        lines: ['Retrying every second turns an outage into a storm.', 'Double the wait each time, starting at {{wait.base}}.', 'Cap it at {{wait.cap}}, and stop after {{wait.attempts}} tries.'] },
      { id: 'code', component: 'code-diff', min: 12, description: 'Code diff: an endless fixed retry becomes a bounded retry with the same key, exponential backoff and jitter.',
        props: { title: 'Retry with the same key, and jitter', file: 'retry.js',
          before: ['for (;;) {', '  try { return await provider.charge(body) }', '  catch { await sleep(1000) }', '}'],
          after: ['for (let i = 0; i < 6; i++) {', '  try { return await provider.charge(body, { idempotencyKey: key }) }', '  catch (e) { if (!e.transient) throw e }',
            '  await sleep(Math.min(8000, 1000 * 2 ** i) * Math.random())', '}', "throw new Error('gave up: send to the dead-letter queue')"],
          note: 'Same key, growing waits with jitter, a cap, and a limit.' },
        lines: ['Use the same idempotency key on every retry.', 'Wait longer each time, with random jitter.', 'Then stop, and send it to a dead letter queue.'] },
      { id: 'recap', component: 'summary', min: 8, description: 'Summary of the module.',
        props: { title: 'What to remember', points: ['A timeout is unknown: reconcile first.', 'Retry only with the same idempotency key.', 'Back off with jitter and a cap.', 'Next: ledgers and refunds.'] },
        lines: ['Unknown first, same key, back off.', 'Next, ledgers and refunds.'] },
    ],
  },
  m10: {
    module: 'm10', title: 'Evidence before opinions: debugging an incident', level: 'applied', prerequisites: ['payments-idempotency'],
    capabilityIds: ['log-analysis', 'incident-response', 'incident-report'],
    summary: 'Following one correlation ID through the logs, separating a hypothesis from a verified finding, and writing the incident report.',
    misconceptionIds: ['mc.hypothesis-as-fact', 'mc.join-by-timestamp'], simulators: { pay: { id: 'payments.webhook-retry/1', params: {} } },
    scenes: [
      { id: 'hook', component: 'title-card', min: 5, description: 'Title card: evidence before opinions.',
        props: { kicker: 'Reliability · Incidents', title: 'Evidence before opinions', subtitle: 'Find the cause from the logs, then write it up.' },
        lines: ['Finance says some orders were credited twice.', 'Start from evidence, not guesses.'] },
      { id: 'trace', component: 'incident-trace', min: 13, description: 'Log lines for one order joined by correlation IDs: the reply is lost, the event is redelivered and credited again.',
        props: { title: 'Follow one correlation ID', pin: 4, lines: [
          { time: '09:14:02', text: 'req=7f3a  POST /webhook  evt_1 payment.captured', tone: 'info' },
          { time: '09:14:02', text: 'req=7f3a  ledger credit order 4411', tone: 'ok' },
          { time: '09:14:12', text: 'req=7f3a  provider timeout, no 200 sent', tone: 'lost' },
          { time: '09:14:15', text: 'req=9c1d  POST /webhook  evt_1 (redelivery)', tone: 'retry' },
          { time: '09:14:15', text: 'req=9c1d  ledger credit order 4411 AGAIN', tone: 'bad' },
        ] },
        lines: ['Filter the logs by one correlation ID.', 'The first delivery credited the order, but our reply was lost.', 'The redelivery credited it again.'] },
      { id: 'thread', component: 'chat-thread', min: 12, description: 'An incident channel where a guess is challenged, the duplicate is reproduced, and the fix is verified by a test.',
        props: { channel: '#incident-4411', messages: [
          { speaker: 'ops', text: 'The provider is flaky, right?', tone: 'info' },
          { speaker: 'alice', text: 'That is a hypothesis. The logs show our reply timed out.', tone: 'info' },
          { speaker: 'bob', text: 'A redelivery of evt_1 credited the order twice.', tone: 'bad' },
          { speaker: 'ci-bot', text: 'Repro test: duplicate evt_1 gives 2 credits', tone: 'bad' },
          { speaker: 'alice', text: 'Fix: deduplicate by event ID. The test now passes.', tone: 'ok' },
        ] },
        lines: ['The provider is flaky is a hypothesis, not a fact.', 'A reproduced duplicate is a finding.', 'A passing test proves the fix.'] },
      predict('What joins one customer\'s request across API, database and provider logs?', ['A correlation ID', 'The timestamp', 'The amount'], 0,
        'Timestamps and amounts collide. A correlation ID is unique to one request.', 'A correlation ID. Timestamps and amounts collide.'),
      { id: 'report', component: 'summary', min: 9, description: 'The four parts of an incident report.',
        props: { title: 'The incident report', points: ['Impact: who was affected, and how much.', 'Cause: the verified finding, with evidence.', 'Fix, and the test that proves it.', 'Next: tests that stop it coming back.'] },
        lines: ['Impact, cause, fix, and the proof.', 'Next, testing.'] },
    ],
  },
  m11: {
    module: 'm11', title: 'Write the test that fails first: testing and delivery', level: 'applied', prerequisites: ['payments-idempotency'], capabilityIds: ['regression-testing', 'git'],
    summary: 'Reproducing a bug as a failing regression test, why visible tests are not the whole behaviour, and how a change travels from branch to production.',
    misconceptionIds: ['mc.visible-tests-are-enough', 'mc.fix-without-test'], simulators: { refund: { id: 'payments.refund-invariant/1', params: {} } },
    scenes: [
      { id: 'hook', component: 'title-card', min: 5, description: 'Title card: write the test that fails first.',
        props: { kicker: 'Engineering · Testing', title: 'Write the test that fails first', subtitle: 'Regression tests, edge cases, and safe delivery.' },
        lines: ['A bug reached production. Before you fix it, catch it.', 'Write a test that fails.'] },
      { id: 'line', component: 'number-line', min: 12, description: 'A number line of a capture, a first refund, the remaining balance and a second request that overshoots it.',
        props: { title: 'The bug, as numbers', source: 'refund' },
        lines: ['Captured {{refund.capture}}. Refunded {{refund.firstRefund}}.', 'Only {{refund.remainingAfterFirst}} remains.', 'A {{refund.secondRefund}} request must be refused.'] },
      { id: 'tests', component: 'test-console', min: 13, description: 'A test console: the visible tests pass for a buggy patch; the two-refund regression test fails it and passes the fix.',
        props: { title: 'Visible tests are not the whole story', source: 'refund' },
        lines: ['The visible tests pass for the buggy patch.', 'The two refund regression test fails it.', 'And it passes the real fix.'] },
      predict('A bug let too large a refund through. What is the first test you write?', ['Reproduce it: expect 422', 'Check a small refund works', 'None: the fix is obvious'], 0,
        'A regression test fails before the fix and passes after it.', 'Reproduce the bug first, and expect a 422.'),
      { id: 'delivery', component: 'dag', min: 12, description: 'From a feature branch through a pull request, review and CI to a deploy that can be rolled back.',
        props: { title: 'From branch to production', nodes: [
          { id: 'branch', label: 'Feature branch' }, { id: 'test', label: 'Regression test' }, { id: 'pr', label: 'Pull request' },
          { id: 'review', label: 'Code review' }, { id: 'ci', label: 'CI runs every test' }, { id: 'deploy', label: 'Deploy, can roll back' },
        ], edges: [['branch', 'test'], ['test', 'pr'], ['pr', 'review'], ['review', 'ci'], ['ci', 'deploy']] },
        lines: ['Work on a branch, and open a pull request.', 'Review and CI run every test before it ships.', 'And you can always roll back.'] },
      { id: 'recap', component: 'summary', min: 8, description: 'Summary of the module.',
        props: { title: 'What to remember', points: ['Reproduce the bug as a failing test.', 'Test the edges: two refunds, duplicates, races.', 'Branch, review, CI, then deploy.', 'Next: using AI without trusting it blindly.'] },
        lines: ['Failing test first, then the fix.', 'Next, working with AI.'] },
    ],
  },
  m12: {
    module: 'm12', title: 'AI suggests, you verify: safe AI-assisted development', level: 'applied', prerequisites: ['regression-testing'],
    capabilityIds: ['ai-assisted-debugging', 'ai-data-hygiene'],
    summary: 'What context is safe to give a coding assistant, why its claims are hypotheses, and how a test exposes a patch that passed every visible check.',
    misconceptionIds: ['mc.trust-ai-claims', 'mc.share-secrets-with-ai'], simulators: { refund: { id: 'payments.refund-invariant/1', params: {} } },
    scenes: [
      { id: 'hook', component: 'title-card', min: 5, description: 'Title card: AI suggests, you verify.',
        props: { kicker: 'Engineering · AI pair', title: 'AI suggests. You verify.', subtitle: 'Give it the right context, and never take its word alone.' },
        lines: ['A coding assistant can find a bug fast.', 'It can also be confidently wrong.'] },
      { id: 'context', component: 'chat-thread', min: 12, description: 'A team thread: secrets and customer data are kept out, and the assistant\'s claim that tests pass is checked.',
        props: { channel: '#refund-bug', messages: [
          { speaker: 'bob', text: 'Pasting .env and the customer CSV for context...', tone: 'bad' },
          { speaker: 'alice', text: 'Stop. Only the stack trace and the failing handler.', tone: 'ok' },
          { speaker: 'bob', text: 'The AI says it ran our tests and all pass. Merge?', tone: 'retry' },
          { speaker: 'alice', text: 'Run them yourself, and add the two-refund test.', tone: 'info' },
          { speaker: 'ci-bot', text: 'Two-refund test: the AI patch fails', tone: 'bad' },
        ] },
        lines: ['Never paste secrets or customer data.', 'Give the minimum: the error, and the failing code.', 'And when it says the tests pass, run them yourself.'] },
      { id: 'patch', component: 'code-diff', min: 11, description: 'Code diff: the suggested guard compares each refund with the capture; the fix subtracts earlier refunds.',
        props: { title: 'The patch that passed every visible test', file: 'refund.js',
          before: ['// suggested by the assistant', 'if (amount > payment.capturedPaise) return reply(422)'],
          after: ['const remaining = payment.capturedPaise - payment.refundedPaise', 'if (amount > remaining) return reply(422)'],
          note: 'The suggestion compared with the capture. The fix subtracts the refunds already made.' },
        lines: ['The suggestion checked each refund against the capture.', 'One refund at a time looks safe. Two do not.'] },
      predict('The assistant says: I ran your tests, all pass. What do you do?', ['Run them, and add a risky-edge test', 'Merge it', 'Ask it again'], 0,
        'AI never grades your work, and it is never ground truth.', 'Run them yourself, and test the edge it might miss.'),
      { id: 'proof', component: 'test-console', min: 12, description: 'A test console: the visible tests pass for the suggestion; the learner\'s two-refund test fails it and passes the fix.',
        props: { title: 'Prove it with a test', source: 'refund' },
        lines: ['The visible tests pass.', 'Your two refund test exposes the patch.', 'Ship the fix that passes both.'] },
      { id: 'recap', component: 'summary', min: 8, description: 'Summary of the module.',
        props: { title: 'What to remember', points: ['Minimal context. No secrets, no customer data.', 'Treat AI output as a hypothesis.', 'Reproduce, test, then merge.', 'Record what changed and how you verified it.'] },
        lines: ['AI for hypotheses. Tests for proof.', 'That is the job.'] },
    ],
  },
}

export const PAYLANE_EXPLAINER_MODULES = Object.keys(DEFS)
export const paylaneExplainerId = (module: string) => `explainer-paylane-${module}`

/** Every spoken line of an explainer, facts filled in, in order. */
export function paylaneNarration(module: string): string[] {
  const def = DEFS[module]
  const facts = computeFacts(def.simulators)
  return def.scenes.flatMap((scene) => scene.lines.map((line) => spokenLine(resolveText(typeof line === 'string' ? line : line.text, facts))))
}

/** Builds the validated spec. `timing` maps a spoken line to its recorded length in seconds. */
export function paylaneExplainer(module: string, timing: Record<string, number> = {}): MotionLessonSpec {
  const def = DEFS[module]
  if (!def) throw new RangeError(`No Paylane explainer for ${module}.`)
  const facts = computeFacts(def.simulators)
  const built = def.scenes.map((scene) => {
    let t = 0.35
    const captions = scene.lines.map((line) => {
      const text = typeof line === 'string' ? line : line.text
      const spoken = spokenLine(resolveText(text, facts))
      if (typeof line !== 'string' && scene.think) t = Math.max(t, scene.think + 0.25)
      const from = t
      const to = from + Math.max((timing[spoken] ?? estimate(spoken)) + 0.3, 1)
      t = to + 0.2
      return { from, to, text }
    })
    return { scene, captions, length: Math.max(scene.min, t + 0.6) }
  })
  // Explainers run at least 60 s: give any shortfall to the visual scenes, evenly.
  const total = built.reduce((sum, b) => sum + b.length, 0)
  const visual = built.filter((b) => b.scene.component !== 'prediction' && b.scene.component !== 'title-card')
  if (total < 62) for (const b of visual) b.length += (62 - total) / visual.length
  const scenes: SceneSpec[] = built.map(({ scene, captions, length }) => {
    const frames = s(length)
    return { id: scene.id, component: scene.component, durationInFrames: frames, description: scene.description, props: scene.props,
      captions: captions.map((c) => ({ from: s(c.from), to: Math.min(s(c.to), frames), text: c.text })) }
  })
  return {
    schema: MOTION_SCHEMA, id: paylaneExplainerId(module), version: 1, kind: 'explainer', title: def.title, summary: def.summary,
    binding: { courseId: 'course-pay-101', unitId: `course-pay-101-unit-${module}`, objectiveId: `course-pay-101-unit-${module}-objective-1`, capabilityIds: def.capabilityIds },
    misconceptionIds: def.misconceptionIds, reviewTopic: null,
    audience: { level: def.level, prerequisites: def.prerequisites }, locale: 'en-IN', aspect: '16:9', fps: FPS,
    simulators: def.simulators, facts, scenes,
    provenance: { origin: 'authored', model: null, promptVersion: null, sources: [`Paylane course module ${module} (app/src/paylane/curriculum.ts)`, 'FLUX payments simulators'], reviewer: null, reviewStatus: 'draft' },
    narration: { mode: 'silent-captions', voice: null },
  }
}
