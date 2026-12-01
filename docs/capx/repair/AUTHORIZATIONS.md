# Spending authorizations for the curriculum repair

Each row is an explicit decision by the project owner during the supervised session. Nothing here resets or removes
an existing reservation, and the $18 Vertex release limit (with its $9.50 historical baseline) is unchanged.

| When (IST) | Provider | Decision | Configuration |
| --- | --- | --- | --- |
| 2026-12-01 13:20 | Anthropic (first-party API) | New, separate envelope of **$5.00**. Covers a bounded curriculum comparison (Payments and API courses) and the supervised live demo. | `CAPX_ANTHROPIC_BUDGET_MICRODOLLARS=5000000`. Anthropic reservations are tracked in `capx_intel.cost_ledger` with `provider='anthropic'` and never draw on the Vertex budget. |
| 2026-12-01 13:20 | Vertex | Raise the **daily** cap from $8.00 to **$8.75** for a single Gemini A2 comparison on the Payments course (Argon plan + Hydrogen units, bounded at about $0.42). | `CAPX_DAY_BUDGET_MICRODOLLARS=8750000`. The global `CAPX_BUDGET_MICRODOLLARS=18000000` is unchanged. |
| 2026-12-01 13:20 | Routing | Live demo: A2.1 plan and A9 motion on `claude-opus-5-5`. A1, A2.2, A3, A8 and the mentor on `claude-sonnet-5-5`. A6 and A10 remain on Vertex. | `CAPX_PROVIDER_*` / `CAPX_MODEL_*` in the private env file. |

State before these decisions (release PostgreSQL ledger): $17.270744 committed including history, $0.729256 remaining of $18,
$7.770744 committed today against the $8.00 day cap, 19 uncertain reservations.
