# Requirements matrix

Two separate denominators. The 32 acceptance scenarios are the frozen demo-scope contract shared by both agents. Production readiness against the mission and SRS is reported separately; a demo-scope PASS is not production readiness.

## 32 acceptance scenarios (merged release candidate)

Status vocabulary: PASS (run in this session, evidence named), FAIL, BLOCKED, NOT RUN. Partial is never counted as PASS; caveats are listed.

| # | Scenario | Status | Evidence in this session |
| --- | --- | --- | --- |
| 1 | Fresh database boot | PASS | `capx:migrate` on two fresh databases (10 migrations incl. `intelligence/004_ai_stages.sql`); disposable test databases per suite |
| 2 | Four roles sign in | PASS | `capx:check` platform test; both browser verifiers |
| 3 | Authorization, tenant scope, CSRF | PASS | `capx:check`; intelligence PostgreSQL contract (403/404 tenant cases); AI routes refuse non-admin (orchestrator test) |
| 4 | Employer compile and redaction | PASS | Intelligence PostgreSQL contract (canary never stored); judge profile email masked |
| 5 | Unknown requirements honest | PASS | `profiles.test.mjs` (Redis, rate limiting, Kong, Pulumi awaiting validation; greeting and mask noise removed) |
| 6 | Three-employer comparison | PASS | Browser GPS compare; `profiles.test.mjs` shared foundation from three compiled roles |
| 7 | G1–G5 review and publication | PASS | G4 now applies (compiled explainers); mentor approves G2–G5 in both verifiers; publish blocked until approved |
| 8 | Published and pinned versions | PASS | `capx:check` journey (two editions) |
| 9 | Diagnostic and prior-skill skip | PASS | `capx:check` journey (server-issued diagnostic awards only retries) |
| 10 | Lane and progress persistence | PASS | `verify_browser.mjs` note, checkpoint, lane sync |
| 11 | Offline practice | PASS | `verify_browser.mjs` offline FLUX lesson and queued lane update |
| 12 | Workplace ticket | PASS | `verify_browser.mjs` PAY-212 |
| 13 | Scripted suggestion passes visible checks, misses invariant | PASS | Browser regression test; `motion.test.ts` simulator check; refund explainer |
| 14 | Unsafe brief blocked | PASS | `capx:check` journey |
| 15 | Unseen exam excludes private data | PASS | Browser assertion on issued trial DTO (numeric blueprint) |
| 16 | Wrong and overtime fail | PASS | `capx:check` journey (server clock) |
| 17 | Exact evidence | PASS | `capx:check`; 384 assessment variants |
| 18 | Retry detaches review | PASS | `capx:check` journey |
| 19 | Assigned mentor approval | PASS | Browser mentor rubric approval |
| 20 | Coverage agrees across Passport, learner, employer | PASS | `capx:check`; browser dossier |
| 21 | Consent denied, then scoped access | PASS | `capx:check` evidence test; browser sharing |
| 22 | Revocation 410 and tamper rejection | PASS | Browser 360 px verifier |
| 23 | Market delta updates GPS, keeps proof | PASS | `capx:check` "preserves it through role drift" |
| 24 | Pending and hazardous never awarded | PASS | `capx:check` evidence test |
| 25 | FSRS review and mistake reel | PASS | FSRS tests; wrong checkpoint creates a card; revision reel appears only for that concept (`verify_motion_ai.mjs`) |
| 26 | Admin pipelines and budget | PASS | Browser admin run/publish; AI stages, invocations and reservations (`verify_motion_ai.mjs`, `ai.test.mjs`) |
| 27 | Resource attribution | PASS | Curated and motion resources carry creator, canonical route and provenance; external discovery unverified live (B-6) |
| 28 | Zero paid calls | PASS | No credentials; ledger has 0 rows on both demo databases |
| 29 | Responsive and keyboard smoke | PASS | 360 px checks in both verifiers; keyboard menu. Full WCAG audit not run (separate item below) |
| 30 | Repeatable reset | PASS | Golden journey twice from reset; motion/AI verifier after |
| 31 | Legacy routes and labs | PASS | 127 legacy tests; offline FLUX lesson; legacy CodeLab worker smoke |
| 32 | Tests, lint, build | PASS | See TEST_RESULTS |

**Count: 32 PASS / 0 FAIL / 0 BLOCKED / 0 NOT RUN** at demo scope, with the caveats noted in rows 15, 27 and 29.

## Mission and SRS readiness (separate denominator)

| Area | Requirement | Status | Implementation | Verification |
| --- | --- | --- | --- | --- |
| Phase 0 | Baseline, triage, docs | Done | `docs/capx/release/*` | This folder |
| Phase 1 | ADC seam repaired | Done | `ai/adc.mjs`, platform services | `ai.test.mjs` |
| Phase 1 | Per-stage configurable models, no assumed IDs | Done | `ai/config.mjs`, `CAPX_MODEL_*` | `ai.test.mjs` |
| Phase 1 | Versioned prompts, hash lock | Done | `ai/prompts.mjs`, `prompts.lock.json` | `ai.test.mjs` |
| Phase 1 | Typed schemas, structured output, deterministic validators, bounded repair | Done | `ai/schema.mjs`, `ai/stages.mjs`, `ai/client.mjs` | `ai.test.mjs` (malformed, invented IDs, overclaims, injection) |
| Phase 1 | Fail-closed budget, reservations separate from billing | Done | Existing ledger + client | Live-mode test with real ledger |
| Phase 1 | Cache by model/prompt/schema/input; live vs cached vs fixture vs unavailable labels | Done | `ai_cache`, `ai_invocations`, UI badges | Tests and browser |
| Phase 1 | Input guard (entropy, internal hosts, injection) | Done, heuristic | `ai/guard.mjs` | Known patterns and false-positive tests |
| Phase 1 | A1, A2, A3, A6, A8, A9, A10, mentor stages | Done (fixture) / Blocked (live) | `ai/stages.mjs` | Fixture tests; live blocked B-1 |
| Phase 1 | A11 durable, resumable, leased stage runs, kill switch | Done | `ai/orchestrator.mjs`, `stage_runs` | Orchestrator test, browser |
| Phase 1 | Three synthetic employer profiles, distinct curricula | Done | `profiles.test.mjs` | Jaccard < 0.5 payments vs cloud |
| Phase 1 | At least two meaningful generated courses beyond baseline, live | Blocked | — | Needs B-1; deterministic courses for the three profiles exist |
| Phase 1 | A4/A5 live official source discovery | Partial | Existing adapters | YouTube key missing (B-6) |
| Phase 2 | MotionLessonSpec schema and validator | Done | `app/src/capx/motion/spec.ts` | `motion.test.ts` |
| Phase 2 | Simulator-driven facts | Done | `simulate.ts` over `payments.ts` | `motion.test.ts` |
| Phase 2 | Reusable primitives (14 components) | Done | `remotion/src/motion/` | Stills and renders |
| Phase 2 | Two 60–150 s explainers, three 20–35 s reels, rendered | Done | `outputs/capx-media/` | ffprobe table |
| Phase 2 | Interactive lesson with pause, input change, resume | Done | `app/src/capx/experience/Motion.tsx` | `verify_motion_ai.mjs` |
| Phase 2 | MP4 in Explain lane, reels in revision feed | Done | Learner.tsx, Revision.tsx, `/media/capx/motion` | `verify_motion_ai.mjs` |
| Phase 2 | Generated spec from a live model | Blocked | A9 path | Fixture draft validated and previewed (B-2) |
| Phase 2 | ElevenLabs adapter disabled, $0 | Done | `config.mjs` | `ai.test.mjs` |
| Phase 3 | Four dashboards coherent, AI ops in Admin, A1 in Employer | Done at demo scope | Existing + new panels | Browser verifiers |
| Phase 3 | Full WCAG audit | Not run | — | — |
| Phase 4 | Numeric unseen proof, signed, mentor-attested, tamper/revoke | Done (existing, re-verified) | Experience platform | Browser + `capx:check` |
| Phase 4 | Applied CodeLab unseen exam in an isolated runner | Blocked | — | B-4 |
| Phase 4 | Public HTTPS / phone verification | Blocked | — | B-5 |
| Phase 5 | Golden journey twice from reset | Done | — | TEST_RESULTS |
| Phase 5 | Presenter rehearsal under five minutes | Blocked | DEMO_RUNBOOK plan | B-7 |
