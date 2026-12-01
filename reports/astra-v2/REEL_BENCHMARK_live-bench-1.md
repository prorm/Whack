# Reel benchmark live-bench-1

Mode: **live**. 18 scripts across 3 concepts, 3 formats and 2 writers on identical fact packs.

| Label | Concept | Format | Writer | Status | Critic | Repairs | Tokens in/out | Est. USD |
|---|---|---|---|---|---|---|---|---|
| C6 | capped-backoff | clean | RW1 gemini-4-argon | rejected (1 errors) | - | 0 | 5214/2719 | 0.0752 |
| C5 | capped-backoff | clean | RW2 claude-sonnet-5-5 | valid | 59 | 0 | 4131/1449 | 0.0228 |
| D1 | capped-backoff | pov | RW1 gemini-4-argon | rejected (1 errors) | - | 0 | 5620/2807 | 0.0786 |
| B8 | capped-backoff | pov | RW2 claude-sonnet-5-5 | valid | 70 | 0 | 4531/1530 | 0.0244 |
| D6 | capped-backoff | roast | RW1 gemini-4-argon | valid | 66 | 1 | 17093/7953 | 0.2013 |
| C2 | capped-backoff | roast | RW2 claude-sonnet-5-5 | valid | 77 | 0 | 11326/3537 | 0.0580 |
| B6 | cumulative-refunds | clean | RW1 gemini-4-argon | valid | 56 | 1 | 8226/2545 | 0.0838 |
| A2 | cumulative-refunds | clean | RW2 claude-sonnet-5-5 | valid | 70 | 0 | 4258/1496 | 0.0235 |
| B7 | cumulative-refunds | pov | RW1 gemini-4-argon | valid | 66 | 1 | 14489/4873 | 0.1378 |
| A8 | cumulative-refunds | pov | RW2 claude-sonnet-5-5 | valid | 88 | 0 | 6578/2168 | 0.0433 |
| A7 | cumulative-refunds | roast | RW1 gemini-4-argon | valid | 71 | 1 | 14822/5508 | 0.1518 |
| B9 | cumulative-refunds | roast | RW2 claude-sonnet-5-5 | valid | 82 | 0 | 6791/2269 | 0.0441 |
| A6 | duplicate-retries | clean | RW1 gemini-4-argon | valid | 66 | 1 | 13032/4574 | 0.1281 |
| B2 | duplicate-retries | clean | RW2 claude-sonnet-5-5 | valid | 78 | 2 | 20042/5565 | 0.1140 |
| B5 | duplicate-retries | pov | RW1 gemini-4-argon | valid | 64 | 0 | 5643/2313 | 0.0528 |
| A4 | duplicate-retries | pov | RW2 claude-sonnet-5-5 | valid | 83 | 0 | 4695/1647 | 0.0259 |
| B4 | duplicate-retries | roast | RW1 gemini-4-argon | valid | 75 | 1 | 8499/2547 | 0.0849 |
| C3 | duplicate-retries | roast | RW2 claude-sonnet-5-5 | valid | 81 | 0 | 6753/2147 | 0.0424 |

## Ledger (capx_intel.cost_ledger, course reel-benchmark)

| Provider | Model | Calls | Estimated USD | Reserved USD |
|---|---|---|---|---|
| anthropic | claude-sonnet-5-5 | 19 | 0.4404 | 1.7462 |
| vertex | gemini-4-argon | 42 | 1.3100 | 8.4272 |

## Human selection (H2)

Pending: no human selection yet. Nothing has been promoted.

## Critic vs human

Pending: needs human ratings. The critic is advisory and has not been validated yet.
