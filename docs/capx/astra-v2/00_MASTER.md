# CAPABLE X — master plan and execution contract (v2)

Repo: `prorm/Whack`. Baseline `demo-phase-final@ab2aa27657f55bc18b772e2da6bcafaa51a98215`. Fetch and inspect the latest head. If new changes exist, reconcile them before work. Create a dedicated implementation branch from the verified head unless the owner explicitly requests edits on that branch. Preserve stable earlier release branches. Never force-push, discard user changes or overwrite main.

Read this pack instead of older Astra specifications. Actual source is authoritative for existing behavior; this pack governs upcoming work. The repository already has a staged curriculum repair and optional Anthropic integration. Do not implement those again.

## 1. Product

**Find a role. Prove you can do the work.**

AI teaches. Code verifies. Humans judge.

Employer describes work → canonical capability DAG and confirmed role → Career GPS → reviewed curriculum → Watch / Read / Explain / Practice → realistic workplace work → targeted recall and revision → unseen deterministic assessment → exact human review → signed evidence → consented employer opportunity → changing role requirements update only applicable learning gaps.

CAPABLE is education-to-employment infrastructure, not a video aggregator or a generic chatbot. Topic Clips reduce time spent hunting through long tutorials; they are part of the curriculum, not the primary product. Curated external content complements original reviewed explanations, simulations and practice. Reels revise concepts already encountered and never replace primary teaching.

Four dashboards share one PostgreSQL account and canonical evidence projection. Extend the new fictional Beacon Cloud Junior Observability Engineer course (Prometheus, Grafana, OpenSearch, Python, DSA, caching) while preserving Paylane, KiranaCart, Metro Ledger, the existing software/energy/trade pathways and legacy FLUX. Do not portray fictional demo companies as real employers. Learning efficacy, hiring outcomes, cost savings and onboarding impact are hypotheses until measured in actual pilots.

## 2. Iron rules

1. **Context and source first.** Read REPO_FACTS, ARCHITECTURE_CONTRACT, EVALUATION_PROTOCOL, STATE (if present), current phase and actual relevant source. Verify paths/tables/commands before using them. Correct facts and STATE in the same commit. Read current CLAUDE.md, SRS, PLAN, TRACEABILITY, repair/final/release handoffs.
2. **Extend, never duplicate.** Existing `ai/client.mjs`, Anthropic/Vertex adapters, PROMPTS, STAGE_CONTRACTS, fixtures, locks, existing ledger, A2.1/A2.2/A2.3 and gate promotion remain the single LLM pipeline. No Gemini Developer API gateway, generic duplicate prompt registry, second mode or budget. Existing jobs/runs/stage_runs are authoritative for role pipeline. Add independent work queue only for a demonstrated unrelated task.
3. **Bounded model work.** Use short refs, deterministic server IDs/quote anchoring, verified model/region/rates, <=4 units per batch, existing guarded input, cache, schema and semantic validation, durable parts. Retry only failed parts. No paid call outside the budget guard. Do not re-enable excluded Neon without approval and evidence.
4. **One canonical evidence system.** Kebab-case taxonomy IDs; pending cannot award. Use approved, versioned assessment registry, existing trials, signed receipts, mentor attestation and consent. Only graded unseen work is professional evidence; practice, notes, assignments, course completion and reels are not. AI never grades, approves, awards, ranks job readiness or executes generated code. Hazardous work requires supervised outcomes.
5. **Rights and provenance first.** No unauthorized YouTube scraping/transcript extraction/download/rehosting. Official discovery/embedding only, and actual reviewer-confirmed timestamps. Authorized local tutorials may be analyzed, excerpted and clipped only within recorded rights. A local file is not automatically licensed. Metadata-only ranking cannot assert actual explanation quality. No full third-party article bodies or transcripts persisted. Attribute source, creator and original link; opt-out/revocation takes effect.
6. **One media engine.** Retain `MotionLessonSpec` and trusted React/Remotion renderer; extend components/simulators. No parallel ReelSpec/renderer or arbitrary model-written code at runtime. Keep existing 20–35 s reels and 60–150 s explainers. Topic Clips are Watch resources, not reels by default; they do not need G4 unless incorporated in generated media with rights and review.
7. **Facts from verifiable sources and code.** Computed educational numbers resolved by deterministic simulators/oracles. Do not invent URLs, stats, durations, citations, timestamps or assessment eligibility. Raw scenario inputs are allowed; computed outcomes must match code. Use original notes and bounded permitted source evidence.
8. **Human gates are real.** G1 employer requirement confirmation; G2 curriculum; G3 resources/notes/checkpoints (including Topic Clips); G4 generated media; G5 assessment readiness. Use exact artifact selections, role/course versions and hashes. Never silently approve, publish, modify published material or impersonate a reviewer. Scripted rehearsal decisions must be labelled synthetic demo actions.
9. **Security and privacy.** AuthZ, tenant scope, CSRF for mutations, rate limits, bounded input, safe outbound requests, no keys or private exams in Git/logs/client. No arbitrary code on host; a Node permission model or passing hello-world is not sufficient isolation. Integrity observations are not cheating proof. No webcam/screenshot surveillance, forced fullscreen or auto-fail based on losing focus in this release. Static approved exam hints only.
10. **No false success.** Test actual UI/API/database/artifact. Distinguish authored, fixture, cached, live, draft, reviewed, published and unavailable. A fixture cannot establish live availability. A schema pass cannot establish educational quality. A signed record is not verified identity. A missing runner cannot result in a pass.
11. **One slice at a time.** Real data and observable user journey, tests, visual QA, commit, STATE. No large unrelated refactors; preserve private env, DB backups, keys, vault, media; no force-reset. Single integrator manages shared files and migrations. Read-only reviewer/subagents may challenge results but never edit the same files concurrently.
12. **External blockers do not stall everything.** A phase has required local acceptance and separate conditional live/production/human gates. PASS, FAIL, BLOCKED, NOT_RUN, NOT_APPLICABLE are distinct. A blocked feature cannot count as shipped. Move forward only if required predecessor contracts pass and the safe fallback is actually tested. No faked acceptance or unreachable dependencies.

## 3. Phase map and critical path

| Phase | Required local demo slice | Conditional extension |
|---|---|---|
| 0 | Verify current branch and working baseline | live services audit |
| 1 | existing seams, safe source I/O, private video storage/range | distributed task worker, object storage, metrics backend |
| 2 | Beacon graph and repaired staged curriculum draft, G1/G2 review | additional professional domains |
| 3 | real local Topic Clip ranking/review/playback; source adapters | live YouTube/API discovery; authorized ASR/video understanding |
| 4 | reviewed notes/checkpoints/four lanes; learner consumes actual approved artifact | full resource coverage |
| 5 | local observability practice and reviewed assignment | real external labs/isolated Python/GitHub OAuth |
| 6 | existing renderer extended; meaningful prediction and FSRS reel | extra cinematic primitives |
| 7 | narrow approved unseen observability proof; preserve Payments exam | verified isolated applied-code test |
| 8 | completion + signed certificate view/PDF/consent | Open Badges interoperability |
| 9 | security/performance evidence | live Prometheus/Grafana, load targets |
| 10 | stable golden journey, offline fallback, actual timed rehearsal | authorized phone HTTPS deployment |

**No arbitrary content inflation.** Original broad roadmap remains an expansion target: 6+ modules, 24+ units, 80-item bank, richer resource and lab coverage only after a meaningful coherent pilot. Start with approximately 8–16 learning units across foundations/core/applied/capstone and 3+ substantive modules if the confirmed scope fits; expand for real required coverage rather than padding. Never silently omit confirmed required work: unresolved objectives are explicit learning-only/pending. Existing 10–20 minute unit, <=90 minute module contract applies unless source and validated migration say otherwise. At least three representative units are fully usable through the lanes available in that edition. Published scope and certificate rules must be achievable.

**Gate sequencing:** confirm G1 → deterministic draft + A2.1/A2.2/A2.3 + A3 → G2 exact selection → G3 resource/note/checkpoint review; prepare applicable G4 motion and G5 assessment → existing transactional admin publish. Check actual pipeline state transitions before changing. Phase 3 can prove draft clip preview on existing published course or disposable test edition, not depend on all later phases. Finalize G3 after Phase 4 material is selected; don't approve then mutate. If a published edition changes, publish a new version or use existing reviewed availability overlay, never silently replace an approved artifact. Do not put later phase dependencies into an already blocked gate. A limited edition can publish with explicit optional lane unavailability only when current rules permit; do not misrepresent scope.

## 4. Agent method

One primary coding agent owns integration; use independent reviewer/test agent if available. Follow EVALUATION_PROTOCOL. For each slice:

- Inspect source/DB/route/config and write observed baseline in STATE. Record file ownership, migration plan and acceptance example. Avoid new package until actual need verified.
- Implement vertical slice, including persisted state and error handling. Write positive and negative regression tests before calling it done. Capture browser trace/screenshot for visible changes; inspect images and actual playback. Run target suite, fix problems, check diff for secrets and architectural duplication.
- Commit coherent checkpoint (`phaseN(sliceK): ...`) and update STATE with exact next action. Do not fabricate tests or human decisions. Pause for actual user rights/approval/visual checks only where necessary; continue unrelated safe work.
- At phase end run all baseline gates (or record external blocker), independently evaluate slice, report evidence and remaining scope. Only advance required dependencies when they pass. Maintain `reports/astra-v2/PHASE_N_REPORT.md` and `docs/capx/astra-v2/STATE.md`. Keep final docs alongside this pack; no changes to historical reports.

## 5. Configuration and budget

Read exact current env readers and `.env.example`. Private `CAPX_ENV_FILE`; no secret values in example or reports. Reuse `CAPX_AI_MODE=off|fixture|live`, `CAPX_SOURCES_LIVE`, existing provider/model vars, PostgreSQL ledger, per-provider caps and kill switches. Do not create CAPX_LLM_MODE, duplicate GEMINI_API_KEY gateway, duplicate daily budget or a mode that treats fixtures as live. Saved metadata snapshots retain actual source/date/provenance. Explicit separate opt-in for authorized source video transcription/analysis; provider upload is a rights/privacy decision as well as spending. Existing ElevenLabs credit checks/overage prevention. No Veo/generative video required. Historical authorizations are not new spending permission; re-read actual commitments and approvals. In fixture mode no live provider calls or source requests.

All npm dependencies live in `app/package.json` for app/server; Remotion has a separate package under `remotion/`. No root package.json. PowerShell `npm.cmd`. Node 22.20+ compatible. Use separate disposable PostgreSQL test databases (intelligence role with CREATEDB) and signing key. Back up release DB before additive migration, never alter an applied migration.

From repo root, verify commands exist then use:

```powershell
$env:CAPX_ENV_FILE = '<private env path>'
npm.cmd ci --prefix app
npm.cmd run capx:migrate --prefix app
npm.cmd run capx:seed --prefix app
npm.cmd run check --prefix app
npm.cmd run capx:check --prefix app
npm.cmd run capx:ai-check --prefix app
npm.cmd run capx:motion-check --prefix app
npm.cmd run capx:assessment-check --prefix app
npm.cmd run build --prefix app
node --use-system-ca scripts/capable_server.mjs --host 127.0.0.1 --port 4173 --data <private-release.sqlite>
```

Use existing `verify_browser.mjs`, `verify_motion_ai.mjs`, `verify_voice_ui.mjs` and browser config `PLAYWRIGHT_MODULE` / `CAPX_BROWSER_CHANNEL`; extend rather than duplicating. Run browser tests on built current commit, disposable DB. Test fresh and upgraded migration, authorization matrix and failure cases. Remotion install `npm.cmd ci --prefix remotion` if needed; actual render/ffprobe/audio checks and human listening.

## 6. Reports and completion

Phase report records commit, changed paths, migrations, new env names only, exact commands and exit counts, acceptance table, actual source/provenance/cost records, screenshot/media hash evidence, independently reviewed negative cases, human actions, blockers and exact next action. Use STATE_TEMPLATE. No completion percentage derived from a checkbox count. No production claim based on local tests. Definition of done: real local golden journey including clip and approved curriculum, stable existing Paylane proof, honest scope of new observability evidence, signed credential, consent and drift, verified media and assets, clean branch, reproducible startup and a human-timed five-minute demo. Preserve an offline fallback and stable checkpoint.
