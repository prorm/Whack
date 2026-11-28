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
