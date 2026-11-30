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

The enrollment pins a published course version. Moving to another edition requires
the current version and copies lane preferences for stable unit IDs. Notes remain
private to their learner. One practice checkpoint adapter accepts a server-only object
with `id` and an `items` array. Each item has `id`, `question`, `options` containing
`{id,label}`, `correctOptionId`, and optional `feedback` and `misconceptionId`.
The content-rendering DTO omits keys. Validate this adapter against the actual
Intelligence implementation when it is available.

The account queue runs FSRS-6 with `ts-fsrs` 5.4.2. Historical FLUX recall remains
available as a device-local fixed-ladder feed. A reset never deletes the issuer key.
