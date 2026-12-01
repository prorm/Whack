# Defects

P0 = demo or integrity blocker, P1 = fidelity, P2 = polish. Every fixed defect has a test or browser check that fails without the fix.

| ID | Pri | Defect | Found by | Fix | Regression check | Status |
| --- | --- | --- | --- | --- | --- | --- |
| D-001 | P0 | The platform never supplied `services.getVertexAccessToken`, so the intelligence module's live Vertex path could never activate. | Code review of `platform/index.mjs` vs `intelligence/index.mjs` | ADC token provider (`ai/adc.mjs`) wired into platform services; token kept in memory only. | `ai.test.mjs` › ADC signs service-account assertions…; live-mode test uses the same seam. | Fixed `49f6c0f` |
| D-002 | P0 | The budget ledger's model regex `^[a-z][a-z0-9-]{1,79}$` rejected dotted Vertex model IDs (for example `gemini-2.5-flash`), so live mode could not configure with typical IDs. | Code review | Regex allows dots in `providers.mjs`; new `config.mjs` uses the same pattern. | `ai.test.mjs` › configuration…/live mode use `synthetic-econ-1.5`. | Fixed `49f6c0f` |
| D-003 | P0 | Motion counters interpolated between ledger states and showed amounts no simulator produced (₹1,439.96, ₹479.99). | Contact-sheet inspection of rendered stills | Totals step through the trace's real states; the interpolating helper was removed. | Frames re-inspected; every on-screen amount is a trace state. | Fixed `49f6c0f` |
| D-004 | P1 | Remotion `renderMedia` was given `output` (a `renderStill` option), so renders returned an in-memory buffer and no MP4 was written. | First batch render | Use `outputLocation`. | `motion.mjs render` writes and ffprobes each MP4. | Fixed `49f6c0f` |
| D-005 | P1 | A2 evidence validation built a map keyed by blueprint, so when two catalog entries shared `test.pay-101` the second overwrote the first and a valid idempotency link was rejected. | Browser run against the platform catalog | Merge required capabilities per blueprint. | `ai.test.mjs` › A2 evidence links accept a blueprint that several catalog entries share. | Fixed `e8fd838` |
| D-006 | P1 | The model-input guard masked system-generated unit IDs with hash suffixes as high-entropy secrets, so A2 proposals for pending units were rejected. | Three-profile generalization test | Allow-listed identifier fields pass verbatim when they match the strict ID pattern; free text stays guarded. | `ai.test.mjs` guard case; `profiles.test.mjs`. | Fixed (this release) |
| D-007 | P1 | Unknown infrastructure tools such as Pulumi and Kong were silently absorbed into other mappings instead of staying awaiting validation. | Three-profile generalization test | Added both to the compiler's unknown-tool candidates; gold set unchanged (34/34, 10/10). | `profiles.test.mjs` › honest unknowns. | Fixed (this release) |
| D-008 | P2 | Number line: a 3 px stub of the remaining-balance bracket was visible before it grew; the over-limit label overlapped the hatched overflow; the request bar's border showed as an orphan tick before it grew. | Frame inspection of the rendered MP4 and stills | Hidden until they grow; label moved under the bar. | Re-rendered refund explainer, frames inspected. | Fixed |
| D-009 | P2 | Backoff arcs drew a straight partial stroke while animating. | Reel stills | Arcs animate along their own path length. | Reel frames inspected. | Fixed |
| D-010 | P2 | Revision reels did not start after the learner pressed *Play reel*, and the prediction panel could sit outside the scrollable feed. | `verify_motion_ai.mjs` | Autoplay on that explicit gesture; prediction panel scrolls into view. | `verify_motion_ai.mjs`. | Fixed `e8fd838` |
| D-012 | P1 | The judge-style profile listed `hey` (from "Hey!") and `REDACTED` (the masked email) as requirements awaiting validation. | Demo script dry run | Greetings, sign-offs and redaction masks are filtered from unknown labels; gold set unchanged. | `profiles.test.mjs` judge-profile assertions. | Fixed (this release) |
| D-013 | P2 | The over-limit label in the number line collided with the limit line, then ran to the 16:9 frame edge. | Frame inspection | Right-anchored left of the line in both orientations. | Re-rendered explainer and reel; frames inspected. | Fixed (this release) |
| D-014 | P2 | At 1280 px the capability map clipped its fourth lane (*Awaiting validation*) behind the inspector. | Dashboard capture | Auto-fit on first render; manual zoom unchanged. | `capture_dashboards.mjs` screenshot. | Fixed (this release) |
| D-015 | P2 | The Motion lessons page had no navigation entry. | Dashboard capture | Sidebar link for every role (mentors and admins review G4 media). | `capture_dashboards.mjs`. | Fixed (this release) |
| D-011 | P2 | `verify_browser.mjs` required the Chrome channel, which Linux CI and this container lack. | Baseline run | `CAPX_BROWSER_CHANNEL=chromium`. | Both browser verifiers run on Playwright Chromium. | Fixed |

## Open

| ID | Pri | Issue | Why open |
| --- | --- | --- | --- |
| O-001 | P0 (production) | Applied CodeLab unseen exam needs an independently verified isolated runner. | No container daemon or verified sandbox in this environment. See BLOCKERS. |
| O-002 | P1 | Rendered MP4s are full-range `yuvj420p` (JPEG frames). Browsers play them; some broadcast tools prefer limited range. | Cosmetic; switch `imageFormat` to `png` if a target player needs it (slower renders). |
| O-003 | P1 | AI invocation history is not cleared by demo reset (by design, it is an audit trail). The Admin table can grow long during rehearsals. | Paginate or filter by job in a later release. |
| O-004 | P2 | Existing lint warnings in legacy FLUX files (React compiler hints). | Pre-existing; no new warnings were introduced in CAPABLE X files. |
