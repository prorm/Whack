# CAPABLE X Intelligence requirements matrix

This matrix covers the Agent 1 brief, the Courses and Assessment SRS files, and the 32 frozen-contract readiness scenarios. Agent 1 verification applies to its standalone module. Agent 2 owns the platform shell, learner, mentor, grading, evidence, invitations, and consent.

**Implemented** records source-level delivery. **Partial** identifies remaining behavior. **Platform** identifies a platform-owned dependency. **Deferred** identifies a missing optional or live-only capability. The readiness table separately records executed acceptance evidence.

## Courses SRS v0.1

| Requirement | Status | Implementation and verification |
| --- | --- | --- |
| FR-AGT-01–04 | Partial | Deterministic compiler validates typed inputs and exact source offsets. Vertex response schema, prompt version, and bounded retries exist. PostgreSQL records curriculum runs and artifact provenance. Other modules have limited run coverage. See compiler and provider tests. |
| FR-AGT-05–06 | Implemented | Provider reservations enforce configured caps. Both browser and server use shared redaction. The compiler flags instruction-like source. The optional provider receives sanitized text and a constrained response contract. See compiler and provider tests. |
| FR-AGT-07–09 | Partial | Versioned semantic settings, injectable transport, pipeline switch, and semantic switch exist. There is no per-agent control surface for all A1–A13 agents. |
| FR-REQ-01–03 | Implemented | Each explicit requirement carries an exact UTF-16 quote. Related and unsupported concepts, including caching or JWT without a matching registry identifier, remain pending. Prerequisites use canonical registry edges and independent rationale. See compiler tests. |
| FR-REQ-04–06 | Partial | Detects explicit and prerequisite conflicts, normalizes repeated conjunctions, and handles the backend terms through mappings or pending suggestions. G1 confirms and edits priority and level. Structured merge, split, and delete are available by editing the original source and recompiling. A validated semantic proposal can be selected and edited at G1. Vague-phrasing coverage is limited. |
| FR-CUR-01–05 | Implemented | Builds versioned learning units from actual role requirements and approved assessment metadata. Includes capped duration, dependency order, practice, private checkpoints, and a work-sample capstone. Unknown requirements receive learning-only units. See compiler and persistence tests. |
| FR-CUR-06–07 | Partial | Canonical shared foundations and stable content references are available. Persisted course snapshots contain their own placements. Learner diagnostic skips and pacing depend on Agent 2. |
| FR-VAL-01–03, FR-VAL-05 | Implemented | Validates must-have coverage, dependency order, stable and unique identifiers, unit and module duration, routes, assessment IDs, and separation of keys. Existing lesson playback is referenced by route. See compiler tests. |
| FR-VAL-04, FR-VAL-06 | Partial | Deterministic verification covers the payments examples and storyboard figures. No general model-generated example verifier or automated critique loop is integrated. |
| FR-QRY-01–02 | Partial | Objective-led source queries, source budgets, cache and configured playlist preference exist. Course pipeline does not automatically schedule paid or external discovery. |
| FR-SCT-01–05 | Partial | Provider modules support official endpoints, metadata normalization, attribution checks, quota, conditional cache and local fixtures. Live API and feed conformance are separate from fixture verification. |
| FR-EVL-01–04 | Partial | Evaluator rejects unsuitable entries and ranks complete metadata with rationale. Admin can select a scored draft through G3. Reviewer calibration and measured top-three quality are deferred. |
| FR-NOT-01–04 | Partial | Offline notes can be written from reviewer-supplied observations with length and attribution limits. Live articles and claims-to-source checking require live discovery and review. |
| FR-CHK-01–03 | Partial | Private per-unit checkpoints include recall, a misconception distractor, confidence prompts, feedback, and an alternate order. G3 reviews the practice material. Candidate-level checkpoints and full item-to-objective tagging are incomplete. |
| FR-CHK-04 | Platform | Item attempt analytics require Agent 2 progress records. |
| FR-YT-01–05 | Partial | Configured YouTube discovery uses playlist first, details batching, cache, quota, and filtering. Segment authoring and live embed validation remain unverified. |
| FR-YT-06–09, FR-YT-11–12 | Platform / deferred | Learner player and policy links belong to Agent 2. Nightly verification, learner notifications, telemetry, and refresh scheduling remain deferred. |
| FR-YT-10 | Implemented | Source adapters consume metadata without fetching third-party transcripts or media. |
| FR-DEV-01–04 | Partial | DEV discovery and canonical attribution use official metadata with a request budget. A public smoke returned seven metadata results. Complete analytics fields and production verification remain separate. |
| FR-HSH-01–04 | Partial | Hashnode publication search, metadata, bounded pagination and cache are present. A public smoke returned ten metadata results with language unavailable. The evaluator requires a verified language. |
| FR-FCC-01–03 | Partial | RSS candidates require resolvable author credit. A public RSS smoke found one matching record with missing creator profile, language, and duration. Publication reuse review remains external. |
| FR-ATT-01–05, FR-ATT-09 | Partial | Catalog and fixtures preserve creator, source, route, licence state and provenance. Full watch and read cards and live playback policy checks depend on the learner integration. |
| FR-ATT-06–08 | Partial | Admin delisting and persistent URL opt-out are supported. A public intake form, acknowledgement, SLA monitoring and nightly audits are absent. |
| FR-LRN-01–10, FR-LRN-11–14 | Platform / partial | Published role/course data, objectives, durations, practice routes, versioning and preview reset are available. The learner shell, diagnostics, progress, lane selection, private notes, language options and onboarding are Agent 2 responsibilities. Employer and Admin responsive checks are tracked below. |
| FR-AIV-01–04, FR-AIV-07 | Partial | Includes a deterministic local storyboard with line IDs, scenes, captions and verified payments arithmetic. No automatic per-unit video generation or general render QA. |
| FR-AIV-05–06, FR-AIV-08–13 | Deferred / platform | ElevenLabs synthesis and transcription are disabled. Narration, rendered MP4, autoplay player integration, replacement scheduling and optional avatar are outside the standalone verified flow. |
| FR-CKP-01–06 | Platform / partial | A supplies server-only keys and practice variants. Agent 2 owns attempts, calibration, pass rules, review scheduling, feedback presentation and notes. |
| FR-ASM-01–06 | Platform / partial | A consumes core assessment validation and supplies references to approved metadata. Agent 2 owns evidence, trial lifecycle, grading, reports and the learner AI Pair workflow. |
| FR-ASM-07 | Implemented | Work sample capstone is a data-defined course unit with requirements, dependencies and a checkpoint. It has no verified grade slot without approved core metadata. |
| FR-REV-01–07, FR-COM-01–10 | Platform | Agent 2 owns review scheduling, review logs, community state, outcomes, voting and privacy. The existing app has revision reels and the legacy fixed ladder. |
| FR-DSH-01–04 | Partial | Real Employer and Admin views use role-checked API data. Candidates, invitations, users, audit and analytics depend on Agent 2. Preview coverage is tracked separately from the four-role shell. |
| FR-AST-01–04 | Partial | Curriculum attaches approved fixture metadata and identifies pending authoring opportunities. The offline CLI checks approved payment templates against reference and known-wrong answers. Independently locked new item families and pilot calibration remain platform work. |
| FR-ORC-01–05, FR-ORC-08 | Partial | Durable curriculum job, leases, retry backoff, manual controls, feature switches and review records exist. Per-stage source/media orchestration and review SLA reminders remain incomplete. |
| FR-ORC-06–07 | Partial | Computes real drift, keeps unit IDs stable, and gates an atomic publication swap with versioned historic reads. Learner pinning, migration acceptance and proof compatibility depend on Agent 2. |
| FR-COA-01–03 | Partial | Rate-limited deterministic fallback reads published units and declines unseen materials. No conversation history or learner daily planner. |
| FR-MOD-01 | Partial | Advisory classification utility exists. Agent 2 owns the community and human decision workflow. |

## Assessment and Testing SRS v0.1

| Requirement | Status | Implementation and verification |
| --- | --- | --- |
| FR-1–5 | Platform | Agents A and B share public metadata and practice interfaces. B owns issue, time box, worker, deterministic grade and signing. Existing server implementations remain present. |
| FR-6–8 | Partial / platform | A does not link pending or supervised capabilities as proof. A projects approved test IDs and their metadata. B owns final blueprint composition, item difficulty distribution, grade and evidence eligibility. |
| FR-9–10 | Platform | B owns seeded retry, attempt-bound review and immutable item families. A snapshots curriculum versions and approved catalog references. |
| FR-11 | Partial | G5 checks the current core registry before approval and publication. The offline CLI emits a reviewable spec with no runtime attachment. See ` Offline assessment authoring below. |
| FR-12–16 | Platform | B owns viva, share and revoke, assessment outcomes, practice delivery, and optional anonymous telemetry. Standalone practice links point to the existing public app routes. |
| NFR-1–4, NFR-6–7 | Platform / partial | Latency, offline testing, all testing-page accessibility, locale coverage and client/server parity require the merged flow. A validates exact quotes, public assessment projection and private checkpoint isolation. |
| NFR-5 | Implemented in A | Default-off Vertex adapter with transactional reservations. ElevenLabs mock or local recorded inputs only. There are no provider calls in A's checkpoint or assessment paths. |

## Repository SRS, UI audit and Demo v2

| Section | Status | Implementation and verification |
| --- | --- | --- |
| Repository SRS §4.1–4.2 | Implemented in A | Work compiler and canonical DAG with real three-employer overlap. Voice transcription is disabled for this run. |
| Repository SRS §4.3–4.6 | Platform | Career GPS, revision reels, workplace, exams, and learner AI Pair depend on Agent 2. Existing app routes remain present. |
| Repository SRS §4.7–4.8 | Partial | Employer projection and version drift use scoped integration seams. Signing, receipt verification and learner GPS revalidation belong to Agent 2. |
| UI audit §2.2, §2.11, §2.12, §2.13 | Partial | Employer command center, version diff, source X-ray, real overlap counts and learning-only pending states. Existing FLUX and InfraLab practice are reused. |
| Demo v2 Screens 0–1, 6 | Partial | Real sanitized employer intake, graph and version changes. Consented candidates and invitation flow require Agent 2. The pitch hook is presentation material. |
| Demo v2 Screens 2–5, 7 | Platform | Learner role, workplace, proof, phone verification and close require the merged demo and rehearsal. |

## Frozen contract readiness

Each row uses the acceptance state for this standalone worktree. For **BLOCKED**, the row names the unmerged platform dependency. For **NOT_RUN**, implementation alone provides no acceptance result.

| # | Scenario | State | Command or evidence |
| --- | --- | --- | --- |
| 1 | Fresh PostgreSQL boot | PASS | Disposable PostgreSQL 17 database booted with all Intelligence migrations. A migration rerun applied zero files. See [API contract tests](API_CONTRACT_TESTS.md). |
| 2 | Login with all four roles | BLOCKED | Agent 2 production login. Preview identities exercise only the fixture transport. |
| 3 | Unauthorized access, IDOR and CSRF denied | PASS | Standalone HTTP contract verified tenant and role checks, unauthorized requests, origin and CSRF denial. Agent 2 production auth is covered by the separate merged flow. |
| 4 | Role compile and known-pattern redaction | PASS | § Compiler test below. Exact sanitized UTF-16 spans include prior browser masks. |
| 5 | Unknown requirements labelled honestly | PASS | Compiler tests cover Temporal, Redis, authentication, rate limiting and multiple unknowns. |
| 6 | Three-employer merge | PASS | Compiler tests compare stable Paylane, KiranaCart and Metro Ledger roles against the canonical registry. |
| 7 | G1 through G5 reviews and publication | PASS | PostgreSQL integration verified employer G1, reviewer G2/G3/G5, publication blocked until approval, and G4 not applicable for the no-render case. |
| 8 | Course version persisted | PASS | PostgreSQL integration verified published and version-pinned reads while a later draft exists. |
| 9 | Learner diagnostics and verified skip | BLOCKED | Agent 2 learner and core evidence. |
| 10 | Lane preference and progress | BLOCKED | Agent 2 learner progress. |
| 11 | Offline practice | NOT_RUN | Existing practice routes and app cache retained. No standalone offline browser rehearsal claimed. |
| 12 | Workplace ticket | BLOCKED | Agent 2 workplace flow. |
| 13 | Visible-pass and invariant-fail trap | NOT_RUN | Compiler tests verify the fictional refund example passes in isolation and fails the cumulative invariant using the existing payments simulator. The merged workplace and AI Pair interaction remains unverified here. |
| 14 | Unsafe AI context blocked | BLOCKED | Agent 2 workplace context boundary. A independently redacts known work profile patterns. |
| 15 | Unseen exam has no hidden keys or seeds | BLOCKED | Agent 2 exam. A public course and assessment metadata are checked separately in compiler tests. |
| 16 | Wrong and overtime trials fail | BLOCKED | Agent 2 grading and timing. |
| 17 | A correct trial awards exactly its competencies | BLOCKED | Agent 2 grading, signing and evidence. |
| 18 | Retry detaches prior review | BLOCKED | Agent 2 attempt and mentor state. |
| 19 | Mentor approval binds to an exact attempt | BLOCKED | Agent 2 mentor evidence review. A curriculum gate review is a separate workflow. |
| 20 | Passport, learner and employer coverage agree | BLOCKED | Agent 2 consented evidence and shared coverage service. |
| 21 | Consent denies before share and grants after | BLOCKED | Agent 2 candidate evidence consent. |
| 22 | Revocation is 410 and tampering fails | BLOCKED | Agent 2 public verification and signed receipt service. |
| 23 | Market diff preserves evidence and updates GPS | BLOCKED | A drift test covers stable unit IDs, known pending capabilities, and 36 new minutes in the synthetic case. Evidence and GPS need Agent 2. |
| 24 | Pending and hazardous capabilities are never awarded | BLOCKED | A omits those proof references. Agent 2 owns actual evidence issuance and eligibility. |
| 25 | FSRS review and mistake reel | BLOCKED | Agent 2 learner review. |
| 26 | Admin pipeline state and budget | PASS | PostgreSQL tests verified review transitions, leases and recovery, pipeline switch, and atomic provider reservations. Provider transport was injected. |
| 27 | Resource attribution | PASS | Source fixtures verified complete attribution and filtered candidates. PostgreSQL verified cached discovery and draft evaluations. Live sources remain a separate check. |
| 28 | No paid call in tests or grading | PASS | Standalone tests used injected providers and made zero paid calls. Intelligence has no runtime grading endpoint. The merged grader remains unverified here. |
| 29 | Responsive and keyboard flows | PASS | Interim browser run passed desktop axe checks for Employer and Admin. Record the final responsive end-to-end result after rehearsal. |
| 30 | Repeatable synthetic reset | PASS | PostgreSQL contract verified repeatable, scoped Intelligence demo seed and reset. Agent 2 owns consent and share reset in the merged build. |
| 31 | Legacy routes and labs preserved | PASS | Legacy test suites passed and A changes stay within its allowed namespaces. The merged browser tour remains separate. |
| 32 | Build, lint and tests | PASS | Legacy app check, build and lint completed with existing warnings. Intelligence compiler, PostgreSQL and provider/source checks ran. See [Progress](PROGRESS.md) for exact commands and outcomes. |

## Compiler verification

Run `node --test tests/capx/intelligence/compiler.test.mjs` from the repository root. The latest standalone compiler run passed 12 tests. Its 26 synthetic profiles achieved 34/34 explicit must-have mapping precision and coverage, and 10/10 unresolved-label precision and coverage. These counts describe this fixture set.

## Offline assessment authoring

Run `node scripts/capx/intelligence/draft-assessment.mjs quick.idempotency` or use `quick.backoff`. Each approved fixture template passed three reference-answer checks and rejected three known-wrong answers in the existing local grader. The emitted spec is labelled `awaiting_validation` and contains only public metadata and aggregate check counts. Issuing a new item family requires Agent 2's independent approval and registry lock.
