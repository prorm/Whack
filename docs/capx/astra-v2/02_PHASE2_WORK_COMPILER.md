# Phase 2 — Work Compiler and reviewed Beacon Cloud curriculum

Goal: employer describes real work, obtains source-grounded capabilities and a complete useful curriculum. Preserve repaired staged A2 and Paylane. Build observability breadth incrementally without claiming unvalidated proof. Read compiler.mjs, roles.mjs, curriculum.mjs, registry.mjs, taxonomy.ts, capabilityAliases.ts if present, ai/ contracts and WorkProfileEditor/RolePanels.

## 2.1 Plain-language intake
Extend existing work profile form, not a second intake screen or schema. One large textarea and fictional examples, optional structured tickets/stack/AI policy/business invariants. Preserve existing redaction and source X-ray. Spoken input remains optional existing Scribe path with confirmation, no surprise paid call.

Beacon Cloud DEMO: “We run a small cloud platform and need a junior engineer who can keep services observable. They should understand metrics, write Prometheus queries, build Grafana dashboards and search logs in OpenSearch. Write small Python services and scripts, reason about basic data structures and caching, investigate why alerts fired and communicate remediation.” Add optional Redis/Kubernetes and explicit exclusions in separate golden cases. Use fictional names and sanitized source.

## 2.2 Canonical taxonomy — extend one registry
Use current Capability type: id, title, domain, prereqs, terms, proof, hours, optional lab/learn/hazardous. IDs kebab-case; reuse existing programming/http-apis/log-analysis/scripting/regression-testing/linux etc when equivalent. Do not add dotted parallel IDs or claim a new assessmentSupport flag overrides proof.kind. Candidate learning IDs, adapt after source review:

| Capability ID | Prerequisites (new or existing) | Topic |
|---|---|---|
| obs-metrics-model | http-apis | metrics, labels, cardinality |
| obs-prom-scrape | obs-metrics-model | architecture, exporters, targets, TSDB |
| obs-prom-selectors | obs-prom-scrape | selectors, matchers, ranges |
| obs-prom-rate | obs-prom-selectors | rate/increase, resets |
| obs-prom-aggregation | obs-prom-selectors | sum/avg/by/without/topk |
| obs-prom-histogram | obs-prom-rate, obs-prom-aggregation | buckets and quantiles |
| obs-prom-alerting | obs-prom-rate, obs-prom-aggregation | alert rules, for, routing |
| obs-slo | obs-prom-alerting | SLI/SLO/error budget |
| obs-grafana-datasources | obs-prom-scrape | query flow |
| obs-grafana-panels | obs-grafana-datasources, obs-prom-selectors | panels, variables, units |
| obs-structured-logs | log-analysis | log structure, correlation |
| obs-opensearch-index | obs-structured-logs | shards, mapping, inverted index |
| obs-opensearch-ingest | obs-opensearch-index | bulk and pipelines |
| obs-opensearch-query | obs-opensearch-index | query DSL/aggregations |
| obs-opensearch-dashboards | obs-opensearch-query | Discover and visualization |
| obs-python-basics | programming | functions, collections, errors |
| obs-python-instrumentation | obs-python-basics, obs-metrics-model | Python metrics |
| obs-python-search | obs-python-basics, obs-opensearch-ingest | Python search client |
| obs-python-testing | obs-python-basics, regression-testing | pytest |
| obs-dsa-complexity | programming | Big-O |
| obs-dsa-hashmaps | obs-dsa-complexity | hash maps and counting |
| obs-dsa-heap | obs-dsa-hashmaps | heaps, top-k |
| obs-dsa-sliding-window | obs-dsa-hashmaps | streaming window |
| obs-cache-ttl-lru | obs-dsa-hashmaps | TTL, LRU |
| obs-cache-invalidation | obs-cache-ttl-lru | cache-aside, stale data |
| obs-cache-query-results | obs-cache-invalidation | query/dashboard caching |
| obs-redis-basics | obs-cache-ttl-lru | Redis semantics |

All newly added IDs start `proof.kind: pending`. Capability labels must say learning-only until validated. Add aliases in existing alias seam, check duplicates/word boundaries/overlap, no cycles or dangling prereqs. Misconceptions are stable server-bound `mc.` IDs using existing curriculum content, not a second taxonomy format. Phase 7 may validate a narrow capability only after approved oracle-backed unseen tests and actual registry/trial/evidence wiring. A numeric exercise cannot establish production PromQL/Python proficiency; narrow the proof claim or keep pending.

## 2.3 Requirement extraction and graph
Use existing deterministic mapping plus existing A1 contract, guarded source and bindQuote; no new extractor prompt unless changing actual registered prompt/version. Server verifies exact quoted substring and UTF-16 positions; inferred prereqs carry derivation from graph edge, not invented quotes. Do not force 12 requirements from one paragraph. Unknown/ambiguous terms visible awaiting validation; optional/negated requirements not must; no LLM-created capability IDs. Reuse closure/topological sort/shared foundations/diff. Show explicit vs inferred vs pending, why capability required, shared foundations vs company branch, source X-ray. Employer confirms G1 exact role version.

## 2.4 Curriculum via existing staged A2
A2.1 receives confirmed sanitized role and allowed short refs, proposes educational strategy and grouping; A2.2 writes substantive content <=4 units per batch; A2.3 deterministically assembles IDs, objectives, prerequisites, evidence refs and durations. Verify actual code and preserve completed parts; A3 reviews assembled output. Use 10–20min/unit and <=90min/module. Four levels foundations/core/applied/capstone. Candidate modules: metric foundations, scrape/query, dashboards and logs, Python/data/cache, scoped workplace capstone. Pilot roughly 8–16 units, expand for confirmed coverage, not arbitrary quota. Each unit has measurable objectives, explanation, correct worked example, misconception, prediction, realistic application task and observable success criterion, source/requirement binding and explicit evidence eligibility. For unsupported skills allow learning-only content; unresolved required requirement remains visible. No fabricated references. Assessment-first binding through approved registry; G3/G4/G5 future content not prerequisite for A2 draft. Keep preexisting course units and evidence stable on upgrades.

Validation must reject missing/duplicate units, invalid order, unknown IDs, incompatible assessment mapping, false claims, duration overflow, unsupported proof. A3 advisory findings shown to mentor; no automatic approval. Human selects exact A2 artifact via G2, not deterministic fallback mislabelled as generated course. Promote actual generated explanation/worked example/task into learner read model when later gates pass. Test failed batch resumes only failed part, stale decision rejected, course pinning, fixture/live provenance. Verify current provider routes from actual env; use historical Opus/Sonnet routing only as candidate, no unlimited calls.

## 2.5 Golden evaluation and demo
Use EVALUATION_PROTOCOL section 3, reviewed expected labels for Beacon, Paylane, API/data, optional/excluded/ambiguous/injection. Report explicit precision/recall and inferred closure separately, 100% valid source spans and no fabricated IDs. Target >=0.85 recall and >=0.80 precision on reviewed set; record sample size/FP/FN. Don't feed answers to model. Compare actual generated course against authored baseline with held-out units and human rubric. If budget blocked run fixture tests, label live quality unverified. Seed Beacon fictional role/draft preserving existing roles. Add Docker/Redis/Kubernetes via real role edit, show exact version diff and existing compatible Paylane proof preserved; pending not awarded. Mentor G2 actual review; publication only after applicable later gates. Phase 3 uses draft or existing disposable reviewed edition, not falsely published Beacon course.

## Acceptance
- [ ] Existing Paylane compiler/proof regressions pass; Beacon canonical graph correct, no cycles or unknown ID awards.
- [ ] Golden explicit/inferred metrics reported, adversarial cases, exact quotes and optional/negated handling tested.
- [ ] Existing staged A2 fixture and budget-approved live if permitted produce complete valid assembly; failed part resumes; A3 actual candidate and G2 exact review.
- [ ] Actual browser employer intake/G1 and assigned mentor G2, stale review rejected; reviewed learner content verified when course publication available (otherwise track dependent test for Phase 4/10).
- [ ] Drift preserves receipts and new pending gaps. No arbitrary content inflation or unsupported proof claims. PHASE_2_REPORT + commit.
