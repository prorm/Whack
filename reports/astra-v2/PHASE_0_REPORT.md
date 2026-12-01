# Phase 0 baseline

| Requirement | Scope | Result | Observed evidence |
|---|---|---|---|
| Branch and migration inventory | Local | PASS | Fetched and verified `ab2aa27`. Isolated branch and fixture DB. Twelve migrations and four demo identities created. |
| Legacy and experience | Local | PASS | `npm.cmd run capx:all --prefix app` initially reached all 127 legacy and all nine PostgreSQL experience passes. |
| Intelligence without preview install | Local | FAIL | The first run had ten load failures because the preview lockfile had not been installed. |
| Intelligence with preview install | Local | PASS | `npm.cmd ci --prefix scripts/capx/intelligence/preview` then `npm.cmd run capx:ai-check --prefix app`. 69 passed, one optional preview-browser test skipped. |
| Build without Remotion install | Local | FAIL | Missing Remotion package type resolution in the first attempt. |
| Build and existing journey | Local | PASS | `npm.cmd ci --prefix remotion`, then `npm.cmd run build --prefix app`, then `verify_browser.mjs`. Desktop and 360 px browser journey passed on the built fixture server. Vite reported a size advisory. |
| Live provider availability | Live | NOT_RUN | No external service request or spend. Fixture mode and disabled live sources used for local verification. |
| Independent content review | Human | NOT_RUN | Build and scripted journey results do not establish educational quality. |

Browser captures are in local `outputs/capx-qa/`. Demo gate clicks were scripted rehearsal actions.
