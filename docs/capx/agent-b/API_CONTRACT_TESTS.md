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

The merged journey runs via the same `capx:check` command when Intelligence is installed.
The configured loopback test database role needs `CREATEDB` for the disposable integrated
case. It verifies the real employer compiler, assigned gates, two releases, retained progress,
signed evidence, consent, invitations, and demo reset through same-origin account HTTP.

Additive endpoints used by the experience include `GET /auth/csrf`,
`GET /assessments/blueprints/:id`, `GET /trials/active/:id`, `GET /trials/:id`,
`GET /workplace/:id`, and `POST /workplace/:id/actions`. Trial submit accepts an
`Idempotency-Key` header or the equivalent `idempotencyKey` JSON field.

`GET /evidence/:id/shares` lists active share IDs and expiration times for the receipt
owner. It does not re-disclose the bearer tokens. The create response provides the copyable link.

Further additive paths include `GET /learner/checkpoints/:id`,
`POST /learner/reviews/settings`, `GET /learner/invitations`, and the course resource
community and assigned mentor moderation paths. Gap responses may include
`diagnosticBlueprintId` and `remainingMinutes`, derived from the published course.

`npm run capx:assessment-check --prefix app` sweeps 64 deterministic fixtures for each
of six approved numeric blueprints. It checks exact awards, known incorrect answers,
determinism and public payload minimization. This is registry validation, not empirical
test calibration. Run the Chrome smoke for responsive behavior, source display
and service-worker offline checks.
