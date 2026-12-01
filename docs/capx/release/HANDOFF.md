# Handoff

Release candidate branch: `capable-x/cloud-completion` (identical copy on `claude/capable-x-cloud-completion-eve7t7`). Base: `capable-x/integration@5eb1e51` (Experience `e1c0a09` + Intelligence `8959533`). Nothing was pushed to `main` or `capable-x/integration`. Use `git log --oneline 5eb1e51..HEAD` for the commits in this release.

## What changed in this release

1. **Educational Motion Compiler** — `app/src/capx/motion/` (spec, validator, simulators, authored lessons, SHA-256) and `remotion/src/motion/` (14 trusted scene components, `MotionLesson` composition). Render CLI `remotion/scripts/motion.mjs`. Media served by `scripts/capx/motion_media.mjs` at `/media/capx/motion/*`. Interactive player and revision reels in `app/src/capx/experience/Motion.tsx`.
2. **Staged AI pipeline** — `scripts/capx/intelligence/ai/` (config, ADC, guard, schema, prompts + lock, stages, fixtures, client, orchestrator), migration `db/migrations/intelligence/004_ai_stages.sql`, routes in `scripts/capx/intelligence/index.mjs`, ADC service in `scripts/capx/platform/index.mjs`, Admin and Employer UI panels.
3. **Activation** — `scripts/capx/activate_gcp.mjs`, `.env.example`, [GCP_ACTIVATION.md](GCP_ACTIVATION.md).
4. **Fixes** — see [DEFECTS.md](DEFECTS.md) (D-001 … D-013).
5. **Verification** — `scripts/capx/experience/verify_motion_ai.mjs`; `verify_browser.mjs` runs on Chromium and includes G4.

## Start on a clean machine

See [DEMO_RUNBOOK.md](DEMO_RUNBOOK.md) § One-time setup. Summary:

```sh
export CAPX_ENV_FILE=/secure/path/capx.env     # DATABASE_URL, SESSION_SECRET, APP_ORIGIN, CAPX_DEMO_MODE=1, CAPX_DEMO_PASSWORD, CAPX_AI_MODE=fixture …
npm ci --prefix app && npm ci --prefix remotion
npm run capx:migrate --prefix app && npm run capx:seed --prefix app
npm run capx:dev --prefix app
npm run capx:all --prefix app                  # every suite, lint and build (needs CAPX_TEST_DATABASE_URL and CAPX_INTEL_TEST_DATABASE_URL)
```

## Database and keys

- Migrations are forward-only with checksums (`capx_core.migrations`). Back up before migrating: `pg_dump -Fc "$DATABASE_URL" > capx-$(date +%F).dump`. New in this release: `intelligence/004_ai_stages.sql` (tables `ai_cache`, `ai_invocations`, `stage_runs`; feature flag `ai_stages`). It is additive.
- Keep the issuer signing key (`CAPX_SIGNING_KEY_PATH`) and legacy SQLite files. Demo reset never deletes the key.
- The demo password is chosen by the operator and lives only in the private env file.

## Media

- Packaged copies of every render, caption, transcript, manifest, the A9 draft, dashboard screenshots and contact sheets are stored outside the container with checksums and restore steps: see [ARTIFACTS.md](ARTIFACTS.md).
- Rendered files: `outputs/capx-media/` (or `CAPX_MEDIA_DIR`), gitignored. `manifest.json` records spec hash, dimensions, codec, duration, size, SHA-256 and render time.
- Regenerate: `cd remotion && node scripts/motion.mjs render` (all) or `… render <lessonId>`; QA frames with `node scripts/motion.mjs stills <lessonId>`.
- A render is served only while its spec hash matches the current spec. Changing a lesson's text or simulator inputs requires a re-render; changing scene code does not change the hash, so re-render after visual changes.

## Resume here (next actions, in order)

1. When GCP credentials exist: follow GCP_ACTIVATION.md steps 1–8, fill MODEL_MATRIX.md, then run *Run AI stages* in live mode and review the A9 draft; render it with `motion.mjs` after adding its spec to a render list (or `MotionLesson` with `--props`).
2. Presenter stopwatch rehearsal twice; record times in DEMO_RUNBOOK.
3. Applied CodeLab proof on a host with a verified sandbox (BLOCKERS B-4).
4. Full WCAG audit of the four dashboards and the motion player.
5. Optional: paginate the AI invocation table; switch renders to limited-range yuv420p if a target player needs it.

## Facts a future session should not re-derive

- Fixture mode is labelled everywhere (`fixture:synthetic`, *Synthetic fixture · not a model*); never present it as live.
- Every on-screen money value in a lesson is a simulator state; text must use `{{alias.key}}` placeholders, enforced by the validator.
- AI proposals attach only to open gates; a decided gate blocks further AI changes for that role version.
- Login rate limits trip after about three back-to-back browser verifier runs; clear `capx_core.rate_limits` on the disposable rehearsal DB only.
