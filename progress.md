# Demand → GPS → Exchange handoff

Branch `feature/aarav-demand-gps-exchange` starts at `prorm/Whack` main commit `c313838`. The browser walkthrough and repository tests pass. Live recognition through Pranav’s service is the outstanding integration check. Its URL, authentication requirements and payload contract were unavailable in main.

## Run the film

From the repository root, use Node 22.18+ and run:

```sh
npm ci --prefix app
npm run demo --prefix app
```

Open `http://127.0.0.1:4173/?demo=aarav`. The hash form `/#/demand?demo=aarav` also starts the film. Use the buttons on a phone. Keyboard shortcuts work outside editable fields.

| Key | Moment | What to look for |
| --- | --- | --- |
| 1 | Work Compiler | Speak or paste Maya’s JD. The prepared wording produces four duties, eight direct capabilities and one implied prerequisite, reading logs. |
| 2 | Shared foundation | The backend blueprint scrolls into view. Seven capabilities occur across multiple employers. |
| 3 | Career GPS | Stall Radar shows two missing Payments Support Engineer requirements. Tick “I already know this” on a lesson. Lesson count, hours and path bar shrink. The assessment still determines proof. |
| 4 | Opportunity Exchange | Metro Ledger has a fictional same-device share. Under Sharing and identity, open the employer seat to see Candidate 7F3A. Reveal the display name from the learner side. Revoke sharing to remove the candidate. |
| 5 | Market delta | KiranaCart’s change is applied. Linux, containers and CI/CD enter as awaiting validation. Previously evidenced capabilities stay green. |
| R | Reset | Returns to the first moment with the prepared JD and a fresh film audit history. |

For an original JD outside the film, open `/#/demand`, dictate or paste, enter the role, then publish. Follow **Open published role in Career GPS** and **See requirement coverage in Exchange**. Custom roles use the exploratory commitment. The film shortcuts load prepared snapshots, so improvising in a moment and then jumping forward resumes the script.

## Voice integration

`app/src/os/ui/VoiceJD.tsx` owns microphone permission, capture, language, upload and transcript playback. It displays the returned transcript progressively, then puts the final text through the same deterministic compiler as paste. This is word-by-word playback after the response arrives. Permission denial, silence and service failure leave text entry available. Use localhost or HTTPS.

* **External service.** Set `VITE_JD_TRANSCRIBE_URL` before the Vite build, or in `app/.env.local`. The adapter sends a multipart POST containing `audio` (browser-native recording) and `language` (`en-IN` or `hi-IN`). It accepts JSON containing `transcript` or `text`. Capture stops after 60 seconds. Confirm this provisional contract with Pranav. A cross-origin endpoint must accept the app origin. Keep provider secrets on the server.
* **Included server route.** With the override unset, the client calls `POST /api/capable/transcribe` using the existing CAPABLE client, device token and bounded 16-second mono WAV encoder. The server reuses the existing Vertex model configuration, WAV validation and shared Gemini budget. It requests verbatim English or Hindi. Server-side credentials are required for live recognition. Speech audio goes to the selected provider. Employer decisions, reveal and sharing stay on the device.
* **Hindi example.** “स्प्रेडशीट में भुगतान का मिलान करें। डुप्लिकेट पंक्तियाँ ठीक करें।” yields two duties and maps to spreadsheets, reconciliation and data cleaning. Hindi support uses curated graph terms, including mixed-language technical vocabulary.

## Merge notes

* `compiler.ts` extends the vocabulary of existing graph IDs, normalizes CI/CD variants and recognizes Unicode word boundaries. `os.test.ts` pins five occupational JDs, Hindi, phrase overlap and the film counts. `taxonomy.ts` is unchanged. `market.ts` additionally exposes published custom roles while preserving all seed listings, pay, requirements and commitment figures.
* `aarav.ts`, `FilmControls.tsx` and `store.ts` keep fictional evidence and film state in memory. The seed creates no signed receipts. A fresh visit without the demo query uses ordinary local state. GPS links to available lab routes and labels planned labs.
* `path.ts` derives the radar distance from missing direct requirements. `Os.tsx` displays the path, the animated delta and binary per-requirement evidence bars. An employer decision stores opportunity, pseudonym, action, time, previous hash and SHA-256 digest. `audit.ts` verifies the chain before an append. The normal OS store persists decisions across reloads. Local verification detects broken links or altered entries; a party controlling the whole device can replace the entire chain.
* Coordinate merges in `scripts/capable_gemini.mjs`, `capable_upgrade.mjs`, `capable_server.mjs`, and `VoiceJD.tsx` with the speech owner. The shared compiler, OS store and `Os.tsx` are the other likely overlap points. The CSS font URL now resolves the licensed Manrope already present in the pitch assets.

## Verification

Ran the production build, lint and all 75 tests (41 FLUX, 25 OS, 9 CAPABLE). Lint exits successfully with warnings. Vite reports a large bundle warning.

```sh
npm run test:all --prefix app
npm run lint --prefix app
npm run build --prefix app
node scripts/capable_server.mjs --port 4173
```

With that server running, run `node scripts/verify_aarav.mjs` in another terminal. Supply `PLAYWRIGHT_MODULE` as an importable Playwright module URL if Playwright is installed outside the repo. `SP_URL` overrides the server URL. The test uses Chromium with microphone permission, a synthetic audio device and a controlled transcription response. Run it against a build with the default same-origin speech route.

The test checks ten consecutive captures, partial transcript display, final compilation, moments 1–5, path shortening, name reveal, decision recording, three pending delta IDs and reset. It alternates desktop and 360px mobile widths, checks horizontal overflow and fails on browser errors. It also publishes a custom pasted JD, follows its GPS and Exchange links, verifies audit history after reload and revokes the share. A separate server test exercises WAV validation and the Hindi response through an injected model transport.

**Outstanding acceptance check:** configure Pranav’s actual endpoint and repeat the ten-run rehearsal on the presentation device with a physical mic, including a Hindi JD. The automated runs establish browser and graph behavior. Recognition accuracy, live service latency and the final external contract still need that rehearsal.
