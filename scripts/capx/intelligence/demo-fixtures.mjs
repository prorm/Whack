// All companies and requests in this file are fictional standalone fixtures.
export const DEMO_SEED_VERSION = 1
export const DEMO_DRIFT_SOURCE = 'Ship the service in Docker containers through a CI/CD pipeline.'
export const BEACON_SOURCE = 'Maintain a small cloud platform. Use metric labels and Prometheus queries to explain counter resets. Build Grafana dashboards for error ratios. Search structured logs with OpenSearch. Write small Python services and scripts, reason about data structures and cache TTL, and write an incident report.'

export const DEMO_ROLES = [
  {
    id: 'role-paylane-backend', orgId: 'demo-paylane', title: 'Junior Backend Engineer',
    companyName: 'Paylane', courseId: 'course-pay-101', demo: true,
    sourceText: [
      'Debug failed payments in Node.js and read logs to reconstruct each incident.',
      'Build REST APIs that handle duplicate webhooks with an idempotency key.',
      'Handle retries with backoff and write regression tests.',
      'Use PostgreSQL and write an incident report.',
    ].join('\n'),
    workProfile: {
      tickets: [
        'Investigate duplicate charges after a reply timed out.',
        'Fix webhook classification so only captured events change the ledger.',
        'Validate partial refunds against the remaining balance.',
        'Write a regression test and record the outcome in an incident report.',
      ],
      stack: ['Node.js 22', 'PostgreSQL', 'HTTP webhooks'],
      workflows: ['Open a pull request with a reproduction and verification result.', 'Use Git for review and rollback.'],
      scarNotes: ['Synthetic incident: a lost reply led to repeated delivery of the same capture.'],
      invariants: ['One captured operation produces one ledger credit.', 'Cumulative refunds stay within the captured balance.'],
      aiPolicy: ['Share only fictional event payloads and redacted logs.', 'Use AI to suggest approaches and verify the result with a reproducible check.'],
      rubric: ['Reconstruct the failure from evidence.', 'Preserve the ledger invariants.', 'Document the check and its observed result.'],
    },
  },
  {
    id: 'role-kiranacart-backend', orgId: 'demo-kiranacart', title: 'Backend Developer Intern',
    companyName: 'KiranaCart', courseId: null, demo: true,
    sourceText: 'Build REST APIs in Node.js. Write unit tests for edge cases. Debug production issues from logs. Use Git and pull requests.',
    workProfile: {
      tickets: ['Add a product endpoint.', 'Fix a status code reported by a client. Monitor DNS for the storefront.', 'Investigate a delayed request from logs.'],
      stack: ['Node.js 22'],
      workflows: ['Write a short pull request with the observed behavior and a reproducible check.'],
      scarNotes: [],
      invariants: ['A failed lookup leaves cart state unchanged.'],
      aiPolicy: ['Share only synthetic storefront records.'],
      rubric: ['Explain the HTTP result.', 'Record a regression check.', 'Keep the change reviewable.'],
    },
  },
  {
    id: 'role-metroledger-backend', orgId: 'demo-metroledger', title: 'Payments Support Engineer',
    companyName: 'Metro Ledger', courseId: null, demo: true,
    sourceText: 'Troubleshoot webhooks and duplicate charges. Read logs, handle retries with backoff, and reconcile settlements in spreadsheets. Explain fixes to customers.',
    workProfile: {
      tickets: ['Investigate duplicate charges after a delayed webhook.', 'Reconcile ledger settlements with an exported spreadsheet.', 'Explain fixes to customers with a verified outcome.'],
      stack: ['HTTP webhooks', 'Spreadsheets'],
      workflows: ['Attach a sanitized event timeline to the incident report.'],
      scarNotes: [],
      invariants: ['Balance discrepancies have a cited source row.'],
      aiPolicy: ['Share only anonymous incident descriptions.'],
      rubric: ['Identify the affected events.', 'Verify the ledger totals.', 'Explain the result plainly.'],
    },
  },
  {
    id: 'role-beacon-observability', orgId: 'demo-beacon', title: 'Junior Observability Engineer',
    companyName: 'Beacon Cloud', courseId: 'course-beacon-101', demo: true, beginsInReview: true,
    sourceText: BEACON_SOURCE,
    workProfile: {
      tickets: ['Explain a counter reset during a rollout.', 'Measure the error ratio for one route.', 'Explain why an expired cache entry was served.'],
      stack: [], workflows: [], scarNotes: [],
      invariants: ['Use fixture records with no customer identifiers.', 'Use aligned observation windows before comparing rates.'],
      aiPolicy: ['Use only the synthetic incident records.'],
      rubric: ['Show the metric window, supporting log event and verification step.'],
    },
  },
]
