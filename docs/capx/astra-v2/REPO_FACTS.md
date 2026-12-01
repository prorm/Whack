# Repository facts and baseline (source-grounded)

Baseline: `demo-phase-final` and `capx/curriculum-repair` both observed at `ab2aa27657f55bc18b772e2da6bcafaa51a98215`, 2026-12-01. This is one commit ahead of `codex/capable-x-final-live-release@81aa902`; previous cloud release `eeac9cc`, merged baseline `5eb1e51`. Repository inspection confirmed the tree and changed files. Recheck HEAD before implementing. This specification author did not run the Windows app, authenticate the owner's APIs or run tests. Runtime details below are from the supplied repository audit/committed reports.

## Actual A2 repair — do not rebuild

Read `docs/capx/repair/ROOT_CAUSE.md`, `BENCHMARK.md`, `AUTHORIZATIONS.md`. Earlier A2 failures: dominant 60-second client timeout, invalid misconception `mc.` identifiers, Hydrogen 429; no evidence completed responses hit max tokens. Repair implemented A2.1 strategy, A2.2 at most four units per batch, A2.3 assembly; server-bound short refs, quote re-anchoring, durable completed parts, exact validation, optional Anthropic adapter. Actual source confirms prompt stages and orchestrator. Reported live comparison: Opus 5.5 plan + Sonnet 5.5 units valid for 14-unit Payments and 11-unit API; cached Opus plan + Haiku units also valid; Argon plan + Hydrogen units valid for Payments. The report's qualitative reading is small-sample, not proof of overall pedagogical superiority. Actual runtime provider overrides must be checked in private settings. The owner-selected historical routing is Opus A2.1/A9; Sonnet A1/A2.2/A3/A8/Mentor; A6/A10 Vertex; Haiku optional unit economy. Neon excluded. The historical separate Anthropic $5 envelope and Vertex $18 usable/$20 ceiling are not permission for new spending; reconcile current ledger first. Do not reset old reservations.

## Machine/tooling

Windows 11 / PowerShell (`npm.cmd`), Node 22.20 (direct TS imports), PostgreSQL 17 loopback, separate test databases. App deps `app/package.json`, Remotion package/lock under `remotion/`, no root package.json. Server imports dependencies via `createRequire(new URL('../../../app/package.json', import.meta.url))` with correct relative path. Installed app: `@anthropic-ai/sdk`, `pg`, `qrcode`, `ts-fsrs`, `react`, `remotion`, `@remotion/player`, `three`; dev includes `oxlint`, `typescript`, `vite`, `axe-core`. Verify npm ls rather than guessing. `ajv`, `jose`, `pdf-lib`, `prom-client`, `autocannon`, `@monaco-editor/react`, AWS SDK not established installed at baseline; add only when needed. Docker Desktop Linux engine previously unavailable. Verify before enabling labs/Judge0/ops. No automatic install, deployment or machine reconfiguration.

Reported baseline `ab2aa27`: intelligence 69 pass / 1 skipped, experience 9 pass, motion 6 pass, lint warnings/no errors. Prior final report: legacy 127 pass, 384 assessment variants and browser paths; do not treat as freshly rerun. Test databases create/drop disposable DBs, intelligence role needs CREATEDB; `CAPX_TEST_DATABASE_URL` differs from `DATABASE_URL`. Preserve release DB, keys, vault and SQLite. Commands in master and `docs/capx/final/HANDOFF.md`.

## Real code map

| Area | Path |
|---|---|
| Server/router | scripts/capable_server.mjs; scripts/capx/platform/router.mjs, index.mjs |
| Config | scripts/capx/platform/config.mjs (loadEnvironment, CAPX_ENV_FILE) |
| PostgreSQL/migrations | scripts/capx/platform/db.mjs, cli.mjs; db/migrations/{platform,intelligence}/ |
| Auth | scripts/capx/platform/auth.mjs; rate_limits |
| Signing/evidence | scripts/capx/platform/signing.mjs, evidence.mjs, registry.mjs |
| Capability taxonomy | app/src/os/taxonomy.ts (kebab-case id, terms, prereqs, proof.kind, hours; pending cannot award) |
| Experience | scripts/capx/experience/{courses,reviews,trials,mentor,community,operations,workplace}.mjs |
| Intelligence | scripts/capx/intelligence/{compiler,roles,curriculum,pipeline,sources,providers}.mjs |
| Only LLM gateway | scripts/capx/intelligence/ai/{client,config,prompts,stages,schema,fixtures,guard,orchestrator,review-promotion,anthropic,adc}.mjs; prompts.lock.json |
| Motion | app/src/capx/motion/{spec,simulate,lessons}.ts; remotion/src/motion/; remotion/scripts/motion.mjs; scripts/capx/motion_media.mjs |
| Voice | scripts/capx/intelligence/voice.mjs, scribe.mjs |
| UI | app/src/capx/experience/*.tsx; app/src/capx/intelligence/*.tsx; workspace.css --cx-* gold/warm black |
| Legacy | app/src/flux/**, app/src/os/**, app/src/capable/**; don't rewrite legacy paths |
| Legacy CodeLab | scripts/codelab_sandbox.mjs + VAULT_DIR; Node permission model/kill not verified arbitrary-code isolation |
| Browser | scripts/capx/experience/verify_browser.mjs, verify_motion_ai.mjs, verify_voice_ui.mjs, capture_dashboards.mjs |

Motion actual `capable.motion-lesson/1`, 30fps; 60–150 sec explainers and 20–35 sec revision reels, existing scene/prop bounds, `validateLesson`, `contentHash`, deterministic `{{alias.key}}`. Existing source scouts use official metadata, quota/cache, `createSourceScouts`, `planResourceQueries`, `evaluateResources`, `discoverUnitResources`. Existing Watch uses official youtube-nocookie embed by videoId in Learner.tsx; no demonstrated timestamp selection at baseline. Resource catalog document and approved placement snapshot are existing authoritative model. Segment ID must differ from full video ID. Existing generic storage abstraction, topic-clip indexing and bounded player, Beacon labs, rich assignment/test builder, certificate PDF and ops stack are future scope; verify rather than assume.

## Tables

`capx_core`: users, organizations, memberships, mentor_assignments, sessions, rate_limits, audit_events, issuer_keys, trials, receipts, mentor_reviews, evidence_consents, evidence_shares, workplace_progress, trial_vivas, enrollments, unit_progress, checkpoint_attempts, learner_notes, review_settings, review_cards, review_events, invitations, resource_votes, resource_flags, resource_flag_reviews, unit_questions, unit_answers, mentor_role_assignments.

`capx_intel`: roles, role_versions, courses, course_versions (document jsonb), checkpoints, gates, gate_decisions, jobs (unique role_id + role_version), runs, resource_catalog (document jsonb), resource_placements (course_id/course_version/unit_id/resource_id; approved_document), source_opt_outs, feature_flags, provider_controls, cost_ledger, proposal_cache, scout_quota, scout_cache, resource_evaluations, ai_cache, ai_invocations, stage_runs, release_provider_baseline, voice_synthesis, voice_transcription.

Next free migration at baseline platform 007, intelligence 008; 005 intentionally absent in intelligence. Recheck before allocating, never edit applied migration or fill historical gaps.

## Config and AI rules

Reuse names exactly: `DATABASE_URL`, `CAPX_TEST_DATABASE_URL`, `CAPX_INTEL_TEST_DATABASE_URL`, `SESSION_SECRET`, `APP_ORIGIN`, `PUBLIC_BASE_URL`, `CAPX_DEMO_MODE`, `CAPX_FIXTURE_MODE`, `CAPX_DEMO_PASSWORD`, `CAPX_SIGNING_KEY_PATH`, `CAPX_STORAGE_DIR`, `CAPX_MEDIA_DIR`, `CAPX_AI_MODE`, `CAPX_RELEASE_LIVE`, `CAPX_GCP_PROJECT`, `CAPX_GCP_LOCATION`, `CAPX_VERTEX_ADC_PATH`, `CAPX_MODEL_{REQUIREMENTS,CURRICULUM,UNITS,CRITIC,RESOURCES,CHECKPOINTS,ANIMATION,ASSESSMENT,MENTOR}`, matching `CAPX_PROVIDER_<ROLE>`, `ANTHROPIC_API_KEY`, `CAPX_ANTHROPIC_BUDGET_MICRODOLLARS`, `CAPX_ANTHROPIC_EFFORT`, `CAPX_PRICE_CONFIG`, `CAPX_BUDGET_MICRODOLLARS`, `CAPX_DAY_BUDGET_MICRODOLLARS`, `CAPX_COURSE_BUDGET_MICRODOLLARS`, `CAPX_SOURCES_LIVE`, `CAPX_YOUTUBE_API_KEY`, `CAPX_YOUTUBE_PLAYLIST_IDS`, `ELEVENLABS_API_KEY`, `CAPX_ELEVENLABS_*`, `VAULT_DIR`. Check actual env readers; examples may lag. No secret printing.

New model stage uses existing PROMPTS (id/version/modelEnv/schema/system/maxOutputTokens/optional timeout), STAGE_CONTRACTS (input/validator), fixtures, `node scripts/capx/intelligence/ai/prompts.mjs --lock` after version bump, same client and guard. No silent cross-provider fallback. Short refs and server IDs; stable `mc.<kebab-case>`; bounded batches; persisted partial success.

Sources: verified GitHub tree and comparison of ab2aa27 vs 81aa902; repair ROOT_CAUSE/BENCHMARK/AUTHORIZATIONS; ai/orchestrator, config, prompts and motion/spec source; user-provided local code/schema/tooling audit. The implementation agent must validate current external docs/prices, runtime and actual data before claiming live functionality.
