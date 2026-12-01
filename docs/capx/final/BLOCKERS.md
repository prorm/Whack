# Remaining release blockers

| Item | Current evidence | Demo path |
| --- | --- | --- |
| Applied CodeLab proof | One private family loaded from the vault, with three variants and `machine_checked` status. Docker Desktop's Linux daemon was unavailable when checked. Node's process permissions alone have not been verified as sufficient isolation for arbitrary learner code. | Use the existing server-graded unseen numerical Payments assessment and attempt-bound mentor review. |
| Physical phone verification | No authorized public HTTPS verifier deployment or physical-phone session. | Use the signed, revocable proof route on loopback and the browser's 360 px viewport. |
| Official YouTube discovery | No official API key configured for the release. | Use the curated resources and local lessons. |
| Human demo timing | A presenter stopwatch run requires the presenter. | Use the click path in [DEMO_RUNBOOK.md](DEMO_RUNBOOK.md) and the browser automation to rehearse the steps. |
| Live curriculum outline and human publication | Live A2 did not produce a valid outline after scoped validation and transport retries. A8 checkpoints and the A9 reel are queued for review on the live listener. | Deterministic syllabus plus explicitly selected practice and media after human approval. |
| Live landscape explainer | The first pair produced an accepted reel and rejected the landscape captions. A bounded landscape-only retry was started at handoff. | Play either of the two narrated authored explainers. |

For physical-phone sign-off, deploy a verified read-only `/verify` and `/api/capx/public/receipts/:token` surface to the owner-approved HTTPS origin. Set `PUBLIC_BASE_URL` to that origin. On the phone, scan a newly created QR, verify both signatures, test a modified copy, revoke the link from the learner desktop session, and rescan to confirm the inactive state. Check the rendered page for non-consented fields and confirm private routes are unavailable from the public origin. Use a fictional demo receipt for the rehearsal.
