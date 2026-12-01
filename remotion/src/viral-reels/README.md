# Viral payments reels

Eleven 1080×1920 @ 30 fps cuts (about 26–30 s each): seven Paylane DEMO payments concepts and four ML concepts
(`course: "ml"`, same cast plus a `model` neural-net prop and course-aware back screens), built from one engine:
procedural Three.js cast (`cast/`), a 2.5D glass HUD, kinetic captions and a pause-and-answer end card (`engine/`),
driven by data specs (`specs/`). Every transform reads `useCurrentFrame()`, so renders are deterministic.

```
cd remotion
npm run viral:check                      # cues resolve, word budget, tone lint (no network)
npm run viral:audio                      # voice + words.json + rms.json + beeps/SFX → public/viral/<id>/
npm run viral:audio -- --only pay-01-cumulative-refunds
npm run viral:qa                         # 3×3 contact sheet → out/qa_contact_sheet.jpg (add --all, --beeps)
npm run viral:render                     # all 7 → app/public/reels/*.mp4 + manifest.json
```

Audio modes (`TTS_MODE`):

- `dryrun`: $0. Edge neural voices with word boundaries (`edge-tts` in the repo `.venv`), else Windows SAPI with
  estimated timings, else a placeholder track. The video marks these cuts "DRY-RUN VOICE".
- `elevenlabs`: `POST /v1/text-to-speech/{voice}/with-timestamps`; character alignment gives word timings. A pre-flight
  estimate is checked against `MAX_TEST_BUDGET_USD` and every call is written to `reports/cost_log.jsonl`.
  Results are cached in `outputs/viral-reels/tts-cache`, so re-runs are free.
- unset: ElevenLabs when a key is present and the budget allows it, otherwise the dry run.

Spec markup: `[[BEEP:word]]` speaks the word, then FFmpeg mutes exactly that span and lays a 1000 Hz tone over it;
`[[SAY:₹640|six forty]]` shows one thing and says another; `` `code` `` captions in mono.

Rules this follows: everything is fictional and labelled DEMO (no real companies; the on-call badge is generic), tone
level 1 (sarcastic; beeped words are never audible or shown), the AI pair is labelled a scripted simulation, and the
end-card question is practice: watching or answering awards nothing. Reels 04 and 05 have no registry concept yet, so
the learner feed never shows them; reviewers see all seven under Reel review → Viral cuts.
