# CAPABLE X Experience Handoff

## Runtime and ownership

Use the existing Vite build and Node HTTP server. PostgreSQL backs CAPABLE X. The legacy
demo still runs with SQLite when no PostgreSQL configuration is supplied to a local
development listener. Production requires PostgreSQL and HTTPS origins.

Set environment values from the documented example. Use the same origin in the browser
and `APP_ORIGIN`. Development can use an ignored environment file selected by
`CAPX_ENV_FILE`. Compose publishes the database only on loopback.

```sh
docker compose up -d --wait postgres
npm ci --prefix app
npm run capx:migrate --prefix app
npm run capx:seed --prefix app
npm run capx:dev --prefix app
```

The seed command requires explicit local demo mode and the operator-provided demo password.
It creates separate user identities. It does not overwrite an existing account or its password.

## Intelligence integration

The platform discovers `scripts/capx/intelligence/index.mjs` by its fixed path and injects
the contract router, PostgreSQL adapter, platform services, environment, and logger.
The frontend expects named dashboards from `app/src/capx/intelligence/entry.tsx`.
Run migrations again after integration. Platform migrations always run first.

With intelligence absent, its HTTP endpoints return `MODULE_NOT_INSTALLED`. A present
entry that fails to import or violates the server service interface fails startup visibly.
Module registration is exercised with an injected contract stub in the integration tests.

`capable-x/integration` combines Experience `e1c0a09` and Intelligence `8959533` from
base `75a41b9b4ecd50ad69c4750ec10b697e97b5638d`. Start it with `CAPX_FIXTURE_MODE=0`.
The integrated suite exercises actual registration, migration replay, role compilation,
publication, and the learner-to-proof journey on a disposable test database.
`capx:seed` initializes both modules for a development loopback database. The demo mentor's
explicit Paylane assignment is stored in `capx_core.mentor_role_assignments`.

Record the Experience and Intelligence Git SHAs before migration. Back up PostgreSQL and
retain both issuer keys and the legacy SQLite files during an upgrade. Migrations apply
forward with checksum validation. A rollback to an incompatible schema needs the matching
application revision and a tested database restore. Restoring a backup can remove writes
made after its timestamp. Never reset or remove the Compose volume as a rollback step.

## Legacy data

Do not map old bearer-token device IDs to an account from browser storage. The existing
SQLite files and Ed25519 key remain in place. Public verification for previously shared
legacy receipts uses the original endpoint and key. Existing anonymous receipts are historical
until an independently trusted account mapping exists.

PostgreSQL account mode writes new receipts through the canonical registry. It does not
create new SQLite awards. The older browser lessons and practice remain available.
CodeLab's private-vault runner remains a trusted loopback demo feature until an
independently verified isolation runtime is available.

## Published course learning

The enrollment pins a published course version. Older published editions remain accessible
after they become stale. Moving to another edition requires the current enrollment version
and copies lane preferences for stable unit IDs. Notes remain private to their learner.
The private checkpoint adapter accepts the standalone fixture's choice items and the
Intelligence module's authored prompts, choices, deterministic short answers, and separate
self-review prompts. Practice grading uses only supported deterministic items. The rendered
DTO omits answer keys, private variants, and grading internals.

The account queue runs FSRS-6 with `ts-fsrs` 5.4.2. Historical FLUX recall remains
available as a device-local fixed-ladder feed. A reset never deletes the issuer key.

The platform stores resource feedback and discussion separately from publication data.
The feedback estimate uses a 10-vote prior at 50 percent and reports the sample size.
The actual Intelligence module must supply evaluator and freshness inputs before an
overall resource rank can be calculated. No source status is rewritten by the fixture.

Operators can provision a local non-demo account with `npm run capx:create-user --prefix app`.
Supply `CAPX_ACCOUNT_EMAIL`, `CAPX_ACCOUNT_NAME`, `CAPX_ACCOUNT_PASSWORD` and the optional
`CAPX_ACCOUNT_ROLE` to the process. The command creates a learner by default and accepts
an administrator role for initial operator setup. An existing email is rejected.
