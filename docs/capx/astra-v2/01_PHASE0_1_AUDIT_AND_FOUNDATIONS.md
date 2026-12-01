# Phase 0 — current baseline, audit and acceptance setup

Goal: confirm actual repository state before feature work. No speculative architecture or production feature changes in Phase 0.

## 0.1 Read and verify

Read master, facts, architecture contract, evaluation protocol, CLAUDE.md, docs/SRS.md, PLAN.md, TRACEABILITY.md, docs/capx/repair/{ROOT_CAUSE,BENCHMARK,AUTHORIZATIONS}.md, final/release handoffs. Fetch latest demo-phase-final; inspect working tree, local changes and remote SHA, branch from verified state without losing work. Use `rg`, `git ls-tree`, package scripts and SQL migrations. Verify actual app/Remotion dependency locations, no root package.json. Produce STATE.md and `reports/astra-v2/AUDIT.md`: every subsystem below marked existing/partial/missing with source path/line, separate reported runtime result and reproduced status.

| Area | Required audit |
|---|---|
| Employer/AI | compiler, canonical IDs, A1 quote binding, A2.1/A2.2/A2.3, A3 and artifact promotion, both provider adapters |
| Resources | catalog, placements, evaluations, scouts, quota/cache, opt-out, current embed |
| Media | existing motion spec, Remotion, voice/narration, proposed local tutorial storage/range and timestamps |
| Learning | four lanes, reviewed generated content, checkpoints, FSRS, consent |
| Practice/proof | workplace, approved registry, numeric exam, vault and runner constraints, evidence and mentor |
| Release | auth/CSRF/rate limit, DB migrations, browser, signing/share/revoke, test counts, external blockers |

## 0.2 Runtime baseline

Use private env via CAPX_ENV_FILE, inspect effective config without values, explicit separate test DB URLs and CREATEDB role; verify existing release DB and key backup. Install app lockfile, Remotion lockfile only if needed. Run all commands in master, actual browser verifier on current build, check existing media manifest/hashes and one playable lesson. Capture baseline desktop/mobile screenshots. Check real provider availability only with authorized bounded read-only/smoke; no paid call just because key exists. Record baseline warnings and failures. Test fixture offline and separate actual live mode. Do not seed/reset live data, reuse release signing key in disposable tests or disable rate limits. If Docker unavailable, local PostgreSQL path from handoff; don't install automatically. If baseline cannot run, isolate exact dependency and stop feature writes that depend on it.

## 0.3 Agent verification contract

Prepare requirements/eval matrix from EVALUATION_PROTOCOL; separate development and held-out examples, independent reviewer if possible. Add minimal script to report changed production TODO/unimplemented behavior only if needed; don't use naive forbidden-word scanning that rejects legitimate placeholders such as {{alias.key}}, test stubs, honest fixture labels or historical comments. No fake responses or unresolved stub on enabled path. Report exact command/line, not word-count gate. `capx:env:check` if needed lists present/missing/disabled only, exit failure for required enabled dependency, never prints keys.

### Phase 0 acceptance
- [ ] Current branch, source facts, schema and runtime test baseline recorded with actual output.
- [ ] Required baseline paths reproduce or evidenced blocker with tested fallback; release state backed up.
- [ ] Existing staged A2 and Anthropic recognized as implemented; no duplicate proposal.
- [ ] Evaluation matrix, STATE, audit and PHASE_0_REPORT committed.

# Phase 1 — minimal foundations for subsequent slices

Goal: extend existing shared seams; do not spend the phase rebuilding provider/database/queue infrastructure.

## 1.1 Config and feature status
Extend `platform/config.mjs`, `ai/config.mjs`, existing feature_flags and public admin config; keep actual env names. New flags only for actual optional functionality, disabled by default. Existing `CAPX_AI_MODE=off|fixture|live`, `CAPX_SOURCES_LIVE=0` for offline; no second gateway/modes. Validate boolean/numeric bounds and enabled prerequisites; .env.example names/comments only. Reuse existing API feature state if present; redacted read-only status, per-stage provider and source availability, no values. Test secret redaction, invalid config and disabled dependency.

## 1.2 AI gateway verification
Keep existing client/Vertex ADC/Anthropic, PROMPTS/contracts/schema/guard/fixtures/cache/ledger/stage runs. New stages use these modules and `prompts.mjs --lock` after version bump. Check cache identity provider/model/prompt/schema/input, fixture never recorded as live, no hidden network, current actual ledger before calls. Test malformed structured response and bounded repair. No new Gemini Developer API gateway, generic generateJson, independent prompt registry or new budget/embedding service. If later embedding useful, require measured benefit and authorized existing provider integration. A2 already batches <=4; don't rewrite it in Phase 1.

## 1.3 Jobs and durable work
Inspect role pipeline jobs and stage_runs: unique role_id/version, leases/token, persisted parts. Keep authoritative. Use explicit idempotent operator action for short indexing and review first; only add a separate minimal task/outbox relation for actual independent long work (local ingest/index, certificate reevaluation) after proving need. Distinct responsibility, unique task key (asset digest + index version), SKIP LOCKED, bounded retries, lease expiry/token, heartbeat, no stale writes, cancellation, authorized audit, graceful shutdown. Don't repurpose role job uniqueness or add second curriculum worker. Test two claims, expiry recovery, completed task replay, crash/duplicate and no repeated paid call. If no new queue needed, document reuse not new queue PASS.

## 1.4 Private local media foundation (required for Phase 3)
Use `CAPX_STORAGE_DIR` for original authorized sources; keep `CAPX_MEDIA_DIR` for generated Remotion assets. Check existing implementation before adding helper. Minimal local streaming storage: opaque server keys, atomic staging/rename, digest and stat, bounded input, filename never resolved from URL, path containment and symlink/reparse-point checks, content sniff and ffprobe verification in restricted operator import. Import CLI with explicitly chosen local file (not arbitrary URL) first. Never whole-file buffer/PG video bytes. Store DB metadata with immutable SHA-256 and rights record in Phase 3; expose actual media through authorized route checking entitlement, review status and current rights every request. HTTP Range handling 206 with Content-Range/Length, HEAD, 416 invalid/unsatisfiable, no directory listing. Deny unauthenticated and wrong course/version. Private/no-store or scoped safe caching; revoke immediately. Tests actual small video, valid range, bad range, traversal, symlink, unauthorized, cleanup/restart, file digest mismatch, revoked right. Optional S3/R2 adapter later, not core blocker. No public binary commits.

## 1.5 Safe network metadata
Reuse existing sources.mjs quotas/caches/adapters. Add/refine shared bounded HTTP helper only where needed: HTTPS allowlisted hosts, validate redirect and DNS/IP incl private/link-local/loopback and rebinding protections, bounded body and timeout, content type, no credentials across origin redirect, rate limit/retry-after, ETag. Reject arbitrary URLs. Separate fixed operator configured internal lab client; never weaken public SSRF guard to allow labs. Inject transport in tests. No general-purpose crawler or third-party media downloader.

## 1.6 Metrics and testing
Reuse capx_core.audit_events, stage_runs, runs, ai_invocations, cost_ledger, scout_quota; actual operational summaries. Optional token-protected metrics endpoint only when useful; low-cardinality route templates, no learner ID or sensitive label. Phase 9 adds optional ops profile. Reuse test helpers and Playwright verifier, deterministic clock/seeds and disposable DB. Add targeted helper only if absent. Do not require live services in default test suite.

### Phase 1 acceptance
- [ ] Config and feature state tested without secrets or duplicated env paths; existing AI fixture/live contract preserved.
- [ ] Existing lease recovery or independent-task idempotency demonstrated as relevant; no second role queue.
- [ ] Local private storage/range playback actual video test passes incl auth, invalid range, path attacks, revoke and digest mismatch.
- [ ] SSRF/redirect/body bounds/quota/offline tests pass; fixture makes zero live requests.
- [ ] Fresh + upgraded migrations if applicable; full regression and existing demo playback pass.
- [ ] Phase report, independent challenge and commit/STATE. Any live integration blocker separate.
