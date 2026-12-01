# Provider operation and cost

The standalone preview uses the deterministic compiler and approved fixture content. It makes no Vertex or ElevenLabs calls. The Agent 1 implementation session made zero of those calls and incurred zero incremental spend from those providers. The PostgreSQL tests used synthetic prices and mocked provider responses. Their ledger totals are test results.

## Configuration

| Setting | Behavior |
| --- | --- |
| `CAPX_VERTEX_LIVE` | Set to `1` to allow configured semantic requests. The database `semantic` feature flag must also be enabled. |
| `CAPX_VERTEX_PROJECT`, `CAPX_VERTEX_LOCATION`, `CAPX_VERTEX_MODEL` | Project, region and model for the existing service identity. Project falls back to `GOOGLE_CLOUD_PROJECT` or `GCP_PROJECT`. Location defaults to `global`. |
| `GOOGLE_APPLICATION_CREDENTIALS` | Optional local ADC setup for the platform adapter. The platform supplies `services.getVertexAccessToken({signal})` and keeps the token in memory. |
| `CAPX_VERTEX_PRICE_JSON` | One recently verified price entry for the exact model and region. The schema and accepted fields are described below. |
| `CAPX_BUDGET_MICRODOLLARS` | Cumulative reservation cap. Defaults to USD 8 with USD 2 held outside the live envelope. Values above USD 8 clamp to USD 8. |
| `CAPX_DAY_BUDGET_MICRODOLLARS`, `CAPX_COURSE_BUDGET_MICRODOLLARS` | UTC-day and lifetime per-course reservation caps. Both default to USD 2 and clamp to the cumulative cap. |
| `CAPX_SOURCES_LIVE` | Set to `1` for admin-requested official source discovery. It remains disabled in the standalone fixture preview. |
| `CAPX_YOUTUBE_API_KEY`, `CAPX_YOUTUBE_PLAYLIST_IDS` | YouTube Data API key and optional comma-separated playlist allowlist. Up to three playlists are inspected before general search. |
| `CAPX_ELEVENLABS_LIVE=0` | This release has only local recordings or disabled behavior. The provider has no outbound code path. Future paid voice work requires a separate approved integration and a fresh budget. |
| Local media directory | The standalone explainer CLI takes an explicit local output directory. Keep drafts outside public assets. |

The price record fields are `model`, `location`, `source`, `verifiedOn`, `validThrough`, `inputUsdPerMillion`, `outputUsdPerMillion`, `maxInputTokens`, `maxOutputTokens`, `maxReasoningTokens`, `requestAllowanceMicrodollars` and `thinkingLevel`. Supply a primary Google pricing URL and a dated record valid at the time of the request. Verify the model's enforced input, generation, and reasoning limits in that location before enabling it. Use the provider's conservative reasoning ceiling, including when generation uses `LOW` or `MINIMAL`. Old assumed prices from the legacy registry are insufficient. [Google Cloud prices](https://cloud.google.com/model-garden/pricing) · [Inference reference](https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/models/inference)

The ledger reserves the complete configured input and output envelope, including the reasoning ceiling and per-request allowance, before every attempt. Attempts are serialized by a PostgreSQL lease. Lifetime, day, and course caps are checked under a row lock. Outbound retries each reserve a new amount. Estimates are stored separately and never release session commitment. Uncertain, interrupted or timed-out reservations still count against the cap. An observed ceiling breach halts further paid reservations. The database exposes no inferred actual billing figure.

## Reproduce the checks

```powershell
node --test tests/capx/intelligence/providers.test.mjs tests/capx/intelligence/sources.test.mjs tests/capx/intelligence/explain.test.mjs
node scripts/capx/intelligence/explain.mjs --preview "$env:TEMP/capx-intelligence-storyboard"
```

Set `CAPX_INTEL_TEST_DATABASE_URL` to a loopback PostgreSQL connection with database-creation privileges before running the test command to execute the database tests. They check migration repeatability, concurrent reservations, retry accounting, the exclusive worker lease, restart durability, budget exhaustion, and source quota and cache persistence. Without that variable the tests explicitly skip PostgreSQL.

For an authorized Vertex smoke run after platform integration, start with a fresh authorized synthetic role, an existing service identity, current verified price limits, and the two opt-in switches. Request one authenticated `POST /api/capx/v1/employer/roles/:id/semantic-proposals` with the role's current `expectedVersion`. Inspect `GET /api/capx/v1/admin/budget` before and after. A `live` response contains proposals scoped to the exact sanitized UTF-16 source spans. Repeat the identical request to exercise the `cached` path without another reservation. This live Vertex check was not run during the implementation session.

The standalone storyboard is a six-scene, English draft based on the existing FLUX payment simulator. The command writes responsive HTML, a WebVTT track with estimated timing, and a content manifest. Chrome rendered it at 1360 and 360 pixels without horizontal overflow. The sample has no generated narration or MP4, and the local draft is outside course publication.

## Source verification

Discovery uses only public canonical registry terms. It caches normalized metadata, applies duration, relevance, language, attribution, and creator opt-out checks, and queues selected records for review. Discovery never creates a published placement. Source API caches have a one-day expiry. Run routine purge and publication revalidation before operating a long-running external-source deployment.

The public source smoke on December 1, 2026 used the JavaScript topic. DEV returned seven metadata records. Hashnode returned ten metadata records with language unavailable. The freeCodeCamp RSS adapter found one matching record with creator profile, language and duration unavailable. Those field gaps prevent automatic recommendation. YouTube lacked an API key in this test. Adapter fixtures cover its request contracts and expected metadata fields. [Forem API](https://developers.forem.com/api/v1) · [Hashnode schema](https://raw.githubusercontent.com/Hashnode/gql-skill/main/skills/gql-api/references/schema.graphql) · [freeCodeCamp feed](https://www.freecodecamp.org/news/rss/) · [YouTube API policies](https://developers.google.com/youtube/terms/developer-policies)
