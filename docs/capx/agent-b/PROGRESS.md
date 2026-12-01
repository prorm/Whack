# CAPABLE X Experience Progress

## 2026-12-01 Platform

- Branch `capable-x/experience`, base `75a41b9b4ecd50ad69c4750ec10b697e97b5638d` from fast-forwarded `origin/main`.
- Baseline `npm run test:all --prefix app` passed 127 tests. The upstream code includes private exam-vault CodeLab, server-issued FLUX quick checks, and per-check signed lab awards. The existing runtime uses SQLite and device bearer tokens.
- This branch owns platform, experience, and integration only. The intelligence module is absent at base. The frozen interface from the supplied brief governs inter-module types, routes, schema ownership, and fixture behavior.
- Routes at base include FLUX Learn/story/revision, Career GPS, Work Compiler, CodeLab, DataLab, InfraLab, AI Pair, TradeLab, Solar Forge, Field Scars, Exchange, local Passport, lab receipts, and public proof links. The PostgreSQL work retains these paths.
- Platform checkpoint. PostgreSQL 16 is healthy on loopback, `platform/001_identity.sql` migrated, and the four synthetic users seeded. Pg is pinned in the app lockfile.
- `capx:check` passed both tests against the Compose test database, including migration replay, session rotation, expiration, role and organization enforcement, CSRF, and absent/injected Intelligence registration.
- `npm run check --prefix app` passed the 127 legacy tests, lint, and the Vite build. Existing lint and chunk-size warnings remain.
- Platform files, migrations, static contract types, and HTTP adapters are in this checkpoint. Intelligence is still external and canonical evidence is the next milestone.
- Paid API budget used by this work is USD 0.

## 2026-12-01 Canonical Evidence

- `platform/002_evidence.sql` adds immutable signed receipt bytes, trial records, review bindings, consent, and expiring shares in PostgreSQL.
- Versioned registry reuses human-authored numeric checks for idempotency, retries, solar string sizing, series/parallel, and EV loading. The Backend and Payments blueprint requires both numeric items. It awards only idempotency and retries.
- The platform returns one verified projection for the learner, assigned mentor, and consented employer. Public shares regrade from stored inputs. Historic SQLite byte sequences and URLs keep their original verification paths. Account mode blocks new legacy awards.
- `capx:check` passed five tests against the independent PostgreSQL test database. The evidence checks include wrong and overtime answers, scoped consent, signed-byte tampering, regrade, and revocation.
- The local legacy CodeLab runner continues only on a loopback development listener. CAPABLE X has no public arbitrary-code execution.

## 2026-12-01 Learner Journey API

- `platform/003_journey.sql` adds bound typed viva records and signed mentor attestations. The original assessment signature stays byte-for-byte intact.
- The explicit local fixture supplies the frozen organization, role and course IDs. The real Intelligence entry wins whenever it is installed. The fixture never performs employer authoring or gate decisions.
- The persisted Paylane ticket requires a correct log pin, a safe brief, an authored regression case that distinguishes the scripted suggestion, a passing corrected guard, and a written practice report.
- The unseen Payments exam is session-bound, time-boxed and idempotent. Wrong and overtime attempts award nothing. The assigned mentor approves a versioned rubric against the exact passing digest.
- Six `capx:check` tests pass. The HTTP journey test covers the workplace, blocked context, wrong and overtime attempts, cross-session denial, concurrent submission, signed mentor review, scoped employer coverage, sharing and revocation against PostgreSQL.
- Next. Deliver the browser journey and shared shell. A production-isolated applied CodeLab item and the actual Intelligence integration are still outside the verified slice.

## 2026-12-01 Shared Workspace

- The React shell now serves learner, mentor, course, workplace, timed exam, Career GPS, opportunity, Passport, and public proof routes. Employer and Admin import the contract entry lazily and report when it is absent.
- In account mode, supported legacy Passport, assessment, employer, job, GPS and exchange routes enter the same workspace. FLUX Learn consumes the canonical evidence IDs for its proof indicators. The legacy mode and pitch routes remain available.
- The production build and lint passed. The existing large Workbench chunk warning remains.
- The Chrome smoke traversed the full fixture journey at 1440px and verified the original signature, mentor attestation, modified copy rejection, and revocation at 360px. Screenshots are in ignored `outputs/capx-qa/`.
- Remaining priorities. Persist published course study progress, add real FSRS scheduling, complete safe reset and administration tools, and verify what can run without the Intelligence module.

## 2026-12-01 Course Progress and Revision

- `platform/004_learning.sql` adds version-pinned enrollments, lane activity, recall checkpoint attempts, notes, FSRS review state and internal interview invitations.
- A learner can enroll in a published edition, switch lanes, see their first checkpoint result, and keep a private Markdown-exportable note. Checkpoint attempts and ratings never award capabilities.
- FSRS-6 runs via pinned MIT-licensed `ts-fsrs@5.4.2`, including retention and daily workload settings. Failed supported exams, refund practice and checkpoints queue revision cards with deduped source events.
- Platform administrators can inspect the audit view and perform versioned role changes. The seeded demo reset archives signed history, revokes links and scopes changes to the four named fixture identities and demo organizations.
- Seven `capx:check` tests pass on PostgreSQL. Chrome ran the full baseline journey twice after reset, including enrollment, saving a note, a checkpoint, mentor attestation, public verification and revocation. The Vite build passes.

## 2026-12-01 Diagnostics, Community and Demo Verification

- Individual numeric diagnostics now award only the skill they exercise. Career GPS compares up to three published fixture roles, and enrolled courses indicate foundational units already supported by proof.
- `platform/005_community.sql` adds enrollment-scoped resource voting and discussions, flags, and moderation. Learners can export or withdraw their own contributions. Employer dossiers and internal invitations use scoped consent and the canonical evidence projection.
- Chrome verified the fixture journey on desktop and at 360 px, including keyboard navigation, three-role comparison, offline FLUX practice and lane sync, employer consent, both receipt signatures, tamper rejection, and revocation. The local browser practice worker was checked with network access blocked.
- `check` passed 127 existing tests, lint with warnings, and the production build. `capx:check` passed seven tests with real PostgreSQL. `capx:assessment-check` validated 64 deterministic variants for each of six approved numeric blueprints.
- The frozen seam was tested with an injected module and the labelled fixture. Real employer compilation, governed publishing, and market-driven replanning still require the Intelligence module. A private approved applied exam and verified isolation runtime are required for production CodeLab proof. The readiness matrix records the remaining scope. Paid API cost was USD 0.
- The regular preview is running at `http://127.0.0.1:4173/#/learner`. PostgreSQL readiness and browser learner sign-in and sign-out passed on this instance. The isolated browser test listener was shut down.

## 2026-12-01 Demo Sign-in Fix

- Reproduced the sign-in failure at `localhost:4173`. The same seeded credentials succeeded at `127.0.0.1:4173`. In demo mode, the alternate loopback page address now redirects to the configured origin before authentication.
- Chrome verified the redirect with the service worker active, followed by sign-in and sign-out. Offline FLUX practice still opened from the cache. All eight CAPABLE X tests passed, and the production build succeeded.

## 2026-12-01 Intelligence Integration

- Published Experience `e1c0a09` to `origin/capable-x/experience`. Combined it with `origin/codex/capable-x-intelligence` at `8959533` on `capable-x/integration`. Both start from `75a41b9`. The integration keeps the frozen module entry points, DTOs and route ownership.
- `platform/006_intelligence_review_assignments.sql` scopes publication reviews by mentor and role. The demo seed assigns the Paylane mentor, authorizes the synthetic administrator for Intelligence operations, and seeds the real Intelligence module. Existing demo passwords are retained.
- Learner checkpoints now consume the published module's private format and display safe short-answer and choice prompts. Learners can continue to study a pinned edition after a new one publishes. The employer invitation form sends an explicit time and message to the existing consent-protected API.
- The combined PostgreSQL test verifies real role compilation and redaction, G1 and assigned review gates, two course publications, pending-role drift, pinned course progress, signed evidence, scoped employer consent, invitations, revocation, and scoped demo reset. The local database was backed up before the additive migration and reseed.
- `check` passed all 127 legacy tests, lint with warnings, and the Vite build. `capx:check` passed all nine tests. The Intelligence command passed 37 tests, including PostgreSQL cases, with the standalone browser case skipped in favor of the merged Chrome run. The assessment validator passed 384 seeded numeric variants.
- Chrome verified the merged demo on desktop and at 360 px, including employer confirmation, mentor gates, publication, course enrollment and checkpoint grading, offline practice and lane sync, the full workplace-to-signed-proof flow, the consented dossier, and a delivered in-app invitation. Screenshots are in ignored `outputs/capx-qa/`.
- The normal preview at `http://127.0.0.1:4173/#/courses/course-pay-101` uses the real Intelligence module with synthetic data. Backend & Payments v1 is published there. Production applied CodeLab still requires a private approved incident and an isolated runner. Live providers and public HTTPS were outside this loopback run.
