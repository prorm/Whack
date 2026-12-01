# Astra V2 baseline audit

Verified `origin/demo-phase-final` at `ab2aa27657f55bc18b772e2da6bcafaa51a98215` and created `codex/astra-v2` in `D:/Whackiest26-astra-v2`. The original worktrees contain untracked documents. Runtime verification used Node 22.20 and a disposable Docker PostgreSQL 16 instance with separate app, experience and intelligence databases. The existing release database was outside the test path. Pre-repair release dumps exist in the local backup directory. The release key was outside this verification.

| Area | Status at baseline | Source of record and reproduced evidence |
|---|---|---|
| Employer and AI | Existing | `scripts/capx/intelligence/compiler.mjs:259` anchors requirements against sanitized source. `ai/orchestrator.mjs`, `ai/stages.mjs`, `ai/review-promotion.mjs` and both transport adapters own generation and promotion. Intelligence tests exercised staging, failed-part persistence, re-anchoring and transport contracts. |
| Resource intelligence | Partial | `scripts/capx/intelligence/sources.mjs:127` uses catalog, placement, evaluation, opt-out, quota and cache tables. `app/src/capx/experience/Learner.tsx:403` embeds reviewed external video by ID. Baseline has no private local tutorial or clip ranges. |
| Motion and voice | Partial | `app/src/capx/motion/spec.ts`, `remotion/src/motion/`, `scripts/capx/motion_media.mjs` and `scripts/capx/intelligence/scribe.mjs` supply existing media/voice. Local baseline media includes a manifest and rendered explainers. Source video indexing and timestamp-bounded Watch playback are missing. |
| Learning | Existing | `scripts/capx/experience/courses.mjs:16` enforces edition/enrollment. `reviews.mjs` owns FSRS, and `Learner.tsx` exposes four lanes. Browser verified the Paylane course. |
| Practice and proof | Partial | `scripts/capx/experience/workplace.mjs`, `trials.mjs`, `mentor.mjs` and `scripts/capx/platform/registry.mjs` own current proof. Real PostgreSQL Paylane experience tests passed. Docker is available. Applied-code isolation remains unverified. |
| Release | Partial | `scripts/capx/platform/auth.mjs`, `router.mjs`, `db.mjs`, `signing.mjs` and `evidence.mjs` own authorization and signed evidence. Twelve baseline migrations, fixture seeding and browser verification passed. Live provider smoke and physical-phone deployment remain pending. |

App dependencies are in `app/`. The build also resolves imports from the separate `remotion/` package. The intelligence verification harness uses a third lockfile in `scripts/capx/intelligence/preview/`. There is no root package.
