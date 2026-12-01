# Reel Engine report

Specification: [10_REEL_ENGINE.md](../../docs/capx/astra-v2/10_REEL_ENGINE.md). Branch `codex/reel-engine`, worktree `D:/Whackiest26-reel-engine`, based on `origin/codex/astra-v2@42719c4`.

## M0 Baseline (2026-12-01, read-only)

No paid calls were made. The only network calls were `models.get` metadata requests from the existing Vertex probe, which the ledger does not bill.

### Verified

| Check | Result |
|---|---|
| Branch head | `origin/codex/astra-v2` = `42719c4`, and the `D:/Whackiest26-astra-v2` worktree is clean at the same commit. No newer work was lost. |
| `swastik-learn-reels` | 0 commits ahead of `codex/astra-v2`, so it is already an ancestor. Its ideas (two-voice dialogue, music bed, tap-to-pause) live in FLUX Learn. There is nothing to merge. |
| Motion tests | `npm run capx:motion-check`: 6/6 pass |
| Legacy FLUX tests (includes reels) | `npm run test:flux`: 52/52 pass |
| Typecheck | `app`: `tsc -b` clean. `remotion`: `tsc --noEmit` clean. |
| Renderer | `remotion/scripts/motion.mjs stills reel-cumulative-refunds` rendered 9 stills locally. On Windows, `REMOTION_BROWSER` must point to a local chrome-headless-shell because the script defaults to a Linux path. |
| Five Payments assets | All five `contentHash(buildLesson(id))` values match the rendered manifest: `bbfca76b`, `dfd18c1c`, `3c211f15`, `5c83b2c2`, `c6f49a09`. All five are narrated (`elevenlabs-aligned`). |
| Beacon explainer + 2 reels | The stored specs in `D:/capx-astra-v2-local/motion/drafts` validate. `buildBeaconMotions('course-beacon-101', …)` rebuilds the same hashes: `ecf6d94e`, `4c886554`, `fff2bcfd`. |
| PostgreSQL | Service `postgresql-x64-17` is running on 5432. |
| Not run in M0 | `capx:check` and `capx:ai-check` need test database URLs. They run in M1, where the migration is tested. |

### Corrections to spec section 1

1. **There are 14 whitelisted components, not 13:** title-card, packet-flow, ledger, split-compare, backoff-timeline, code-diff, test-console, number-line, state-machine, incident-trace, dag, architecture, prediction, summary.
2. **There are 7 simulators.** The list includes `payments.key-scope/1`. Counter reset is `observability.sampled-counter/1` and cache expiry is `observability.cache-expiry/1`.
3. **`prediction` has no branches.** Its props are question, choices, answerIndex, explanation and thinkFrames. The counterfactual payoff is unbuilt, and the Phase 6 report lists it as open.
4. **A clean cumulative-refunds reel already exists** (`reel-cumulative-refunds`, 27 s, narrated). The golden reels need new IDs so that its hash stays `c6f49a09`.
5. **Narration does not go through `core/elevenlabs_client.py`.** Motion narration uses `scripts/capx/narrate_motion.mjs` → `intelligence/voice.mjs`, which has a release billing guard, checks that overages are off, and records credit usage. The Python client bills the near-exhausted legacy ledger (see below). Recommendation: reuse the Node path.
6. **Beacon reels are not in `LESSON_BUILDERS`.** The intelligence pipeline builds them and serves them as G4-reviewed drafts from `CAPX_MEDIA_DIR/drafts`.
7. **"Learned concepts"** means `DISTINCT concept_id` from `capx_core.review_cards`. The daily cap comes from `review_settings` (`/learner/reviews`).

### Budgets and models

- **Python ledger (`reports/cost_log.jsonl`, main checkout only, gitignored):** $5.3585 spent of `MAX_TEST_BUDGET_USD` = $5.50, leaving **$0.14 of headroom**. `ENABLE_LIVE_VIDEO_GEN=false`.
- **Ledger risk:** the ledger path is resolved per checkout, and the new worktree has an empty ledger. Running the Python media scripts from this worktree would bypass the cumulative cap. Any Python paid call must use the main checkout's ledger. M1 adds a refusal for this.
- **Node CAPX gateway (`scripts/capx/intelligence/ai`):**
  - It needs `CAPX_AI_MODE=live`, a per-stage `CAPX_MODEL_*`, and `CAPX_BUDGET_MICRODOLLARS`. Anthropic also needs `CAPX_ANTHROPIC_BUDGET_MICRODOLLARS`.
  - None of these are set in any env file found.
  - Verified rate records:
    - gemini-4-argon: $4 / $20 per M tokens
    - gemini-4-hydrogen: $1.5 / $7.5
    - claude-opus-5-5: $4 / $20
    - claude-sonnet-5-5: $2 / $10
    - claude-haiku-5-5: $0.1 / $0.5
- **Vertex probe (`core/vertex_client.py`, metadata only):**
  - Available: gemini-3.8-flash, gemini-3.5-flash, gemini-3-flash-preview, gemini-3.5-flash-lite, gemini-3.1-flash-lite, gemini-4-argon, gemini-4-hydrogen, gemini-4-neon.
  - Caveat: metadata is not generation access. Today the ledger shows 6 gemini-4-neon generation calls refused with 403 ("eligible paid billing account"). Generation on argon and hydrogen is unverified.
- **Anthropic:** a key is present. There is no existing probe, so model access is unverified.
- **ElevenLabs:** the Phase 6 narration used 1,608 characters, reported as 708 included credits, with overages off. There is no current allowance figure in the repo.

### Bounded cost estimate for M3 (needs H0)

Per-call caps:

- Writer: 8k input and 6k output tokens, including thinking.
- Critic: 7k input and 2k output.
- Narration: 700 characters per reel.

| Item | Calls | Ceiling |
|---|---|---|
| Writers: 9 scripts each from gemini-4-argon, claude-sonnet-5-5 and gemini-3.8-flash | 27 | $2.31 |
| Critic, from the other model family: Sonnet critiques the Gemini scripts and argon critiques the Sonnet scripts | 27 | $1.22 |
| Scene repair, capped at 12 calls in total | ≤12 | $1.00 |
| Hooks best-of-5, only for the 3 picks at H2 | 3 | $0.15 |
| Re-critique of the 3 renders | 3 | $0.20 |
| One access check each for argon and sonnet before the batch | 2 | $0.05 |
| **LLM total** | **≤74** | **≤ $4.93** |
| ElevenLabs narration: 3 reels × ≤700 characters, ×2 retake ceiling | 3–6 | ≤ 4,200 characters (≈ $0.42 at list price, or included credits) |

Cheaper alternative: drop the third writer (gemini-3.8-flash). That gives 18 scripts and about $4.40 in total.

### Human gate H0: decisions needed

1. Approve M3 spend: an LLM ceiling of $5.00 on the Node CAPX ledger, and 4,200 ElevenLabs characters with overages off.
2. Choose the writers: argon + sonnet + 3.8-flash, or the cheaper two-writer set.
3. Confirm narration goes through the existing Node `voice.mjs` path, not `core/elevenlabs_client.py`. If the Python path is required, the owner has to raise `MAX_TEST_BUDGET_USD`, which leaves $0.14 today.
4. Approve setting `CAPX_AI_MODE`, `CAPX_MODEL_ANIMATION`/`CAPX_MODEL_CRITIC`, the providers and the budgets in a private env file. They are not set today.

M1 and M2 use no models and can start before H0.

### Negative evidence

Frames sampled from the current `reel-cumulative-refunds` 9:16 render:

- About 40% of the frame is empty in the number-line scene.
- The chart labels are small monospace text.
- The reel has no characters or stakes, and the prediction is a bare two-option card.

It is accurate and calm, but it does not yet compete for attention. M2 golden reels have to improve on this, measured against the same frames.

## H0 decision (owner, 2026-12-01)

The owner made these choices:

- **Spend:** two writers (gemini-4-argon and claude-sonnet-5-5) with a cross-family critic. The LLM ceiling is $4.50 and the ElevenLabs ceiling is 4,200 characters, with overages off.
- **Narration:** through the Node `voice.mjs` path.
- **Gates H1, H2 and H3:** I build through every milestone and prepare each gate page. Selections and approvals stay pending for the owner. Nothing is marked as human-approved.

## M1 Contracts (no models)

All M1 work is deterministic and uses no models.

| Piece | Where | Evidence |
|---|---|---|
| Concept registry: refunds, duplicate retries, capped backoff | `app/src/capx/motion/concepts.ts` | `reel-engine.test.ts` |
| Fact packs, prediction identity and fresh-parameter transfer generators | `concepts.ts` | 300 seeds per concept. Parameters never match the reel or known practice values. Answers are checked by an independent simulator oracle. |
| Variant sidecar and family checks | `variants.ts` | A changed prediction or changed simulator parameters is rejected from the family. |
| Tone lint, levels 0–2 | `tone.ts` | Covers mild words with opt-in, blocked profanity, insults aimed at the learner, slurs, sexual content and real company names. |
| Recommender, stages 1 and 2, and the session builder | `recommender.ts`, `config/reel_recommender.json` | Deterministic for a given seed. Hard filters run first. Cold start uses the editorial prior. Exploration is capped at 12% and only for consenting learners. Each impression stores a Monte-Carlo propensity. |
| Additive schema change | Spec additions: `branches`, `camera`, and 5 reel components | The 5 Payments and 3 Beacon hashes are pinned in a test and unchanged. The A9 prompt lock is unchanged (it keeps the 14 core components). |
| Migration `platform/011_reel_engine.sql` | Variants, exact-hash reviews, misconception events, impressions, outcomes, transfer items, media preferences | See `tests/capx/experience/reels.test.mjs`. |
| `misconception_detected` consumer and mock producer | `scripts/capx/experience/reels.mjs`, `mock_misconception.mjs` | Idempotent per source attempt. Checkpoint options and workplace guard choices map to specific misconceptions. |
| Python ledger guard in worktrees | `core/cost_ledger.py` | From this worktree, the ledger resolves to the main checkout (`D:\Whackiest26\reports\cost_log.jsonl`, $5.3585). |

Test results:

- Motion: 18/18
- Experience, against real PostgreSQL: 18/18, including the new feed test
- Intelligence: 49 pass, 14 skipped
- `tsc -b` is clean.

The new feed test covers:

- the empty state for an unstudied learner
- the text-card fallback when no approved reel exists
- learner versus mentor permissions
- the edition filter and the tone filter
- the counterfactual branch, bound by the server
- that passive playback creates no FSRS event and no evidence
- exactly one FSRS event per recall
- that a replayed transfer answer is idempotent
- that cross-learner requests return 404
- the preference opt-in and stale-write checks
- outcome statistics with n and a Wilson interval

### Deviation from spec section 0

**G4.** In this repo, G4 is a gate in the role pipeline, and the Paylane payments reels are not pipeline artifacts. Reel variants therefore use `capx_core.reel_variant_reviews` instead. It keeps the G4 rules:

- the decision binds to the exact artifact hash
- a mentor or admin session records the decision with a reason
- today's checks run again before approval
- scripted rehearsals are labelled `rehearsal` and never `human`

This is the reel catalogue's review record, not a second course-publication gate.

## M2 Creative lab: authored golden reels

New trusted scenes are in `remotion/src/motion/scenesReel.tsx` and `characters.tsx`:

- **character-stage:** original SVG characters, Bob and Alice. Expressions and reactions come from fixed lists, with a typewriter speech bubble.
- **chat-thread**
- **reaction-burst:** bounded particles, static at intensity 0 or with reduced motion.
- **kinetic-caption:** shows words one at a time, with emphasis. It uses narration word timings when they exist.
- **counterfactual:** has two modes, ledger and backoff. It plays the wrong answer through the simulator, rewinds, then replays the right answer.
- **Camera rig:** a bounded camera move per scene, switched off with reduced motion.

Three hand-authored refund reels share one fact pack: `reel-refunds-clean` (28.5 s), `reel-refunds-roast` (31.5 s) and `reel-refunds-pov` (31 s). Each was rendered locally to a 1080×1920 h264 MP4. Contact sheets with normal and reduced motion are in `D:/capx-reel-engine-local/motion/reels/qa/`.

### What I inspected in the frames

- **Hooks:** each hook lands inside 3 s.
- **Counterfactual:** the ₹700-over-₹640 overflow, the burst at the limit marker, the rewind, and the replay where the second refund shows "422 ✓ rejected" all read clearly.
- **Reduced motion:** text and characters render statically and stay legible.

### Negative evidence

- **Number-line scene:** it is the existing component, and its middle third is still empty in portrait. I did not change it, because that would alter how existing lessons render.
- **Counterfactual layout:** a large empty band sits between the step list and the verdict stamp.
- **Character-stage scenes:** the space between the speech bubble and the characters is under-used.
- **Earlier versions:**
  - The facepalm pose read as a green stripe until I redrew it.
  - Chat avatars were cropped to hair until I fixed the framing.
  - The first error burst fired during the rewind until I limited it to the "what if" phase.
- **No narration yet:** narration needs a human-approved script (gate H3) and stays within the 4,200-character approval.

### Human gate H1 is pending

The owner should watch the three MP4s, or open them in the interactive player at `#/reel-review`, and say what to change.
