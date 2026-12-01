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
