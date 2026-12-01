# Model matrix

No live model was called during this mission (see BLOCKERS B-1). This file is the template the activation run fills in. Do not record a model as passing without an activation report in `outputs/capx-activation/`.

## Configuration

| Stage | Variable | Tier | Output ceiling needed | Model ID (exact) | Price verified on | Reserve per call |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | `CAPX_MODEL_REQUIREMENTS` | economical | 4,096 | — | — | — |
| A2 | `CAPX_MODEL_CURRICULUM` | frontier | 8,192 | — | — | — |
| A3 | `CAPX_MODEL_CRITIC` | frontier | 4,096 | — | — | — |
| A6 | `CAPX_MODEL_RESOURCES` | economical | 4,096 | — | — | — |
| A8 | `CAPX_MODEL_CHECKPOINTS` | economical | 4,096 | — | — | — |
| A9 | `CAPX_MODEL_ANIMATION` | frontier | 12,288 | — | — | — |
| A10 | `CAPX_MODEL_ASSESSMENT` | frontier | 6,144 | — | — | — |
| Mentor | `CAPX_MODEL_MENTOR` | economical | 2,048 | — | — | — |

## Comparison (fill from activation reports)

| Stage | Model | JSON valid (first try) | Validator errors | Repairs | Grounded correctness (reviewer) | Latency p50 | Estimated cost / call | Decision |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | | | | | | | | |
| A2 | | | | | | | | |
| A9 | | | | | | | | |

Selection rule: the cheapest model that passes the stage's validators without repair on the smoke inputs and that a human reviewer judges correct. Frontier only where the economical model fails.

## Fixture baseline (not a model)

`fixture:synthetic` passes every stage validator on the Paylane profile and on three novel profiles (`tests/capx/intelligence/profiles.test.mjs`). This shows the contracts are satisfiable; it says nothing about model quality.
