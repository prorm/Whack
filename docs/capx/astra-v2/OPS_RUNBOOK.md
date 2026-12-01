# Local operation and recovery

Use PostgreSQL test databases separate from the application database. The intelligence test role needs `CREATEDB`. For regression, set `CAPX_TEST_DATABASE_URL` and `CAPX_INTEL_TEST_DATABASE_URL` in the test shell. Run `npm.cmd run capx:all --prefix app`.

Before updating a release database, make a private PostgreSQL custom-format dump, retain the current signing key and check the release media manifest. Use `pg_restore --exit-on-error` against a fresh database before trusting the backup. Leave previous migrations and the production budget ledger intact.

`CAPX_STORAGE_DIR/tutorials` holds content-addressed original and derivative videos. The original and its private sidecar can be rebuilt with `build_beacon_tutorial.mjs`, then imported through `import_tutorial.mjs`. Original source and excerpts are verified on the media path. Treat the private media directory as operator-owned, with no writes by the web identity except explicitly selected excerpt creation. Revoking a tutorial via the admin API stops access on the next request. Retain the minimum registration and audit history. Coordinate byte retention with the rights holder.

The reviewed motion renderer uses `CAPX_MEDIA_DIR/drafts`. Save the approved or pending draft spec from G4, then use `node remotion/scripts/motion.mjs render-spec <local-spec.json>`. The protected media route serves the matching artifact only when the private render manifest, spec digest and published edition match. The interactive version works when no render is present.

Keep the existing environment, database, keys, assets and fixture outputs private. Browser screenshots and the synthetic certificate were written to the gitignored `outputs/capx-qa/`. The derived motion manifest and video files live outside Git in `D:/capx-astra-v2-local/motion`.
