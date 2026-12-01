# Intelligence API contract tests

Run commands from the worktree root after dependency installation in the [demo runbook](DEMO_RUNBOOK.md).

```powershell
node --test tests/capx/intelligence/compiler.test.mjs
$env:CAPX_INTEL_TEST_DATABASE_URL = 'postgres://capx@127.0.0.1:55437/postgres'
node --test 'tests/capx/intelligence/*.test.mjs'
```

Each PostgreSQL integration suite creates and cleans up its own randomly named disposable database. The loopback connection needs permission to create databases. Tests without a database configuration skip the corresponding PostgreSQL cases visibly.

To run the browser check, start a separate disposable preview and configure a browser executable when Playwright's bundled executable is unavailable. The test performs a fixture reset and writes course versions in its selected preview.

```powershell
$env:CAPX_INTEL_BROWSER_URL = 'http://127.0.0.1:4178/'
$env:CAPX_INTEL_CHROMIUM_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:CAPX_INTEL_SCREENSHOTS = 'C:/Temp/capx-intelligence-screenshots'
node --test tests/capx/intelligence/browser.test.mjs
```

## Assertions

| Surface | Verified conditions |
| --- | --- |
| Compiler and ECD | Canonical IDs, exact UTF-16 trace spans, known-pattern masking, 26 labelled synthetic profiles, unknowns, ambiguity, topological order, malformed advisory response, private checkpoint shape |
| Role and tenant | Draft role absent from published projection, cross-tenant employer denial, stale concurrent version conflict, exact delta, Docker retry no-op, restore as new version |
| Pipeline | Fresh PostgreSQL migrations and no-op rerun, G1 confirmation, idempotent enqueue, concurrent lease claim, restart recovery, kill switch, scope checks, publication denied before review |
| Course | G2/G3/G5 audited decisions, G4 inapplicability in the fixture, persisted publication, immutable pinned prior version, no answers or grading material in published JSON, private server checkpoint |
| Standalone HTTP | Common envelope, unauthenticated error, fixture session headers and stale or missing CSRF denial |
| Providers | Default-off network policy, strict prompt response, no ElevenLabs call, exact span and registry constraints, timeouts and retries, PostgreSQL budget and source cache controls |
| Browser | Role switch, actual mutations, review and publish, course inspection, drift, a 360 px viewport, focus and axe on the primary Employer and Admin views |

The production route discovery, live provider spend and same-origin production auth are outside the loopback fixtures. See [requirements and readiness](REQUIREMENTS_MATRIX.md) and [progress](PROGRESS.md) for the observed run status.
