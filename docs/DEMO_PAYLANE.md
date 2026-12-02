# Paylane demo — Junior Backend Engineer (DEMO)

The site is built around one role. Run `npm run demo --prefix app`, open http://localhost:4173/?demo. `?demo` (before or after the `#`) turns on the presenter's **Demo** menu (bottom-right: jump links, "Approve all gates", "Reset Paylane progress") for this device and opens every revision reel; it stays on while you click around. Normal visitors never see it.

## The judge run-through (about 6 minutes)
1. **Demo menu → Reset Paylane progress**, then **For employers**. Walk the six pages, approving **G1–G5** as you go. On page 1 click **Add: Docker + CI/CD** to show the delta (4 → 5 tasks, 8 → 10 skills), then **Restore**. Page 4 shows the 12 module explainer videos and the 7 payments reels the mentor approves under G4.
2. **Learn → Start the course.** The course page opens with the intro explainer. Open **Module 7**: Watch (narrated explainer + bounded Stripe clips) → Read → Explain → Practice (Story lab, CodeLab) → Check (answer both, **Mark module studied**). Its two reels unlock at once, below and in Revise.
3. **Revise**: swipe to a payments reel; it freezes on its question card, tap an answer.
4. **Labs → AI Pair → Unseen trial** (or CodeLab → Unseen incident): server-drawn task, graded and signed.
5. **Course → proctored test** (Idempotent payments): solve, submit → *PROVEN · system-assessed* → **Get my certificate** (lists only proven skills).
6. **Jobs → Paylane listing → tick the record + consent → Share**, then **For employers → 6 · Candidates**: the shared evidence is there. Revoke it on the learner side and it disappears.

## Employer seat — "For employers" in the top bar (`#/paylane-hire`)
Six pages, each ends in a Continue button:
1. **Post the role** — editable text; skills, tasks and hidden prerequisites compile live. "Add Docker + CI/CD" simulates a requirement change.
2. **Requirements** — exact-quote checks, capability map, **G1** employer approval.
3. **Curriculum** — 12 modules, ten hard checks run against *what was posted*, critic notes, **G2**.
4. **Resources & reels** — scored, de-duplicated resources, clip boundaries, **G3**; reels, **G4**.
5. **Assessment** — the unseen items, proctoring rules, **G5**.
6. **Candidates** — learners who chose to share evidence (appear after a learner shares from Jobs).

## Learner — the normal site
Home (Paylane is the default goal) → **Start the course** → `#/paylane-course` → module pages (Watch → Read → Explain → Practice → Check → next module). Labs and lessons opened from a module show a **Back to Module N** bar. Then Revise, Career GPS, the **proctored test** (result → certificate / job match), **certificate** (PDF + Open Badge), Passport, Jobs → Paylane listing → share evidence → the employer's Candidates page.

## Real vs staged
Real: compiler, quote checks, graph, hard checks, resource scoring, server-issued/graded test, CodeLab/AI Pair grading, Ed25519 receipts, certificate contents. Staged: gate clicks (device-local demo roles), rule-based critic notes, scripted clarify-only assistant, unsigned Open Badge file (the receipts it links are signed). Nothing studied, watched or recalled awards a skill; SQL and regression testing have no validated test and can never be awarded.

## AI explainer videos (every module)
`app/public/media/paylane/intro.mp4` (course page) and `m01.mp4`…`m12.mp4` (each module's Watch tab), each with a poster and captions. m07 and m09 are the ElevenLabs-narrated motion explainers; the other eleven (intro + ten modules) are authored in `app/src/capx/motion/paylane-explainers.ts` (validated MotionLessonSpecs, every figure from a simulator) and narrated by Google Chirp3-HD through the cost ledger. To change one: edit the spec, then
`node scripts/capx/paylane_explainers.mjs lines > outputs/paylane_explainers/lines.json` → `python scripts/paylane_explainer_tts.py run outputs/paylane_explainers/lines.json` (cached lines cost $0) → `node scripts/capx/paylane_explainers.mjs specs` → `node remotion/scripts/motion.mjs render-spec outputs/paylane_explainers/specs/<m>.json` → `node scripts/capx/paylane_explainers.mjs ship <m>` → rebuild.

## Third-party content
YouTube clips are bounded to the course guide's timestamps, privacy-enhanced, creator credited. Readings show their creator; sites that allow framing open in-page, others get CAPABLE's own study notes plus a credited link. No article text is copied.

## Any role, live (one command)
Any post that is not the Paylane one (for example the ML intern post) runs through the real CAPX pipeline from **For employers**: Compile → G1 → Generate the curriculum (AI) → G2 → Find resources (YouTube + articles) → G3 → G4 → Publish → open it as a learner. Start the whole stack (Postgres, migrations, DEMO accounts, pipeline, site) with:
`CAPX_ENV_FILE=D:/capx-final-local/capx.env CAPX_ENV_OVERLAY=D:/capx-paylane-live/local-overlay.env SITE_PORT=4291 node scripts/capx/dev/live_stack.mjs` (add `--fixture` for labelled $0 output). The Paylane post (with or without Docker + CI/CD) always stays on the curated course.
The employer seat (**For employers**) always works on the Paylane course: editing the post, or **Add: Docker + CI/CD**, recompiles the skills and shows the delta through every step; it never calls the pipeline. The CAPX pipeline is a separate tool (`#/employer`, needs PostgreSQL): a new post goes requirements (G1) → curriculum written by Gemini and checked by code (G2) → resources found on YouTube and scored, chosen by the mentor (G3) → media/assessment gates → Publish → the learner course at `#/paylane-course?role=<id>` (the same Watch / Read / Explain / Practice / Check pages, filled from the generated course). Skills with no validated test are labelled **study only**.

**Run two servers** (with a database attached the site's own proof API is switched off, so they must be separate):
```
docker compose --env-file .env up -d postgres          # once; then capx:migrate and capx:seed in app/
# pipeline (database, live AI, live sources) on 4189:
PORT=4189 APP_ORIGIN=http://127.0.0.1:4189 PUBLIC_BASE_URL=http://127.0.0.1:4189 node scripts/capable_server.mjs
# the site on 4173 (no database; unseen tests work) with the demo bridge to the pipeline:
DATABASE_URL= CAPX_TEST_DATABASE_URL= CAPX_DEMO_UPSTREAM=http://127.0.0.1:4189 CAPABLE_ALLOW_EXAMPLE_VAULT=1 VAULT_DIR=$PWD/vault.example node scripts/capable_server.mjs
```
Env in `.env` (git-ignored): `CAPX_AI_MODE=live`, `CAPX_VERTEX_LIVE=1`, absolute `CAPX_VERTEX_ADC_PATH`, `CAPX_SOURCES_LIVE=1`, `YOUTUBE_API_KEY`, `CAPX_YOUTUBE_SEARCHES_PER_DAY=80`, `CAPX_DEMO_PASSWORD`. The bridge (`scripts/capx/dev/demo_proxy.mjs`) is demo-only: loopback callers, allowlisted pipeline paths, the DEMO accounts; every call still goes through CAPX auth, gates and the budget ledger.

**Spending guards (paid):** Gemini is capped at $2 per day and $2 per course (`CAPX_DAY_BUDGET_MICRODOLLARS`, `CAPX_COURSE_BUDGET_MICRODOLLARS`) inside a global cap. A 19-unit post can exhaust a day's cap; the units that did pass are cached, and a retry costs only the rest. Raise the caps before demo day if you want big posts to finish in one go.

**Backup role:** `docs/demo/ml-intern-pipeline.txt` (the same flow, also scriptable: `scripts/capx/dev/run_role.mjs`, `approve_role.mjs`).

**Honest limits:** all ML skills, SQL and regression testing are study only; no motion lessons for subjects without a simulator; resource scoring can't tell Python from Java or a Git video from a Power BI one (the mentor's pick matters); DEV/Hashnode sometimes error; a role with an unfinished AI step shows objectives and videos but no written lesson.
