# Five-minute demo runbook

Everything runs locally: PostgreSQL, the Node server, the built app and the rendered MP4s. No network is needed on the critical path. All people, companies and outcomes are fictional and labelled DEMO. AI stages run in **fixture** mode and say so on screen; nothing in the demo is presented as a live model call.

## One-time setup (clean machine)

```sh
# PostgreSQL 16+ on loopback (Compose or a local cluster). Create a role and two databases, then a private env file
# OUTSIDE the repo with DATABASE_URL, SESSION_SECRET (32+ chars), APP_ORIGIN, PUBLIC_BASE_URL, CAPX_DEMO_MODE=1,
# CAPX_FIXTURE_MODE=0, CAPX_DEMO_PASSWORD (choose one; never commit it), CAPX_SIGNING_KEY_PATH, CAPX_AI_MODE=fixture.
export CAPX_ENV_FILE=/secure/path/capx.env
npm ci --prefix app
npm ci --prefix remotion                     # for re-rendering media only
npm run capx:migrate --prefix app
npm run capx:seed --prefix app               # creates the four DEMO identities with your demo password
npm run capx:dev --prefix app                # build + server on APP_ORIGIN (default http://127.0.0.1:4173)
```

Media: the five rendered lessons live in `outputs/capx-media/` (gitignored). Regenerate them with:

```sh
cd remotion
REMOTION_BROWSER=/path/to/chrome-headless-shell node scripts/motion.mjs render          # ~11 min for all five on 4 cores
node scripts/motion.mjs stills explainer-duplicate-charge                               # QA contact frames
```

`GET /media/capx/motion/status` must show `"rendered": true` for all five. Without renders, the Explain lane says so and the interactive lesson still plays.

## Viral reels and the reel studio (branch `reel-studio`)

Pull and run on a new laptop. Needs Node 22.18+ (it runs the TypeScript specs directly) and Git.

```sh
git fetch origin && git checkout reel-studio && git pull
npm ci --prefix app && npm ci --prefix remotion   # remotion/ is needed: the app bundles the reel engine from it
npm run demo --prefix app                         # build + server on http://127.0.0.1:4173
```

- `#/reel-studio` plays all 11 reels (7 payments, 4 ML) from `app/public/reels/` with no keys at all.
- To let the studio draft "explain/change this part" reels, put in the repo-root `.env` (never commit it):
  `ANTHROPIC_API_KEY=…` (drafts, ~$0.13–0.22 each), optionally `ELEVENLABS_API_KEY=…` (real voice; without it the
  $0 dry-run voice is used, which needs `pip install edge-tts` in `.venv`, else Windows SAPI or a placeholder), and
  `MAX_TEST_BUDGET_USD=…` (the ledger cap; `reports/cost_log.jsonl` is local, so a fresh laptop starts at $0).
- Studio requests only work from the same machine (loopback). Draft ready in ~40–65 s; the MP4 button renders in ~2 min.
  No GPU? Set `VIRAL_GL=swiftshader` before rendering. Re-render the reels themselves with
  `npm run viral:render --prefix remotion` (uses the committed audio, no TTS calls).

## Prep before each demo (about 3 minutes, by hand)

1. Sign in as `demo-admin@capable.test` → Platform administration → type `reset demo` → **Reset demo**. (Scoped to DEMO identities; never deletes the issuer key.)
2. Switch to **Employer** → Work Compiler (Paylane · Junior Backend Engineer) → **Review requirements** → **Confirm reviewed requirements** → **Stage curriculum**.
3. Switch to **Administrator** → Pipeline → **Run ready jobs** → **Run AI stages** (all five show *Fixture*).
4. Switch to **Mentor** → Publication gates → approve G2, G3, G4 (media) and G5 with a note. These are your own human demo-role decisions.
5. Switch to **Administrator** → **Publish**.
6. Switch to **Learner** → Courses → Backend & Payments → **Enroll**. Leave everything else fresh: no exam, no proof, no consent.
7. Open a second browser window at 360 px width for the verifier. Close other tabs.

Scripted alternative for a disposable listener: `scripts/capx/experience/verify_motion_ai.mjs` performs the same prep with comments marked *Scripted rehearsal review (DEMO)*. Do not present scripted decisions as human review.

## Segment plan (target 5:00)

| Time | Seat | Do | Say (one line) |
| --- | --- | --- | --- |
| 0:00–0:25 | Learner overview | Point at **₹499 charged twice** and **Start Day 1 ticket**. | "Degrees and puzzles no longer prove anyone can do the job. CAPABLE starts from the job." |
| 0:25–1:10 | Employer | **New work profile** → paste the judge profile below → compile. Show Source X-ray (synthetic email redacted), requirements with exact quotes, *Awaiting validation* (Redis, rate limiting, Kong), capability map (shared foundation vs branch). Open *Semantic review and AI requirement analysis* → **Run AI requirement analysis** (badge: *Synthetic fixture · not a model*). | "The employer's words become a capability graph with hidden prerequisites. Unknown tools stay unvalidated; AI only proposes." |
| 1:10–1:50 | Learner | Career GPS: tick Paylane, KiranaCart, Metro Ledger → shared requirements. Open the course: lanes Watch/Read/Explain/Practice, a checkpoint. | "Only the gap, in the lane you choose. Practice is never proof." |
| 1:50–2:20 | Learner | Idempotent payment handling → **explain** lane → play the MP4 (captions on) a few seconds → **Open the interactive version** → let it pause at *Predict*, answer, drag *Deliveries* to 5 and show ₹2,495 vs ₹499. Mention Revise → reels for concepts already practised. | "Compiled from a spec; every number comes from the simulator. The video is linear; the lesson is interactive." |
| 2:20–3:25 | Workplace | Accept PAY-212 → pin the refunds log line → tick safe context → send brief → scripted AI suggestion passes visible checks → regression test 64000 / 20000 / 50000 → exposes defect → choose *balance* guard → retest → write the PR note → submit. | "The assistant's patch passes every visible test. Your test proves it wrong." |
| 3:25–4:10 | Assessment → Mentor → Passport | Open unseen assessment → answer → **Submit for server grading** → *Assessment passed*. Switch **Mentor** → approve the rubric. Learner → Passport → Share → open the link in the 360 px window → both signatures verified → **Test a modified copy** fails → **Revoke link** → refresh → no longer active. | "Code grades unseen work. A human attests. The signature proves the record, not identity." |
| 4:10–4:45 | Employer | Learner shares two capabilities → Employer → Candidates → dossier → **Invite to interview**. Stack drift → **Add Docker + CI/CD** → only the delta appears (Linux, containers, CI/CD — awaiting validation). | "Consent first. When the job changes, only the difference is relearned; earlier proof keeps its signature." |
| 4:45–5:00 | Admin | AI & cost: stages *Fixture*, invocations, USD 0 reserved. | "AI teaches and proposes, code verifies, people judge." |

**If running long:** skip the 360 px tamper step (say it) and the stack drift (show the prepared diff tab only). Never skip the labels.

### Judge profile (paste in 0:25)

```
Hey! we need someone who can keep our public REST API fast and fair.
You will put a Redis cache in front of hot endpoints and add rate limiting per API key so one noisy client cannot starve the rest.
Debug 5xx spikes from our HTTP logs, and write SQL to find which customers hit limits.
Bonus if you have used Kong. Questions: hiring-demo@example.test
```

## Fallbacks

| Failure | Fallback |
| --- | --- |
| Wi-Fi down | Nothing on the critical path uses the network. Keep going. |
| MP4 will not play | The Explain lane says so; use **Open the interactive version** (same spec, same scenes). |
| Server crash | `npm run capx:dev --prefix app` (state is in PostgreSQL). |
| Gate or pipeline stuck | Admin → Pipeline → Retry or Cancel, then re-stage; the AI stages are idempotent and resume. |
| Demo state dirty | Prep step 1 reset; no history or issuer key is deleted. |

## Judge Q&A

- **Where do sources come from?** Curated CAPABLE lessons and compiled motion explainers with provenance on every resource. External discovery (DEV, Hashnode, freeCodeCamp, YouTube with a key) is metadata-only and needs G3 human selection.
- **How do you stop cheating?** Unseen server-issued variants, server grading, time box, exact digests, mentor attestation bound to the attempt. Seed variation does not guarantee no cheating; we say so. Applied coding proof waits for a verified sandbox.
- **What does AI do?** Proposes requirements, curriculum, checkpoints, lesson specs and draft tasks. Never grades, awards, approves or ranks. Every call is budgeted, cached, validated and labelled.
- **Privacy?** Employer text is redacted before analysis; model input is guarded again (secrets, internal hosts, phone, card); consent precedes any employer view; revoke returns 410.
- **Cost?** Hard caps (USD 8 usable, USD 2 per day and per course) with fail-closed reservations. This demo spent USD 0.
- **Why not an LMS?** The course is compiled from the employer's work and ends in signed, revocable evidence that maps back to that work.
- **Pilot metrics?** Future measurements (time to first merged PR, mentor review time, revision retention). No results are claimed.

## Rehearsal record

| Date | Who | Run | Observed time | Notes |
| --- | --- | --- | --- | --- |
| 2026-12-01 | Automated (`verify_browser.mjs` + `verify_motion_ai.mjs`) | All steps, machine speed | — | Both pass; they confirm every click path above works. Not a presenter timing. |
| | Presenter | 1 | | Stopwatch rehearsal pending (BLOCKERS B-7). |
| | Presenter | 2 | | |
