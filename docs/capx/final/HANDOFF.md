# CAPABLE X final live release handoff

Branch `codex/capable-x-final-live-release`, based on cloud checkpoint `eeac9cc`. See [PROGRESS.md](PROGRESS.md) for current verification and [BLOCKERS.md](BLOCKERS.md) for items that need operator action.

## Start locally

Use Node 22.20 or a compatible later version, PostgreSQL 17, and a private env file. Install the app with `npm ci --prefix app`. Follow the PostgreSQL setup and demo seeding steps in the [baseline runbook](../release/DEMO_RUNBOOK.md). Use a separate disposable database for the browser verifiers and a role with `CREATEDB` for the intelligence test harness.

```powershell
$env:CAPX_ENV_FILE = 'D:/capx-final-local/capx.env'
npm.cmd run capx:migrate --prefix app
npm.cmd run capx:seed --prefix app
npm.cmd run build --prefix app
node --use-system-ca scripts/capable_server.mjs --host 127.0.0.1 --port 4173 --data D:/capx-final-local/release.sqlite
```

The local demo uses the credentials configured in the private env file. Point `APP_ORIGIN` and `PUBLIC_BASE_URL` at the actual listener. Choose a stable private `CAPX_SIGNING_KEY_PATH` before issuing receipts. Keep database, environment, keys, media and activation outputs outside public source control.

## Live provider configuration

- Set `CAPX_RELEASE_LIVE=1`, `CAPX_AI_MODE=live`, `CAPX_GCP_LOCATION=global`, `CAPX_GCP_PROJECT` and `CAPX_VERTEX_ADC_PATH`. Use an absolute path to the intended service-account file. A verified price record is required and rates expire.
- Keep one PostgreSQL ledger for the live release. `CAPX_BUDGET_MICRODOLLARS=18000000` uses $18 of the $20 ceiling, including the historical baseline. Set appropriate day and course caps inside the release limit. Read summaries with `node scripts/capx/activate_gcp.mjs --budget`.
- For narration set `CAPX_ELEVENLABS_LIVE=1`, `CAPX_ELEVENLABS_MAX_CHARS=20000`, `CAPX_ELEVENLABS_VOICE_ID` and `ELEVENLABS_API_KEY` privately. The adapter checks remaining subscription credit and disabled overages before synthesis.
- For optional Scribe transcription, opt in with `CAPX_ELEVENLABS_STT_LIVE=1` and a bounded `CAPX_ELEVENLABS_STT_CREDIT_CAP`. The local session reserved 450 included credits per clip, with a 900-credit cap. The recording UI requires consent and retains a typed path. A spoken viva is tied to the exact trial and transcript and still requires human review.
- Use `CAPX_AI_MODE=fixture` on the disposable offline rehearsal listener and leave its paid integration flags off. The UI labels synthetic results throughout.

## Media and review

Build the baseline assets locally using `node remotion/scripts/motion.mjs render`. After the base renders finish, run `node scripts/capx/narrate_motion.mjs --yes-spend <authored lesson ID> [...]` with the release configuration. Reuses matching cached narration. Keep `CAPX_MEDIA_DIR` pointed at the directory containing the manifest, MP4s and captions.

For model motion, export a validated spec from the authorized review workflow and run `node remotion/scripts/motion.mjs render-spec <spec.json>`. A mentor opens the exact G4 artifact, selects it for publication and records their decision. An admin publishes only after the required human gates pass. The learner route matches the approved course version and spec hash. Until a render is available, the approved spec can play interactively.
