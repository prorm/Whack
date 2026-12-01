# GCP activation

What to do when Google Cloud credentials become available. Until then every AI stage runs in `off` or `fixture` mode, and the UI labels fixture output as *Synthetic fixture · not a model*. No paid call was made while building this release.

## What is already in place

| Piece | Where | State |
| --- | --- | --- |
| ADC token provider (service account, gcloud user ADC, impersonation, opt-in metadata server) | `scripts/capx/intelligence/ai/adc.mjs` | Tested with generated keys and mocked token endpoints. Wired into `services.getVertexAccessToken` in `scripts/capx/platform/index.mjs`. |
| Per-stage model selection | `CAPX_MODEL_*` (8 variables) | No model ID is assumed. An unset stage is `unavailable`. |
| Verified price records | `CAPX_PRICE_CONFIG` → JSON array | A stage without a current record for its exact model and location never calls a model. |
| Fail-closed budget | `capx_intel.cost_ledger` via `createBudgetLedger` | Reserves the full input, output and reasoning ceiling before each attempt, under a row lock, with day, course and lifetime caps. Clamped to USD 8 usable; USD 10 hard ceiling. |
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

1. **Credentials (least privilege).** Use a service account with only `roles/aiplatform.user` on the project, or your own user ADC:
   ```sh
   gcloud auth application-default login            # or: export GOOGLE_APPLICATION_CREDENTIALS=/secure/path/key.json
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
4. **Price records.** Create a JSON file outside the repo and point `CAPX_PRICE_CONFIG` at it. One record per model and location, copied from the official pricing page on the day you check it:
   ```json
   [{ "model": "<exact-model-id>", "location": "global",
      "source": "https://cloud.google.com/vertex-ai/generative-ai/pricing",
      "verifiedOn": "2026-12-15", "validThrough": "2027-01-14",
      "inputUsdPerMillion": 0.0, "outputUsdPerMillion": 0.0,
      "maxInputTokens": 32000, "maxOutputTokens": 12288, "maxReasoningTokens": 8192,
      "requestAllowanceMicrodollars": 1000, "thinkingLevel": "LOW" }]
   ```
   Fill the real rates; zero rates are rejected. `maxOutputTokens` must cover the stage's own ceiling (A9 needs 12,288; A2 8,192). Use `thinkingBudget` instead of `thinkingLevel` for models that take a budget. Records older than 90 days or outside their window are refused. Reasoning tokens are always reserved at the ceiling.
5. **Dry run** (no network):
   ```sh
   npm run capx:activate --prefix app
   ```
6. **Identity and discovery** (no tokens billed):
   ```sh
   npm run capx:activate --prefix app -- --identity --discover
   ```
   Each configured model must report `found`. Fix IDs or regions that return 404 or 403.
7. **Budgeted smoke** (paid, small). Set `CAPX_AI_MODE=live`, keep `CAPX_SMOKE_MAX_MICRODOLLARS=250000`, and run one stage first:
   ```sh
   npm run capx:activate --prefix app -- --smoke A1 --yes-spend
   ```
   Expect `Smoke A1 (first) live/succeeded` and `Smoke A1 (replay) cached/succeeded`. Then try `A2 A3 MENTOR`. The report in `outputs/capx-activation/` holds reservations and estimates, never tokens.
8. **Compare models.** Repeat step 7 with an economical and a frontier model for A2 and A9 on the same synthetic inputs. Record JSON validity, validator errors, repairs, latency and estimated cost in `docs/capx/release/MODEL_MATRIX.md`.
9. **Turn on the product path.** With `CAPX_AI_MODE=live` the Admin › Pipeline › *Run AI stages* button and the employer *Run AI requirement analysis* button call the live stages. Admin › AI & cost shows each invocation as `live` or `cached`, its model and its reservation. Check Cloud Billing for actual charges; the ledger records reservations and estimates only.
10. **Kill switches.** Admin › Settings › AI stages off, `CAPX_AI_MODE=off`, or lower `CAPX_BUDGET_MICRODOLLARS`. An observed usage above a verified ceiling halts all paid reservations until an operator clears `capx_intel.provider_controls.halted_reason`.

## Voice (ElevenLabs) — not enabled in this release

`config.mjs` reports ElevenLabs as `disabled` with no outbound code path. The motion lessons ship as silent explainers with captions and transcripts. A future voice integration needs a separately approved budget and must:

- synthesize only reviewed scripts, cached by script and voice hash;
- derive frame timing and captions from the actual audio duration, then re-render;
- never upload learner audio without consent; label any browser TTS as local.

`activate_gcp.mjs --voice-smoke` prints this procedure and refuses to run.

## What stays blocked until credentials exist

- Live A1–A10 and mentor calls, model comparison, measured quality and real latency and cost.
- A live-generated MotionLessonSpec. The A9 path is exercised with the labelled synthetic fixture and validated, rendered and previewed through the same trusted renderer.
