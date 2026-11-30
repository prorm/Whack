# CAPABLE X API Contract Tests

Run `npm run capx:check --prefix app` with `CAPX_TEST_DATABASE_URL` pointing to the
separate test database created by Compose. The PostgreSQL integration suite reports a skip
when that variable is missing. Run `npm run check --prefix app` for the legacy suite,
lint, and a production build.

The platform suite covers strict configuration, migration replay, idempotent demo seed,
the four signed-in roles, bootstrap and authenticated CSRF, session expiry and revocation,
principal authority, organization denial, and absent and injected Intelligence registrations.
It makes real HTTP calls to a loopback listener backed by PostgreSQL.
