# CAPABLE X Readiness Matrix

Base `75a41b9b4ecd50ad69c4750ec10b697e97b5638d`. Scope is the Experience and Platform branch.
The fixture exercises the frozen seam. The Intelligence source and a production-isolated
CodeLab runner must be verified separately.

| # | Acceptance scenario | Status | Evidence or dependency |
| --- | --- | --- | --- |
| 1 | Fresh database boot | PASS | Compose PostgreSQL 16, `capx:migrate`, and the independent test database |
| 2 | Four roles sign in | PASS | PostgreSQL platform integration suite |
| 3 | Authorization, tenant scope, CSRF | PASS | Role forgery, missing CSRF, expired and revoked sessions, organization and trial denials |
| 4 | Employer compile and redaction | BLOCKED | Actual Intelligence module absent. Legacy compiler tests pass separately. |
| 5 | Unknown employer requirements | BLOCKED | The legacy graph tests cover this. Actual Intelligence publication is unavailable. |
| 6 | Three-employer comparison | PASS | Three published fixture profiles, shared-capability intersection and employer branches |
| 7 | G1–G5 review and publication | BLOCKED | Mentor seams and versioned decisions wired. Actual Intelligence gates are unavailable. |
| 8 | Published and pinned course version | PASS | Real fixture enrollment persisted. Actual market-driven publication of a newer version is unverified. |
| 9 | Diagnostic and prior-skill skip | PASS | Independent server-issued diagnostic awards only retries. Course indicates already-proven foundational units. |
| 10 | Lane and progress persistence | PASS | Course API test and browser checkpoint, note and lane flow |
| 11 | Offline practice | PASS | Cached FLUX lesson and queued lane update checked in the browser |
| 12 | Workplace ticket | PASS | Persisted Paylane Day 1 progression in HTTP and Chrome |
| 13 | Scripted suggestion passes visible checks and misses an invariant | PASS | Real regression scenario distinguishes the two refund guards |
| 14 | Unsafe brief blocked | PASS | Synthetic `.env` context rejected in the HTTP journey |
| 15 | Unseen exam excludes private data | PASS | Issued DTO contains neither private seed nor answer key. The verified slice is numeric. |
| 16 | Wrong and overtime fail | PASS | PostgreSQL journey with a server-controlled test clock |
| 17 | Exact evidence | PASS | Current versions, per-family pass rules, and six seed sweeps with 64 cases each |
| 18 | Retry detaches review | PASS | Mentor checks the latest issued attempt and the exact digest. Stale decision rejected. |
| 19 | Assigned mentor approval | PASS | The review is bound and signed separately from the original assessment |
| 20 | Passport, learner and employer coverage agree | PASS | Canonical PostgreSQL projection and consented fixture dossier |
| 21 | Consent denied then scoped access | PASS | Cross-organization denial and capability-scoped consent in PostgreSQL |
| 22 | Revocation and tamper rejection | PASS | HTTP 410 and Ed25519 verification against a modified copy in Chrome |
| 23 | Market delta updates GPS | BLOCKED | Version-pinned progress can transition. Actual Intelligence role-version change is unavailable. |
| 24 | Pending and hazardous awards excluded | PASS | Registry rejects unsupported proof. Compatibility leaves legacy records historical. |
| 25 | FSRS review and mistake queue | PASS | FSRS-6 deterministic tests and a wrong checkpoint creates a card |
| 26 | Admin pipelines and budget | BLOCKED | Platform administration is available. The Intelligence pipeline is absent. |
| 27 | Course source attribution | PASS | Curated fixture credits and published-resource fields. External source vetting is unverified. |
| 28 | Zero paid calls | PASS | Fixture, grade, practice and review do not invoke a provider |
| 29 | Responsive and keyboard smoke | PASS | Chrome desktop and 360px mobile cases. A full accessibility audit is unverified. |
| 30 | Repeatable fixture reset | PASS | Full browser flow ran repeatedly with a scoped reset |
| 31 | Legacy labs and routes | PASS | Original test suite and cached FLUX practice plus constrained legacy CodeLab worker smoke. Production arbitrary-code grading is blocked. |
| 32 | Tests, lint and build | PASS | `check`, `capx:check`, `capx:assessment-check` and Chrome smoke |

The HTTP suite also covers enrollment-only voting, accepted answers, assigned mentor
community moderation, and internal invitations. The live readiness target remains
unverified until the Intelligence module, a private applied exam, and the target
isolated execution environment are available.

## Remaining scope

- P0 integration. Verify the real Intelligence routes, migration order, employer redaction,
  governance gates, course version changes, and learner replanning in the merged app.
- P0 applied assessment. Approve a private incident family, verify a non-root isolated
  runner in the target deployment, and connect that versioned assessment to the account
  evidence registry before enabling production CodeLab proof.
- P1 learning. Validate provider-backed media and resource ranking against real published
  metadata. The account FSRS queue and the legacy scrollable recall feed both work. The legacy
  feed still uses its device-local fixed schedule. Cross-lab FSRS backfill and a full
  accessibility audit remain open.

## SRS traceability

- Sections 4.1, 4.2 and 4.8 use the frozen Intelligence seams. This branch adapts existing
  capability IDs and supports fixture role comparison. Production compile and market publication
  remain Intelligence responsibilities.
- Sections 4.3 and 4.4 have a PostgreSQL learner dashboard, requirement gaps, prior skill
  diagnostics, published study lanes, preserved FLUX practice and FSRS-backed revision.
- Sections 4.5 and 4.6 have a version-locked numeric registry, private trial state, and a
  scripted workplace workflow with a guarded brief and learner-authored structured regression case.
  The existing private CodeLab vault is kept separate from new account proof until an
  isolated production runner is independently verified.
- Section 4.7 uses PostgreSQL original signed bytes, exact current awards, assigned mentor
  attestations, explicit consent, expiring shares, and revocation.

Sources. [SRS](../../SRS.md) · [Integration handoff](HANDOFF.md) · [Verification commands](API_CONTRACT_TESTS.md)
