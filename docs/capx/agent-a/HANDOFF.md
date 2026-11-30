# Intelligence integration handoff

The Agent 1 branch is `capable-x/intelligence`, based on `75a41b9b4ecd50ad69c4750ec10b697e97b5638d`. The backend checkpoint is `bcaf349`. Merge the branch tip for the UI, browser checks, and follow-up fixes. Changes are limited to Agent 1's five namespaces. Use `git log -2 --oneline` and `git diff --name-only 75a41b9` to verify the branch content.

## Platform registration

1. Apply the platform migrations first, then `001_domain.sql`, `002_providers.sql`, and `003_resource_evaluations.sql` in `db/migrations/intelligence`. Use the platform runner's advisory lock, checksums, and namespace-qualified filenames. The preview checksums normalize CRLF. The intelligence migrations initially avoid cross-schema foreign keys.
2. Discover `scripts/capx/intelligence/index.mjs` by exact file path and call `registerIntelligence(ctx)` once. Keep absence detection separate from module evaluation failures. The required database interface is `query(sql, params)` and `transaction(fn)`. Keep the caller's cookie, origin, CSRF and envelope middleware in front.
3. Pass the production capability and assessment services. Fixture registry code is for the loopback harness. Assessment metadata is read from core and fields are projected before returning employer previews. Provide administrator scope `intelligence:admin` and map mentor assignments to string role or gate IDs, or objects with `roleId`, `subjectId`, or `gateId`.
4. Bind `getRole`, `listRoles`, `getPublishedCourse`, `listPublishedCourses`, `getPendingGates`, and `decideGate` to the resulting service. `getUnitCheckpoint(unitId, version)` returns private specs for server-side practice grading. The course's public DTO carries checkpoint IDs, never private specifications or keys.
5. Discover `app/src/capx/intelligence/entry.tsx` via the platform's fixed lazy glob. Mount the named `EmployerDashboard` and `AdminDashboard` with shell props. Add the employer's consented candidate list, evidence details, invitations and the admin users, audit and analytics endpoints in core. A owns no evidence or identity store.
6. Course versions remain pinned after another version publishes. `getPublishedCourse(id, version)` returns published historical content with status `stale`. Core owns learner enrollment acceptance, compatible proof projection and GPS refresh. Move no learner receipts and preserve exact signed bytes.
7. For demo-only instances, call `seedDemo({principal})` or `resetDemo({principal})` with the explicitly scoped demo administrator. Reset touches the three designated intelligence fixture roles and their dependent artifacts; B resets its own demo state. Run optional deterministic worker jobs with `runNext(jobId?)` or the Admin Run operation after G1. Nothing starts a worker at server boot.

## API extensions used by the dashboards

| Method and path | Purpose |
| --- | --- |
| GET `/employer/roles` and `/employer/roles/:id` | Tenant-owned roles and full sanitized compiler output |
| GET `/employer/roles/:id/compare` | Shared and branch counts using actual configured roles |
| GET `/employer/roles/:id/versions` | Version history in descending order |
| POST `/employer/roles/:id/update` | Text edits, `appendDockerCi`, or a `restoreVersion` represented as a new draft |
| POST `/employer/roles/:id/semantic-proposals` | Advisory proposals only when separately enabled |
| GET `/admin/settings` | Status of pipeline and semantic switches and provider configuration |
| POST `/admin/resources/discover` | Score and queue unpublished metadata from the canonical registry topics of a draft or published unit |

Owner detail adds `sourceText`, `jobDescription`, `redactions`, `graph`, `tasks`, `diagnostics`, and `latencyMs`. The diff adds `newEffortMinutes`, `effortMinutes`, and the InfraLab practice route when applicable. Gate results add `applicable` and `roleVersion`. Resource discovery adds evaluation records for review, without making learner placements. Source links and published notes are projected from course data.

GET `/admin/resources/evaluations` reads a course-version/unit evaluation queue. POST `/admin/resources/select` attaches an eligible selection to an unpublished curriculum and updates its G3 subject hash and expected version. Publication is the transactional switch that exposes selected eligible resources. POST `/admin/moderation/advice` offers advisory flags without changing community state.

## Dependencies and configuration

Production code uses the platform's existing Node and PostgreSQL client interfaces. The preview-only npm package contains `pg` and Playwright Core with a local lockfile. It binds only to loopback, refuses production, and applies only intelligence migrations in a disposable database. See the [demo runbook](DEMO_RUNBOOK.md) for setup, and [provider documentation](PROVIDERS.md) for the exact environment variables, vetted optional configuration and source smoke results.

The published demo uses two existing approved quick-check families in the fixture registry. The composite `test.pay-101` remains unavailable until core independently validates and registers its item family. Paid Vertex verification, real proof consent, learner integration, and phone share verification are pending.
