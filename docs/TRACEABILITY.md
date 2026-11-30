# CAPABLE — Requirements Traceability

**Baseline:** `docs/SRS.md` (30 Nov 2026). **Code audited:** commit `54bb377` plus the uncommitted working tree on 30 Nov 2026 (27 modified files, +354/−125 lines, not yet committed). **Method:** I read the code, ran every test suite, and reproduced each known bug at runtime where I could. README and plan claims were not taken as evidence.

## Status legend

| Status | Meaning |
| --- | --- |
| **Done** | The shipped code meets the requirement at prototype scope, and a test covers it. |
| **Partial** | Some of it exists. The gap is stated in the last column. |
| **Missing** | Nothing in the code implements it. |
| **Blocked** | Can't be finished without an outside account, key, device or person. A Blocked item never counts as Done. |

**Cross-cutting limit (applies to every row):** there are no accounts. Learner progress, published employer requirements, consent choices and the FLUX quick-check passport live in the browser (`localStorage`: [os/store.ts](../app/src/os/store.ts), [flux/passportStore.ts](../app/src/flux/passportStore.ts)). Only lab trials, receipts and share links are on the server, in SQLite, keyed by a random bearer token held on one device ([capable_server.mjs:87-89](../scripts/capable_server.mjs#L87-L89)). A row marked "Done" is done for one device. Phase 1 moves all of it to the server.

## Test baseline (30 Nov 2026, working tree)

| Command | Result |
| --- | --- |
| `npm run test:all --prefix app` | **107 / 107 pass** (52 flux, 30 os, 15 capable server, 6 passport, 4 arena brief). CLAUDE.md still says 97. |
| `npm run lint --prefix app` | **0 errors**, 43 warnings (React effect and memo hints) |
| `npm run build --prefix app` | **OK** |
| `node scripts/verify_capable.mjs` | **PASS**, 6 of 6 |
| `node scripts/verify_learn.mjs` (server on :4180) | **PASS**, 11 of 11 |
| `node scripts/verify_pitch.mjs` | **PASS**, 4 of 4 |

The browser scripts need Playwright, but `package.json` doesn't declare it. I installed Playwright 1.65.1 in a temporary folder outside the repo and pointed the scripts at it with `PLAYWRIGHT_MODULE`.

## Known bugs from the build prompt, re-checked

| # | Bug | Status on 30 Nov | Evidence |
| --- | --- | --- | --- |
| 1 | "We do not need Docker or Linux" marks them as required | **Reproduced** | `compileRequirement('We do not need Docker or Linux. Build REST APIs in Node.')` returns `containers` and `linux` as matched. [compiler.ts:32-58](../app/src/os/compiler.ts#L32-L58) has no negation handling. |
| 2 | CodeLab `REFERENCE` ships in the browser bundle | **Reproduced** | `function handleWebhook(event, db) {…` is in the freshly built `dist/assets/Sp-*.js` and `codelab.worker-*.js`. [codelab.ts:21](../app/src/os/codelab.ts#L21) is imported by `AiPair.tsx`, `Labs.tsx`, `Recap.tsx` and `recapStore.ts`. |
| 3 | Quick-check records can be forged | **Reproduced at runtime** | A script picks seed 777, reads `task.key` from the public `makeTask`, builds the record with `makeRecord` and POSTs it to `/api/proof/share` → **200** `{regraded:true}`. The public link then shows `pay.idempotency: pass`. `regrade()` trusts the seed the client sends ([capable_server.mjs:52-64](../scripts/capable_server.mjs#L52-L64)). |
| 4 | Arena and Solar `start` send the seed to the client | **Reproduced** | [capable_upgrade.mjs:150](../scripts/capable_upgrade.mjs#L150) returns `seed`. The browser computes `faultFor(seed)` and the whole circuit locally ([PracticalArena.tsx:30-40](../app/src/capable/PracticalArena.tsx#L30-L40)), and Solar computes `gradeSolar` locally ([Forge.tsx:170-171](../app/src/capable/Forge.tsx#L170-L171)). |
| 5 | One CodeLab fix awards 6 capabilities | **Reproduced** | `RECEIPT_COVERS.code` lists 6 ids ([evidence.ts:18](../app/src/os/evidence.ts#L18)). The hidden checks test webhook crediting and refunds. They don't test `regression-testing` (the learner writes no tests), `log-analysis` (pinning the root cause is optional) or `incident-response`. |
| 6 | SQL shows DataLab as "Live" with no SQL test | **Reproduced** | `sql` has `proof.kind 'pending'` but `lab: 'DataLab'` ([taxonomy.ts:70-72](../app/src/os/taxonomy.ts#L70-L72)). The simulation registry prints the *lab's* status ([Os.tsx:275](../app/src/os/ui/Os.tsx#L275)), so SQL appears under "DataLab · Live". |
| 7 | Reel `.mp4` files are git-ignored and missing | **Reproduced** | `.gitignore:34 *.mp4`. Nine `.mp4` files exist locally under `app/public/media/`, but none is tracked, so a fresh clone or deploy has no reels. |
| 8 | `verify_learn`, `verify_capable`, `verify_pitch` failed | **Not reproduced on the working tree** | All three pass (see baseline). The uncommitted changes touch these scripts and the app, so they probably hold the fixes. I didn't stash to test `54bb377` alone because that would disturb your uncommitted work. Playwright isn't a declared dependency. |

### Phase 0 progress (1 Dec 2026)

| # | Now | How |
| --- | --- | --- |
| 1 | **Fixed** | Scope-aware negation and optional cues ([negation.ts](../app/src/os/negation.ts)); tests in [compiler.test.ts](../app/src/os/compiler.test.ts) |
| 2 | **Fixed for proof** | Unseen incidents come from the private exam vault ([codelab_exams.mjs](../scripts/codelab_exams.mjs)); the vault canary is absent from `dist`. The public practice reference stays in the bundle: it is practice only. |
| 3 | **Fixed** | Server-issued quick-checks ([capable_quickcheck.mjs](../scripts/capable_quickcheck.mjs)); the forgery gets a 409 (test) |
| 4 | **Fixed** | Arena simulated server-side per action; Solar sends only givens (tests in capable_upgrade.test.mjs) |
| 5 | **Fixed** | Per-check capability tags, at least 2 hidden checks per capability, awards signed ([awards.ts](../app/src/os/awards.ts)) |
| 6 | **Fixed** | Pending proof is never listed under a live lab |
| 7 | **Open** | Needs a media host (waiting on your choice) |
| 8 | **Passing** | All three browser suites pass. Playwright isn't a declared dependency and there's no CI yet. |
| A1 | **Partly fixed** | CodeLab hidden checks are now in the vault. The scripted AI Pair answers are still public: it should become practice only once the AI teammate work sim exists. |

## More findings (not in the prompt)

| ID | Finding | Affects |
| --- | --- | --- |
| A1 | Hidden check definitions (`testCases`) and all three "verified" incident variants are in the public repo and the client bundle. Hidden checks can be read before the exam, and "unseen" is drawn from a pool of three that anyone can practise. | FR-5.1, FR-5.4, NFR-2 |
| A2 | The receipt signing key is a row in the same SQLite file as the data (`capable_issuer`). There's no keyring or rotation, so losing that DB makes every receipt unverifiable. | FR-7.4, NFR-6 |
| A3 | The sandbox is a Node child process with `--permission`, string code generation turned off, a 64 MB heap, a 4 s kill and a `vm` context. It has no OS isolation: no container, network namespace, cgroup memory or pid limit, or non-root user. Its own header says "not a hardened multi-tenant sandbox", and Node's `vm` module is documented as not a security boundary. | FR-5.3, NFR-2, §5.3 |
| A4 | The two share systems are inconsistent. FLUX quick-check shares (`/api/proof/share`) are re-graded but unsigned (fingerprint only), while lab shares (`/api/capable/share`) are signed. | FR-7.4 |
| A5 | Any grader in the client bundle is an answer oracle for its task family. For example, `gradeSolar` runs in the browser and can answer a verified Solar ticket. | FR-5.2, GP-1 |
| A6 | Gemini model ids are hard-coded in [capable_gemini.mjs:7-8](../scripts/capable_gemini.mjs#L7-L8). CLAUDE.md says they belong in `config/models.json`. | §5.3 AI model interface |
| A7 | Playwright isn't a declared devDependency, and there's no CI workflow, so the browser tests only run by hand. | NFR, Phase 0 |
| A8 | There are 27 uncommitted files. They need to be committed (or set aside) before work starts on a feature branch. | Process |

## Requirement table

### Section 3: Guiding principle

| ID | Status | Evidence (file · test) | What's left | Phase |
| --- | --- | --- | --- | --- |
| GP-1 | **Partial** | Graders are pure code: [codelab.ts](../app/src/os/codelab.ts), [datalab.ts](../app/src/os/datalab.ts), [arena.ts](../app/src/capable/arena.ts), [solar.ts](../app/src/capable/solar.ts), [assess.ts](../app/src/flux/assess.ts). Gemini `compile` may only propose existing ids. Tests: os.test "evidence: only graded work counts", capable_upgrade.test "Carbon compiler … maps only quoted, allowlisted evidence". | Bug 5 awards capabilities that no check tested, and bug 3 lets anyone award a quick-check by forging it. Add a static test that no model response can reach the evidence or receipt code. | 0, 3 |
| GP-2 | **Partial** | The viva transcript never changes `passed` ([viva.ts](../app/src/os/viva.ts), test "viva: … locked once graded"). Mentor and lens output is used for practice only. | Same static guard as GP-1. AI-drafted exams must pass code gates before any use (Phase 3). | 3 |
| GP-3 | **Partial** | `proof.kind 'pending'`, `simulationMatch().unhosted`, "Awaiting validation" UI. Test "simulation registry: … uncovered capabilities say so". | Bug 6 shows SQL as Live. New capabilities that employers or the AI propose must start as awaiting validation (Phase 2). | 0, 2 |

### 4.1 Work Compiler

| ID | Status | Evidence | What's left | Phase |
| --- | --- | --- | --- | --- |
| FR-1.1 | **Partial** | Free text: [compiler.ts](../app/src/os/compiler.ts). Speech: `/api/capable/transcribe` (ElevenLabs Scribe, falling back to Gemini) in [capable_upgrade.mjs:102-118](../scripts/capable_upgrade.mjs#L102-L118). Test "Hindi JD transcription validates WAV input". | The deterministic compiler only recognises the graph's 37 keyword lists, so in practice it *does* need keywords. Negation is broken (bug 1). The AI compiler is optional and only proposes. Live voice needs keys. | 0, 2 |
| FR-1.2 | **Partial** | Sentence and verb heuristics ([compiler.ts:60-74](../app/src/os/compiler.ts#L60-L74)). Test "compiler: the backend employers normalise…". | No model decomposition, no quote attached to each task, cap of 8. | 2 |
| FR-1.3 | **Partial** | Capabilities are matched against the whole text, not per task. The required evidence is a static `proof.label` on each capability. | No task→capability mapping, and no per-requirement evidence spec. | 2 |
| FR-1.4 | **Partial** | `closure()` adds graph prerequisites (e.g. `log-analysis`). Test "a changed requirement adds only the new capabilities and their prerequisites". | Only works for the 37 fixed capabilities. No reason is shown for an inferred prerequisite. | 2 |
| FR-1.5 | **Partial** | `blueprint().ordered` feeds Career GPS. | No curriculum object built from capabilities and resources. Courses are written by hand per domain ([flux/learn/course*.ts](../app/src/flux/learn/)). | 2, 4 |

### 4.2 Shared Capability Graph

| ID | Status | Evidence | What's left | Phase |
| --- | --- | --- | --- | --- |
| FR-2.1 | **Partial** | [taxonomy.ts](../app/src/os/taxonomy.ts): 37 capabilities as code. Test "graph: every prerequisite exists, there are no cycles…". | Move to the database, with curator-managed additions and merges. | 1, 2 |
| FR-2.2 | **Partial** | `blueprint().shared` is computed on each render from DEMO requirements. Test "…normalise to one shared foundation with employer branches". | Not stored, and limited to one device. | 2 |
| FR-2.3 | **Partial** | `blueprint().branches`. | No evidence specific to one employer, and no persisted branches. | 2 |
| FR-2.4 | **Missing** | Unmapped phrases are shown but never enter the graph. | Curator review that approves new capabilities and merges duplicates. | 2 |
| FR-2.5 | **Done** | Evidence is keyed by capability id, so one proof covers every listing ([market.ts:98-107](../app/src/os/market.ts#L98-L107)). Test "exchange: coverage is a count of evidenced requirements, never a score". | Server-side across accounts (Phase 1). | 1 |

### 4.3 Career GPS

| ID | Status | Evidence | What's left | Phase |
| --- | --- | --- | --- | --- |
| FR-3.1 | **Done** | `planPath(targets, evidence)` ([path.ts](../app/src/os/path.ts)). Test "career GPS: evidence skips steps…". | Evidence must come from the server, not local FLUX state. | 1 |
| FR-3.2 | **Done** | Step state `proven`, with 0 hours. Same test. | The UI wording "skipped · proven" needs a check. | 2 |
| FR-3.3 | **Partial** | Prerequisite-first order from `closure()`, using static hours. | "Shortest" isn't defined or computed, and steps don't say why they're there. | 2 |
| FR-3.4 | **Partial** | The first unproven step comes first. | Prerequisites of a proven capability aren't treated as satisfied. | 2 |
| FR-3.5 | **Partial** | The backend path leads to a CodeLab incident, and energy leads to Solar Forge and Arena. | Data, cloud and people steps lead to lessons or nothing. New capabilities have no work. | 2, 3 |

### 4.4 Revision Reels / Labs

| ID | Status | Evidence | What's left | Phase |
| --- | --- | --- | --- | --- |
| FR-4.1 | **Partial** | CodeLab (logs, tests, fix), DataLab, Practical Arena, Solar Forge. Covered by verify_pitch, verify_capable and os.test codelab tests. | Only four labs, and the scenarios are fixed. | 3, 5 |
| FR-4.2 | **Partial** | `missLab()` in [memory.ts](../app/src/flux/memory.ts) records a missed *concept*, and the recap stores one incident mistake. | Doesn't record the attempt, failed check or specific error. Device-local. | 5 |
| FR-4.3 | **Partial** | Ladder `[1,3,7,21,60]` ([memory.ts:6](../app/src/flux/memory.ts#L6)), FSRS recall ([recall.ts](../app/src/os/recall.ts)), a 28 s incident recap (verify_pitch "saved mistake reel, 28-second prepared audio"). | Reels are written in advance for concepts, not made per mistake. The mastery rule isn't documented. The mp4 files are missing (bug 7). | 0, 5 |
| FR-4.4 | **Partial** | DataLab, TradeLab, the FLUX solar course, service-worker precache (verify_capable "reloads offline…"). | Nothing for basic phones. Real measurements aren't accepted as evidence. | 5, 6 |

### 4.5 Unseen Proof

| ID | Status | Evidence | What's left | Phase |
| --- | --- | --- | --- | --- |
| FR-5.1 | **Partial** | The server draws from `VERIFIED_VARIANTS` (3) and avoids repeating the last one ([capable_upgrade.mjs:130-133](../scripts/capable_upgrade.mjs#L130-L133)). | The pool is public (A1). No exam foundry. Doesn't track which exams a learner has already seen. | 3 |
| FR-5.2 | **Partial** | CodeLab and AI Pair trials keep their seed on the server. | Bug 2 (reference in the bundle), bug 4 (seeds sent to the client), A5 (graders in the client). | 0 |
| FR-5.3 | **Partial** | [codelab_sandbox.mjs](../scripts/codelab_sandbox.mjs) with `--permission`, `--disallow-code-generation-from-strings`, 4 s timeout, 64 MB heap. Test "CodeLab unseen incident: … re-run in the sandbox". | No OS isolation (A3), and no attack tests. | 3 |
| FR-5.4 | **Partial** | 6 hidden checks ([codelab.ts:104-111](../app/src/os/codelab.ts#L104-L111)) whose expected results are hidden in responses. Test "hidden tests use fresh values per seed and hide their expectations". | The check definitions are public (A1). | 0, 3 |
| FR-5.5 | **Partial** | Seeded inputs, and the expected results come from the reference. | No 20-rerun determinism test, and the sandbox's determinism is unproven. | 3 |
| FR-5.6 | **Done** | `record.tests[]` stores each check's name, hidden flag and pass, and the record is signed ([capable_upgrade.mjs:218-222](../scripts/capable_upgrade.mjs#L218-L222)). | Arena, Data and Solar records store summaries rather than per-check rows (Phase 6). | 6 |

### 4.6 AI Pair

| ID | Status | Evidence | What's left | Phase |
| --- | --- | --- | --- | --- |
| FR-6.1 | **Partial** | CodeLab (`aicode`) and TradeLab (`aitrade`). The assistant is a **labelled scripted simulation**, with no model call ([aipair.ts:1-10](../app/src/os/aipair.ts#L1-L10)). | No real model, and nothing for DataLab or Solar. The build prompt requires a real model for every lab that has validated checks. | 5 |
| FR-6.2 | **Done** | `gradeAiCode` / `gradeAiTrade` grade brief, catch and correct. Tests "passing needs the right brief, the right patch and a test that actually exposes…", "agreeing with a wrong AI … never passes". | Keep this as the real model is added. | 5 |
| FR-6.3 | **Partial** | The brief is a choice of context cards, including "secret" cards, and choosing them fails the trial (`gradeBrief`). | No free-form logs, code or photo. No detection or redaction of credentials or customer data before a model call. | 5 |
| FR-6.4 | **Partial** | Scripted traps, tested to pass every visible test and fail a hidden one ("every copilot trap fixes the reported bug, passes every visible test and still…"). | Needs a real fluent model plus a pre-tested trap planted in every trial. | 3, 5 |
| FR-6.5 | **Done** | Ship decision, exposing test and trades meter reading, all graded by code. Same tests. | — | — |
| FR-6.6 | **Done** | Signed `aicode` / `aitrade` receipts. Test "server issues AI Pair trials without their seed and signs only what it re-graded". | — | — |

### 4.7 Signed Receipt

| ID | Status | Evidence | What's left | Phase |
| --- | --- | --- | --- | --- |
| FR-7.1 | **Partial** | CodeLab receipt: version, files, digest, each check, contract (time limit, network). | Run conditions are incomplete (runner image, limits, exam hash). Other lab kinds have less. FLUX records are unsigned. | 6 |
| FR-7.2 | **Partial** | Owner = the hash of a device bearer token. | Needs to be an account (Phase 1). | 1 |
| FR-7.3 | **Partial** | One link per receipt, revoke → 410 (verify_pitch "QR generation, public signature verification, revocation"). | No choice of audience beyond "anyone with the link". | 1, 6 |
| FR-7.4 | **Partial** | Ed25519 signature, `/api/capable/key`, in-browser verify ([proof.ts:32](../app/src/capable/proof.ts#L32)). | The key is stored in the DB (A2). No keyring. FLUX shares are unsigned (A4). | 1 |
| FR-7.5 | **Partial** | Employer seat with a proven/missing matrix and evidence, with no score (verify_pitch "Maya's consented proof matrix"). | Same-device preview only. | 1, 6 |
| FR-7.6 | **Done** | Same mechanism as FR-2.5. | Across accounts (Phase 1). | 1 |

### 4.8 Market Delta

| ID | Status | Evidence | What's left | Phase |
| --- | --- | --- | --- | --- |
| FR-8.1 | **Partial** | `CHANGE_PRESET` and on-device requirement changes ([market.ts:40](../app/src/os/market.ts#L40)). | Server-side versioned requirements, with learners notified. | 1, 2 |
| FR-8.2 | **Partial** | `diffBlueprint`. Test "a changed requirement adds only the new capabilities…". | Only for capabilities already in the graph. | 2 |
| FR-8.3 | **Done** | Evidence is never removed by a change. Same test, and verify_pitch "Docker/CI/CD delta". | — | — |
| FR-8.4 | **Done** | `closure()` adds `linux` under `containers`. Same test. | Prerequisites for capabilities curators add (Phase 2). | 2 |
| FR-8.5 | **Done** | `containers`, `linux` and `ci-cd` are pending. [infralab.ts](../app/src/os/infralab.ts) is practice only. | Keep this true for new capabilities. | 2 |

### Section 5: External interfaces

| Item | Status | Evidence | What's left | Phase |
| --- | --- | --- | --- | --- |
| 5.1 Learner app | **Partial** | React PWA: GPS, labs, reels, AI Pair, receipts. | Accounts, plus the Read / Watch / AI Lesson tabs. | 1, 4 |
| 5.1 Employer console | **Partial** | `#/demand`, `#/exchange`, employer seat. "Same-device preview: nothing is sent." | Publishing, confirm/edit, and a cross-account shortlist. | 1, 2, 6 |
| 5.1 Voice-first | **Partial** | Viva by voice, spoken job descriptions, narrated recaps (en/hi/kn). | No end-to-end voice flow. Live use needs ElevenLabs/Gemini keys. | 6 |
| 5.1 Basic-phone / offline | **Missing** | Only a smartphone PWA exists. That isn't basic-phone support. | Define target devices. SMS/IVR needs a provider. | 6 (likely Blocked) |
| 5.2 Basic devices | **Missing** | — | Same as above. | 6 (likely Blocked) |
| 5.2 Camera | **Partial** | Label photo → Gemini lens (Solar Forge), mentor photo. | No photo brief for AI Pair, no redaction, no EXIF stripping. | 5 |
| 5.2 Measurement input | **Partial** | Simulated meter in Arena; `aitrade.measured`. | Real measurements, marked unverified unless a human or trusted device confirms them. | 5 |
| 5.3 Verification API | **Missing** | Only public share GET endpoints exist. | A name-blind, authenticated API with audit log, rate limits and docs. | 6 |
| 5.3 AI-Pair seats | **Missing** | — | Organisations, seats, management. | 6 |
| 5.3 Sandbox service | **Partial** | Local child-process runner (A3). | An OS-isolated runner service with attack tests. | 3 |
| 5.3 AI model interface | **Partial** | [capable_gemini.mjs](../scripts/capable_gemini.mjs): budgeted, schema-validated. Test "Gemini requests are bounded, routed, validated and blocked before exceeding budget". | Not provider-agnostic, model ids hard-coded (A6), no redaction gate. | 2 |
| 5.3 Receipt verification endpoint | **Partial** | Public key plus public receipt by token. | No access for "authorized third parties", no audit. | 6 |
| 5.4 Receipt sharing | **Partial** | Link share and revoke → 410 (verify_capable, verify_pitch). | Shares controlled by account and audience. | 1, 6 |
| 5.4 Offline sync | **Partial** | Precache, offline Arena practice and replay. | A general outbox with idempotent retry. | 1 |

### Section 6: Non-functional

| ID | Status | Evidence | What's left | Phase |
| --- | --- | --- | --- | --- |
| NFR-1 | **Partial** | Seeded pure graders. Test "server … returns the same receipt on retry". | 20 identical reruns in the isolated runner. | 3 |
| NFR-2 | **Partial** | See FR-5.2, FR-5.3, FR-6.3. | Bugs 2 and 4, A1, A3, redaction. | 0, 3, 5 |
| NFR-3 | **Partial** | 4 s kill, 28 s recap. | Measured latency targets for compile and path. | 2, 6 |
| NFR-4 | **Missing** | [os/audit.ts](../app/src/os/audit.ts) is the film's decision log, not a server audit trail. | Name-blind verification and an append-only audit log. | 6 |
| NFR-5 | **Missing** | Single-file SQLite. No load test. | Postgres, plus a 1,100-application load test. | 1, 6 |
| NFR-6 | **Partial** | Signatures; pending state. | Bugs 3, 5 and 6, plus A2 and A4. | 0, 1 |
| NFR-7 | **Partial** | Share and revoke by device. | Accounts, audience choice, export, deletion, consent. | 1, 6 |
| NFR-8 | **Partial** | en/hi/kn in FLUX Learn ([i18n.ts](../app/src/flux/learn/i18n.ts)) and recaps; Hindi aliases in the compiler. | Translation across the whole app, plus a coverage report. | 6 |
| NFR-9 | **Partial** | PWA precache, offline practice. | Offline *verification* conflicts with keeping hidden state off the client (see PLAN §8). No basic phone support. | 1, 6 |
| NFR-10 | **Done** | Same mechanism as FR-2.5. | Across accounts. | 1 |

### Section 7: Business model

| ID | Status | Evidence | What's left | Phase |
| --- | --- | --- | --- | --- |
| DR-1 | **Done** | No charge, payment or billing code exists anywhere. | Add a test so billing can never touch learner routes once billing exists. | 6 |
| DR-2 | **Missing** | — | Billing per verified shortlist (test mode only). | 6 (Blocked: keys) |
| DR-3 | **Missing** | — | Enterprise licences, API and seats (test mode). | 6 (Blocked: keys) |
| DR-4 | **Missing** | — | College outcome subscription on consented, privacy-protected data. | 6 (Blocked: keys) |
| DR-5 | **Partial** | The shared graph computation exists. | Multiple employers on the server. | 1, 2 |
| DR-6 | **Partial** | Web everywhere; partial voice. | Basic phone and full voice per segment. | 6 |

## Count

Out of 75 rows: **Done 13 · Partial 52 · Missing 10 · Blocked 0** (provider items become Blocked when their phase begins, unless keys are provided).
