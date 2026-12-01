# GCP activation

Run these checks with the private release process environment and one durable, migrated PostgreSQL provider ledger. Fixture output remains explicitly labelled in local fixture runs.

## What is already in place

| Piece | Where | State |
| --- | --- | --- |
| ADC token provider (service account, gcloud user ADC, impersonation, opt-in metadata server) | `scripts/capx/intelligence/ai/adc.mjs` | Tested with generated keys and mocked token endpoints. Wired into `services.getVertexAccessToken` in `scripts/capx/platform/index.mjs`. |
| Per-stage model selection | `CAPX_MODEL_*` (8 variables) | Release mode uses Hydrogen by default, with Argon for A2 and A9. Overrides require current prices and model access. Neon is excluded. |
| Verified price records | `CAPX_PRICE_CONFIG` → JSON array | A stage without a current record for its exact model and location never calls a model. |
| Fail-closed budget | `capx_intel.cost_ledger` via `createBudgetLedger` | Reserves input and billable output under a row lock. The USD 20 cumulative ceiling includes a USD 2 safety reserve. The remaining USD 18 includes USD 9.50 in audited historical commitments before any new PostgreSQL reservation. |
| Versioned prompts | `scripts/capx/intelligence/ai/prompts.mjs` + `prompts.lock.json` | Eight prompts, hash-locked. Changing a prompt without bumping its version fails the tests. |
| Structured output and validators | `ai/schema.mjs`, `ai/stages.mjs` | Same bounded schema sent as `responseSchema` and enforced locally, then a deterministic per-stage check, then one bounded repair. |
| Validated output cache | `capx_intel.ai_cache` | Keyed by model, location, prompt ID and version, prompt hash, schema hash and input hash. Replays are labelled `cached`. |
| Provenance | `capx_intel.ai_invocations` | Stage, prompt version and hash, model (and the model version Vertex reports), mode, status, input and output hashes, usage, reservations, latency, masked categories, injection flags. |
| Orchestrator | `ai/orchestrator.mjs`, `capx_intel.stage_runs` | Durable leased stage runs, resumable, kill switch `aiStagesEnabled`, proposals attach only to open gates. |
| Activation script | `scripts/capx/activate_gcp.mjs` (`npm run capx:activate --prefix app`) | Offline by default; explicit flags for identity, discovery and a budget-capped smoke. |

## Stages and recommended tiers

| Stage | Prompt | Model variable | Tier | Output | Human gate |
| --- | --- | --- | --- | --- | --- |
| A1 Requirement analyst | `a1.requirement-analyst@2026-12-01.1` | `CAPX_MODEL_REQUIREMENTS` | economical | Work units with exact source spans; unsupported terms | G1 employer |
| A2 Curriculum architect | `a2.curriculum-architect@2026-12-01.1` | `CAPX_MODEL_CURRICULUM` | frontier | Measurable objectives, evidence links, misconceptions, effort, capstone | G2 |
| A3 Curriculum critic | `a3.curriculum-critic@2026-12-01.1` | `CAPX_MODEL_CRITIC` | frontier | Advisory findings | G2 |
| A6 Resource evaluator | `a6.resource-evaluator@2026-12-01.1` | `CAPX_MODEL_RESOURCES` | economical | Metadata-only relevance and concerns | G3 |
| A8 Checkpoint author | `a8.checkpoint-author@2026-12-01.1` | `CAPX_MODEL_CHECKPOINTS` | economical | Retrieval, prediction, self-explanation items | G3 |
| A9 Motion director | `a9.motion-director@2026-12-01.1` | `CAPX_MODEL_ANIMATION` | frontier | MotionLessonSpec draft (whitelisted components, no code) | G4 |
| A10 Assessment drafter | `a10.assessment-drafter@2026-12-01.1` | `CAPX_MODEL_ASSESSMENT` | frontier | Offline task-family draft (never registered) | G5 + SME + oracle tests |
| Mentor explainer | `mentor.explainer@2026-12-01.1` | `CAPX_MODEL_MENTOR` | economical | Cited practice help; escalates when uncited | none (practice only) |

Pick the cheapest model that passes each stage's validators on the smoke inputs. Reserve frontier models for A2, A3, A9 and A10.

## Steps

1. **Credentials (least privilege).** Pin the intended service account in the private release process. The explicit release path takes precedence over any unrelated Windows ADC environment variable.
   ```sh
   CAPX_RELEASE_LIVE=1
   CAPX_VERTEX_ADC_PATH=/secure/path/key.json
   ```
   Keep key files outside the repository. Never paste them into chat, a commit or a prompt.
2. **Project and region** in your private env file (`CAPX_ENV_FILE`, never committed):
   ```sh
   CAPX_GCP_PROJECT=<your-project-id>
   CAPX_GCP_LOCATION=global
   ```
3. **Choose models.** List what your project can use and copy exact IDs (do not assume an alias such as a marketing name is an API ID):
   ```sh
   gcloud ai model-garden models list    # check --help for filters in your gcloud version, or use the Model Garden console
   ```
   Set the `CAPX_MODEL_*` variables you want; leave the others empty.
4. **Price records.** Release mode includes dated Standard global records for Hydrogen and Argon. To override, point `CAPX_PRICE_CONFIG` at a JSON file outside the repository. Include one record per exact model and location, copied from the official pricing page on the day you check it.
   ```json
   [{ "model": "<exact-model-id>", "location": "global",
      "source": "https://cloud.google.com/vertex-ai/generative-ai/pricing",
      "verifiedOn": "2026-12-15", "validThrough": "2027-01-14",
      "inputUsdPerMillion": 0.0, "outputUsdPerMillion": 0.0,
      "maxInputTokens": 32000, "maxOutputTokens": 12288, "maxReasoningTokens": 8192,
      "requestAllowanceMicrodollars": 1000, "thinkingLevel": "LOW" }]
   ```
   Fill the real rates. `maxOutputTokens` must cover the stage ceiling (A9 needs 12,288 and A2 needs 8,192). Hydrogen and Argon use `thinkingLevel` and share a single enforced generation cap across response and reasoning tokens. Other models reserve their verified response and reasoning ceilings. Reverify prices when the validity window expires. [Google Cloud Standard pricing](https://cloud.google.com/model-garden/pricing) · [Hydrogen guide](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/guides/gemini-4-hydrogen) · [Argon guide](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/guides/gemini-4-argon)
5. **Dry run** (no network):
   ```sh
   npm run capx:activate --prefix app
   ```
6. **Identity and discovery** (no tokens billed):
   ```sh
   npm run capx:activate --prefix app -- --identity --discover
   ```
   Each configured model must report `found`. Fix IDs or regions that return 404 or 403.
7. **Budgeted smoke.** Set `CAPX_AI_MODE=live`. Run `--budget --smoke A1` first to see the reserved upper bound. Set `CAPX_SMOKE_MAX_MICRODOLLARS` no higher than your authorized allowance and adequate for the worst-case attempts reported by the dry run. Hydrogen A1 reserves up to USD 0.51688 across a repair and retry on each request.
   ```sh
   npm run capx:activate --prefix app -- --smoke A1 --yes-spend
   ```
   Expect `Smoke A1 (first) live/succeeded` and `Smoke A1 (replay) cached/succeeded`. Then try `A2 A3 MENTOR`. The report in `outputs/capx-activation/` holds reservations and estimates, never tokens.
8. **Compare models.** Repeat step 7 with an economical and a frontier model for A2 and A9 on the same synthetic inputs. Record JSON validity, validator errors, repairs, latency and estimated cost in `docs/capx/release/MODEL_MATRIX.md`.
9. **Turn on the product path.** With `CAPX_AI_MODE=live` the Admin › Pipeline › *Run AI stages* button and the employer *Run AI requirement analysis* button call the live stages. Admin › AI & cost shows each invocation as `live` or `cached`, its model and its reservation. Check Cloud Billing for actual charges; the ledger records reservations and estimates only.
10. **Kill switches.** Admin › Settings › AI stages off, `CAPX_AI_MODE=off`, or lower `CAPX_BUDGET_MICRODOLLARS`. An observed usage above a verified ceiling halts all paid reservations until an operator clears `capx_intel.provider_controls.halted_reason`.

## Voice (ElevenLabs)

Set `CAPX_ELEVENLABS_LIVE=1`, `CAPX_ELEVENLABS_MAX_CHARS=20000`, a standard premade `CAPX_ELEVENLABS_VOICE_ID`, and a workspace key that can check subscription, read voice metadata and synthesize. The `--voice-smoke` flag checks allowance and overage status without generating audio. The synthesizer requires zero overage allowance, counts the historical 404 characters, reserves credits and cumulative characters before every request and reuses completed recordings across restarts. A failed or interrupted synthesis keeps its reservation. Use the approved narration runner with `--yes-spend` for reviewed authored lessons. [Subscription endpoint](https://elevenlabs.io/docs/api-reference/user/subscription/get) · [Voice metadata](https://elevenlabs.io/docs/api-reference/voices/get) · [Character billing](https://elevenlabs.io/docs/help-center/account/general/how-is-character-length-calculated)

The release character allowance covers text synthesis. To enable optional Scribe v2, explicitly set `CAPX_ELEVENLABS_STT_LIVE=1` and a separately approved `CAPX_ELEVENLABS_STT_CREDIT_CAP`. It defaults to zero and clamps to 2,000 credits. This intentionally conservative path reserves 450 included credits per clip of at most 16 seconds, against the current account allowance shared with narration. Learners and employers can review the transcript before saving. CAPABLE stores no recording. The provider may retain submissions under the workspace plan. An unchanged spoken viva transcript must match its learner, active trial and digest when saved. Typed input remains available. [Scribe API](https://elevenlabs.io/docs/api-reference/speech-to-text/convert) · [Credit pool](https://elevenlabs.io/pricing)
