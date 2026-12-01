# Evaluation protocol — independent agent and product gates

Purpose: prevent superficially plausible implementations. A coding agent must demonstrate the feature through actual runtime evidence, independent expected outcomes, negative cases and human product review. This applies to all phases, not merely Phase 10. Use a read-only evaluation agent with the same specification but without trusting the implementer's report where available. If only one agent is available, perform a separate verification pass from the acceptance criteria and actual code; record this limitation. Do not invent an independent reviewer.

## 1. Before implementation

Record commit, worktree, actual owner paths, existing tests and intended behavior. Write a requirement-to-test matrix with stable IDs and at least one positive and negative example per new seam. Reserve a small held-out evaluation set whose expected labels are reviewed by the owner/qualified reviewer before tuning. Keep evaluation fixtures distinct from training/development fixtures; don't feed answers to the generator or alter expected results after looking at a model output without documenting and re-running all models. Do not change thresholds to fit results. These are proposed engineering targets, not measured product efficacy.

A test result is meaningful only if it runs against current code and data, observes the real API/database/browser behavior or a real isolated oracle, and would fail for an intentionally wrong implementation. A mock transport can test contract/availability handling but not live provider quality. Tests should include an intentionally wrong answer, stale artifact, cross-tenant request and retry/duplicate case as appropriate.

## 2. Review stages and severity

| Gate | Evidence | Reject if |
|---|---|---|
| E0 architecture | git diff + ownership map | duplicated existing gateway/registry/queue/evidence/renderer, incompatible migration, secret in Git |
| E1 functional | unit, migration, integration command + actual observed result | required behavior absent, status hardcoded, no real persistence, stale build |
| E2 adversarial | authorization matrix, negative inputs, retry/crash, tamper | unauthorized access, private answer leak, invalid evidence, unsafe code execution, source-rights violation |
| E3 intelligence/content | blinded rubric on held-out inputs, provenance, validator outputs, costs | made-up IDs/source/timestamps/facts, missing coverage, low educational quality, fixture portrayed as live |
| E4 user experience | actual desktop/mobile trace, screenshots, playback, accessibility checks | broken primary path, clipping/inaudible media, misleading status, unusable controls |
| E5 end-to-end | two clean-reset runs and operator review | cross-role artifact/version inconsistency or evidence not preserved |

Severity: P0 = security/rights/evidence/budget/incorrect publication; P1 = broken main user journey/incorrect important teaching; P2 = scoped usability/content issue; P3 = cosmetic or optional. Any P0/P1 fails the required gate; no average score can override it. Optional feature blocked by external dependency is not P0 if disabled with clear tested fallback. A phase can be `LOCAL_PASS / LIVE_BLOCKED / HUMAN_REVIEW_PENDING`; never shorten that to `PASS` for all scopes. Record reviewer and limitations.

## 3. Compiler and curriculum evaluation

Use Paylane, Beacon Cloud, one API/data role, and adversarial optional/negated/unsupported/credential/injection cases; compare explicit and inferred capability sets separately. Exact source span validity 100%; no unauthorized ID or pending proof award; proposed recall >=85%, precision >=80% on a reviewed set with sample sizes and actual FP/FN. Review expected synonyms/acceptable alternatives before benchmarking. Do not require a fixed count of requirements.

For A2, validate coverage, prerequisite order, complete batch assembly, durations, stable IDs, evidence mapping, and promotion to pinned course. Include a failed batch + successful prior batch resume case. Evaluate human rubric 0–2 each for factual accuracy, workplace relevance, depth, teaching clarity, misconception usefulness, worked example, actionable practice and assessment alignment. Target >=12/16 and no 0 for accuracy or alignment on a held-out sample of >=3 units (reviewed sample, not entire course claim). Compare at least one authored baseline and generated outputs if authorized; same input/criteria, hide model names during review. Record prompt/model/provider, mode, latency, repair count, costs/reservations, sample and reviewer; no inferred price. An excellent generated draft isn't learner-visible until explicitly selected and published.

## 4. Topic Clips evaluation (Phase 3)

Owner/mentor views the actual authorized long tutorial and marks gold coherent intervals for >=3 topics and >=1 absent/ambiguous query. Include distractor intervals with shared words but wrong explanation, boundary near sentence/example end, near-duplicate overlaps, optional two different valid explanations. Hold out at least one query during tuning. Gold record: objective, parent digest, acceptable intervals, must-include concepts, must-not-cut context, language, reviewer rationale. Compare lexical retrieval to optional model rerank; never claim video understanding if only transcript/metadata read. Record whether input was metadata, chapter, transcript or actual approved video/audio analysis.

Candidate metrics: top-1 acceptable range, recall@3, overlap IoU = intersection / union against acceptable gold range, start/end absolute error, abstention on absent query, invalid time/rights rejection. Suggested first pilot target: acceptable top-1 on >=2/3 positive topics, recall@3 on all 3, IoU >=0.5 or reviewer-approved equivalent coherent range (record rationale); 100% invalid/out-of-bounds/revoked and absent query handled without fabricated segment. If sample is small report counts rather than statistically strong claims. Human quality rubric 0–2 each: objective match, factual accuracy, self-contained context, worked example/clarity, boundary completeness, length/level/language fit. Require >=10/12, no 0 on correctness or boundaries for published clip. Review actual playback, not transcripts alone. Rank top-k only valid candidates; abstain when insufficient evidence. Record algorithm/rubric versions and actual time ranges. Verify local clip start within 0.25s of requested time once decoded and stop no later than end + 0.5s in active normal playback on tested browser (measure and report actual tolerance; frame/keyframe behavior may differ). For external official embed, report measured supported behavior separately; do not promise frame-exact control. Test scrub/seek outside clip, buffering, captions, reload, rights revoke, cross-learner access, offline, no completion/evidence award. No third-party bytes downloaded.

## 5. Practice, revision and exams evaluation

For each deterministic oracle: known-good reference passes, known-wrong plausible solution fails, edge case and seeded variant replay stable, numeric tolerance explicit. Practice or assignment never awards proof; no approved assessment => pending. Exam tests include hidden answer DTO privacy, timeout, repeated/concurrent submit, unapproved items, unavailable runner, exact mentor scope, void/revoke, wrong learner, no evidence on failure. Isolation tests independent of smoke and only on authorized sandbox. Static hint assistant can't expose answers; verify adversarial cases including encoded/multilingual requests, injection, multi-turn, prohibited answer context. No actual offensive action on external systems. Human review of integrity concerns; never automatic cheating judgement. FSRS requires actual recall rating, one event per idempotency key, no revision of unstudied concepts, no award; verify known dates against installed ts-fsrs version. Motion validator rejects malformed spec, unapproved component, invalid reference, computed false fact and inaccessible interaction; view start/middle/end and prediction branches, ffprobe and captions/audio sync when rendered.

## 6. Phase report and independent challenge

In `reports/astra-v2/PHASE_N_REPORT.md` (not generated from optimistic checklist alone):

| Requirement ID | Scope (local/live/human/production) | Expected | Actual observed evidence | PASS/FAIL/BLOCKED/NOT_RUN/N/A | Severity / owner |
|---|---|---|---|---|---|

Record actual test commands, exit codes, counts, commit, migration names, redacted invocation/artifact IDs, screenshots, hashes and test data provenance. For each major result, reviewer selects at least one failure case not written by implementer and attempts to falsify the claim. For example, change a cue timestamp, reject a G3 resource, reload after failed batch, request another learner's private clip, try a pending capability, or inspect a tampered receipt. Record actual observed response; fix P0/P1 before phase local acceptance. Do not allow an AI critic or grading model to substitute for deterministic or human gates. Keep no secrets in reports. Human checkpoints include actual local route, selected artifact hash, decision/role/date, explicit pending status if not reviewed. Run full regression after corrections; no deleting tests to make green.
