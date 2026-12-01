# Beacon narration verification

The original Beacon tutorial and three reviewed motion MP4s had no audio stream. The Paylane motion library already had five ElevenLabs recordings. Its reel UI opened the interactive player by default, which made those recordings easy to miss.

The operator approved up to 1,700 included ElevenLabs credits. The existing release billing guard confirmed disabled overages and applied its original ledger and cache. ElevenLabs synthesized 1,608 characters using its standard multilingual model and reported 708 included credits. The first attempt failed during a subscription read, before any synthesis reservation. The subsequent run left zero unresolved reservations. [ElevenLabs speech with timing](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps)

| Asset | Character count | Credits reported | Observed audio |
|---|---:|---:|---|
| Beacon tutorial | 1,034 | 455 | AAC, 156.038 s, peak −4.2 dB |
| Counter explainer | 258 | 114 | AAC, 60.024 s, peak −2.8 dB |
| Counter reel | 178 | 78 | AAC, 27.028 s, peak −4.4 dB |
| Cache reel | 138 | 61 | AAC, 27.028 s, peak −4.7 dB |

The protected motion route serves a narrated variant only when the exact base render, lesson hash, MP4 and caption digests match. The topic tutorial was imported with its new audio and caption timing as a separate source. The scripted rehearsal selected new G3 clips from that source in a separate fixture database. The old demo database was outside the narration publication path.

Chromium decoded unmuted audio on the learner Watch clip at desktop and mobile widths, the published explainer, and both studied-concept reels. A corrupt narrated-caption test preserved the exact base fallback. All 219 automated tests passed with one optional preview test skipped, and the assessment registry validated 384 variants.

The current narrated preview is on loopback port 4191. The local restore bundle is `D:/capx-astra-v2-local/beacon-narrated-assets.zip`. Extract its motion drafts into `CAPX_MEDIA_DIR/drafts` and import the separate narrated MP4 and JSON sidecar through the normal tutorial importer. A restore of the supplied bytes does not require synthesis.
