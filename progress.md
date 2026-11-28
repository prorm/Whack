# Demand → GPS → Exchange handoff

Branch `feature/aarav-demand-gps-exchange` starts at `prorm/Whack` main commit `c313838`. The browser walkthrough and repository tests pass. Live recognition through Pranav’s service is the outstanding integration check. Its URL, authentication requirements and payload contract were unavailable in main.

## Run the film

From the repository root, use Node 22.18+ and run:

```sh
npm ci --prefix app
npm run demo --prefix app
```

Open `http://127.0.0.1:4173/?demo=aarav`. The hash form `/#/demand?demo=aarav` also starts the film. Use the buttons on a phone. Keyboard shortcuts work outside editable fields.

| Key | Moment | What to look for |
| --- | --- | --- |
| 1 | Work Compiler | Speak or paste Maya’s JD. The prepared wording produces four duties, eight direct capabilities and one implied prerequisite, reading logs. |
| 2 | Shared foundation | The backend blueprint scrolls into view. Seven capabilities occur across multiple employers. |
| 3 | Career GPS | Stall Radar shows two missing Payments Support Engineer requirements. Tick “I already know this” on a lesson. Lesson count, hours and path bar shrink. The assessment still determines proof. |
| 4 | Opportunity Exchange | Metro Ledger has a fictional same-device share. Under Sharing and identity, open the employer seat to see Candidate 7F3A. Reveal the display name from the learner side. Revoke sharing to remove the candidate. |
| 5 | Market delta | KiranaCart’s change is applied. Linux, containers and CI/CD enter as awaiting validation. Previously evidenced capabilities stay green. |
| R | Reset | Returns to the first moment with the prepared JD and a fresh film audit history. |

For an original JD outside the film, open `/#/demand`, dictate or paste, enter the role, then publish. Follow **Open published role in Career GPS** and **See requirement coverage in Exchange**. Custom roles use the exploratory commitment. The film shortcuts load prepared snapshots, so improvising in a moment and then jumping forward resumes the script.

## Voice integration

`app/src/os/ui/VoiceJD.tsx` owns microphone permission, capture, language, upload and transcript playback. It displays the returned transcript progressively, then puts the final text through the same deterministic compiler as paste. This is word-by-word playback after the response arrives. Permission denial, silence and service failure leave text entry available. Use localhost or HTTPS.

* **External service.** Set `VITE_JD_TRANSCRIBE_URL` before the Vite build, or in `app/.env.local`. The adapter sends a multipart POST containing `audio` (browser-native recording) and `language` (`en-IN` or `hi-IN`). It accepts JSON containing `transcript` or `text`. Capture stops after 60 seconds. Confirm this provisional contract with Pranav. A cross-origin endpoint must accept the app origin. Keep provider secrets on the server.
* **Included server route.** With the override unset, the client calls `POST /api/capable/transcribe` using the existing CAPABLE client, device token and bounded 16-second mono WAV encoder. The server reuses the existing Vertex model configuration, WAV validation and shared Gemini budget. It requests verbatim English or Hindi. Server-side credentials are required for live recognition. Speech audio goes to the selected provider. Employer decisions, reveal and sharing stay on the device.
* **Hindi example.** “स्प्रेडशीट में भुगतान का मिलान करें। डुप्लिकेट पंक्तियाँ ठीक करें।” yields two duties and maps to spreadsheets, reconciliation and data cleaning. Hindi support uses curated graph terms, including mixed-language technical vocabulary.

## Merge notes

* `compiler.ts` extends the vocabulary of existing graph IDs, normalizes CI/CD variants and recognizes Unicode word boundaries. `os.test.ts` pins five occupational JDs, Hindi, phrase overlap and the film counts. `taxonomy.ts` is unchanged. `market.ts` additionally exposes published custom roles while preserving all seed listings, pay, requirements and commitment figures.
* `aarav.ts`, `FilmControls.tsx` and `store.ts` keep fictional evidence and film state in memory. The seed creates no signed receipts. A fresh visit without the demo query uses ordinary local state. GPS links to available lab routes and labels planned labs.
* `path.ts` derives the radar distance from missing direct requirements. `Os.tsx` displays the path, the animated delta and binary per-requirement evidence bars. An employer decision stores opportunity, pseudonym, action, time, previous hash and SHA-256 digest. `audit.ts` verifies the chain before an append. The normal OS store persists decisions across reloads. Local verification detects broken links or altered entries; a party controlling the whole device can replace the entire chain.
* Coordinate merges in `scripts/capable_gemini.mjs`, `capable_upgrade.mjs`, `capable_server.mjs`, and `VoiceJD.tsx` with the speech owner. The shared compiler, OS store and `Os.tsx` are the other likely overlap points. The CSS font URL now resolves the licensed Manrope already present in the pitch assets.

## Verification

Ran the production build, lint and all 75 tests (41 FLUX, 25 OS, 9 CAPABLE). Lint exits successfully with warnings. Vite reports a large bundle warning.

```sh
npm run test:all --prefix app
npm run lint --prefix app
npm run build --prefix app
node scripts/capable_server.mjs --port 4173
```

With that server running, run `node scripts/verify_aarav.mjs` in another terminal. Supply `PLAYWRIGHT_MODULE` as an importable Playwright module URL if Playwright is installed outside the repo. `SP_URL` overrides the server URL. The test uses Chromium with microphone permission, a synthetic audio device and a controlled transcription response. Run it against a build with the default same-origin speech route.

The test checks ten consecutive captures, partial transcript display, final compilation, moments 1–5, path shortening, name reveal, decision recording, three pending delta IDs and reset. It alternates desktop and 360px mobile widths, checks horizontal overflow and fails on browser errors. It also publishes a custom pasted JD, follows its GPS and Exchange links, verifies audit history after reload and revokes the share. A separate server test exercises WAV validation and the Hindi response through an injected model transport.

**Outstanding acceptance check:** configure Pranav’s actual endpoint and repeat the ten-run rehearsal on the presentation device with a physical mic, including a Hindi JD. The automated runs establish browser and graph behavior. Recognition accuracy, live service latency and the final external contract still need that rehearsal.

# Progress — Swastik: Learn engine & Reels

Owner: Swastik Phadke · Branch: `swastik-learn-reels` · Merges via PR (never direct to `main`).
Area: `flux/learn/`, `flux/Reels.tsx`, `flux/memory.ts`, `flux/motion/`, `os/ui/Recap.tsx`, `scripts/course_tts.py`.

**Product rules honoured everywhere here:** only graded unseen work is evidence; pending is never awarded; everything demo is labelled DEMO; AI never grades; no `eval`. Narration is generated once, cached and committed — only JD/viva transcripts call an API live.

Baseline on clone (2026-11-28): `npm run test:all` = 65 green (41 flux + 16 os + 8 capable), `npm run lint` clean (pre-existing warnings only).

---

## P0

| # | Task | Status | Notes |
|---|------|--------|-------|
| 1 | Mistakes → memory ladder: AI Pair + CodeLab misses enter the 1/3/7/21 ladder; the missed incident's recap goes to the top of `#/flux-reels` in a LATER session. **+ test.** | ✅ done | `missLab()` in `memory.ts`; wired into AI Pair (code→`idem`, trade→`safety`) and CodeLab (→`idem`) practice + verified fails. Test added to `flux.test.ts`. |
| 2 | "Simulate +3 days" button, labelled DEMO. | ✅ done | End-of-feed control in `Reels.tsx` (`warp(3)`), plus a +1 day button. |
| 3 | Backend & Payments course (2nd course) + `payments.ts` simulator. 3 lessons matching the AI Pair incidents (charged twice / idempotency+retries; webhooks lie about event types; money is whole paise + refunds balance). Full loop each: predict → experiment → trace → test → train. | ✅ done | `payments.ts` simulator; `course2.ts` (3 lessons, full loop); `payscenes.tsx` (6 scenes); `script_pay.json`; `courses.ts` registry; `Learn.tsx` made course-aware (reachable at `#/fl-lesson?id=p1` and `#/fl-course?course=pay-101`, **no route change needed from Pranav**). Proof is CodeLab/AI Pair. |
| 4 | Narration test: numbers in narration == what `payments.ts` computes. | ✅ done | `payments.test.ts` (simulator) + `course2.test.ts` (narration text == `SPOKEN`, goals reachable, training seeded, full loop present). |
| 5 | Software course first on the Learn home; Solar second ("same engine works in the trades"). | ✅ done | `catalog.ts` reordered (pay → solar → ev); pay is now a full `course`; solar tagline "The same engine, now in the trades". `Home.tsx` per-course progress + honest footer. |
| 6 | ElevenLabs TTS-with-timestamps provider in `course_tts.py` → word timings to `vo.json` (karaoke captions), cache in `outputs/learn_tts`, every call through CostLedger, one narrator voice. | ✅ done | `eleven` / `eleven-plan` commands; `with-timestamps` → per-word timings folded into `vo.json`; sha1 cache; CostLedger `guard()`+`track()`; per-char cost from `config/models.json` or env; `--lang en\|hi\|kn`; per-line char cap. `Caption` now uses real word timings when present (guarded fallback to the length estimate). Generation is the run-once step needing a key. |
| 7 | Language switch (English / Hindi / Kannada) on lesson 1 and the recaps. | ✅ done | `i18n.ts` (device-local lang, EN/हिं/ಕನ್ನಡ switch, UI strings); lesson-1 captions translated for the software course; switch on the lesson-1 player + the recap; non-English audio loads `vo_<lang>_<id>.m4a`, falling back to the English timer; honest "translation coming" note where a line isn't translated yet. |

## P1

| # | Task | Status | Notes |
|---|------|--------|-------|
| 8 | Two-voice reels (Text to Dialogue) for the 3 incidents, pre-generated, shipped in `public/`. | ✅ done (audio run-once) | `dialogue.json` (3 incident dialogues, junior+senior); `course_tts.py dialogue` calls ElevenLabs Text-to-Dialogue → `public/media/flux/vo_dlg_<id>.m4a` via CostLedger; `mo-idem` reel wired to `dlg_idem` (motion reels have no timer, so the clip fits). Audio generation needs the key. |
| 9 | Sound-effect stings on reel payoff, short music bed, ducking under the voice. | ✅ done | Payoff stings already fire (`sfx` on finish, now `combo` on correct predict too); `fx.ts` gains a quiet looping `musicBed()` that auto-ducks to 30% while a reel/lesson `voice()` plays; Reels starts/stops it with mute. |
| 10 | "Charged twice" motion scene driven by `payments.ts`. | ✅ done | The `idem` motion scene (shown as `mo-idem`) now takes ₹499/₹998 from `payments.ts` (`SCENE`/`SPOKEN`), not hardcoded. |
| 11 | Reels feel: vertical swipe, autoplay, captions on by default, tap to pause, reduced-motion support. | ✅ done | Verified present: scroll-snap vertical swipe, autoplay on active, on-screen question/explain captions, reduced-motion block. Added **tap-to-pause** (background taps toggle pause; never fires on buttons / answer surfaces). |
| 12 | Lesson polish: step transitions, progress, a resume point, celebrating a correct prediction. | ✅ done | Transitions (`.ln-scene` keyed) + progress bar already present; added a **resume point** (offers "Resume · step N" on re-entry to an unfinished lesson) and a **celebration** burst + sting on a correct prediction. |

## P2

| # | Task | Status | Notes |
|---|------|--------|-------|
| 13 | Hindi narration for all of solar lesson 3. | ✅ done (audio run-once) | Hindi captions for all of solar `l3_01…l3_06` in `i18n.ts`; the language switch now appears on any translatable lesson (so solar l3, not just lesson 1). Hindi audio is the run-once `course_tts.py eleven --script script.json --lang hi` step. |
| 14 | A payments project, like solar's "design the roof". | ✅ done | A **design capstone** reachable at `#/fl-project?course=pay-101` (the `Project` route branches on `?course=`, no route change): the learner sets the handler's four policies (idempotency, which event types credit, refund-over-balance 422, backoff base), graded deterministically by `payments.ts`, with a written explanation. It's practice; the signed unseen proof is CodeLab, which it links to. Shown as a capstone node on the payments course map + lesson-3 completion. |

**Done when:** a software lesson → miss an AI Pair trap → "+3 days" → that reel is at the top, narrated in Hindi with captions. ✅ The pieces are all in place (payments lesson 1 ships Hindi/Kannada captions; miss→ladder→callback→"+3 days"→cb-idem at top). Hindi *audio* for that reel is the run-once TTS step.

## All P0–P2 complete
Every assigned item (P0 #1–7, P1 #8–12, P2 #13–14) is implemented. Test suite **76 green**; type-check, lint and production build clean. Remaining work is operational, not code: run `course_tts.py` once with the ElevenLabs key to generate/commit the audio (course narration, Hindi/Kannada, the dialogue clips), and keep `test:all`/`lint` green before each 14:00/22:00 merge.

---

## Log

- **2026-11-28** — Cloned repo, flattened into `capable/` root, created branch `swastik-learn-reels`, set git identity to Swastik, established green baseline (65 tests). Created this file.
- **2026-11-28** — **All P0 done (#1–#7).** Memory ladder wired to AI Pair/CodeLab; payments simulator + full Backend & Payments course (course 2) on a course-aware engine; narration tests; software-first Learn home; "+3 days" demo; ElevenLabs timestamped-TTS provider; EN/Hindi/Kannada switch. Test suite now **76 green** (was 65); type-check, lint and production build all clean.
- **Remote/PR blocker:** `git push` to `origin` (prorm/Whack) is **403 — Swastikphadke lacks write access**, and `gh` isn't installed, so the branch can't be pushed and the merge request can't be opened yet. All work is committed locally on `swastik-learn-reels`. Needs: collaborator access for Swastik, or a fork to push to. Nothing else is blocked.

## Notes for the team / Pranav (route & endpoint owner)
- The payments course needs **no route changes**: lessons play at the existing `#/fl-lesson?id=p1..p3`, and the course map at `#/fl-course?course=pay-101` (the `?course=` is read inside `CourseMap`, which I own). Nothing in `App.tsx`/`router.ts` was touched.
- `config/models.json` ElevenLabs price entry (`models.elevenlabs_tts.price.per_char`) is read if present; `course_tts.py` falls back to an env/default rate so it doesn't hard-depend on that change (Pranav's P1).
- Audio is **not generated here** (no key). Run once with a key: `python scripts/course_tts.py eleven --script script_pay.json` (English) and `--lang hi`/`--lang kn` for translations; it writes `vo*.json` word timings and ships `vo_*.m4a`.
