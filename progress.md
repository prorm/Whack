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
| 6 | ElevenLabs TTS-with-timestamps provider in `course_tts.py` → word timings to `vo.json` (karaoke captions), cache in `outputs/learn_tts`, every call through CostLedger, one narrator voice. | ⬜ todo | Code only — no live key here; generation is a run-once step on a machine with the key. |
| 7 | Language switch (English / Hindi / Kannada) on lesson 1 and the recaps. | ⬜ todo | |

## P1

| # | Task | Status | Notes |
|---|------|--------|-------|
| 8 | Two-voice reels (Text to Dialogue) for the 3 incidents, pre-generated, shipped in `public/`. | ⬜ todo | |
| 9 | Sound-effect stings on reel payoff, short music bed, ducking under the voice. | ⬜ todo | |
| 10 | "Charged twice" motion scene driven by `payments.ts`. | ⬜ todo | |
| 11 | Reels feel: vertical swipe, autoplay, captions on by default, tap to pause, reduced-motion support. | ⬜ todo | Partly present; audit + fill gaps. |
| 12 | Lesson polish: step transitions, progress, a resume point, celebrating a correct prediction. | ⬜ todo | |

## P2

| # | Task | Status | Notes |
|---|------|--------|-------|
| 13 | Hindi narration for all of solar lesson 3. | ⬜ todo | |
| 14 | A payments project, like solar's "design the roof". | ⬜ todo | |

**Done when:** a software lesson → miss an AI Pair trap → "+3 days" → that reel is at the top, narrated in Hindi with captions.

---

## Log

- **2026-11-28** — Cloned repo, flattened into `capable/` root, created branch `swastik-learn-reels`, set git identity to Swastik, established green baseline (65 tests). Created this file.
