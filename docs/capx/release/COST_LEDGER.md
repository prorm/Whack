# Cost ledger (redacted summary)

| Provider | Calls this mission | Reservations | Actual billed | Notes |
| --- | --- | --- | --- | --- |
| Google Vertex AI | 0 | USD 0 | USD 0 | No credentials in the cloud environment; the operator instructed USD 0. |
| ElevenLabs | 0 | — | USD 0 | Adapter disabled; no outbound path. |
| Any generative image or video API | 0 | — | USD 0 | Motion lessons render locally with Remotion. |
| YouTube Data API | 0 | — | USD 0 | No key. |

Test runs exercised the ledger with synthetic prices and an injected transport inside disposable PostgreSQL databases (`capx_test_*`, dropped after each run). Those reservations are test data, not spend.

The production ledger (`capx_intel.cost_ledger`) on the demo databases has zero rows from this mission. Check with:

```sql
SELECT count(*), coalesce(sum(reserved_microdollars),0) FROM capx_intel.cost_ledger;
```

Caps in force when live mode is enabled: USD 8 usable (`CAPX_BUDGET_MICRODOLLARS`, clamped), USD 2 per UTC day, USD 2 per course, USD 10 hard ceiling, USD 0.25 for the activation smoke. Actual billing must be read from Cloud Billing; the ledger stores reservations and estimates only.
