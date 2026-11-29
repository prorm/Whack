# CAPABLE P0 offline QA

## Production and offline results

Built from `app/` with `npm run build`. Served the generated `dist/` through `node scripts/capable_server.mjs --port 4195 --data :memory:` with ElevenLabs disabled. Browser QA used headless Chrome 158, fresh Playwright contexts and axe-core. The mobile audit used 360 × 800 CSS pixels, touch emulation and reduced motion. iOS Safari and Android Chrome on real devices remain unverified.

| Check | Result |
| --- | --- |
| Open Home online and wait for registration, activation and `navigator.serviceWorker.controller` | Passed. The active worker controlled the page and Cache Storage contained all 117 manifest URLs. All entries resolved to shipped files. The build included 85 public media files and no TradeLab recordings. |
| Open `#/home?demo=reset`, then reload Home with the context offline | Passed. Reset returned to Home. The controlled reload showed the offline-pack status and the course map opened offline. |
| Complete Solar Lesson 1 offline and open Revise | Passed. Chrome started playback of the cached `vo_l1_01.m4a`; captions appeared. The experiment, wrong-answer hint, correct checks, completion and Revise unlock all worked. |
| Play and answer “Wire it in your head” in Revise | Passed. The question and choices appeared, the worker served `vo_reel_series.m4a` with HTTP 206, and an answer produced feedback. |
| Run the extended Solar walkthrough offline | Passed. Also exercised the Lesson 3 prediction, experiment and three training questions, Lesson 4 sizing experiment, Lesson 5 guided ticket, and project fail/pass and Passport record. Lesson 2 was opened and checked for unlocked access. |
| Open Payments Lesson 1 offline and switch captions | Passed for Hindi and Kannada captions. Narration is unavailable in this checkout. |
| Request a valid and an unsatisfiable range of a cached audio file | Passed. The worker returned 16 bytes with HTTP 206 for `bytes=0-15` and HTTP 416 for the unsatisfiable range. |
| Open an uncached URL and request an absent clip or proof API while offline | Passed. The uncached path, missing clip and network-only proof API were unavailable. None appeared in Cache Storage. |
| Deploy a second production build with changed bytes at an unchanged static URL | Passed. The pack version changed, the worker fetched the new asset despite HTTP freshness, the page reloaded once and the old pack was removed. |
| Keyboard, mobile layout and reduced motion | Passed in Chrome emulation. The skip link moved focus to main, all five primary links had visible focus, and keyboard activation updated the Jobs indicator. Audited route states fit at 360 px after wrapping the lesson toolbar. The episode progress animation was disabled under reduced motion. |

The pack is about 13.1 MB before HTTP compression. Captions imported by Learn/Reels and bundled fonts are included through the emitted chunks. Public media and fonts are discovered from the build inputs. Static verification pages can load their shell offline while receipt and revocation lookups still require the server.

## Route audit

The table covers 33 route states at 360 px. “Clean” means axe reported zero violations in the state audited.

| Routes | Axe result |
| --- | --- |
| `home`, `fl-course` and `fl-course?course=pay-101` | Clean |
| `fl-lesson?id=l1`, `fl-lesson?id=p1&course=pay-101` | Learn owner. Add the main landmark and level-one heading, move scene and lesson controls under landmarks, and align the back link's accessible name with its visible label. |
| `fl-project`, `fl-project?course=pay-101` | Learn owner. Add the main landmark and level-one heading and bring the project content under landmarks. |
| `flux-reels`, `flux-solar`, `flux-pay`, `flux-ev` | Clean |
| `flux-studio`, `flux-queue` | Field Scars owner. Add a main landmark around the Studio and review content. |
| `capable`, `capable-forge`, `capable-scars`, `capable-proof`, `capable-public` | Clean |
| `sp-passport`, `sp-jobs`, `sp-job`, `sp-assess`, `sp-employer`, `sp-teach`, `sp-view` | Clean |
| `gps` | Capability UI owner. Correct the roles on the five intent links. |
| `demand` | Demand owner. Fix the heading hierarchy in `.os-compiler-out`. |
| `codelab`, `datalab`, `infralab`, `exchange`, `incident-reel?v=refund` | Clean |
| `ailab` | AI Pair owner. Make the scrollable `pre` focusable by keyboard and give it an accessible name. |

The previous requests for route-level loading feedback in `App.tsx` and shared chrome on standalone Learn screens remain with their owners.

## Open media dependencies

- **TradeLab.** The 36 English, Hindi and Kannada recordings, their manifest entries, and playback and pronunciation review are pending credit approval. The work order is text-only for now. The production cache contains no TradeLab audio entries.
- **Learn.** All 29 English Solar recordings are shipped. The Learn owner still needs to publish localized recordings for the supported Hindi and Kannada lessons and the 16 English Payments lines, plus any supported Payments translations. No Hindi or Kannada Learn audio files are present in this checkout. The available captions remain usable offline.
- **Reels and FLUX episodes.** The media owner should confirm whether the referenced `v_dawn.mp4`, `v_pay.mp4`, `v_mc4.mp4`, `v_chotu.mp4` and motion plates `p_hose.mp4` and `p_overflow.mp4` will ship. The corresponding static imagery and available Reel narration are in the pack. Video playback is unverified.
