# Verification results

Windows, Node v22.20.0 and local PostgreSQL 17. The regression used test-only databases. The fixture listener used its own database and temporary signing key.

| Suite | Result |
| --- | --- |
| `npm run test:all --prefix app` | 127 passes |
| `npm run capx:check --prefix app` | 9 passes |
| `npm run capx:ai-check --prefix app` | 61 passes in the first full run, standalone browser skipped in that run |
| `node --test tests/capx/intelligence/browser.test.mjs` | 1 pass when run separately against the disposable standalone fixture, including its desktop accessibility checks and mobile viewport |
| `npm run capx:motion-check --prefix app` | 6 passes |
| `npm run capx:assessment-check --prefix app` | 384 deterministic assessment variants validated |
| Lint and build via `npm run capx:all --prefix app` | Exit 0. Build reports the existing large Workbench chunk warning. |
| `npm audit --prefix app --package-lock-only` | Zero findings after the lockfile update |
| Release migration and immediate repeat | Migration 007 applied against the release DB after a local backup. The repeat reported up to date. |
| Media checks | `ffprobe` plus SHA-256 and decoded-audio checks on each authored lesson. Inspected sampled contact sheets. |
| Integrated Chrome journey | Merged desktop and mobile golden path passed, including role switches, Payments proof and role drift. |
| Motion and AI browser flow | Explicit G2/G3/G4 selection and fixture publication, authored MP4 and captions, approved interactive motion, topic-gated reel and 360 px display passed. |
| Consented voice browser flow | Fake microphone, explicit consent, preview before application, editable employer input and exact viva transcript binding passed. Live employer Scribe was also checked separately with synthetic audio. |

The first suite run lacked a test demo password and stopped during fixture seeding. A generated test-only password and dedicated PostgreSQL test URLs corrected the environment. The fixture browser runs and the live API checks have separate logs and state.
