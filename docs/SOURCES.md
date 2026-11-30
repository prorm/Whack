# External sources checked

Each outside API, library, content source or host is listed with the link and date it was checked. **Depth** says how it was checked: *search summary* means only a search result summary was read, and the full page must be read before that phase is built.

| Date | Topic | Link | Finding | Depth | Used in |
| --- | --- | --- | --- | --- | --- |
| 2026-11-30 | YouTube Developer Policies | https://developers.google.com/youtube/terms/developer-policies | No new or derived metrics from API data (Section III.E.4.h). Non-metric data (titles, descriptions, channel names) must be refreshed or deleted within 30 days. A May 2026 amendment lets only audited analytics clients create extra metrics. | search summary | Phase 4 |
| 2026-11-30 | YouTube derived metrics policy | https://developers.google.com/youtube/terms/derived-metrics-policy | Custom scores or ratios need explicit approval as an audited client. Conflicts with an AI relevance score, so see PLAN §8.4. | search summary | Phase 4 |
| 2026-11-30 | YouTube policy revision history | https://developers.google.com/youtube/terms/revision-history | Source for the 2020 derived-data clarification and later amendments | search summary | Phase 4 |
| 2026-11-30 | YouTube Data API quota | https://developers.google.com/youtube/v3/determine_quota_cost | Default 10,000 units/day. The current page reportedly lists 100 `search.list` calls/day as a separate bucket, while the quota table says 100 units per call. **Conflict: confirm in the Cloud console.** Quota resets at midnight Pacific. | search summary | Phase 4 |
| 2026-11-30 | YouTube Data API overview | https://developers.google.com/youtube/v3/getting-started | Quota allocation overview | search summary | Phase 4 |
| 2026-11-30 | MDN licence | https://developer.mozilla.org/en-US/docs/MDN/Writing_guidelines/Attrib_copyright_license | Prose is CC BY-SA 2.5 or later, attributed to "Mozilla Contributors". Code samples added since 2010-08-20 are CC0; older code is MIT. Some pages carry an alternate licence block. | search summary | Phase 4 |
| 2026-11-30 | Fly.io pricing | https://fly.io/pricing-update/ , https://fly.io/docs/about/pricing/ | shared-cpu-1x 256 MB: $0.0030/h ($2.19/mo) from 2026-10-01. Managed Postgres Basic ~$38/mo, **secondary sources only**. | search summary | §4 hosting |
| 2026-11-30 | gVisor | https://gvisor.dev/docs/user_guide/networking , https://gvisor.dev/docs/architecture_guide/security/ | `runsc` replaces `runc` in Docker. Has its own `--network=none`. Adds a separate user-space kernel between the code and the host. Read-only rootfs and pids limits are standard Docker flags, still to be verified under runsc. | search summary | Phase 3 |
| 2026-11-30 | Hetzner Cloud | https://www.hetzner.com/cloud/cost-optimized | CPX22 listed at €6.49/mo by a third-party site. CX22 may be retired. **Check the official page.** | search summary (secondary) | §4 hosting |
| 2026-11-30 | Render / Railway | https://render.com/pricing , https://docs.railway.com/platform/compare-to-render | Render repriced workspaces on 2026-08-01. Railway charges by usage. Render advertises Sandboxes (no price found). | search summary | §4 hosting |

## To check before the matching phase

Node.js `vm` and permission-model docs (Phase 0/3) · Fastify, Kysely, pg-boss, @simplewebauthn (Phase 1) · Gemini/Vertex current pricing and model ids (Phase 2) · second provider's terms and pricing (Phase 2/3) · YouTube IFrame Player API parameters and branding rules (Phase 4) · licences and robots.txt of web.dev, Node.js docs, PostgreSQL docs, Python docs, DEV (Forem API), freeCodeCamp, Wikipedia, MNRE and NREL solar material (Phase 4) · tesseract.js (Phase 5) · Stripe or Razorpay test mode, SMS/IVR providers and India DLT rules, and the DPDP Act and Rules on children's data (Phase 6).
