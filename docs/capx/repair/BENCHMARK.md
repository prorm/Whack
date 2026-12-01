# Staged A2 curriculum comparison (live, bounded)

On 2026-12-01 I ran the same staged compiler, validators and ledger on identical fictional DEMO employer inputs: Paylane Junior Backend Engineer (payments reliability) and Northwind API Platform Engineer (authentication, caching, rate limiting). I ran an offline fixture replay first, and only then the live calls, under the owner's approval in [AUTHORIZATIONS.md](AUTHORIZATIONS.md). Reports are in `outputs/capx-benchmark/` (gitignored).

| Configuration | Course | Result | Units | Model time | Estimated cost | Reserved | Repairs | Mean explanation / worked example (chars) | Misconceptions | Prediction questions |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| Opus 5.5 plan + Sonnet 5.5 units | Payments | valid | 14 | 147 s | $0.2753 | $0.6774 | 1 | 601 / 557 | 28 | 15 |
| Opus 5.5 plan + Sonnet 5.5 units | API | valid | 11 | 127 s | $0.2544 | $0.6775 | 2 | 528 / 456 | 20 | 12 |
| Opus 5.5 plan (cached) + Haiku 5.5 units | Payments | valid | 14 | 80 s | $0.0088 | $0.0240 | 0 | 483 / 472 | 25 | 16 |
| Opus 5.5 plan (cached) + Haiku 5.5 units | API | valid | 11 | 73 s | $0.0082 | $0.0179 | 0 | 462 / 477 | 17 | 11 |
| Gemini 4 Argon plan + Hydrogen units | Payments | valid | 14 | 196 s | $0.2494 | $0.6843 | 3 | 414 / 392 | 16 | 14 |

All five assemblies passed the full-course checks. Each covered every content unit exactly once, kept server-bound IDs, linked evidence only through approved assessments (2 of 14 Payments units, 1 of 11 API units) and kept modules within 90 minutes. The Haiku rows reuse the validated Opus plan from cache, so their cost is only the unit writing.

## Reading the content (human review, not model grading)

I checked the retries unit in each Payments course by hand.

- **Sonnet** gave the strongest material. Its worked example (5 s timeout, 1 s then 2 s waits, 3 attempts, 18 s total) checks out, and it ties retries to the idempotency key. Its prediction question targets the real confusion that three attempts have two waits.
- **Haiku** was correct and clear but shallower, at about 3% of Sonnet's cost.
- **Gemini** was correct but more generic. One distractor ("the database will automatically close the connection") is weak, and its example lists a 4 s wait that three attempts never reach. It needed the most repairs and took the longest.

## Not run

- **Gemini 4 Neon:** remains excluded by `excludedVertexModel`. Earlier experiments mixed global success with permission and regional failures. Nothing in this session justified removing the exclusion or spending the last Vertex headroom on it.
- **Live routing chosen by the owner:** Opus 5.5 for A2.1 and A9; Sonnet 5.5 for A1, A2.2, A3, A8 and the mentor. Haiku 5.5 is the documented economy option for A2.2.
