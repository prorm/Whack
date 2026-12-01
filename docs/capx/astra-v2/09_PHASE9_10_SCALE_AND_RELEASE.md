# Phase 9 — measured hardening, security and performance

Goal: reliable local release with measured limits and credible production extension plan. Do not spend the hackathon critical path on distributed infrastructure. Read previous actual reports and current source. Preserve current authorization/ledger/rate limits.

## 9.1 Real operational visibility

Extend existing admin and DB summaries from audit_events, jobs/runs/stage_runs, provider ledger/invocations, source quota/cache, actual indexing/playback states, trials and certificates. Show actual failure, retry, latency, status, cost/reservation, source rights state; no fake charts/metrics. Optional token-protected /metrics if Phase 1 added; low-cardinality route templates, no learner ID/raw URL/secret labels. If verified Docker/approval available, optional ops profile with pinned official Prometheus/Grafana, safe config/token and provisioned actual metrics dashboards, promtool checks and panel metric-name validation. Alerts on actual 5xx/p95/queue age/quota/pool; calibrated thresholds and runbook. If absent, real DB summaries suffice for demo, ops BLOCKED. No public insecure services.

## 9.2 Database and cache

Inspect hot course read, catalog placement/clip metadata, cue lookup, review session, trial autosave, proof/certificate share and jobs queries. EXPLAIN (ANALYZE, BUFFERS) on disposable realistic seeded dataset; before/after evidence for indexes, no speculative index explosion. Cursor pagination for large lists, bounded statement time/pool config, retry/transaction constraints. Cache immutable published documents by edition with ETag when safe; private/consented data user-scoped, no stale revoked resource or receipt, no public cache of private media. Media range response and digest integrity preserved. Rate limit existing PG table; test two-instance behavior where supported and actual server deadline independent of browser. Retention policy for optional study events, source cues/rights expiry and revocation, old jobs, expired shares, audit/credential obligations; no webcam. Data export/delete includes new private records, document minimal evidence retention and lawful exceptions. No deleting issued record history silently.

## 9.3 Security and abuse tests

Exhaustive authorization matrix for each changed route (anonymous, owner/other learner, employer own/other with/without consent, assigned/unassigned mentor, admin). Require CSRF on mutation and scoped cookies, session expiry, body/rate caps with Retry-After where supported. CSP permits only approved embed origins, escapes third-party captions/metadata, no unsafe HTML. Re-run SSRF/private DNS/redirect, path traversal/symlink/range and expired/revoked-source access tests; no user-controlled arbitrary remote URLs. GitHub API and internal lab origin restrictions; safe isolation only if verified, no private test leakage. Prompt injection, secret scan, log redaction and provider budget guard; no new high/critical runtime dependency issues without documented review, run actual audit. Do not turn off rate limits to make golden tests pass. Use disposable separate DB and proper rate window; never clear live rate limits. Check consent and stale gate/receipt/certificate invalidation under concurrent changes.

## 9.4 Load and recovery

Measure bounded local load with representative disposable data using existing tools or autocannon only if needed; record machine, rows, concurrency, scenario, p50/p95, errors and pool use. Start small (e.g. 10/25 concurrent) and increase only when safe. Test course/clip/metadata reads, checkpoint/autosave writes, proof lookup; don't load test third-party services or trigger live AI. Original 100 concurrency, 50k rows, 2k learners and production-scale targets remain optional benchmarks, not prerequisites or claims. Report actual numbers and limitations, fix demonstrated bottlenecks. Back up and restore a disposable DB once, verify keys/media manifest restore path. Production stateless/object storage/workers/HTTPS notes describe actual unimplemented extension, not proven deployment. No deployment/tunnel without explicit authorization; public verifier-only surface, physical phone check operator action if unavailable.

### Phase 9 acceptance
- [ ] Route authorization, CSRF/cookies, SSRF, XSS, source rights/media ranges, private exam, evidence revocation, rate/budget/secret tests pass. No P0/P1.
- [ ] Actual performance/EXPLAIN and backup/restore results, scoped limits. Optional ops real or clearly unavailable. No external paid load testing.
- [ ] Real admin operational data, dependency audit, retention and privacy, full regression, PHASE_9_REPORT and STATE.

---

# Phase 10 — integrated demo, independent evaluation and release freeze

Goal: prove new Beacon Cloud journey with the flagship Topic Clips and preserve working Paylane proof. Do not present fixture success as live or fake a unified Beacon proof when only Paylane validated. Read EVALUATION_PROTOCOL and prior phase reports. Use existing browser verifiers, actual built current commit, disposable DB and separately labelled live run. Verify real local video bytes/rights/hash, captions and generated motion assets, no private content in Git. Record actual human decisions for real release; automated demo-role decisions explicitly scripted rehearsal only. No model/agent approves on owner's behalf.

## 10.1 Full untimed acceptance journey

1. Employer describes fictional Beacon work in plain language; optional actual spoken input if authorized. Compiler exact source spans, inferred prereqs, common foundations, honest unsupported/pending terms, G1 confirmed.
2. A2.1 strategy and A2.2 bounded content from repaired pipeline; A2.3 complete validation, A3 critique of actual draft; human reviewer selects exact G2 proposal. Show actual provider/mode and cache provenance, not old syllabus mislabeled. Failed part resume tested earlier.
3. Admin/mentor opens existing resource review, imports actual authorized multi-topic tutorial (or restore already imported original), objective query, candidate timeline and competing explanation, actual preview, adjusts boundary if needed and selects precise timestamp segment. G3 reviews Watch/Read/notes/checkpoints, G4 reviewed motion, G5 approved assessment references. Admin publishes exact edition transactionally; no stale approvals.
4. Learner Career GPS/enrollment on published version, Watch starts/stops at chosen segment with attribution and captions, Read actual approved original notes, Explain narrated/interactive lesson, Practice real local metric/log exercise. Incorrect checkpoint → one eligible misconception card. Reload preserves progress; no evidence from watch/practice.
5. Submit real assignment; assigned mentor reviews exact revision; revised submission if needed. Open global/per-course revision feed, wrong prediction corrective visual, explicit recall rating → exactly one FSRS event; unstudied not served, no proof.
6. Start real approved narrow unseen assessment; autosave/reload, static hint/refusal if used, deterministic server grade, review as required, receipt matches tested scope. Course certificate if actual completion criteria satisfied. Verify valid signature, modified copy fails, download actual PDF where implemented; consent opt-in then employer dossier/invitation. Revoke link after employer view and show 410. If Beacon proof blocked, show scoped Beacon learning/practice and separate existing Paylane signed proof, explicitly state they are distinct paths. Never invent Beacon certificate.
7. Employer adds Redis/Kubernetes or Docker/CI/CD; actual version delta, learner gaps update after valid publication, previous compatible proof remains. Unsupported skills stay pending.
8. Check desktop 1440/1280, 360px mobile, keyboard/reduced motion, captions and actual audio, slow/offline, restart, duplicate submit, expired session, stale review, source revoked/dead, missing key, unavailable runner and no-match retrieval. Compare screenshot/contact sheet against quality rubric; fix actual defects. Test local clip start/end with actual decoded playback, not DOM state only.

Run full browser journey twice from reset in each viewport if feasible, record trace/screenshot and actual test result; if blocked, identify exact missing route/service. Separate verified local path, live provider path and human approval. Reuse existing verify_browser/motion_ai/voice_ui harnesses. No simulated human decision represented as real. Fresh disposable DB only, no destructive release reset. Offline CAPX_AI_MODE=fixture, CAPX_SOURCES_LIVE=0, all paid integrations off, local tutorial and authored assets verified. Record actual reset/setup time rather than promise under 3min without measurement.

## 10.2 Five-minute presentation (human stopwatch)

| Time | Action |
|---|---|
| 0:00–0:20 | Problem: education starts with a syllabus rather than real work. CAPABLE starts with employer work. |
| 0:20–1:00 | Employer fresh Beacon profile → graph/source evidence/pending; optional small budgeted live A1, deterministic fallback labelled. |
| 1:00–1:40 | Career GPS and actual reviewed course, provenance and learning gaps; expensive generation prepared in advance. |
| 1:40–2:20 | **Topic Clip**: long tutorial timeline, two candidate ranges, exact approved explanation plays from selected timestamp in Watch. Explain authorized local source and official external embed policy. |
| 2:20–3:05 | Interactive motion prediction and local applied mistake (or clearly separate Paylane AI-patch regression); show revision briefly. |
| 3:05–4:05 | Scoped unseen proof and real mentor attestation or explicitly pre-reviewed receipt, verify certificate/passport and tampered copy. |
| 4:05–4:40 | Consented dossier/interview invitation, role diff and retained proof. |
| 4:40–5:00 | Job becomes curriculum, workplace classroom, work proof, proof opportunity. |

Three-minute fallback: graph, Topic Clip, practical mistake, proof and delta. Longer technical walk-through for judge questions. Precompute course publication, model-directed media, indexing and rendering; label prepared assets and authored/fixture/live. Do not depend on full paid curriculum or external YouTube call finishing during demo. One small live AI action only if budget/latency confirmed; offline fallback real. Human presenter stopwatch twice, record actual timings and cut scope if needed. Physical phone HTTPS proof only with owner-approved restricted deployment; otherwise 360px loopback labelled, physical check pending. No fake pilot metrics or guarantee jobs/cheat-proof.

## 10.3 Final audit and handoff

Reconcile every phase requirement and old SRS with actual implementation: implemented & tested / implemented not verified / partial / blocked / not started. Note why optional work deferred, remaining operator steps. Re-run all master commands, independent challenge E0–E5 and actual live smoke only with authorization. No P0/P1 unresolved in required local flow. Keep private env, DB, signing key, vault, source assets and renders outside Git; artifact manifest SHA256/size and restore instructions; verify owner can retrieve actual media outside ephemeral container. Run `git diff` secret/private exam/media scan, clean coherent branch, preserve fallback. Update REPO_FACTS if paths changed, STATE with final SHA. Write `docs/capx/astra-v2/DEMO_RUNBOOK.md`, `KNOWN_LIMITATIONS.md`, `OPS_RUNBOOK.md`, `HANDOFF.md`, `reports/astra-v2/FINAL_REPORT.md` with exact startup commands, tests, actual live modes/costs, human review and blocked external features. Do not mark future phases passed based on planning docs.

### Phase 10 acceptance
- [ ] Actual complete local journey with reviewed Topic Clip from real authorized media, two reset runs, desktop/mobile evidence; prior Paylane fallback verified.
- [ ] Real AI-generated curriculum promotion to learner if approved/live permitted; fixture and authored content labelled; current live limitations explicit.
- [ ] Actual media and clip boundary/caption/rights checks, private artifact restore, no large public binaries.
- [ ] Approved scoped assessment evidence and certificate/consent/revocation verified; no pending skill falsely proven; all suites and security checks.
- [ ] Actual human quality sign-off and two timed rehearsals or explicit pending operator action, physical phone scope honest; final reports and clean branch. Freeze stable demo, defer optional infrastructure.
