# Reconciliation log — original Astra phase pack to v2

Source basis: the 11 original Markdown files in the supplied archive; local repository audit supplied by user; GitHub branch/tree and comparison at ab2aa27, repair reports and AI/motion source. This is a specification revision, not runtime implementation. All original numbered phases retained and rewritten. Source filenames kept for straightforward replacement; new folder avoids conflicting instructions. The original roadmap's broader goals remain conditional backlog, not silently completed features.

| Conflict / risk in original pack | Decision in v2 |
|---|---|
| Old branch and stale snapshot; older A2 failure | Current demo-phase-final@ab2aa27; actual repair and Anthropic already present, don't redo |
| Second Gemini Developer API/llm.mjs, replay mode, AJV/new prompt registry, independent budgets | Existing provider client, PROMPTS/contracts/lock/schema/guard and capx_intel.cost_ledger. Existing modes only; no silent fallback |
| Duplicate role job queue and resource candidates/source/quota tables | Reuse existing role jobs/stage_runs and catalog/placements/evaluations/scout tables. Only separate non-role task when necessary |
| Dotted IDs, alternate assessmentSupport flag, conflicting duration limits and single large A2 output | Canonical kebab-case proof.kind, pending, existing A2.1/A2.2/A2.3 (<=4 units), 10–20min/unit and <=90min/module |
| Metadata-only resource ranking presented as content understanding; scraper emphasis | Topic Clips with authorized actual local original, verified time cues, retrieval/ranking/rerank/abstention, G3 human review, measured playback; official YouTube embed only |
| Fixed 90% resource coverage, 24 units, 80 questions, forced >=12 requirements | Coherent pilot with actual required coverage and human-approved scope; explicit gaps; larger targets conditional expansion, no padding |
| Parallel notes system / TS+.mjs duplicate formula / different placeholder syntax | Reuse reviewed A2.2, existing G3, one deterministic TS calculator/simulator, current {{alias.key}} |
| Labs/Judge0 required despite no Docker, code runner smoke treated as safety | Local deterministic practice, optional actual isolated runtime with independent validation, pending if unavailable; no arbitrary host code |
| No-code assignment and GitHub pass could be mistaken for proof | Keep builder/review, versioned revision, metadata check only, no repo execution/authorship claims, completion not capability |
| Separate ReelSpec 8–15s and new engine | Existing trusted MotionLessonSpec/React/Remotion, 20–35s and 60–150s, meaningful observable new scenes, no legacy rewrite |
| Reels and confidence automation risk passive recall claims | Explicit recall and idempotent FSRS only, studied concepts, no proof; accessibility and reduced motion |
| Duplicate test_attempts, auto-submit/paste restrictions, optional webcam, free-form LLM in exams | Existing trials/registry/evidence, privacy-minimized flags, human review, static approved hints, no automatic cheating decision; full code exam conditional |
| Certificate independent truth, retroactive rules, uncertain VC-JWT and LinkedIn specs | View over valid receipts, versioned completion, existing issuer/consent/revoke, PDF/native signed JSON, standards conformance optional verified |
| Massive ops/load prerequisites and 8-min demo | Measured local performance/security, optional Docker ops and scale; 5-min actual human rehearsal with offline fallback |
| “No blockers” and forbidden-word scanner rejects legitimate placeholders/fixtures | Explicit local/live/human/production acceptance; EVALUATION_PROTOCOL and independent adversarial review, no fake states; targeted actual behavior checks |

## Explicitly deferred/conditional, not removed from long-term vision

Full multi-source video corpus, lawful ASR/multimodal indexing at scale, official YouTube metadata live, advanced graph/search, 24+ units/80+ approved items/full domain coverage, more motion components and tactile interactions, full PromQL/OpenSearch/Python labs, verified isolated code, GitHub OAuth and private repo workflow, interoperable Open Badges/VC, external object storage and distributed workers, Prometheus/Grafana ops, larger load targets and authorized HTTPS/phone proof. Each has conditions and honest status in the relevant phase. Do not let any optional external dependency stop independent safe local work, but never call it implemented until tested.

## Verification limits

GitHub source and committed reports inspected; Windows runtime, test suites, local video, model credentials and current external docs/pricing not independently executed or verified for this revision. The agent must validate before enabling live paths. GitHub write attempt refused with HTTP 403; this archive is repository-ready, not an applied repo commit. No application source, database, media or credentials changed.
