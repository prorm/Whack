# Model selection and measured comparison

Global Standard pricing from [Google Cloud's pricing page](https://cloud.google.com/model-garden/pricing?hl=en_GB), verified 2026-12-01. The estimated usage cost includes reported thinking tokens. The ledger retains reservations separately.

## Live A1 payments pilot

Same synthetic employer profile, expected capabilities and deterministic span checks for all candidates. Each passed structured schema validation after the wire format fix.

| Model | Expected required capabilities | Accepted exact spans | Latency | Input / output and thoughts | Estimated USD |
| --- | ---: | ---: | ---: | --- | ---: |
| Gemini 4 Hydrogen | 3 of 3 | 3 | 13.115 s | 1,490 / 1,625 | 0.014423 |
| Gemini 4 Argon | 3 of 3 | 3 | 5.661 s | 1,490 / 306 | 0.012080 |
| Gemini 3.5 Flash-Lite | 1 of 3 | 1 | 1.989 s | 1,364 / 480 | 0.001610 |

Keep Hydrogen for A1 and the lower cost stages. Keep Argon as the frontier choice for architecture and animation, with operator-configurable stage overrides. Flash-Lite's payment pilot missed two expected requirements, so it did not replace Hydrogen for A1. Neon is excluded. None of these measurements ranks the models across all stages or domain areas.

The [benchmark command](../../../scripts/capx/benchmark_release.mjs) uses the production client and ledger. Its seven synthetic profiles cover payments, APIs, deployment, optional and excluded requirements, unsupported tools, ambiguous work, and instruction-like content with synthetic redaction examples. Run `node scripts/capx/benchmark_release.mjs --pilot --yes-spend gemini-4-hydrogen gemini-4-argon gemini-3.5-flash-lite` against the same release ledger. Omit `--pilot` to evaluate the selected models across all seven profiles.

The comparison accepted the response schema for Hydrogen on all seven profiles, including one cached pilot replay. Argon passed the payments and API profiles, then timed out on deployment and the run stopped that candidate. Schema success does not imply full requirement recall. Individual span and recall results are retained in the local benchmark JSON. The production run successfully completed live A1, A3, A8 and A10 with Hydrogen and the A9 revision reel with Argon. A2 remained unavailable after the revised prompt and transport retries.
