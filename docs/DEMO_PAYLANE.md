# Demo runbook — Junior Backend Engineer, Paylane Fintech (DEMO)

One role, walked through the whole timeline. Runs on the main app (`npm run demo --prefix app`, then http://localhost:4173). No PostgreSQL needed.

## Before you present (2 minutes)

1. Open `http://localhost:4173/#/paylane?demo=pitch`. **Alt+Shift+0** returns here from anywhere in pitch mode.
2. Click **Reset gates** so the gates are approved live. (Or **Approve all gates (rehearsal)** if you are short on time.)
3. On `#/paylane-course`, click **Set as my career goal** once, so Plan, Revise and Jobs point at Paylane.
4. For a live proof: the quick-check server must be up (the demo server is), and for CodeLab unseen incidents the example vault (`VAULT_DIR=<repo>/vault.example CAPABLE_ALLOW_EXAMPLE_VAULT=1`, demo only).
5. If a page looks stale after a rebuild: DevTools → Application → unregister the service worker → reload.

## The run (`#/paylane`, ← → to step)

| # | Stage | What to show | Where it goes live |
| --- | --- | --- | --- |
| 1 | Employer post | Paylane's words, verbatim | `#/demand?req=paylane` |
| 2 | Work Compiler | 4 tasks · 8 capabilities · 1 implied prerequisite; every quote checked against the text by code | same |
| 3 | Capability map | Graph + "log analysis" nobody wrote down; SQL and regression testing flagged *no validated test* | `#/gps?intent=role&target=o-paylane` |
| G1 | Employer confirms | Approve with a note | — |
| 4 | Curriculum | 12 modules from the course guide; **ten hard checks 10/10**; rule-based critic notes | `#/paylane-course` |
| G2 | Mentor approves | — | — |
| 5 | Resource swarm | 34 readings → unique after de-dupe, 100-pt rubric (hover a score), 17 bounded clips | — |
| G3 | Mentor approves | — | — |
| 6 | Learn lanes | Module 7: Watch (Stripe clip 5:54–9:11) · Read (credited, in-page where the site allows) · Explain · Practice · Check | `#/paylane-module?m=m07` |
| 7 | Hands-on | CodeLab, AI Pair, DataLab, Charged Twice, capstone | `#/ailab` |
| 8 | Revision reels | Only studied concepts; lab miss → top of Revise | `#/flux-reels?goal=job-payments-support`, `#/incident-reel?v=refund`, motion lesson `#/fl-lesson?id=p1` |
| G4 | Mentor approves | — | — |
| 9 | Unseen test | Proctored: timer, tab/full-screen/paste notes, clarify-only assistant (try "what's the answer?") | `#/paylane-exam?c=pay.idempotency` |
| G5 | Reviewer approves | Item bank: server-seeded items | — |
| 10 | Signed receipts | Ed25519 | `#/capable-proof`, `/verify` |
| 11 | Certificate | PDF (print) + Open Badges 3.0 file — only evidenced capabilities | `#/paylane-certificate` |
| 12 | Passport | Attempt, fingerprint, role match | `#/sp-passport?job=job-payments-support` |

## What is real and what is staged

- **Real (code):** Work Compiler output, quote checks, capability graph, ten hard checks, resource scoring and de-duplication, server-issued and server-graded unseen test, CodeLab/AI Pair grading, Ed25519 receipts, certificate contents (read from evidence).
- **Staged for the demo:** gate approvals are your own demo-role clicks stored on this device; the critic notes are rules, not a model; the clarification assistant is scripted; the resource list is the curated course guide scored by the rubric (no live API scouting in this view); integrity notes stay on this device. The Open Badge file is unsigned; the signed parts are the receipts it links.
- **Never:** lessons, clips, reels, recall checks or a repo link award anything. SQL and regression testing cannot be awarded (no validated test).

## AI-generated videos (add later)

Put MP4s in `app/public/media/paylane/`: `intro.mp4` (course hub) and `m01.mp4` … `m12.mp4` (each module's Watch lane). Rebuild with `npm run demo --prefix app`. Empty slots say "Coming soon" (with `?demo`, they show the expected file name).

## Third-party content

Videos embed from YouTube in privacy-enhanced mode, bounded to the course guide's timestamps, with the channel credited (freeCodeCamp.org, Sangam Mukherjee, Stripe Developers). Readings show the author/publisher on every card. Sites that allow framing (nodejs.org, expressjs.com, Hashnode posts, OWASP cheat sheets, OWASP GenAI) open in-page; the rest (Stripe, PostgreSQL docs, AWS, freeCodeCamp News, DEV, GitHub, Docker) refuse framing, so learners get CAPABLE's own study notes plus a credited link. No article text is copied.
