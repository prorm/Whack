# CAPABLE v2 — Build Plan

**Status:** draft for approval (1 Dec 2026). **Inputs:** [SRS.md](SRS.md), [TRACEABILITY.md](TRACEABILITY.md), the build prompt, and the decisions below. No application code changes until this plan is approved.

## 0. Decisions already made

| Topic | Decision (30 Nov 2026) |
| --- | --- |
| Requirements baseline | `docs/SRS.md`, as you supplied it |
| AI in labs | A **real-model AI teammate in chat first**: it reads the incident's files, logs and data and answers the learner. **Agent mode** (the AI runs tools and proposes changes, the learner approves each one) comes later, after the isolated runner exists. Grading is code only. |
| AI provider | **Provider-agnostic gateway, with Gemini first** (the existing Vertex setup and CostLedger). A second provider makes the exam's "a second model solves it" gate truly independent. |
| Hosting | Compared in §4. You choose at approval. |

## 1. What we are building

Today CAPABLE is a well-tested prototype on a single device. It has 37 hand-written capabilities, four labs, a scripted AI, and answers that ship in the public bundle. v2 makes it something you can publish. Its core is a **Work Sim**: a simulated company incident the learner solves *with* an AI teammate, graded only by hidden code checks.

```
Employer describes the work (typed or spoken)
  → AI-assisted Work Compiler proposes tasks · capabilities · evidence (each quoted or marked "inferred")
  → Employer confirms or edits → curator approves new capabilities or merges them → shared graph (Postgres)
  → Career GPS: the shortest credible path from what the learner has proven
  → Each path step is a Work Sim; Read / Watch / AI Lesson are optional help attached to it
  → Practise the Sim with the AI teammate (the real model, plus one pre-tested planted wrong suggestion)
  → Prove it on an unseen, frozen exam in an OS-isolated runner (no network, ~4 s, hidden checks)
  → Mistakes become ~30 s reels on days 1 / 3 / 7 / 21
  → Signed receipt (owned by the account) → shared with chosen employers → proven / missing per requirement
  → Requirement changes → only the delta is added, and earlier proof still counts
```

### 1.1 The Work Sim (your "simulated company problem, solved with AI")

A Work Sim is one frozen, versioned package. Every company is fictional and labelled **DEMO**.

| Part | Example: *Paylane (DEMO): refunds credited twice after a gateway retry change* | Where it lives |
| --- | --- | --- |
| Brief | A message from the (fictional) payments lead, the ticket, the business impact and an SLA timer | Learner view |
| Workspace | Six service files, recent logs, a small orders/refunds table, a README | Learner view |
| Tools | Run the visible tests, search the logs, query the table, take a meter reading (trades) | Run in the runner |
| AI teammate | A real model with **read-only** tools on the workspace and the visible tests. It never sees hidden checks, the reference answer or the vault. | Model gateway |
| Planted suggestion | A wrong patch drafted in the foundry, **tested before freezing** to pass every visible test and fail at least one hidden check. It is surfaced as the teammate's proposal at a fixed trigger. The lab rules say every trial contains at least one; the receipt shows which one it was. | Vault (server only) |
| Hidden checks | e.g. valid refund accepted · over-refund rejected (422) · partial refunds add up · capture still credited once · retries idempotent · no regression | Vault (server only) |
| Grade (code) | Hidden checks pass on the submitted workspace; the planted patch was not shipped; the test the learner names really fails on the planted patch and passes on their fix | Runner + grader |
| Receipt | Exam version and hash, submission, every check, run conditions, the redacted AI transcript as **context only**, and the trust level | Signed by the server |

Trades and data Sims follow the same pattern. DataLab gets a ledger and a query tool. TradeLab gets a circuit and meter served **online** by the server, because the fault must stay hidden. Self-entered real-world measurements are marked *unverified* until a human or a trusted device confirms them.

## 2. Architecture

```
┌──────────────┐  HTTPS   ┌───────────────────────────── api (Node 22, TypeScript, Fastify) ───────────────────────────┐
│ app/ (PWA)   │ ───────► │ auth · roles · graph · compiler · path · sims · exams · resources · receipts · billing · audit │
│ IndexedDB    │          └───┬────────────────┬──────────────────┬───────────────────┬───────────────────────────────┘
│ outbox       │              │                │                  │                   │
└──────────────┘        ┌─────▼─────┐   ┌──────▼──────┐    ┌──────▼───────┐    ┌──────▼─────────┐
                        │ Postgres  │   │ worker      │    │ model gateway│    │ runner service │ (Linux only)
                        │ + pg-boss │◄──│ (pg-boss)   │    │ Gemini │ 2nd │    │ Docker + gVisor│
                        └───────────┘   └─────────────┘    │ redaction    │    │ no network     │
                                                           │ CostLedger   │    └────────────────┘
   secrets: signing key (file/env, not in DB)  ·  vault: private exam store (outside this repo)
```

| Choice | Reason | Considered instead |
| --- | --- | --- |
| **Postgres 16+** with plain SQL migrations (Kysely migrator) | Multi-device, concurrent writers, JSONB for receipts, triggers for an append-only audit log, a job queue in the same database, managed hosting widely available | SQLite + Litestream: simpler, but one writer and a weak fit for the 1,100-application load and separate workers |
| **pg-boss** job queue | Runs inside Postgres, so there's no Redis to operate. Retries, scheduling, singleton jobs | BullMQ (needs Redis) |
| **Fastify + Zod** | Schema validation on every route, rate-limit and cookie plugins, a clean place to enforce permissions | Keep raw `node:http`: no validation or rate-limit layer |
| **TypeScript run by Node directly** | The repo already runs `.ts` with Node 22 type stripping (all 107 tests do), so there's no build step for the server | tsx/esbuild |
| **Sessions in Postgres + email magic link + passkeys** (`@simplewebauthn/server`) | No third-party identity lock-in. Passkeys need no provider. Email needs one sending provider. In dev, the magic link is printed to the console (clearly labelled) | Clerk/Auth0/Supabase Auth: faster, but a vendor holds your learners' identities |
| **Signing key outside the DB** (`CAPABLE_SIGNING_KEY_FILE`), public **keyring** table | Losing the DB can't forge or orphan receipts; keys can rotate | KMS (later, once on a cloud with KMS) |
| **Private vault** (a private Git repo checked out at `VAULT_DIR`) | The repo is public. References, hidden checks, generators and planted patches must never be in it or in the bundle | Object storage bucket (fine too, but no review history) |
| **Provider-agnostic model gateway** | Same budget and redaction for every call. A second provider for exam gates. A labelled `ScriptedProvider` **test double** for tests | Calling Gemini directly from each feature (today's pattern) |

**Repo layout after Phase 1** (the old `scripts/capable_server.mjs` stays until cutover):

```
app/                 React PWA (existing)
packages/shared/     pure TS used by app and server: types, practice graders, visible tests, path, graph logic
server/src/          api + worker entry points, one folder per domain, migrations/
runner/              runner image, sandbox entry, attack tests (Linux; CI on GitHub Actions ubuntu)
vault.example/       obviously fake exam packages + JSON schema (the real vault is private)
e2e/                 Playwright suites (Playwright becomes a declared devDependency)
```

## 3. Data model (Postgres)

| Area | Tables (main columns) |
| --- | --- |
| Identity | `accounts`(id, email, name, locale, created_at, deleted_at) · `passkeys` · `sessions`(id hash, account, expires) · `memberships`(account, org, role) · `orgs`(id, name, kind, **demo bool**) · `consents`(account, purpose, granted_at, withdrawn_at) |
| Graph | `capabilities`(id, title, domain, status *active·proposed·merged*, merged_into, hazardous, in_person_only, effort_hours, effort_source) · `capability_aliases` · `capability_prereqs`(cap, prereq, reason) · `evidence_specs`(cap, level, description, assessment_kind) |
| Demand | `requirements`(id, org, role_title, status *draft·confirmed·published*, version, source *typed·spoken*) · `requirement_versions`(text, at) · `requirement_items`(req_version, capability, kind *stated·inferred*, **quote**, reason, required_level, branch) · `compile_runs`(provider, model, prompt_version, output_hash, valid, cost) |
| Learning | `paths`(account, requirement_version, steps jsonb, computed_at) · `attempts`(id, account, sim/exam, mode *practice·proof*, idempotency_key **unique**, submission_ref, status) · `check_results`(attempt, check_id, capability_ids, pass, public_detail) · `mistakes`(attempt, check_id, concept, what_went_wrong) · `recall_schedule`(account, mistake/concept, step, due_at, mastered_at) |
| Exams | `exams`(id, family, version, capabilities, status *draft·machine_checked·verified*, content_hash, vault_ref, frozen_at, approved_by) · `exam_gate_runs`(exam, gate, pass, detail) · `exam_assignments`(account, exam, issued_at) **unique (account, exam)** |
| AI | `ai_sessions`(attempt, provider, model, cost) · `ai_messages`(session, role, content_redacted, redactions jsonb, planted bool) |
| Proof | `receipts`(id, attempt, account, payload jsonb, key_id, signature, trust_level) · `signing_keys`(key_id, public_key, created_at, retired_at) · `shares`(receipt, audience *link·org*, org, token_hash, revoked_at) · `evidence_reviews`(attempt, reviewer, evidence_fingerprint, decision, checklist) |
| Resources (Phase 4) | `sources` · `resources` · `resource_skills` · `video_segments` · `reviews` (curator decisions on resources) · `fetch_jobs` · `resource_reports`, as named in the build prompt. Expert review of attempts is `evidence_reviews` so the names don't clash. |
| Platform | `audit_log`(seq, prev_hash, hash, actor, action, subject, at; a trigger blocks UPDATE and DELETE) · `api_keys`(org, hash, scopes, rate) · `idempotency_keys` · test-mode billing tables · `export_jobs` · `deletion_requests` |

Existing SQLite trials and receipts are imported under their device token. A learner **claims** them by signing in on that device, since the token proves possession. Today's signing key moves into the secret file and its public key into the keyring, so every existing receipt still verifies.

## 4. Hosting: options (you pick)

The runner needs a Linux kernel with a container runtime that can drop the network completely. That rules out serverless hosts for the runner.

| | A. One Linux VPS (recommended for the pilot) | B. Fly.io | C. PaaS + hosted sandbox API |
| --- | --- | --- | --- |
| Shape | Docker Compose: Caddy (TLS), api, worker, runner (Docker + **gVisor `runsc`**, `--network=none`), Postgres, nightly backups to object storage | api and worker Machines, Fly Managed Postgres, runner Machines (Firecracker microVMs) | Render/Railway for the api; a vendor sandbox (e.g. e2b, Modal, Render Sandboxes) for runs |
| Isolation proof | Strong and testable: gVisor plus `--network=none --read-only --pids-limit --memory --cpus --user 65534 --cap-drop ALL`, all checked by attack tests in CI | microVM per Machine is strong, but **turning off networking for a Machine needs checking** | Depends on the vendor. Network-off and limits **need checking** |
| Cost, as I could find it (secondary sources: verify) | ~€6–15/mo VPS (Hetzner CPX22 listed at €6.49) + storage | shared-cpu-1x 256 MB at $2.19/mo from 1 Oct 2026; Managed Postgres Basic reported at ~$38/mo | PaaS ~$7–25/mo plus per-run sandbox fees |
| Ops burden | You patch the box (I'll script it) | Low | Low, but two vendors |

**Recommendation:** start with **A** for development and the pilot. The runner sits behind a `Runner` interface, so moving it to B or C later is a configuration change. On your Windows machine the local runner is a **labelled dev double** (the current Node child process). The real isolation tests run in Linux CI.

## 5. Security model

1. **Nothing secret in the client or the repo.** A vault loader validates each package against a schema and a manifest hash. Every vault package carries a unique *canary* string. A CI check fails if any canary appears in `app/dist`, in an API response to a learner, or in logs.
2. **Exams never seen twice.** `exam_assignments` is unique per (account, exam). If no unseen exam is left, the API says so instead of reusing one.
3. **Runner limits**, each with an attack test: network (raw socket, DNS, HTTP to a metadata IP), files (write outside tmpfs, read `/etc`, `/proc/self/environ`), processes (fork bomb hits the pids limit), memory (allocation loop hits the cgroup limit), CPU (busy loop killed at about 4 s), output (huge stdout truncated), code generation (`eval`, `Function`, `vm` from learner code blocked), root (the process is uid 65534). AI-written code (generators, references, planted patches) runs **only** in the runner.
4. **Redaction gate** before any model call *and* before storage: API keys and tokens (cloud key formats, PEM, JWT, high-entropy strings near words like *key/secret/token*), passwords in URLs, and Indian PII (mobile numbers, card numbers checked with Luhn, Aadhaar checked with Verhoeff, PAN, UPI IDs, IFSC + account). It blocks and explains rather than silently masking. Photos are run through local OCR (tesseract.js) and the same detectors, and their EXIF data is stripped. **Stated limit:** handwriting, low-resolution text and unusual formats can slip through, and the UI says so.
5. **Employer text is data.** It is wrapped in delimiters with a strict output schema. Every quote must be an **exact substring** of the employer text (checked by code), so injected instructions can't add capabilities or award anything.
6. **Permissions** live in one policy module. A matrix test runs every route against every role (learner, employer, curator, expert reviewer, admin, anonymous).
7. **Fetching outside URLs (Phase 4).** Resolve DNS and refuse private, loopback, link-local, carrier-grade NAT, unique-local and metadata addresses. Pin the resolved IP for the connection. Re-check on every redirect (max 3). 2 MB cap, content-type allow-list, 8 s timeout, an honest user agent, `robots.txt` honoured and cached, per-host rate limit with backoff. HTML sanitised with a strict allow-list, and no scripts, styles or iframes from fetched pages.

## 6. Phases

Each phase runs on its own branch off `capable-v2` with small commits. After each phase I run unit tests, lint, build and the browser suites, update TRACEABILITY.md, and report what passed, failed and is blocked. Nothing is pushed or deployed without asking.

### Phase 0: Integrity (S–M)
1. A failing test first for each bug, then the fix:
   - **Negation (bug 1):** scope-aware negation in the deterministic compiler. It covers "do not need / don't need / no X required / without X / X is not needed / not looking for X" and the Hindi "की ज़रूरत नहीं". "X is a plus" becomes *optional*, not required. Tests include paraphrases and a negated list ("Docker or Linux").
   - **Reference in the bundle (bug 2) and hidden checks in the bundle (A1):** split `codelab.ts` into public practice code (the practice variant, visible tests, harness) and server-only modules. Retire the burned variants from proof use (practice only) and load verified incidents from the vault (`vault.example` in tests). Add the canary bundle scan.
   - **Forged quick-checks (bug 3):** quick-checks get server-issued tickets, the same as lab trials. `/api/proof/share` only accepts records bound to a ticket this device holds, and a seed chosen by the client is rejected. The forgery script becomes a regression test and must get 4xx.
   - **Arena and Solar seeds (bug 4):** verified Arena trials are simulated **on the server**: each measurement is a request answered from the hidden fault and logged. Verified Solar tickets send only the givens, and the client grader is removed from the verified flow. Practice stays fully offline.
   - **Over-awarding (bug 5):** each hidden check is tagged with the capabilities it really tests. A capability is awarded only if every check tagged with it passes and at least *n* checks cover it. Result: CodeLab awards `api-debugging` plus the incident's own concept. `regression-testing`, `log-analysis` and `incident-response` stay unawarded until an assessment tests them (log pinning becomes a graded check, the report goes to human review).
   - **SQL "Live" (bug 6):** the registry shows each *capability's* proof status, not its lab's.
   - **Missing reels (bug 7):** a media manifest (path, SHA-256, size) is committed, and `npm run media:fetch` downloads from release assets or object storage. The build fails if a precached file is missing. (You choose the host.)
   - **Browser tests (bug 8):** add Playwright as a devDependency, an `npm run test:e2e` script, and a GitHub Actions workflow running unit + lint + build + e2e.
2. **Done when:** no answers, seeds or canaries appear in client responses or `dist`; the forgery script is rejected; negation tests pass; all browser tests pass in CI.

### Phase 1: Platform (L)
Postgres plus migrations, `server/` on Fastify, sign-in (magic link + passkeys), the five roles enforced on the server, and the permission matrix test. Requirements, graph, progress, mistakes, recall schedule, receipts and shares move to the server. The receipt is owned by an account, with audience choice (a link, or specific orgs) and one-tap revoke. The signing key moves to a secret file with a keyring. pg-boss is wired up. The client outbox in IndexedDB uses idempotency keys, so a retry never creates a duplicate submission (tested with forced double-sends and offline→online). Devices claim existing receipts.
**Done when:** an employer publishes on one device, a learner sees it on another (Playwright, two browser contexts, two accounts), and the permission tests pass.

### Phase 2: Work Compiler, graph, path, delta (L)
- The **model compiler** returns a schema-validated proposal. For each task: text + quote. For each capability: an existing id *or* a proposed new one with title, quote, required evidence and level. For inferred prerequisites: `inferred: true` plus a reason. Negation and optional status are explicit fields. Any proposal whose quote isn't a substring is dropped. The deterministic compiler stays as a cross-check and offline fallback, **labelled as such**. It is never a silent stand-in for the model.
- **Employer confirm/edit** screen, then a **curator** queue (approve, merge duplicates, reject with a reason). Proposed capabilities stay *awaiting validation*. Employer-specific branches and evidence specs.
- **Curriculum assembly:** a course is built from capability → Work Sims + resources + lesson, not written by hand per requirement.
- **Career GPS definition.** *Satisfied* = proven capabilities plus all their prerequisites (treated as satisfied for planning, never awarded). *Needed* = the prerequisite closure of the target's required capabilities, minus the satisfied ones. **Shortest** = the smallest needed set, i.e. least total stated effort, since every needed step is unavoidable. The order is prerequisite-first, then the step that unblocks the most targets, then lower effort. Each step shows *why* (the target and the prerequisite chain) and its effort source. Proven steps show as *skipped · proven* with their receipt. Pending steps show as *learn now, proof awaiting validation*.
- **Market Delta** on database capabilities, including newly approved ones. Earlier proof is kept.
- **Done when:** tests pass for paraphrases, negation, vague input ("someone good with computers" → honest *unclear* plus clarifying questions), prompt injection, unrelated fields, and four roles: **full-stack, payments, solar technician, chef**. The chef role should mostly come back as *proposed / awaiting validation*, which is the honest answer. Tests use a labelled test-double provider; one separate live Gemini check runs under the budget cap.

### Phase 3: Unseen proof and Exam Foundry (L)
- The **runner service** (§4 option chosen) with every attack test in §5.3.
- **Foundry:** the AI drafts a Work Sim package (brief, broken starter, reference, hidden checks, ≥3 wrong answers, one planted teammate patch, an input generator). Gates, all code: reference passes · starter fails · every wrong answer fails · the planted patch passes visible and fails hidden · a *visible-tests-only* shortcut fails · a second independent correct answer passes · the second model solves it from the learner view alone · 20 identical reruns give identical results · fresh seeds work · leak scan is clean. Every gate result is stored.
- JavaScript functions and services first, then SQL (SQLite inside the runner). Anything else is refused with a reason.
- States: Draft → **Machine-checked** (practice and *provisional* evidence only, shown that way) → **Verified** (a named human expert approved it). Exams are frozen and versioned by content hash. No AI call at grading time.
- A human review queue for written, communication and hands-on capabilities (incident reports, customer explanations, site practicals).
- **Done when:** one JS and one SQL family each reach Machine-checked through the gates, end to end, and a reviewer account can promote one to Verified. (A real expert has to do the real promotion.)

### Phase 4: Learning through blogs and YouTube (L)
- On each path step the learner can switch freely between **Read · Watch · AI Lesson** tabs (existing lessons are reused, otherwise "Not available yet"), then the same Practise → Prove → Revise.
- **Blog adapters**, in order of preference: official APIs → RSS/Atom → openly licensed repositories or dumps → allow-listed fetching. Each source is recorded in `sources`: access method, terms link, licence, whether full text may be shown, attribution, rate limit. Full text in our reader **only** when the licence allows it (e.g. MDN text CC BY-SA 2.5+, with author, link, licence, share-alike note and a change note; code and images checked separately). Otherwise: title, author, our own summary and a button to the original. A frame only if the site's headers allow it. No Reddit or LinkedIn scraping; users can submit those links as recommendation notes.
- **YouTube:** the official Data API v3 with a server-side `YOUTUBE_API_KEY`. Searches are built from capability, level, language and version, and cached. `videos.list` filters out unavailable, non-embeddable and mismatched videos. A **curator watches, confirms, sets start/end** and approves; chapter times from the description pre-fill the segment but must be confirmed. Playback uses the official embedded player with start/end, with no overlays, no hidden ads or branding, and no offline caching. A refresh/delete job runs within 30 days. Clear messages for quota exhaustion, deleted videos and disabled embedding. No comments, no scores, no rankings built from statistics.
- **Curator screen:** capability → find candidates → preview → edit tags/segment → approve or reject with a reason. Learner reports go to a queue. Curator choices rank first. Nothing reaches learners before approval.
- **Content load:** I find real candidates for the full-stack and payments paths. **You or your team approve them**; I can't act as the human reviewer.
- **Done when:** a learner opens an approved blog and plays an approved segment inside the site, switches formats and reaches the same task. Tests cover disallowed licences, unsafe URLs (including DNS rebinding and redirects), malicious HTML, quota errors and removed videos (using fixtures, plus one live check).

### Phase 5: Practice, reels, AI teammate (L)
- **Mistakes:** attempt, failed check, concept and what went wrong, all derived by code. A **~30 s reel** per mistake from reviewed templates. For an *active* exam only the concept-level template is used (no hidden inputs or answers); practice attempts may show their own details.
- **Schedule 1 / 3 / 7 / 21** (day 60 as an optional booster). **Mastery rule (to be documented in `docs/MASTERY.md`):** correct recall at the day-7 and day-21 steps *and* a pass on a fresh practice check tagged with that concept; a miss resets to day 1. Works the same after Read, Watch or AI Lesson.
- **AI teammate (chat mode)** in every lab with validated checks: CodeLab, DataLab, Solar, Arena/trades. Read-only tools, a redaction gate, per-session and per-day token caps, and the planted pre-tested wrong suggestion (§1.1). Logs, code or a photo can be accepted as a brief.
- Catch, correct and the named test or measurement are graded by code. The transcript goes on the receipt as context only.
- Labs for data, solar and electrical accept real measurements, marked *unverified* until a human or trusted device confirms them.
- **Agent mode (next, behind a flag):** the teammate can run tools and propose diffs in the runner, and the learner approves or rejects each one. The grade also records whether the learner rejected the planted change.

### Phase 6: Receipts, employers, surfaces (L)
- Receipt v2: exam version and hash, the submission, every check, run conditions (runner image digest, limits, Node version), trust level.
- Employer view: proven / missing per requirement with evidence, **no total score**. One proof applies wherever the same capability and level are required.
- **Verification API:** name-blind (a pseudonymous subject id per org), org API keys, append-only hash-chained `audit_log`, rate limits, OpenAPI docs.
- AI Pair seats and organisation management. i18n catalogues for **en / hi / kn**, with a coverage report (incomplete coverage is reported, not hidden). A voice-first flow. Offline-first core learning plus queued verification. Blogs saved offline only when the licence allows; YouTube needs a connection.
- **Basic phones:** define target devices. Propose SMS (reminders, recall questions, receipt check codes) and IVR (voice viva and recall). Needs a provider and, in India, DLT template registration, so this is **Blocked** until then. A smartphone page is never labelled basic-phone support.
- **Billing in test mode only:** per verified shortlist, enterprise licences, college outcome subscriptions (on consented, privacy-protected aggregates). A test guarantees no learner route can create a charge (DR-1).
- **Load test:** 1,100 applications to one role on the chosen host, with p50/p95, error rate and DB load reported as measured.
- Account export, deletion, consent controls. Questions about minors and sensitive data come to you (§9).

### Final acceptance (automated, Playwright)
Employer describes the need → confirms capabilities → another account sees it → gets a path → reads or watches → practises with the teammate → takes an unseen exam → fails one concept → gets a reel → passes another unseen exam → shares the receipt → employer sees proven and missing → learner revokes → access stops (410) → the requirement changes → only the delta is added. It runs with **labelled test doubles** (scripted provider, YouTube fixture, CI runner). Each real integration gets its own live check (`npm run live:gemini|youtube|runner|email`), each one capped.

## 7. Keys, accounts and services needed

| Need | Used for | Without it |
| --- | --- | --- |
| Postgres | Everything from Phase 1 | Local Docker is fine for development |
| Hosting account + domain (§4) | Deploy, load test, runner | Phases 3 and 6 isolation and load are Blocked at "CI only" |
| Gemini / Vertex (you have it) | Compiler, teammate, foundry drafts | **Your cap is needed** (current app cap: $4.75 cumulative) |
| Second model provider key (Anthropic or OpenAI) | Independent exam gate; optional teammate | That gate is **Blocked**, so exams can't reach Machine-checked honestly |
| Private vault repo | Exams, hidden checks, references | Only `vault.example` exists, so there's no real proof |
| `YOUTUBE_API_KEY` | Phase 4 Watch tab | Watch is Blocked; paste-a-link curation still works |
| Email sending provider | Magic-link sign-in | Passkeys only, and the dev console link |
| ElevenLabs (you have it, optional) | Voice-first, viva, narration | Typed fallback |
| Stripe or Razorpay **test** keys | DR-2/3/4 | Blocked |
| SMS/IVR provider (+ DLT) | Basic phone | Blocked |
| People: curators, expert reviewers, real employers, real devices | Approving resources and exams, pilots, device tests | Never faked; stays Blocked |

## 8. Conflicts and trade-offs to decide

1. **Offline verification vs hidden state (NFR-9 vs FR-5.2).** If an exam's fault lives on the device, it can be extracted. Proposal: practice stays fully offline. Verified trials with hidden state need a connection per step (each meter reading or test run goes to the server). Only the final submission is queued offline.
2. **The planted suggestion is honest because it is disclosed.** The rules say every trial contains at least one planted wrong suggestion, and the receipt names it afterwards. The model is told to defend its earlier proposal "as a confident teammate would" but is never given hidden checks.
3. **YouTube quota.** The current official page lists a default of **100 `search.list` calls per day** (separate from 10,000 units). The quota table elsewhere says 100 units per call. Either way, discovery must be curator-driven and cached; learners can't trigger live searches at scale. I'll confirm in your Cloud console.
4. **YouTube derived data.** The developer policies forbid creating new or derived metrics from API data, except for audited analytics clients. An *AI relevance helper for curators* is risky under that. Proposal: the AI only reads title and description when a curator clicks, the result is shown to that curator and **not stored**, and nothing is ranked by it. Or we skip it.
5. **FR-3.5 "real work, not videos"** stays true: a path step is always a Work Sim, and Read / Watch are optional help on it.
6. **AI and public formulas.** Any computational task whose answer follows from visible givens can be answered by an outside AI. Trust levels say what was checked (*machine-checked ≠ identity-verified*). The AI-Pair format, viva and human review add the judgement signal. Proctoring is out of scope.
7. **Uncommitted work.** 27 modified files are in your working tree. Proposal: commit them as-is as the first commit on `capable-v2` ("snapshot before rebuild"), so nothing is lost and `main` is untouched.

## 9. Risks and open questions

| Risk | Mitigation |
| --- | --- |
| Sandbox escape | gVisor + `--network=none` + no root + limits, attack tests in CI, the runner on its own host or VM in production |
| Exam leakage by repetition or sharing | One exam per account, a large generated pool, canaries, retiring leaked families |
| AI cost overrun | Every call goes through the ledger, with per-feature, per-session and per-day caps, and paid calls are refused past the cap |
| Content licence mistakes | Link-out by default; full text only with a recorded licence; curator approval; re-check job |
| YouTube policy changes | Use only official endpoints, refresh within 30 days, record sources and dates |
| **Minors** (ITI learners can be under 18) | **For you or counsel:** India's DPDP Act requires verifiable parental consent for children's data. Until decided, sign-up asks for age confirmation and accounts under 18 are blocked |
| Sensitive data | No Aadhaar, caste, health or disability collection; the redaction gate; deletion and export |
| Single VPS availability | Backups + restore drill; move to option B or C when there are real users |

## 10. Rough running costs (to be replaced by measured numbers)

Pilot on option A: VPS ~€6–15/mo + backups ~€1–5/mo. Models: measured per feature through the ledger in Phase 2. Every model call has a hard cap, and you set the monthly ceiling. YouTube Data API: no fee within quota. Email, SMS and billing providers: per-use fees, checked when chosen. All figures will be checked against official pricing pages before you're asked to spend.

## 11. Approval checklist

- [ ] Plan approved (or changes listed)
- [ ] Commit the 27 working-tree files as a snapshot on `capable-v2`?
- [ ] Hosting: **A** (recommended), B or C
- [ ] Second provider (Anthropic or OpenAI) and the key, plus the AI budget cap for Phases 0–3
- [ ] Create a private vault repo? (I need your OK to run `gh repo create … --private`)
- [ ] Media host for reels (GitHub release assets or object storage)
- [ ] Email provider now, or passkeys only to start
- [ ] YouTube AI relevance helper: transient-only, or skip
- [ ] Minors policy until counsel decides (block under 18?)
