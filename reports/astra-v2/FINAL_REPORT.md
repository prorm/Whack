# Astra V2 local pilot verification

Baseline `ab2aa27657f55bc18b772e2da6bcafaa51a98215`. Implementation `aadc375` on `codex/astra-v2`. Verified on a Windows laptop with Node 22.20, Docker PostgreSQL 16, Chromium, FFmpeg and FFprobe. All Gate 1–4 decisions in automation were scripted rehearsal actions against the disposable fixture database.

| Area | Observed result |
|---|---|
| Existing path | Paylane desktop/mobile browser journey, registry, role change and signed proof continued to work. |
| Beacon course | The employer version, deterministic capability graph, staged fixture curriculum and G2 exact promotion use the original pipeline. |
| Topic Clips | Original 156-second local source, three timed chapters, an adjusted cache interval from 105 to 156 seconds, protected preview, source/range validation, caption offsets and enrolled learner playback. |
| Learning | Actual selected curriculum, calculator, deterministic counter practice, due recall and mentor review of an immutable assignment revision. |
| Motion | Existing trusted renderer produced one 60-second Beacon explainer and two 27-second Beacon reels. Scripted G4 selection is bound to the exact edition and artifact. |
| Assessment and credentials | Paylane grades approved unseen work. Existing numeric exams gained revisioned draft saves. Beacon's signed learning completion export carries no professional capability award. |
| Operations | Source network restrictions, private media bounds, SHA-256 checks, certificate share revocation, a local backup/restore and a small load observation. |

## Checks

- `npm.cmd run capx:all --prefix app` recorded 219 passes across legacy, PostgreSQL experience, intelligence and motion. The optional standalone intelligence preview browser test was skipped. The registry validated 384 variants. Lint and the production build completed with the existing advisories.
- `node --test tests/capx/experience/astra.test.mjs` passed eight targeted checks, including MP4 import replay, linked storage rejection, SHA-256 changes, private DNS rejection and the full set of Beacon fixture batches.
- `node scripts/capx/experience/verify_browser.mjs` passed Paylane. `--beacon` passed the distinct staged Beacon journey, including the assignment builder, the approved MP4, one idempotent explicit recall rating, course completion and share revocation. The login limiter behaved as configured after repeated rehearsals. The final run used a fresh fixture database and separate key.
- `npm.cmd audit --prefix app --omit=dev --audit-level=high` reported zero vulnerabilities.
- Poppler opened and rendered the A4 certificate. Browser playback and captions were visually inspected at 1440 px and 360 px. The generated source was rebuilt after a glyph-rendering defect.

## Evidence locations

The tutorial SHA-256 is `dd164f32b2179820bb0e6458baabc3e9e1c51fde02cfd123349e284f57f6ed0a`. Browser captures, staged motion specs and the synthetic PDF are in the worktree's gitignored `outputs/capx-qa` directory. The local runtime, restore dump, source registration and Remotion render manifests are in `D:/capx-astra-v2-local`.

| Motion | Duration | H.264 SHA-256 |
|---|---:|---|
| Counter explainer | 60 s | `570d812fa17c152cb0c40271f2da5d8fc4074148673dff32435c47881ab84011` |
| Counter reel | 27 s | `e1237b8d47e08d0888253cc3fadc4932a4cb2655c34664eedf412f63535567ab` |
| Cache reel | 27 s | `88d68b6cbfb8bd649f8ed8c759611fa0f7a62176f913313d22243cb61656afb7` |

Live provider requests and spending were zero. [Known limitations](../../docs/capx/astra-v2/KNOWN_LIMITATIONS.md) records the unfinished release scope and [the demo runbook](../../docs/capx/astra-v2/DEMO_RUNBOOK.md) shows the actual local click path.
