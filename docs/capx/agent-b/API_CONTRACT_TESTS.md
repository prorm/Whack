# CAPABLE X API Contract Tests

Run `npm run capx:check --prefix app` with `CAPX_TEST_DATABASE_URL` pointing to the
separate test database created by Compose. The PostgreSQL integration suite reports a skip
when that variable is missing. Run `npm run check --prefix app` for the legacy suite,
lint, and a production build.

The platform suite covers strict configuration, migration replay, idempotent demo seed,
the four signed-in roles, bootstrap and authenticated CSRF, session expiry and revocation,
principal authority, organization denial, and absent and injected Intelligence registrations.
It makes real HTTP calls to a loopback listener backed by PostgreSQL.

The journey suite uses the explicitly labelled fixture and the same production route
registration as the app. It tests no key or seed in the response, denial across learners
and sessions, wrong and overtime grading, concurrency, review binding and the retained
signature, consent, share and revoke.

Additive endpoints used by the experience include `GET /auth/csrf`,
`GET /assessments/blueprints/:id`, `GET /trials/active/:id`, `GET /trials/:id`,
`GET /workplace/:id`, and `POST /workplace/:id/actions`. Trial submit accepts an
`Idempotency-Key` header or the equivalent `idempotencyKey` JSON field.

`GET /evidence/:id/shares` lists active share IDs and expiration times for the receipt
owner. It does not re-disclose the bearer tokens. The create response provides the copyable link.
