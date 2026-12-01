# Local Astra V2 rehearsal

Use the `codex/astra-v2` branch, Node 22.20, PostgreSQL, FFmpeg/FFprobe and a local Chromium browser. Keep configuration, original media, database dumps and signing keys outside Git.

```powershell
npm.cmd ci --prefix app
npm.cmd ci --prefix remotion
npm.cmd ci --prefix scripts/capx/intelligence/preview
$env:CAPX_ENV_FILE = '<private fixture env>'
npm.cmd run capx:migrate --prefix app
npm.cmd run capx:seed --prefix app
node scripts/capx/build_beacon_tutorial.mjs '<private tutorial directory>'
node scripts/capx/import_tutorial.mjs '<private tutorial directory>/beacon-observability.mp4' '<private tutorial directory>/beacon-observability.json'
npm.cmd run build --prefix app
node --use-system-ca scripts/capable_server.mjs --host 127.0.0.1 --port 4189 --data '<private fixture sqlite>'
```

Set `APP_ORIGIN` and `PUBLIC_BASE_URL` to the actual listener, `CAPX_AI_MODE=fixture`, `CAPX_SOURCES_LIVE=0`, `CAPX_DEMO_MODE=1`, and provide separate PostgreSQL, storage and signing paths. Keep all paid switches off. The local branch verification used `D:/capx-astra-v2-local/fixture.env` and Docker's loopback listener on port 55438.

1. Open `/#/employer`, choose the fictional Beacon Cloud role, review the source spans and confirm its requirements. Stage the curriculum.
2. Open `/#/admin`, run the queued job, then run the staged fixture curriculum and critique. At `/#/mentor`, select the exact G2 curriculum candidate.
3. In G3, open **Topic Clip Studio**. Choose Counter resets, Grafana error ratios or Cache TTL and LRU. Play the source at the candidate interval, adjust it within the chapter if needed, and record why the explanation and boundaries support the objective. Admin can stage the assignment template from **Assignment builder**. Review the assignment and completion criteria, then select the precise authored motion artifacts in G4.
4. Publish from Admin after the applicable reviews. Enroll at `/#/courses/course-beacon-101`. Watch the approved clip, open the lesson and the interactive explainer, then complete the counter practice and submit the capstone handoff.
5. Accept the exact assignment revision from the Mentor queue when warranted. Open `/#/passport` to issue or download the learning completion certificate. Public sharing requires explicit opt-in. A private PDF QR opens an authenticated verification view.
6. Demonstrate professional proof through the distinct Paylane route and its existing approved unseen numeric examination. Beacon remains learning-only.

## Automated reproduction

Run `node scripts/capx/experience/verify_browser.mjs` for Paylane, and add `--beacon` for the Beacon rehearsal. These verifiers reset the disposable demo database via the supported reset route. Point `CAPX_BROWSER_URL` at that listener and supply `PLAYWRIGHT_MODULE` with the local Playwright entry point when needed. The verifier refuses a listener matching `APP_ORIGIN` in its own environment. In this setup the private fixture file defaults to port 4188, and only the server shell overrides the origins to 4189.

Human content sign-off and two timed demonstrations are still pending. The rehearsal's gate decisions are scripted.

## Narrated rehearsal

The narrated local pilot is on port 4191 and uses the separate private `narrated-fixture.env` database profile. Open Watch for a voiced Topic Clip, choose **Watch with narration** in Explain, then open a studied reel from Revise. Set `CAPX_VERIFY_NARRATION=1` for the browser verifier to assert unmuted audio decoding. See the [narration report](../../../reports/astra-v2/NARRATION_REPORT.md) for the asset bundle and restore path.
