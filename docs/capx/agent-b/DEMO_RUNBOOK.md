# CAPABLE X Local Demo Runbook

## Start the fixture workspace

Use Node 22.18 or later and Docker Compose. Copy `.env.example` to an ignored environment
file, supply independent PostgreSQL, session, and demo secrets, and set
`CAPX_DEMO_MODE=1` and `CAPX_FIXTURE_MODE=1`. Point `DATABASE_URL` to the Compose
`capable` database and `CAPX_TEST_DATABASE_URL` to `capable_test`. The fixture uses
loopback and spends zero on paid APIs.

```sh
docker compose up -d --wait postgres
npm ci --prefix app
npm run capx:migrate --prefix app
npm run capx:seed --prefix app
npm run capx:dev --prefix app
```

If you selected a custom ignored file, export its absolute path as `CAPX_ENV_FILE`
for Node and pass it to Compose with `--env-file`. Run every app route on the
configured `APP_ORIGIN`. The demo default is `http://127.0.0.1:4173`.
In demo mode, opening `http://localhost:4173` in the browser redirects to that
configured address when both names point to the same local port.

Open `/health`. Database readiness should be `ready`, with Intelligence marked
`fixture` on the B-only branch. Sign in at `/#/learner` as
`demo-ananya@capable.test` using the value assigned to `CAPX_DEMO_PASSWORD` when
the demo was seeded. Docker Compose runs the PostgreSQL database on this machine.
The seed command creates the app accounts in that database. The demo role control
opens separate seeded identities.

## Rehearse

1. Show the repeat-delivery widget and a published role. Open the Backend and Payments course.
2. Enroll, choose a study lane, and optionally use an authored recall checkpoint.
3. Open the Paylane workplace ticket. Pin the refund comparison and brief the scripted assistant.
4. Use a two-refund regression case to demonstrate the difference between the handlers.
   Apply the balance-based guard and submit a practice report.
5. Open the timed unseen assessment. Confirm the start and complete both numeric items.
6. Switch to the assigned mentor identity and review the exact report and digest.
7. Switch back to the learner. Open the Passport, create a share, and verify its two signatures
   in a separate browser. Revoke the link and refresh to confirm the HTTP 410 state.
8. For the employer view, choose the exact capabilities to share on the Paylane role page.
   Switch to the local employer fixture and inspect the scoped dossier.

The fixture represents synthetic course and employer data. Employer and Admin curriculum
authoring still requires the Intelligence module. The signed assessment slice uses numeric
checks. The legacy CodeLab runner is a separate trusted local demo with its own private vault.

## Repeat and test

Sign in as `demo-admin@capable.test`, open Platform administration, and enter
`reset demo`. This clears the grey-box fixture progress, revokes fixture shares, and
preserves signed history for the seeded identities.

Run `npm run capx:check --prefix app` against the dedicated test database. For the
Chrome smoke, point `CAPX_BROWSER_URL` at a separate local fixture server on the
test database. Set `PLAYWRIGHT_MODULE` to the installed Playwright entry if it is
outside the repo, then run `node scripts/capx/experience/verify_browser.mjs`.
The script resets its test fixtures and writes images to ignored `outputs/capx-qa/`.

The verification URL uses `PUBLIC_BASE_URL`. A localhost-only preview can verify in
another browser on the same machine. Phone verification requires a reachable HTTPS
origin with the appropriate configuration.
