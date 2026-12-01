# Release media

The authored library lives under `outputs/capx-media/` in the local release worktree. Each listed MP4 contains H.264 video and an AAC narration stream. The companion manifest contains the corresponding WebVTT, audio and transcript filenames, spec identity and SHA-256 values. Downloadable assets are outside the public repository.

| Authored lesson | Dimensions | Duration | Narrated MP4 SHA-256 |
| --- | --- | --- | --- |
| `explainer-duplicate-charge` | 1920×1080 | 111 s | `acbf064bfe2285592e2434188139c30af5a9a3f49865e069741eb3b6c8941124` |
| `explainer-refund-invariant` | 1920×1080 | 105 s | `b97511f8e04678d5b4e631de514fe824e52a57d1d4b4c77a95ebc4022217704c` |
| `reel-timeout-not-failure` | 1080×1920 | 32 s | `e4acf0ad3f14fa4cbff7d894d679022e20298c9b00147d25628295ea6dff59b0` |
| `reel-key-scope` | 1080×1920 | 27 s | `a123a08bb24dacadeaac47ddbc0938b9e58e404deed5606867a344b619430a92` |
| `reel-cumulative-refunds` | 1080×1920 | 27 s | `153b38a1849978e310063abdbc9a8e66a45c9729c675227a2af3fa753910447d` |

Each authored render passed actual dimensions and video/audio duration checks with `ffprobe`, byte hash checks, and audio decoding and non-silence checks. A contact sheet sampled every authored render. The release listener reported all five as available. The first audio track measured −24.7 dB mean and −2.3 dB peak with `ffmpeg volumedetect`.

Narration is aligned from ElevenLabs character timing to the authored scene caption windows. The audio is paced per caption. Original scripts, captions and the aligned caption files remain available alongside the renders. A caption's wording remains the authored lesson's wording. A fluent human listening pass still applies before localizing or calling the synthesis fully reviewed.

## Live model draft for mentor review

**Bounding Retries with Observable Caps** was directed by `gemini-4-argon` through A9 `2026-12-01.2` and rendered as a 32-second 1080×1920 H.264 portrait MP4, with captions and a transcript. Its spec SHA-256 is `56a28d5b98c13d5cf0d56126159c8c783382ee2a498d61a4b4d2d67d6df1c8c1`. The MP4 SHA-256 is `63ca37bcde2da53ce5381964f8698cfd7e742490e66e69178383de6d73640fa6`.

Checked the title, simulator timeline, prediction and reveal, code scene, and recap across eight sampled frames. The prediction uses the simulator's fifth attempt as the first capped attempt, and the total wait of 23 seconds matches the scenario. The generated code example needs a mentor check on naming the zero-based retry index and enforcing the attempt limit. The spec is a draft in G4. Narration requires human review first.
