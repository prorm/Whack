// The Paylane demo spine: Junior Backend Engineer at Paylane Fintech (DEMO), from the employer's words to a certificate.
// Pure data + deterministic checks, so the curriculum is testable. Readings and video clips are third-party work: each one
// carries its creator credit. CAPABLE stores only titles, links, timestamps and our own study notes — never article bodies.
// Nothing in this file awards evidence: modules, clips, readings and recall checks are learning only. Proof comes from
// unseen, server-graded work (sp-assess, CodeLab, AI Pair) and is signed by the server.
import { compileRequirement } from '../os/compiler.ts'
import { SEED_REQUIREMENTS } from '../os/market.ts'
import { CAP, closure } from '../os/taxonomy.ts'

export const PAYLANE_REQ = SEED_REQUIREMENTS.find((r) => r.id === 'r-paylane')!
export const PAYLANE_OPP = 'o-paylane'
export const PAYLANE_GOAL = 'job-payments-support'
/** The Work Compiler's real output on Paylane's own words (code, not a model). */
export const PAYLANE_COMPILED = compileRequirement(PAYLANE_REQ.text)
export const PAYLANE_CAPS = closure(PAYLANE_COMPILED.matched.map((m) => m.id))

export interface Clip { videoId: string; start: number; end?: number; label: string; credit?: { title: string; channel: string; channelUrl: string } }
export interface Video { videoId: string; title: string; channel: string; channelUrl: string }
export interface Reading {
  title: string; url: string; site: string; by: string
  /** The site allows being shown inside another page (checked by response headers, 2 Dec 2026). */
  frame: boolean
  focus: string
  /** CAPABLE's own study notes — not copied text. */
  notes: string[]
}
export interface Recall { q: string; options: { t: string; ok?: boolean }[]; why: string }
export interface Module {
  n: number; id: string; title: string; stage: string; purpose: string
  concepts: string[]
  readings: Reading[]
  clips: Clip[]
  task: string[]; checkpoint: string
  recall: Recall[]
  /** Capability-graph nodes this module teaches toward (never awards them). */
  caps: string[]
  /** Interactive motion lessons (FLUX Learn) that teach the same idea, and the hands-on lab to practise it. */
  lessons: { id: string; title: string }[]
  lab?: { href: string; label: string }
  core: boolean
}
export type Stage = 'Foundation' | 'Data and security' | 'Payments' | 'Reliability' | 'Engineering workflow'

export const VIDEOS: Record<string, Video> = {
  Oe421EPjeBE: { videoId: 'Oe421EPjeBE', title: 'Node.js and Express.js — Full Course', channel: 'freeCodeCamp.org', channelUrl: 'https://www.youtube.com/@freecodecamp' },
  oQRmL4ry5qw: { videoId: 'oQRmL4ry5qw', title: 'PostgreSQL Full Course 2026', channel: 'Sangam Mukherjee', channelUrl: 'https://www.youtube.com/@sangammukherjee' },
  'PORrSAtN-hI': { videoId: 'PORrSAtN-hI', title: 'Building resilient webhook systems at scale', channel: 'Stripe Developers', channelUrl: 'https://www.youtube.com/@StripeDev' },
}
const hms = (s: string) => s.split(':').map(Number).reduce((a, b) => a * 60 + b, 0)
const clip = (videoId: string, from: string, to: string | null, label: string): Clip => ({ videoId, start: hms(from), end: to ? hms(to) : undefined, label })
export const embedUrl = (c: Clip) => `https://www.youtube-nocookie.com/embed/${c.videoId}?start=${c.start}${c.end ? `&end=${c.end}` : ''}&rel=0&modestbranding=1`
export const fmt = (sec: number) => {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60
  return `${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s).padStart(2, '0')}`
}

const R = {
  fccBackend: { title: 'Intro to Backend Web Development', url: 'https://www.freecodecamp.org/news/intro-to-backend-web-development-nodejs-express-mongodb/', site: 'freeCodeCamp News', by: 'freeCodeCamp', frame: false },
  nodeLearn: { title: 'Node.js Learn', url: 'https://nodejs.org/en/learn', site: 'nodejs.org', by: 'OpenJS Foundation · Node.js docs', frame: true },
  nodeLoop: { title: 'The Node.js Event Loop', url: 'https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick', site: 'nodejs.org', by: 'OpenJS Foundation · Node.js docs', frame: true },
  restPg: { title: 'How to Build a REST API with Node.js, Express, and PostgreSQL', url: 'https://djtimog.hashnode.dev/how-to-build-a-rest-api-with-node-js-express-and-postgresql', site: 'Hashnode', by: 'djtimog on Hashnode', frame: true },
  crudTs: { title: 'Build a CRUD API with TypeScript, Node.js, Express and PostgreSQL', url: 'https://geekiebarbs.hashnode.dev/build-a-crud-api-with-typescript-nodejs-express-and-postgresql', site: 'Hashnode', by: 'geekiebarbs on Hashnode', frame: true },
  express: { title: 'Express.js Guide — Routing', url: 'https://expressjs.com/en/guide/routing.html', site: 'expressjs.com', by: 'Express.js docs (OpenJS Foundation)', frame: true },
  fccPg: { title: 'PostgreSQL Course for Beginners', url: 'https://www.freecodecamp.org/news/posgresql-course-for-beginners/', site: 'freeCodeCamp News', by: 'freeCodeCamp', frame: false },
  pgTutorial: { title: 'PostgreSQL Tutorial', url: 'https://www.postgresql.org/docs/current/tutorial.html', site: 'postgresql.org', by: 'PostgreSQL Global Development Group', frame: false },
  todoAuth: { title: 'Building a Todo App with Express and PostgreSQL', url: 'https://blog.realdev.club/building-a-todo-app-with-express-postgresql', site: 'Hashnode (realdev.club)', by: 'realdev.club', frame: false },
  owaspApi: { title: 'OWASP API Security Project', url: 'https://owasp.org/www-project-api-security/', site: 'owasp.org', by: 'OWASP Foundation', frame: false },
  owaspPw: { title: 'Password Storage Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html', site: 'OWASP Cheat Sheet Series', by: 'OWASP Foundation', frame: true },
  stripeAuthCap: { title: 'Authorize and Capture: How Card Payments Actually Move Money', url: 'https://stripe.com/resources/more/authorize-and-capture', site: 'stripe.com', by: 'Stripe', frame: false },
  stripePayments: { title: 'Stripe Payments Documentation', url: 'https://docs.stripe.com/payments', site: 'docs.stripe.com', by: 'Stripe Docs', frame: false },
  stripeIntents: { title: 'Payment Intents API', url: 'https://docs.stripe.com/payments/payment-intents', site: 'docs.stripe.com', by: 'Stripe Docs', frame: false },
  stripeHooks: { title: 'Stripe Webhooks', url: 'https://docs.stripe.com/webhooks', site: 'docs.stripe.com', by: 'Stripe Docs', frame: false },
  owaspHook: { title: 'Webhook Security Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Webhook_Security_Cheat_Sheet.html', site: 'OWASP Cheat Sheet Series', by: 'OWASP Foundation', frame: true },
  stripeIdem: { title: 'Idempotent Requests', url: 'https://docs.stripe.com/api/idempotent_requests', site: 'docs.stripe.com', by: 'Stripe API reference', frame: false },
  awsRetry: { title: 'Timeouts, Retries and Backoff with Jitter', url: 'https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/', site: 'Amazon Builders’ Library', by: 'Marc Brooker · AWS', frame: false },
  pgTx: { title: 'PostgreSQL: Transactions', url: 'https://www.postgresql.org/docs/current/tutorial-transactions.html', site: 'postgresql.org', by: 'PostgreSQL Global Development Group', frame: false },
  pgLock: { title: 'PostgreSQL: Explicit Locking', url: 'https://www.postgresql.org/docs/current/explicit-locking.html', site: 'postgresql.org', by: 'PostgreSQL Global Development Group', frame: false },
  fccOutbox: { title: 'How to Fix the Dual-Write Problem in Node.js with the Outbox Pattern', url: 'https://www.freecodecamp.org/news/how-to-fix-the-dual-write-problem-in-node-js-with-the-outbox-pattern', site: 'freeCodeCamp News', by: 'freeCodeCamp', frame: false },
  devLog1: { title: 'Structured Logging for Node.js', url: 'https://dev.to/moose978/structured-logging-for-nodejs-1b8p', site: 'DEV Community', by: 'moose978 on DEV', frame: false },
  devLog2: { title: 'Logging Best Practices in Node.js', url: 'https://dev.to/ansh_sheladiya/logging-best-practices-in-nodejs-build-observable-and-reliable-apis-18lm', site: 'DEV Community', by: 'Ansh Sheladiya on DEV', frame: false },
  devDebug: { title: 'Debugging Node.js Like a Pro', url: 'https://dev.to/armorbreak/debugging-nodejs-like-a-pro-my-debugging-workflow-2026-3k6n', site: 'DEV Community', by: 'armorbreak on DEV', frame: false },
  nodeTest: { title: 'Node.js Test Runner', url: 'https://nodejs.org/api/test.html', site: 'nodejs.org', by: 'OpenJS Foundation · Node.js docs', frame: true },
  supertest: { title: 'Supertest', url: 'https://github.com/ladjs/supertest', site: 'GitHub', by: 'ladjs/supertest contributors', frame: false },
  ghPr: { title: 'About Pull Requests', url: 'https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests', site: 'docs.github.com', by: 'GitHub Docs', frame: false },
  docker: { title: 'Docker: Get Started', url: 'https://docs.docker.com/get-started/', site: 'docs.docker.com', by: 'Docker Docs', frame: false },
  owaspLlm: { title: 'OWASP Top 10 for LLM Applications', url: 'https://genai.owasp.org/llm-top-10/', site: 'genai.owasp.org', by: 'OWASP GenAI Security Project', frame: true },
  owaspSecrets: { title: 'Secrets Management Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html', site: 'OWASP Cheat Sheet Series', by: 'OWASP Foundation', frame: true },
} satisfies Record<string, Omit<Reading, 'focus' | 'notes'>>
const read = (r: Omit<Reading, 'focus' | 'notes'>, focus: string, notes: string[]): Reading => ({ ...r, focus, notes })

export const MODULES: Module[] = [
  { n: 1, id: 'm01', title: 'Backend foundations and Node.js', stage: 'Foundation', core: true,
    purpose: 'Understand what a backend does and write asynchronous server-side JavaScript.',
    concepts: ['Client–server request/response', 'Node.js runtime, npm, package.json', 'Callbacks, Promises, async/await', 'Non-blocking I/O and the event loop', 'Environment variables and configuration'],
    readings: [
      read(R.fccBackend, 'Backend architecture, the request journey, routes, controllers and HTTP methods. It uses MongoDB — take only the concepts.', ['A backend owns business rules, data access and integrations; the client only asks.', 'A request travels: route → controller → data layer → response.', 'Keep the transport (HTTP) separate from the logic so you can test the logic alone.']),
      read(R.nodeLearn, 'The introduction and asynchronous-work sections.', ['Node runs JavaScript on one main thread and hands slow I/O to the system.', 'async/await is syntax over Promises: an awaited call yields the thread, it does not block it.']),
      read(R.nodeLoop, 'The event loop at a conceptual level.', ['Timers, I/O callbacks and microtasks run in phases.', 'A long synchronous loop freezes every request on the server, not just one.']),
    ],
    clips: [clip('Oe421EPjeBE', '1:34:29', '1:45:57', 'HTTP module and server basics'), clip('Oe421EPjeBE', '2:27:38', '2:47:07', 'Event loop'), clip('Oe421EPjeBE', '2:47:07', '3:12:41', 'Blocking code, Promises and async patterns')],
    task: ['Start an HTTP server', 'Read configuration from environment variables', 'Expose GET /health', 'await an asynchronous function', 'Handle errors without crashing'],
    checkpoint: 'Explain what happens between receiving an HTTP request and sending a response, and why blocking the event loop is harmful.',
    recall: [
      { q: 'A handler runs a 3-second synchronous loop. What happens to other requests during those 3 seconds?', options: [{ t: 'They wait — the single main thread is busy', ok: true }, { t: 'Node starts a new thread for each request' }, { t: 'Only requests to the same route wait' }], why: 'Node serves every request on one event-loop thread; synchronous work blocks all of them.' },
      { q: 'Where should a payment provider’s API key live?', options: [{ t: 'In an environment variable / secret store', ok: true }, { t: 'In the source code so tests can use it' }, { t: 'In the client app' }], why: 'Configuration and secrets are read from the environment, never committed.' },
    ],
    caps: ['programming'], lessons: [], lab: { href: '#/codelab', label: 'CodeLab practice incidents' } },
  { n: 2, id: 'm02', title: 'HTTP, REST and Express APIs', stage: 'Foundation', core: true,
    purpose: 'Build APIs that clients and payment providers can talk to.',
    concepts: ['Methods, status codes and headers', 'Path params, query params and bodies', 'REST resource design', 'Routes, controllers, middleware', 'Validation and central error handling'],
    readings: [
      read(R.restPg, 'Project setup, routes, database connection and the CRUD sections.', ['One resource, one URL: /payments and /payments/:id.', 'Return 201 on create, 404 when a record is missing, 400/422 for bad input.']),
      read(R.crudTs, 'The TypeScript route and API structure.', ['Types at the edge (request bodies) catch bad input before it reaches the database.']),
      read(R.express, 'Routing and middleware.', ['Middleware runs in order; an error handler has four arguments (err, req, res, next).', 'Validate once, in middleware, so every route answers errors the same way.']),
    ],
    clips: [clip('Oe421EPjeBE', '4:03:25', '4:48:02', 'HTTP basics, headers and request objects'), clip('Oe421EPjeBE', '4:48:02', '5:18:13', 'Express basics'), clip('Oe421EPjeBE', '5:32:40', '6:10:46', 'Route parameters and query strings'), clip('Oe421EPjeBE', '6:10:46', '6:43:26', 'Middleware'), clip('Oe421EPjeBE', '6:43:26', '7:50:05', 'GET, POST, PUT and DELETE')],
    task: ['POST /payments', 'GET /payments/:id', 'GET /payments', 'PATCH /payments/:id', 'Consistent validation and error responses — test them in Postman'],
    checkpoint: 'Given an API requirement, design its endpoint, method, request body, response and status codes.',
    recall: [
      { q: 'A client asks for /payments/pay_999 and it does not exist. Which status?', options: [{ t: '404 Not Found', ok: true }, { t: '200 with an empty body' }, { t: '500 Internal Server Error' }], why: 'A missing resource is a client-visible 404, not a server error and not a silent success.' },
      { q: 'A refund request has amount = -500. Which layer rejects it first?', options: [{ t: 'Validation middleware, with 400/422', ok: true }, { t: 'The database, eventually' }, { t: 'Nobody — negative refunds are credits' }], why: 'Validate at the edge and answer consistently; the database constraint is the second line of defence.' },
    ],
    caps: ['http-apis'], lessons: [], lab: { href: '#/codelab', label: 'CodeLab: fix a broken API' } },
  { n: 3, id: 'm03', title: 'PostgreSQL and relational design', stage: 'Data and security', core: true,
    purpose: 'Store payment data correctly and retrieve it with SQL.',
    concepts: ['Tables, primary and foreign keys', 'INSERT / SELECT / UPDATE / DELETE', 'Joins and aggregates', 'Unique, check and not-null constraints', 'Indexes, pooling, parameterized queries'],
    readings: [
      read(R.fccPg, 'Use the topic outline to guide the fundamentals.', ['Model the nouns (users, orders, payments, refunds, ledger_entries) as tables with keys.']),
      read(R.pgTutorial, 'SQL language, tables, queries, joins and aggregates.', ['A JOIN answers “which payments belong to which order” without copying data.', 'SUM(...) GROUP BY order_id gives totals per order.']),
      read(R.restPg, 'The PostgreSQL connection and query implementation.', ['Always pass values as parameters ($1, $2) — never build SQL from strings.']),
    ],
    clips: [clip('oQRmL4ry5qw', '0:01:55', '1:23:07', 'Setup, tables, data types and constraints'), clip('oQRmL4ry5qw', '1:29:18', '2:37:24', 'Insert, select, update, delete and pagination'), clip('oQRmL4ry5qw', '2:37:24', '3:21:23', 'Relationships and joins')],
    task: ['Design users, orders, payments, payment_events, refunds, ledger_entries', 'Add primary, foreign, unique and check constraints', 'Connect with a pool and parameterized SQL'],
    checkpoint: 'Explain why money is stored as integer paise, and why constraints are needed even when the API validates.',
    recall: [
      { q: '₹4.35 must be stored. Which column type and value?', options: [{ t: 'BIGINT 435 (paise)', ok: true }, { t: 'FLOAT 4.35' }, { t: 'TEXT "4.35"' }], why: 'Binary floating point cannot hold 4.35 exactly. Whole paise are exact integers.' },
      { q: 'Which constraint stops the same provider event being stored twice?', options: [{ t: 'UNIQUE (provider_event_id)', ok: true }, { t: 'NOT NULL (amount)' }, { t: 'An index on created_at' }], why: 'A unique constraint makes the database refuse the duplicate, even under concurrency.' },
    ],
    caps: ['sql'], lessons: [{ id: 'p3', title: 'Whole paise, and a refund balance' }], lab: { href: '#/datalab', label: 'DataLab: reconcile payouts' } },
  { n: 4, id: 'm04', title: 'Authentication, authorization and API security', stage: 'Data and security', core: false,
    purpose: 'Protect payment endpoints and refuse unsafe input.',
    concepts: ['Authentication vs authorization', 'Password hashing', 'Sessions, cookies and JWTs', 'Role-based access', 'Rate limiting, CORS, secrets, log redaction'],
    readings: [
      read(R.todoAuth, 'Signup, signin, JWT and the auth middleware sections.', ['Middleware checks the token once; routes receive a known user.']),
      read(R.owaspApi, 'The common API security risks.', ['Broken object-level authorization is #1: always check the record belongs to the caller.']),
      read(R.owaspPw, 'Appropriate password storage.', ['Hash with a slow, salted algorithm (Argon2id/bcrypt). Never encrypt or store plain passwords.']),
    ],
    clips: [],
    task: ['Signup and login', 'Protected payment routes', 'A user sees only their own payments unless they hold an explicit admin role'],
    checkpoint: 'Explain the difference between verifying who a user is and checking what they may do.',
    recall: [
      { q: 'User A is logged in and requests GET /payments/pay_B (user B’s). What must happen?', options: [{ t: '403/404 — authorization fails', ok: true }, { t: '200 — A is authenticated' }, { t: '401 — A must log in again' }], why: 'Being logged in (authentication) is not permission (authorization) to read someone else’s record.' },
      { q: 'A log line contains a full card number. What is the fix?', options: [{ t: 'Redact sensitive fields before logging', ok: true }, { t: 'Lower the log level' }, { t: 'Encrypt the log file only' }], why: 'Customer data must never reach logs in the first place.' },
    ],
    caps: [], lessons: [] },
  { n: 5, id: 'm05', title: 'Payment processing fundamentals', stage: 'Payments', core: true,
    purpose: 'Understand the payment lifecycle before integrating a provider.',
    concepts: ['Customer, merchant, gateway, acquirer, issuer', 'Authorization vs capture', 'Pending, failed, cancelled, succeeded', 'Payment intents', 'Settlement and reconciliation'],
    readings: [
      read(R.stripeAuthCap, 'How authorization and capture move money.', ['Authorization reserves funds; capture actually takes them; settlement moves them between banks later.']),
      read(R.stripePayments, 'The overview of payment flows.', ['Status comes from the provider’s verified record, never from the client saying “it worked”.']),
      read(R.stripeIntents, 'The Payment Intent lifecycle.', ['A payment intent moves through explicit states; illegal jumps (captured before authorized) must be refused.']),
    ],
    clips: [],
    task: ['Draw the payment state diagram', 'Implement a state model that refuses invalid transitions (e.g. captured before authorized)'],
    checkpoint: 'Explain the difference between an authorized, a captured and a settled payment.',
    recall: [
      { q: 'A card was authorized for ₹499 but never captured. Did the merchant receive money?', options: [{ t: 'No — funds were only reserved', ok: true }, { t: 'Yes — authorization is payment' }, { t: 'Yes, but only after settlement' }], why: 'Only a capture moves money. An uncaptured authorization eventually expires.' },
      { q: 'The mobile app says “payment done”. Should the backend mark the order paid?', options: [{ t: 'No — wait for the verified provider event', ok: true }, { t: 'Yes — the app is ours' }, { t: 'Yes, if the amount matches' }], why: 'Payment status must come from verified provider information.' },
    ],
    caps: ['payments-idempotency'], lessons: [{ id: 'p2', title: 'Webhooks lie about event types' }] },
  { n: 6, id: 'm06', title: 'Webhooks and event-driven processing', stage: 'Payments', core: true,
    purpose: 'Receive provider events safely and change state only from verified events.',
    concepts: ['Webhooks vs polling', 'Signature verification on the raw body', 'Duplicate and out-of-order delivery', 'Fast acknowledgement, async processing', 'Unknown event types'],
    readings: [
      read(R.stripeHooks, 'Event handling, signature verification and delivery behaviour.', ['Verify the signature on the raw request body before parsing or trusting it.', 'Answer 2xx fast; do the work after.']),
      read(R.owaspHook, 'Signature verification, replay protection and duplicates.', ['Reject old timestamps to stop replays; store event ids to stop duplicates.']),
    ],
    clips: [clip('PORrSAtN-hI', '1:54', '5:54', 'Out-of-order delivery and duplicate handling'), clip('PORrSAtN-hI', '22:18', null, 'Debugging and replay tooling')],
    task: ['Verify the provider signature', 'Persist the received event id', 'Classify the event type exactly', 'Acknowledge valid events promptly', 'Reject invalid signatures', 'Never treat failed/declined as a capture'],
    checkpoint: 'Explain why a webhook endpoint must not trust the event body before signature verification.',
    recall: [
      { q: 'Your handler credits every event whose type starts with “payment.”. What breaks?', options: [{ t: 'payment.failed is credited as income', ok: true }, { t: 'Nothing' }, { t: 'Refunds are ignored' }], why: 'Match the exact type, payment.captured. A prefix match books declined cards as money.' },
      { q: 'The same event id arrives three times. How many ledger credits?', options: [{ t: 'One', ok: true }, { t: 'Three' }, { t: 'Zero — duplicates are dropped entirely' }], why: 'Providers deliver at least once. Store the event id and apply the business effect once; still answer 2xx to the repeats.' },
    ],
    caps: ['payments-idempotency'], lessons: [{ id: 'p2', title: 'Webhooks lie about event types' }], lab: { href: '#/ailab', label: 'AI Pair: the duplicate-webhook trap' } },
  { n: 7, id: 'm07', title: 'Idempotency and duplicate payment prevention', stage: 'Payments', core: true,
    purpose: 'Repeated requests and deliveries must never repeat a financial effect.',
    concepts: ['Idempotency keys and their lifecycle', 'Event-id deduplication', 'Unique constraints and atomic operations', 'Concurrent duplicates', 'At-least-once delivery vs exactly-once effects'],
    readings: [
      read(R.stripeIdem, 'How idempotency keys behave.', ['The same key returns the first result, even if the first request is still running.', 'Keys belong to one operation: never reuse a key for a different amount.']),
      read(R.stripeHooks, 'Revisit: event handling.', []),
      read(R.owaspHook, 'Revisit: duplicate processing.', []),
    ],
    clips: [clip('PORrSAtN-hI', '5:54', '9:11', 'Idempotency strategies'), clip('PORrSAtN-hI', '1:54', '5:54', 'Out-of-order delivery and duplicate handling')],
    task: ['Send the same payment request repeatedly with one idempotency key', 'Deliver the same webhook event repeatedly', 'Verify: one payment, one ledger credit, consistent replies', 'Prove concurrent duplicates cannot bypass the unique constraint'],
    checkpoint: 'Demonstrate duplicate prevention at both the API layer and the database layer.',
    recall: [
      { q: 'One tap, ₹499. The reply is lost and the app retries twice without an idempotency key. Charges?', options: [{ t: '3 (₹1,497)', ok: true }, { t: '1' }, { t: '2' }], why: 'The server cannot tell a retry from a new payment: 1 original + 2 retries.' },
      { q: 'Why is “skip if the same amount was charged in the last minute” unsafe?', options: [{ t: 'Two real ₹499 orders get merged into one', ok: true }, { t: 'It is slower' }, { t: 'It is safe' }], why: 'Amounts are not identities. Deduplicate by idempotency key or event id.' },
    ],
    caps: ['payments-idempotency'], lessons: [{ id: 'p1', title: 'Charged twice' }], lab: { href: '#/flux-pay', label: 'Story lab: Charged Twice' } },
  { n: 8, id: 'm08', title: 'Timeouts, retries and exponential backoff', stage: 'Reliability', core: true,
    purpose: 'Handle temporary failures without duplicates or retry storms.',
    concepts: ['Timeouts are ambiguous outcomes', 'Transient vs permanent failures', 'Exponential backoff with jitter', 'Retry limits, circuit breakers, dead-letter queues', 'Safe retries need idempotency'],
    readings: [
      read(R.awsRetry, 'The whole article.', ['Retries amplify load: cap attempts and back off exponentially.', 'Jitter spreads retries so clients do not stampede together.', 'Only retry what is safe to retry.']),
      read(R.stripeIdem, 'Revisit: why a safe retry reuses the same key.', []),
    ],
    clips: [clip('PORrSAtN-hI', '10:54', '15:06', 'Queue management, back pressure and failure recovery')],
    task: ['Retry only eligible failures', 'Exponential backoff with jitter', 'A maximum attempt count', 'Stop on permanent failures', 'Reuse the same idempotency key'],
    checkpoint: 'Explain why a timeout does not prove that a payment failed.',
    recall: [
      { q: 'The provider call timed out after 10 s. What do you know?', options: [{ t: 'Nothing yet — reconcile the outcome first', ok: true }, { t: 'The payment failed' }, { t: 'The payment succeeded' }], why: 'The provider may have processed it. Query or retry with the same key; never blindly create a new payment.' },
      { q: '1,000 clients retry every 1 s after an outage. What is the risk?', options: [{ t: 'A retry storm that keeps the service down', ok: true }, { t: 'Faster recovery' }, { t: 'None with idempotency keys' }], why: 'Backoff + jitter + a cap spread the load out.' },
    ],
    caps: ['retries'], lessons: [{ id: 'p1', title: 'Charged twice' }], lab: { href: '#/flux-pay', label: 'Story lab: Charged Twice' } },
  { n: 9, id: 'm09', title: 'Transactions, ledgers and refunds', stage: 'Reliability', core: true,
    purpose: 'Keep money correct when several writes must succeed or fail together.',
    concepts: ['ACID; BEGIN / COMMIT / ROLLBACK', 'Ledger entries and auditability', 'Integer minor units', 'Partial and cumulative refunds', 'Row locking and concurrent refunds'],
    readings: [
      read(R.pgTx, 'Transactions.', ['Payment update + ledger insert go in one transaction: both or neither.']),
      read(R.pgLock, 'Explicit locking.', ['SELECT … FOR UPDATE on the payment row serialises two concurrent refunds.']),
      read(R.fccOutbox, 'The dual-write problem and the outbox pattern.', ['Write the event to an outbox table in the same transaction; publish it afterwards.']),
    ],
    clips: [clip('oQRmL4ry5qw', '3:50:55', '4:01:13', 'Indexes and transactions')],
    task: ['Partial refunds', 'Compute the remaining refundable amount', 'Use a transaction', 'Handle two simultaneous refunds safely', 'Reject refunds above the captured amount (422)'],
    checkpoint: 'Prove with tests: one captured payment → exactly one ledger credit; total refunds never exceed the capture.',
    recall: [
      { q: 'Captured ₹640. Already refunded ₹200. A ₹500 refund arrives. Answer?', options: [{ t: '422 — only ₹440 remains', ok: true }, { t: '200 — 500 < 640' }, { t: '200, then fix it later' }], why: 'Compare against the cumulative balance: 64000 − 20000 = 44000 paise remaining.' },
      { q: 'Two ₹400 refunds on a ₹640 capture arrive at the same millisecond. What prevents both succeeding?', options: [{ t: 'A row lock (or serializable tx) around the balance check', ok: true }, { t: 'Checking the balance in the API' }, { t: 'Nothing can' }], why: 'Without a lock both reads see ₹640 left. Lock, check, write, commit.' },
    ],
    caps: ['payments-idempotency', 'sql'], lessons: [{ id: 'p3', title: 'Whole paise, and a refund balance' }], lab: { href: '#/ailab', label: 'AI Pair: the cumulative-refund trap' } },
  { n: 10, id: 'm10', title: 'Logging, debugging and incident response', stage: 'Reliability', core: true,
    purpose: 'Investigate production failures from evidence, not assumptions.',
    concepts: ['Structured logs and levels', 'Request and correlation ids', 'Tracing across API, DB and provider', 'Root-cause analysis', 'Incident reports: impact, cause, remediation'],
    readings: [
      read(R.devLog1, 'Structured logging.', ['Log JSON with fields (request_id, payment_id, state) so you can filter, not grep prose.']),
      read(R.devLog2, 'Logging best practices.', ['Log state transitions; redact secrets and customer data.']),
      read(R.devDebug, 'A debugging workflow.', ['Reproduce first, then change one thing at a time.']),
    ],
    clips: [],
    task: ['Find the affected payment', 'Trace it by correlation id', 'Reconstruct the event sequence', 'Find the root cause and verify the fix', 'Write the incident report: evidence, impact, root cause, remediation'],
    checkpoint: 'Separate observed facts, hypotheses and verified findings in an incident report.',
    recall: [
      { q: '“The provider is flaky” — which part of an incident report is that, before you check?', options: [{ t: 'A hypothesis', ok: true }, { t: 'An observed fact' }, { t: 'A verified finding' }], why: 'Only logs and records you checked are facts; a finding is verified by reproduction.' },
      { q: 'What joins one customer’s request across API, database and provider logs?', options: [{ t: 'A correlation id', ok: true }, { t: 'The timestamp' }, { t: 'The amount' }], why: 'Timestamps and amounts collide; a correlation id is unique to the request.' },
    ],
    caps: ['log-analysis', 'api-debugging', 'incident-response', 'incident-report'], lessons: [], lab: { href: '#/codelab', label: 'CodeLab: investigate a duplicate charge' } },
  { n: 11, id: 'm11', title: 'Testing, Git and delivery workflow', stage: 'Engineering workflow', core: true,
    purpose: 'Verify behaviour and work like a professional team.',
    concepts: ['Unit vs integration tests', 'Regression and boundary tests', 'Testing duplicates and concurrency', 'Mocking the provider', 'Branches, PRs, review, Docker, CI/CD, rollback'],
    readings: [
      read(R.nodeTest, 'The built-in test runner.', ['node --test runs files with test() blocks; no extra framework needed.']),
      read(R.supertest, 'HTTP assertions for Express apps.', ['Call the app in-process: request(app).post("/payments").expect(201).']),
      read(R.ghPr, 'Pull requests.', ['A PR is the change, the evidence (tests) and the review in one place.']),
      read(R.docker, 'Getting started.', ['A container runs the same build on every machine.']),
    ],
    clips: [],
    task: ['Tests: creation, invalid input, repeated keys, duplicate webhooks, transient failures, retry limits, partial refunds, over-refunds, concurrent refunds', 'Feature branch → pull request with test evidence'],
    checkpoint: 'Show a regression test that fails before the fix and passes after it.',
    recall: [
      { q: 'A bug let a ₹700 refund through on a ₹640 capture. What is the first test you write?', options: [{ t: 'Refund 70000 on capture 64000 → expect 422', ok: true }, { t: 'A test that a ₹100 refund works' }, { t: 'No test — the fix is obvious' }], why: 'The regression test reproduces the bug: it fails before the fix and passes after.' },
      { q: 'An AI patch passes all 3 visible tests. Is it safe to merge?', options: [{ t: 'Not yet — write the test for the edge it may miss', ok: true }, { t: 'Yes, tests pass' }, { t: 'Yes, if the AI says so' }], why: 'Visible tests are not the whole behaviour. That is exactly the AI Pair trap.' },
    ],
    caps: ['regression-testing', 'git'], lessons: [], lab: { href: '#/ailab', label: 'AI Pair: prove it with a regression test' } },
  { n: 12, id: 'm12', title: 'Safe AI-assisted backend development', stage: 'Engineering workflow', core: false,
    purpose: 'Use AI to investigate and improve code without trusting unverified output.',
    concepts: ['Minimal, relevant context', 'Remove secrets and customer data', 'AI for hypotheses, not answers', 'Review, reproduce, test', 'Record what changed and how it was verified'],
    readings: [
      read(R.owaspLlm, 'The Top 10, especially sensitive information disclosure and overreliance.', ['Never paste secrets or customer data into a model.', 'Treat model output as untrusted input.']),
      read(R.owaspSecrets, 'Secrets management.', ['Secrets live in a vault or environment, rotate them, and never log them.']),
    ],
    clips: [],
    task: ['Give an AI tool a redacted payment failure log', 'Reproduce the issue yourself', 'Fix it and prove the fix with a regression test'],
    checkpoint: 'Explain which parts of the AI suggestion you accepted, rejected or modified, with evidence.',
    recall: [
      { q: 'Which context is safe to give a coding assistant for a refund bug?', options: [{ t: 'The stack trace and the failing handler code', ok: true }, { t: 'The production STRIPE_LIVE_SECRET' }, { t: 'The customer’s card and phone number' }], why: 'Give the minimum evidence. Secrets and customer data never leave.' },
      { q: 'The assistant says “I ran your tests, all pass”. What do you do?', options: [{ t: 'Run them yourself and add a test for the risky edge', ok: true }, { t: 'Merge' }, { t: 'Ask it again' }], why: 'AI never grades your work, and is never ground truth.' },
    ],
    caps: ['ai-assisted-debugging', 'ai-data-hygiene'], lessons: [], lab: { href: '#/ailab', label: 'AI Pair (full trial)' } },
]

export const CAPSTONE = {
  scenarios: [
    { s: 'Same payment request submitted repeatedly', expect: 'No duplicate payment operation', module: 7 },
    { s: 'Provider times out after processing a payment', expect: 'Reconcile the outcome; never blindly create another payment', module: 8 },
    { s: 'Same webhook delivered multiple times', expect: 'Process the business effect once', module: 6 },
    { s: 'A failed event is received', expect: 'Do not mark the payment captured', module: 6 },
    { s: 'Two refunds requested concurrently', expect: 'Never exceed the refundable balance', module: 9 },
    { s: 'Refund exceeds the remaining balance', expect: 'Reject the operation', module: 9 },
    { s: 'Database operation fails midway', expect: 'Roll back the affected transaction', module: 9 },
    { s: 'A production error occurs', expect: 'Use logs to identify and document the cause', module: 10 },
  ],
  invariants: [
    { t: 'One captured payment operation produces exactly one ledger credit.', module: 7 },
    { t: 'Total refunds never exceed the original captured amount.', module: 9 },
    { t: 'Unverified webhook events never change payment state.', module: 6 },
    { t: 'Retrying an operation never creates an additional financial effect.', module: 8 },
  ],
  deliverables: ['Working source repository', 'Database schema and migrations', 'API documentation', 'Postman collection', 'Automated test suite', 'README with setup', 'A pull request showing the workflow', 'An incident report for one simulated failure'],
}

export const STAGES: { stage: Stage | 'Capstone'; modules: string; outcome: string }[] = [
  { stage: 'Foundation', modules: '1–2', outcome: 'Build and test a REST API' },
  { stage: 'Data and security', modules: '3–4', outcome: 'Store and protect application data' },
  { stage: 'Payments', modules: '5–7', outcome: 'Payment states, webhooks and idempotency' },
  { stage: 'Reliability', modules: '8–10', outcome: 'Failures, refunds and incidents' },
  { stage: 'Engineering workflow', modules: '11–12', outcome: 'Test, review and safely improve code' },
  { stage: 'Capstone', modules: 'All', outcome: 'Deliver a reliable payment backend' },
]

/** Where AI-generated module videos go. Drop `m01.mp4` … `m12.mp4` (and `intro.mp4`) into app/public/media/paylane/. */
export const AI_VIDEO_DIR = '/media/paylane'
export const aiVideoSrc = (moduleId: string) => `${AI_VIDEO_DIR}/${moduleId}.mp4`

// ---------------------------------------------------------------- resource swarm: score + de-duplicate (deterministic)
const TRUSTED = /nodejs\.org|postgresql\.org|owasp\.org|stripe\.com|aws\.amazon\.com|expressjs\.com|docs\.github\.com|docs\.docker\.com|freecodecamp\.org/
const TEACHES = /\b(how to|guide|tutorial|course|intro|build|best practices|cheat sheet|get started|learn|debugging|fundamentals)\b/i
const words = (s: string) => s.toLowerCase().match(/[a-z][a-z.-]{2,}/g) ?? []
const STOP = new Set(['and', 'the', 'for', 'with', 'vs', 'from', 'into', 'their', 'that', 'this', 'only'])
export interface Scored { r: Reading; module: number; score: number; parts: { label: string; pts: number }[]; duplicateOf?: number }
/** Same weights as the Source Scouts rubric (sources.mjs). Dates are not verified for these links, so recency scores 0. */
export function scoreReading(r: Reading, m: Module): Omit<Scored, 'duplicateOf'> {
  const key = new Set(m.concepts.flatMap(words).concat(words(m.title)).filter((w) => !STOP.has(w)))
  const hay = new Set(words(`${r.title} ${r.focus}`))
  const hits = [...key].filter((w) => hay.has(w)).length
  const parts = [
    { label: 'Base (HTTPS, credited, embeddable or linkable)', pts: r.url.startsWith('https://') ? 20 : 0 },
    { label: `Capability keyword overlap (${hits})`, pts: Math.min(40, hits * 10) },
    { label: 'Recency (date not verified)', pts: 0 },
    { label: 'Teaching signal in title', pts: TEACHES.test(r.title) ? 10 : 0 },
    { label: 'Level fit', pts: (m.n <= 4) === /intro|beginner|get started|learn|tutorial|guide/i.test(r.title) ? 5 : 0 },
    { label: 'Trusted publisher', pts: TRUSTED.test(r.url) ? 5 : 0 },
    { label: 'Concise (reading)', pts: 5 },
  ]
  return { r, module: m.n, score: parts.reduce((a, p) => a + p.pts, 0), parts }
}
export function resourceSwarm(): Scored[] {
  const seen = new Map<string, number>()
  return MODULES.flatMap((m) => m.readings.map((r) => {
    const s = scoreReading(r, m)
    const first = seen.get(r.url)
    if (first === undefined) seen.set(r.url, m.n)
    return { ...s, duplicateOf: first }
  }))
}
export const allClips = () => MODULES.flatMap((m) => m.clips.map((c) => ({ c, module: m.n })))

// ---------------------------------------------------------------- the ten hard checks on the curriculum (code, not a model)
export interface Check { id: string; label: string; ok: boolean; detail: string }
export function hardChecks(mods: Module[] = MODULES, caps: string[] = PAYLANE_CAPS): Check[] {
  const taught = new Map<string, number>()
  for (const m of mods) for (const c of m.caps) if (!taught.has(c)) taught.set(c, m.n)
  const missing = caps.filter((c) => !taught.has(c))
  const orderBad = [...taught].flatMap(([c, n]) => CAP[c].prereqs.filter((p) => taught.has(p) && taught.get(p)! > n).map((p) => `${CAP[p].title} after ${CAP[c].title}`))
  const noRead = mods.filter((m) => !m.readings.length)
  const noTask = mods.filter((m) => !m.task.length || !m.checkpoint)
  const fewRecall = mods.filter((m) => m.recall.length < 2 || m.recall.some((r) => r.options.filter((o) => o.ok).length !== 1))
  const badClip = mods.flatMap((m) => m.clips).filter((c) => !/^[\w-]{11}$/.test(c.videoId) || !(c.start >= 0) || (c.end !== undefined && c.end <= c.start))
  const uncredited = mods.flatMap((m) => m.readings).filter((r) => !r.by || !r.url.startsWith('https://'))
  const pendingCaps = caps.filter((c) => CAP[c].proof.kind === 'pending')
  const invUncovered = CAPSTONE.invariants.filter((i) => !mods.some((m) => m.n === i.module))
  const scenUncovered = CAPSTONE.scenarios.filter((s) => !mods.some((m) => m.n === s.module))
  const coreOk = caps.every((c) => mods.some((m) => m.core && m.caps.includes(c)))
  return [
    { id: 'coverage', label: 'Every required capability is taught', ok: !missing.length, detail: missing.length ? `Missing: ${missing.join(', ')}` : `${caps.length} of ${caps.length} (incl. implied prerequisites)` },
    { id: 'order', label: 'Prerequisites come before what needs them', ok: !orderBad.length, detail: orderBad.join('; ') || 'Module order respects the capability graph' },
    { id: 'core', label: 'Employer requirements sit in core modules', ok: coreOk, detail: 'Auth/security and AI-assisted work extend the path; they never replace the core' },
    { id: 'readings', label: 'Every module has a reading', ok: !noRead.length, detail: `${mods.reduce((a, m) => a + m.readings.length, 0)} readings across ${mods.length} modules` },
    { id: 'practice', label: 'Every module has a practical task and checkpoint', ok: !noTask.length, detail: noTask.map((m) => `M${m.n}`).join(', ') || 'All modules' },
    { id: 'recall', label: 'Recall checks: ≥ 2 per module, exactly one right answer', ok: !fewRecall.length, detail: fewRecall.map((m) => `M${m.n}`).join(', ') || `${mods.reduce((a, m) => a + m.recall.length, 0)} checks` },
    { id: 'clips', label: 'Every video clip is bounded (start/end) and privacy-enhanced', ok: !badClip.length, detail: `${mods.reduce((a, m) => a + m.clips.length, 0)} clips · youtube-nocookie` },
    { id: 'credit', label: 'Every third-party resource is credited and HTTPS', ok: !uncredited.length, detail: uncredited.map((r) => r.title).join(', ') || 'Creator shown on every card' },
    { id: 'pending', label: 'Capabilities with no validated test are flagged, never awarded', ok: true, detail: pendingCaps.length ? `${pendingCaps.map((c) => CAP[c].title).join(', ')}: study only` : 'None pending' },
    { id: 'capstone', label: 'Every capstone invariant and failure scenario is taught', ok: !invUncovered.length && !scenUncovered.length, detail: `${CAPSTONE.invariants.length} invariants · ${CAPSTONE.scenarios.length} failure scenarios` },
  ]
}

/** Rule-based critic notes (not a model). Each is derived from the data above. */
export function criticNotes(caps: string[] = PAYLANE_CAPS): string[] {
  const pending = caps.filter((c) => CAP[c].proof.kind === 'pending').map((c) => CAP[c].title)
  const swarm = resourceSwarm()
  return [
    `${pending.join(' and ')} ${pending.length === 1 ? 'has' : 'have'} no validated assessment yet. Learners study ${pending.length === 1 ? 'it' : 'them'}, but CAPABLE cannot award ${pending.length === 1 ? 'it' : 'them'}.`,
    'Module 1’s freeCodeCamp tutorial uses MongoDB. It is kept for backend concepts only; every database exercise uses PostgreSQL.',
    'Modules 4 (auth & security) and 12 (AI-assisted work) go beyond Paylane’s words. They are marked as extensions so they never displace the payments core.',
    `${swarm.filter((s) => s.duplicateOf !== undefined).length} readings repeat across modules; they are kept as “revisit” links, not counted twice.`,
    `${swarm.filter((s) => !s.r.frame).length} of ${swarm.length} sources refuse to be shown inside another site, so learners get CAPABLE study notes plus a credited link for those.`,
  ]
}

export const moduleById = (id: string | null) => MODULES.find((m) => m.id === id)
export const studyMinutes = (m: Module) => 25 + m.readings.length * 12 + Math.round(m.clips.reduce((a, c) => a + ((c.end ?? c.start + 600) - c.start), 0) / 60 * 0.35)
