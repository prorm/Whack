# Test results

Environment: Linux cloud container, 4 CPUs, Node 22.23.5, npm 10.9.9, PostgreSQL 16 (local cluster on loopback), Playwright Chromium 1243, Remotion 4.0.546, ffmpeg/ffprobe, Python 3.13. Date 2026-12-01. Secrets live in a private env file outside the repository (`CAPX_ENV_FILE`). All databases are local; test suites create and drop disposable `capx_test_*` databases.

## Baseline at `5eb1e51` (before any change)

| Command | Result |
| --- | --- |
| `npm run test:all --prefix app` | 127/127 pass (52 flux, 42 os, 23 capable server, 6 passport, 4 arena brief) |
| `npm run capx:check --prefix app` | 9/9 pass on PostgreSQL |
| `node --test tests/capx/intelligence/*.test.mjs` | 37 pass, 1 skipped (standalone preview browser test needs `CAPX_INTEL_BROWSER_URL`) after installing the preview package |
| `npm run capx:assessment-check --prefix app` | 6 blueprints × 64 variants validated |
| `npm run lint --prefix app`, `npm run build --prefix app` | 0 errors (existing warnings), build OK |
| `verify_browser.mjs` (merged journey, Chromium) | PASS |

## Release candidate (final run)

| Command | Result |
| --- | --- |
| `npm run test:all --prefix app` | **127/127 pass** |
| `npm run capx:check --prefix app` | **9/9 pass** (platform, evidence, journey, reviews on PostgreSQL) |
| `npm run capx:ai-check --prefix app` | **50 pass, 0 fail, 1 skipped** — the skipped case is the standalone Intelligence preview browser test (replaced by the merged browser verifiers below). Includes `ai.test.mjs` (10), `profiles.test.mjs` (3), `compiler.test.mjs` (12; gold set 34/34 must-mapping precision and coverage, 10/10 unresolved labels), PostgreSQL contract, providers, sources, resource review, explain |
| `npm run capx:motion-check --prefix app` | **6/6 pass** (5 lessons valid; simulators; learner-input rebuild; 20 rejection cases; captions/transcript/hash; SHA-256 parity) |
| `npm run capx:assessment-check --prefix app` | **384 variants** validated (6 × 64) |
| `npx oxlint` (app) | exit 0, **0 errors**, 48 warnings — all in pre-existing legacy files; none in new CAPABLE X files |
| `npm run build --prefix app` | OK (Motion chunk lazy-loaded, 141 kB gzip) |
| `npx tsc --noEmit` (remotion) | OK |
| `verify_browser.mjs` (golden journey from reset) | **PASS twice in a row** on a disposable listener (G1–G5 including G4 media, workplace trap, unseen exam, mentor attestation, consent, invite, public verify, tamper, revoke, offline practice, 360 px) |
| `verify_motion_ai.mjs` | **PASS** (employer A1 fixture label; admin AI stages all five *Fixture*; A9 draft preview; AI & cost table; mentor G2–G5; publish; Explain-lane MP4 metadata 111 s, 1920 px, 1 caption track; prediction pause, answer, resume; scenario change ₹2,495; revision reel gated by learned concept; 360 px no overflow; zero page errors) |

Run the browser verifiers against a separate listener and database (they reset demo state):

```sh
CAPX_ENV_FILE=/secure/capx.env.browser node scripts/capable_server.mjs --port 4174 &
CAPX_BROWSER_URL=http://127.0.0.1:4174 CAPX_BROWSER_CHANNEL=chromium PLAYWRIGHT_MODULE=$(npm root -g)/playwright/index.mjs \
  node scripts/capx/experience/verify_browser.mjs
CAPX_BROWSER_URL=http://127.0.0.1:4174 CAPX_BROWSER_CHANNEL=chromium PLAYWRIGHT_MODULE=$(npm root -g)/playwright/index.mjs \
  node scripts/capx/experience/verify_motion_ai.mjs
```

The login limiter (25 sign-ins per address and 20 role switches per user per 15 minutes) trips after about three back-to-back verifier runs. On the disposable rehearsal database only, clear it with `DELETE FROM capx_core.rate_limits;` or wait 15 minutes. The limiter itself was not changed.

## Rendered media (ffprobe)

| Lesson | Dimensions | Codec | FPS | Frames | Duration | Size |
| --- | --- | --- | --- | --- | --- | --- |
| `explainer-duplicate-charge` | 1920×1080 | h264 | 30 | 3330 | 111.00 s | 18.5 MB |
| `explainer-refund-invariant` | 1920×1080 | h264 | 30 | 3150 | 105.00 s | 15.2 MB |
| `reel-timeout-not-failure` | 1080×1920 | h264 | 30 | 960 | 32.00 s | 6.1 MB |
| `reel-key-scope` | 1080×1920 | h264 | 30 | 810 | 27.00 s | 4.6 MB |
| `reel-cumulative-refunds` | 1080×1920 | h264 | 30 | 810 | 27.00 s | 4.8 MB |

Generalized rendering: the labelled synthetic A9 draft `draft-reel-094079b368` ("Backoff doubles, then stops", backoff simulator, not one of the authored lessons) was exported from `capx_intel.stage_runs`, validated and rendered with `node scripts/motion.mjs render-spec <file>` through the generic `MotionLesson` composition: 1080×1920 h264, 26.00 s, written to `outputs/capx-media/drafts/` (never served to learners).

`capture_dashboards.mjs` captured all four role dashboards plus course, GPS, motion, reels and passport pages at 1280 px and 360 px (18 screenshots) with no horizontal overflow and no page errors (`outputs/capx-qa/dashboards/`).

Representative frames at every scene (mid, late, prediction reveal) were rendered as contact sheets and inspected; defects D-003, D-008, D-009 and D-013 were found that way and fixed. Captions are WebVTT generated from the spec; the browser reports one caption track on the Explain-lane video.

## Not run

| Item | Reason |
| --- | --- |
| Live Vertex smoke, model comparison | No credentials (BLOCKERS B-1). Live paths are covered by injected-transport tests against the real ledger. |
| Full WCAG audit | Only smoke checks (keyboard menu, 360 px overflow, captions, transcripts, reduced-motion toggle). |
| Phone verification over HTTPS | No deployment (B-5). |
| Presenter stopwatch rehearsal | No human presenter (B-7). |
