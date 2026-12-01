# Paylane demo — Junior Backend Engineer (DEMO)

The site is built around one role. Run `npm run demo --prefix app`, open http://localhost:4173. Append `?demo` to any URL to show the presenter's **Demo** menu (bottom-right): jump links, "Approve all gates", "Reset Paylane progress". Normal visitors never see it.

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

## AI videos (later)
`app/public/media/paylane/intro.mp4` (course page) and `m01.mp4`…`m12.mp4` (each module's Watch tab). Rebuild. Empty slots say "Coming soon".

## Third-party content
YouTube clips are bounded to the course guide's timestamps, privacy-enhanced, creator credited. Readings show their creator; sites that allow framing open in-page, others get CAPABLE's own study notes plus a credited link. No article text is copied.

## Live new-role demo (CAPX pipeline, any role)
One-time: Docker Desktop running, `docker compose --env-file .env up -d postgres`, `npm run capx:migrate --prefix app`, `npm run capx:seed --prefix app`, then `npm run build` is not needed: `npx vite build` in `app/` and `node scripts/capable_server.mjs`. Env lives in `.env` (git-ignored): `CAPX_AI_MODE=live`, `CAPX_VERTEX_LIVE=1`, an absolute `CAPX_VERTEX_ADC_PATH`, `CAPX_SOURCES_LIVE=1`, a YouTube key as `YOUTUBE_API_KEY`, and optionally `CAPX_YOUTUBE_SEARCHES_PER_DAY=40`. Demo sign-ins: `demo-employer@`, `demo-mentor@`, `demo-admin@`, `demo-ananya@capable.test` with `CAPX_DEMO_PASSWORD`.

**By hand in the app:** `#/employer` (paste a job post, compile, confirm G1) → `#/admin` (Pipeline: run, Run AI stages; Resources: discover) → `#/mentor` (approve G2, pick resources and approve G3) → `#/admin` Publish → `#/courses` as the learner.

**Backup role: Machine Learning Intern** (never hardcoded; the course, resources and review are generated):
```
node scripts/capx/dev/run_role.mjs "Machine Learning Intern" "Paylane Fintech (DEMO)" docs/demo/ml-intern.txt
node scripts/capx/dev/approve_role.mjs role-<id printed above> --picks docs/demo/ml-intern.picks.json
```
`approve_role.mjs` is a rehearsal shortcut: its gate comments say "Scripted rehearsal review (DEMO)". For the real gates, click them yourself. A repeat run is nearly free (AI output is cached). The four voiced ML reels attach to the matching units once the learner enrolls and studies them (they are open in `?demo`).

**Honest limits:** skills with no validated test (all ML skills, SQL, regression testing) are study-only; motion lessons are not generated for ML (no deterministic simulator); resource scores cannot tell Python from Java, so a mentor's G3 choice matters (the picks file is that choice); DEV and Hashnode sometimes return errors, so a unit can be videos-only.
