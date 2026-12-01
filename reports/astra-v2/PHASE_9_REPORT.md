# Phase 9 Local hardening

- `npm.cmd audit --prefix app --omit=dev --audit-level=high` reported zero vulnerabilities.
- Forty loopback health reads at concurrency ten returned zero errors. Observed p50 was 67.56 ms and p95 was 278.58 ms on this laptop during development.
- `EXPLAIN (ANALYZE, BUFFERS)` used the existing placement primary key and resource-catalog index. One fixture row took 0.720 ms with four shared buffer hits. This is a small-fixture observation.
- A disposable `pg_dump` and `pg_restore --exit-on-error` round trip restored 17 migration checksums, one original tutorial record and three clip-file records at the time of backup.
- Range, private DNS, role checks, course enrollment and credential revocation were exercised. Production-scale load, independent route-matrix review, retention automation and an operations stack remain outstanding.
