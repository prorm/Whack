# Reel Engine + Curated Recommender (active specification)

Build CAPABLE's Reel Generation Factory, Reel Evaluation Engine and Learner-Curated Recommender on top of the existing trusted motion system, then prove it with one closed learning loop. This file is the active specification for this work.

Repo prorm/Whack, branch codex/astra-v2. Fetch the actual head and preserve newer work. Create a new branch codex/reel-engine from it. Never touch main, force-push, commit secrets, reset ledgers or print keys.

This replaces the Phase 6 "revision reels" scope only where stated. Everything not stated here stays as Phase 6 and ARCHITECTURE_CONTRACT.md define it.

## 0. Non-negotiable rules (taken from the repo's own contracts)

- **One spec, one renderer.** Extend `capable.motion-lesson/1` in `app/src/capx/motion/spec.ts` and the Remotion renderer in `remotion/src/motion/`. No ReelSpecV1, no second animation engine, no second scheduler. Changes are additive and backward compatible, or a migrated, tested /2 bump. Existing five Payments assets, the Beacon explainer and the two Beacon reels must keep their hashes and keep playing.
- **Models write data, never code.** Output is a MotionLessonSpec naming whitelisted components with typed props. No markup, URLs, dynamic imports or executable source. The existing FORBIDDEN_TEXT rules stay. In particular, money figures must be `{{alias.key}}` simulator placeholders; a literal ₹640 fails validation. Jokes must be written around placeholders.
- **Every number comes from a simulator.** `validateLesson` recomputes facts and rejects mismatches. No score from any model can override a failed deterministic check.
- **Reels never schedule or award anything.** Watching, scrolling, pausing, finishing and the prediction display never create an FSRS event or evidence. Only an explicit recall answer plus rating goes through the existing review-event path, exactly once, idempotently (Phase 6.5). Reel telemetry is analytics in its own table, never evidence.
- **Draft or unreviewed media is never served to learners as approved.** A human selects the exact candidate through the existing G4 review path. Provenance (model, prompt version, digest) is persisted. No fake approvals, no scripted approvals presented as human.
- **No generative video APIs** (Phase 6). Motion is Remotion. Narration is ElevenLabs through `core/elevenlabs_client.py` with word timings. Optional static art only through the budget guard and only after owner approval.
- **Legacy FLUX reels** (`app/src/flux/Reels.tsx`) stay untouched. `app/src/os/recall.ts` is a legacy recall helper, not the scheduler. The scheduler is the server FSRS service (ts-fsrs, `/learner/reviews`, `capx_core.review_cards/review_events`). Reuse it.
- **No scraping.** Do not download or scrape videos, copy scripts, or clone voices. Style research uses owner-supplied or licensed references and written human annotations. Record sources in the report.
- **No paid calls before a bounded cost estimate and explicit owner approval.** Read `config/models.json`, `core/cost_ledger.py`, `reports/cost_log.jsonl`, `MAX_TEST_BUDGET_USD` and the vertex-media-budget-guard skill first. Do not assume model names: use what the existing probe reports as available. Say what is fixture and what is live.
- **Do not judge your own work by a green build.** Render the reels, look at sampled frames, listen to or measure the audio, read the scripts. Report negative evidence.

## 1. Verified starting point (re-verify in M0, do not trust blindly)

| Area | What exists | Where |
|---|---|---|
| Spec contract | schema, validator, 13 whitelisted components, limits: reel 20–35 s at 30 fps, 2–16 scenes, ≤12 captions per scene, ≤96 chars per caption, 96 KB | `app/src/capx/motion/spec.ts` |
| Simulators | refund invariant, webhook retry, backoff, timeout vs failed, counter reset, cache expiry; SIMULATORS registry | `app/src/capx/motion/simulate.ts` |
| Lessons | authored Payments explainers and Beacon lessons as builders | `lessons.ts`, `beacon-lessons.ts` |
| Renderer | trusted scenes, `motion:render` CLI | `remotion/src/motion/*`, `remotion/package.json` |
| Learner UI | RevisionReels filters by learnedConcepts plus reviewed artifacts; FSRS card UI | `app/src/capx/experience/Motion.tsx`, `Revision.tsx` |
| Providers | Vertex Gemini roles; Anthropic client and staged orchestrator; ElevenLabs with word alignment | `config/models.json`, `core/vertex_client.py`, `scripts/capx/intelligence/ai/*`, `core/elevenlabs_client.py` |
| Budget | cost ledger and guard | `core/cost_ledger.py`, `.claude/skills/vertex-media-budget-guard/` |
| Review | G4 reviewer selects exact candidate; ReviewedMotionArtifact carries provenance | `docs/capx/astra-v2/06_PHASE6_REVISION_REELS.md` |

Known gaps this work closes: no characters or comedy components, no kinetic captions, no creative variants of the same concept, filtering is by "learned concept" only (no ranking), no reel outcome measurement, and no deterministic render QA beyond the validator. Inspect branch swastik-learn-reels for reusable ideas, but do not merge it blindly.

## 2. The five signature moves

1. **Counterfactual payoff.** A wrong prediction does not show a red cross. It runs the learner's chosen answer through the simulator and shows the character's world breaking (for example the ledger actually refunding more than was captured), then replays the correct choice. Phase 6.3 already allows this: server binds the correct outcome, branch IDs are validated, bounded props only.
2. **Misconception-targeted selection.** Each wrong option in a recall or prediction question maps to one misconceptionId. The recommender picks the reel that fixes the specific misconception the learner showed, not just the topic.
3. **Variant families with identical teaching content.** Roast, POV and Clean variants of a concept share the same fact pack, prediction question and answer, and transfer pool. They differ only in presentation. That makes comparisons fair and lets the recommender choose tone without changing what is taught.
4. **Fresh-number transfer check.** After a reel, the learner gets an unseen problem generated by the same simulator with new parameters (never the parameters used in the reel or its practice). Correctness is deterministic and no exam material is involved.
5. **"Why this reel" with real evidence.** Every recommendation stores and shows its reason and score breakdown, derived from persisted learner state. No invented stats.

## 3. Architecture

```
Concept registry ──► Fact pack (simulator) ──► Generation Factory ──► candidate MotionLessonSpecs
                                                    │                         │
                                         Deterministic gates (A) ◄────────────┘
                                                    │ pass
                                      Advisory critic (B)  ──► scene-level repair (bounded)
                                                    │
                                   Human review G4 (exact candidate) ──► approved variant family
                                                    │
                          Render + media QA (A, frames/audio/layout) ──► published artifact
                                                    │
Learner state (FSRS due, misconception events, prefs) ──► Recommender ──► Reel feed ──► Telemetry (C)
                                                                                         │
                                           explicit recall + rating ──► existing FSRS path (only place that schedules)
                                                                                         │
                                                         transfer item (fresh params) ──► outcomes ──► variant stats
```

### 3.1 Concept registry

Create a typed registry (`app/src/capx/motion/concepts.ts` or equivalent) mapping conceptId to: reviewTopic, misconceptionIds, simulator id and parameter ranges, prediction question template, transfer generator, prerequisite concepts, course/unit/objective binding. Seed with: cumulative refunds (`payments.refund-invariant/1`), duplicate retries (`payments.webhook-retry/1`), exponential backoff (`payments.backoff/1`). Beacon concepts (counter reset, cache TTL) come after the loop works.

### 3.2 Variant family

Sidecar metadata keyed by artifact hash (do not bloat the spec): `{ familyId, conceptId, misconceptionId, format: 'roast'|'pov'|'clean', toneLevel: 0|1|2, characters[], factPackHash, predictionHash, transferPoolId }`. Variants in a family must share factPackHash and predictionHash; a test enforces it.

### 3.3 New trusted components (minimum, each with typed bounded props, reduced-motion path, tests)

- **character-stage**: original characters Bob (overconfident junior engineer) and Alice (calm senior who finds the bug), SVG-based with expression enum, position, entrance, and bounded reaction. No resemblance to real people or known characters.
- **chat-thread**: animated workplace messages (records of speaker, text, tone).
- **reaction-burst**: error explosion, sweat, confetti. intensity 0–2; intensity 0 and the reduced-motion path render a static equivalent.
- **kinetic-caption**: word-synchronised captions driven by ElevenLabs word timings with emphasis markers. Falls back to the existing caption path when no timings exist.
- **camera-move**: bounded zoom or pan props (no free-form transforms).
- Extend **prediction** with optional branches for the counterfactual payoff. Branch IDs validated, correct branch bound server-side.

Reuse ledger, number-line, split-compare, packet-flow, backoff-timeline, code-diff, incident-trace for the "visual proof" beats. Reuse existing SFX under `app/public/media/sfx/` after confirming rights. Phase 6's bans on decorative shaking and excessive cuts still hold: motion intensity is a bounded prop, and the Clean format plus reduced-motion must be calm.

### 3.4 Generation Factory (stages; merge stages that do not measurably help)

1. **Fact pack** (deterministic, no model). Simulator facts, the misconception, the correct reasoning, prediction question and answer, transfer item. Hash it.
2. **Writer** (one model call). Input: fact pack, format template, golden exemplar, component schema, tone policy. Output: beats (hook, setup, escalation, prediction, reveal, punchline) as a draft spec. Money only via placeholders.
3. **Hook best-of-N.** Generate 5 hooks for the chosen script only (cheap). Critic ranks, the human picks one at review.
4. **Critic** (independent model family from the writer when available). Returns per-beat issues with scene IDs and concrete fixes. Advisory only.
5. **Scene-level repair.** Regenerate only flagged scenes, at most 2 repair rounds, then fall back to the authored golden spec and label it. Never silently fall back.
6. **Motion compile.** Server resolves IDs, binds course/objective/misconception, runs validateLesson, computes digest and provenance (origin: 'model-draft').
7. **Narration** (only after human approval of the script) via ElevenLabs with word timings, within the existing allowance, cached by request hash. Approved voice IDs only.

Golden exemplars: hand-author one reel per format for cumulative refunds first (M2). They set the quality bar and serve as few-shot exemplars. Store prompts under version control with a promptVersion that lands in provenance.

## 4. Tone and safety policy (enforced by lint, not by hope)

- Formats: roast and pov are opt-in "spicy" styles; clean is the default. All teach identical content.
- toneLevel 0 clean, 1 sarcastic and mild, 2 profane. Level 2 requires an explicit learner opt-in stored in learner preferences, shown with a plain description, reversible in one tap, and honoured by the recommender as a hard filter. Default is 0 everywhere, including the demo, unless the owner turns it on.
- Humor targets fictional characters, bad assumptions and absurd situations only. Never second-person insults at the learner. Never slurs, protected-group content, sexual content, or real people. Profanity lint: allowlisted mild vocabulary only at level 2, blocklist always, "you"-directed insult pattern check. Failures are hard rejects.
- Captions and transcripts always exist. No forced audio. Keyboard and screen-reader alternatives for predictions. Mute and replay available.

## 5. Evaluation engine

**Layer A: deterministic hard gates** (any failure rejects, regardless of entertainment value). Existing validator; fact recompute; placeholder-only money; concept and misconception match the assignment; valid prediction with correct answer and branches; duration 20–35 s; hook element present within the first 3 s; caption and narration alignment within 150 ms when narration exists; layout assertions from the headless render (every text box inside the 9:16 safe area, no overlap, no clipping, minimum font size); audio present when required, no clipping, integrated loudness near −16 LUFS with true peak ≤ −1 dBTP; tone lint; trusted components only; provenance and content hash recorded; reduced-motion render succeeds. Sample frames into a contact sheet saved with the report. If the renderer is unavailable, say so; do not fake a render.

**Layer B: advisory creative and educational critic.** Fixed rubric: hook and curiosity 15, comedy and originality 15, explanation clarity 25, visual storytelling 15, prediction quality 15, memorable takeaway 10, pacing and accessibility 5. Output must include specific fixes per scene. Randomise script order and hide model names when humans compare. The 80/100 threshold is an editorial gate, not a measure of learning. Validate the critic itself: when humans rate the 9 benchmark scripts, report how closely the critic's ranking agrees with them, and say the sample size.

**Layer C: learner outcomes** (the only layer that measures learning). Per impression record exposure and completion, prediction correctness and branch, explicit recall rating, immediate transfer correctness on a fresh-parameter item, and (when time has elapsed) delayed transfer. Randomise between eligible variants of the same family for consenting learners, with a plain disclosure and an opt-out. Report n, interval (Beta credible or Wilson) and "insufficient data" below a minimum n. Optimise learning per minute, not watch time. Next-day retention requires real elapsed time: never fabricate it. Show hypothetical numbers nowhere.

## 6. Recommender

Two stages, both explainable, versioned weights in config, unit-tested.

**Stage 1: which concept.** Candidates: FSRS-due cards, open misconception events, role-relevant concepts. For each: `priority = w_due·(1 − retrievability) + w_miss·recent_misconception + w_role·role_relevance − w_seen·recent_exposure`. Eligibility: the learner actually studied or practised the concept (Phase 6.5), the edition-compatible approved spec exists, otherwise fall back to the existing text recall card, otherwise an honest empty state. Session builder: due cards first, cap from the learner's real daily-limit setting, interleave, at most two consecutive items from the same module, non-due extras only when the learner chooses them.

**Stage 2: which variant of that concept.** Hard filters first: approved, edition-compatible, toneLevel ≤ learner opt-in, render or interactive fallback available, not shown in the last K impressions. Then: `score = a·misconception_match + b·gain_hat + c·tone_fit + d·novelty + e·editorial_prior`

- misconception_match: 1 for the exact misconception the learner showed, 0.5 same concept, 0 otherwise.
- gain_hat: Thompson sample from Beta(α, β) over "fresh-transfer correct after viewing", with the prior seeded from the editorial rubric so cold start works. Exploration is capped (default 10–15%) and only among already-eligible top-k variants.
- Store the selection propensity (Monte-Carlo estimate) with every impression so the data supports honest later analysis.
- Never label a learner with a fixed "type". Preferences are stated settings plus transparent recent behaviour.
- Provide a "Why this reel" card (reason and score breakdown) and one-tap "less spicy" and "show me a clean version".

## 7. Data (additive migrations only; coordinate numbering with the primary integrator)

Propose `platform/011_reel_engine.sql` containing at least: `reel_variants` (family metadata above), `reel_impressions` (learner, variant, reason, score breakdown, propensity, policy version, experiment arm), `reel_outcomes` (impression, completion, prediction answer and branch, recall rating link, transfer item id and correct, timestamps), `learner_media_prefs` (tone opt-in, experiment consent). Idempotency keys on every write. Cross-user access tests. No private exam content stored or shown.

Event contract the Live AI Workplace agent will emit later (implement a consumer and a mock producer now, using the existing checkpoint and practice failure path): `misconception_detected {learnerId, conceptId, misconceptionId, evidenceRef, sourceAttemptId}`. Consumers must be idempotent per sourceAttemptId. Do not build the workplace in this work.

## 8. Milestones and stop points

Work one vertical slice at a time. Each milestone ends with tests, real inspection, a commit, STATE.md and a short report section. Stop at every HUMAN GATE and show exact localhost links and actions. Never impersonate the owner.

- **M0 Baseline** (read-only). Verify worktree, run the existing motion tests and tsc, confirm renderer availability, current budgets and spend, available models via the existing probe. Produce concise verified findings, any contradiction with section 1, and a bounded cost estimate for M3 (9 scripts × models, critic calls, 3 TTS renders). **HUMAN GATE H0**: owner approves spend.
- **M1 Contracts.** Concept registry, variant sidecar, transfer generators from simulators (with a test that transfer params never equal reel params), telemetry migration, recommender skeleton with fixtures, tone lint, event consumer. No models.
- **M2 Creative lab, authored.** The new components plus three hand-authored golden refund reels (roast, POV, clean). Render, inspect, iterate until they are genuinely watchable. **HUMAN GATE H1**: owner watches the golden reels and says what to change. Do not continue until the format feels right.
- **M3 Generation factory + benchmark.** Implement stages. On identical fact packs, run available verified models to produce 9 candidate scripts (3 concepts × 3 formats) per writer, with a blinded static review page (localhost) showing scripts side by side, rubric scores hidden until the human votes. **HUMAN GATE H2**: owner selects the best 3. Render only those. Run Layer A and B. **HUMAN GATE H3**: owner watches the 3 rendered reels and approves or requests changes. No mass generation before H3.
- **M4 Evaluation engine.** Layer A as a reusable CLI (`npm run reel:qa -- <specId>`) with a JSON report and contact sheet; Layer B critic; Layer C instrumentation and a small admin view with n and intervals.
- **M5 Recommender and feed.** Stage 1 and 2, session builder, "Why this reel" card, preferences UI, desktop and mobile, keyboard and reduced-motion, visually inspected. Wire into the existing Revision page and RevisionReels, replacing the topic-only filter without breaking it.
- **M6 Closed loop.** Learner gets a checkpoint or practice question wrong, the misconception event fires, the matching variant is recommended with a reason, the learner watches and answers the prediction (wrong branch shows the counterfactual), rates recall (single FSRS event), then solves a fresh-parameter transfer item, and the outcome is stored. Adversarial tests: unstudied concept, duplicate submission, offline replay, stale edition, other learner's data, tone opt-out, no approved variant, passive playback creates no FSRS event or evidence.

If time is short, cut in this order: Beacon extension, POV format, hook best-of-N, admin view. Do not cut: counterfactual payoff, deterministic QA, the closed loop, human gates.

## 9. Acceptance

- [ ] Existing motion tests, schema fixtures, five Payments assets, Beacon lessons and legacy FLUX reels pass unchanged.
- [ ] Three approved, rendered, watchable reels from a model-driven pipeline (one per format or per concept as the owner selected), each with spec, script, provenance, media manifest, contact sheet and Layer A report.
- [ ] Nine-script benchmark report with the fixed rubric, models used, token and cost totals from the ledger, blinded human selection record and critic-vs-human agreement.
- [ ] Layer A rejects malformed, factually wrong, over-long, clipped-caption, silent-when-required, lint-failing and untrusted-component specs (negative tests present).
- [ ] Recommender: unit tests for both stages, deterministic given a seed, reasons persisted and shown, tone hard-filter honoured, cold start works, no passive-playback side effects.
- [ ] Closed loop works end to end in the real browser on desktop and mobile with the real FSRS path and a fresh-parameter transfer item.
- [ ] `reports/astra-v2/REEL_ENGINE_REPORT.md` separates fixture vs live, automated vs human review, and states what is not proven (for example no delayed-retention data, small or no pilot n).
- [ ] Final answer lists exact commands, localhost links, commits, files changed and remaining risks.

## Baseline corrections recorded in M0

See `reports/astra-v2/REEL_ENGINE_REPORT.md` § M0. Where M0 contradicts section 1, the report wins.
