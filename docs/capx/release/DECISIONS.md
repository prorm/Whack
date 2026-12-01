# Decisions

| # | Decision | Why | Alternatives rejected |
| --- | --- | --- | --- |
| 1 | Release branch `capable-x/cloud-completion` (mirrored to the session branch `claude/capable-x-cloud-completion-eve7t7`) from `capable-x/integration@5eb1e51`. | Newest combined revision; `capable-x-final` is older and was flagged misleading. | Resetting either agent branch. |
| 2 | The AI pipeline lives inside the existing intelligence module (`scripts/capx/intelligence/ai/`) and reuses its ledger, jobs, gates and DTOs. | The brief forbids a parallel architecture; the ledger already reserves fail-closed. | A separate service or SDK-based pipeline. |
| 3 | No Google SDK dependency; ADC implemented with `node:crypto` and `fetch`. | Smaller supply chain; easier to test with mocked endpoints; token never leaves memory. | `google-auth-library`. |
| 4 | Per-stage model variables with no defaults. | The operator required that no frontier model ID be assumed. | One `CAPX_VERTEX_MODEL` for everything. |
| 5 | Price records must come from an official Google pricing URL, be dated, unexpired and within 90 days, and cover each stage's output ceiling. Reasoning tokens are always reserved at the ceiling. | Fail closed when cost is uncertain. | Estimating from token counts after the fact. |
| 6 | Fixture mode is a transport, not a shortcut: fixture text goes through the same parse, schema, semantic validation, repair loop, provenance and gates, and is labelled everywhere. | Proves the pipeline without pretending a model ran. | Mocking whole stage results. |
| 7 | AI outputs are proposals attached to open gates; any decided gate blocks further AI changes for that version. | Reviewers decide on exactly what they saw. | Auto-applying AI objectives to the course. |
| 8 | Allow-listed identifier fields bypass the entropy mask when they match the strict ID pattern. | System IDs with hash suffixes were being masked (D-006). Free text is always guarded. | Weakening the entropy heuristic globally. |
| 9 | MotionLessonSpec is pure data shared by renderer, player and server; facts are recomputed from simulators on every validation; money in text must be a placeholder. | Numbers on screen and in captions cannot drift from the simulator. | Model-written numbers checked by regex alone. |
| 10 | One React scene library in `remotion/src/motion/` used by Remotion renders and by the app via `@remotion/player` (Vite alias + dedupe). | Same pixels in the MP4 and the interactive lesson; no duplicated renderer. | A second web-only renderer. |
| 11 | Rendered media stays outside git (`CAPX_MEDIA_DIR`, default `outputs/capx-media`) and is served only when the manifest's spec hash matches the current spec; captions and transcripts are generated from the spec. | No large binaries in git; no stale render beside a changed lesson. | Committing MP4s; serving any file in a directory. |
| 12 | Explainers attach to the Payments course Explain lane, which makes G4 applicable; mentors now review media before publication. | The G4 gate existed but had nothing to review. | Publishing media without review. |
| 13 | Revision reels show only for concepts with an FSRS card (met in practice or assessment); predictions never rate, award or reschedule. | Reels are revision only; FSRS stays independent of media. | Showing all reels to everyone. |
| 14 | Silent captions instead of synthetic narration. | USD 0 and no approved voice; captions and transcripts keep accessibility. | Browser TTS baked into MP4. |
| 15 | Applied CodeLab proof stays blocked rather than running learner code without a verified sandbox. | Never loosen security to make a demo work. | Running the loopback vault runner publicly. |
