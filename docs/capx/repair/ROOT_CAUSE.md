# A2 curriculum failure: root cause

Source: the release PostgreSQL (`capx_intel.ai_invocations`, `capx_intel.cost_ledger`, `capx_intel.stage_runs`) on 2026-12-01, read before any new model call. No raw model responses were retained, and validation error lists were capped at 12 entries.

## What ran

No `CAPX_MODEL_CURRICULUM` override was set, so A2 used the release default `gemini-4-argon` on the `global` endpoint.

| Run (IST) | Model / prompt | Requests (duration) | Result |
| --- | --- | --- | --- |
| 12:00–12:02 | Argon / `2026-12-01.1` | 60.06 s, 42.97 s, 60.03 s, 49.44 s | `rejected`: 12 × `misconceptions[i].id must look like mc.short-name` |
| 12:08 | Hydrogen / `2026-12-01.2` | 9.5 s, 6.8 s | `failed`: HTTP 429 RESOURCE_EXHAUSTED (per-minute quota, A9 also hit 429 that minute) |
| 12:12–12:14 | Argon / `2026-12-01.2` | 60.02 s, 60.00 s | `failed`: VERTEX_TRANSPORT |

## Causes

1. **Client timeout (dominant).** Four of six Argon requests ended at the client's own 60-second abort (`createVertexTransport` default), not at a provider error. The completed calls took 43 s and 49 s. A single response covering all 15 units sat at the limit.
2. **Misconception ID format.** Prompt `.1` never stated the `mc.` syntax. Only the local validator knew it. The repair turn sent the error text without the previous answer, so the model regenerated the whole course and repeated the mistake.
3. **Quota.** Hydrogen returned 429 twice in the same minute as other stages.
4. **Not observed:** authentication, unsupported generation settings, schema complexity (the earlier HTTP 400s were on A1 and fixed before A2), invalid JSON, or MAX_TOKENS (completed responses used about 3,200 of 8,192 combined tokens). Wrong unit IDs and assessment references cannot be determined because the error lists were truncated.

## Gaps found in code

- The A2 validator reported `missingUnitIds` but returned `ok: true`. A partial outline could pass and be promoted.
- `applyOutline` dropped `effortMinutes`. Allowed effort (5–240) also contradicted the course rule of 10–20 minutes per unit and 90 per module.
- `stage_runs.mode` read `unavailable` after eight paid live requests.
- One malformed field forced regeneration of the entire course.
- The landscape A9 retry was rejected for prop lengths (`choices` > 60, `points` > 96) that the prompt never stated.

## Repair

A2 is now a staged compiler: A2.1 plans (strategy, ordered modules, foundations, misconception priorities, capstone), A2.2 writes content for at most four units per call, and A2.3 assembles deterministically. The model refers to units only by server-assigned refs (`U1`…). The server binds course, unit, objective, assessment and misconception IDs, evidence links, prerequisite order and module durations. Each part is saved to `stage_runs` as it finishes, and a rerun retries only failed parts. The full-course validator rejects missing units, unstable objective IDs, evidence not backed by an approved assessment, effort outside limits, URLs, fabricated citations and credential-like text. The transport timeout is 140 s per stage, below the 150-second paid-worker lock. Reservations are bounded by the actual request size instead of the 64k-token ceiling. A1 quote spans are re-anchored by the server to an exact occurrence of the quoted text.
