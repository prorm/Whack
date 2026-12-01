# Release defects

| Finding | Change or current state |
| --- | --- |
| Vertex returned HTTP 400 for the initial structured requests | Compact the wire schema while retaining strict local bounds, align Gemini 4 generation parameters and record sanitized provider errors. Argon, Hydrogen and Flash-Lite then passed schema validation on the same pilot. |
| AI stage results stopped at the review queue | Mentor selection binds to exact eligible artifacts; publication promotes selected content and read models display it with provenance. |
| Release settings showed the previous budget and disabled voice label | Use the provider's current cap and voice configuration state. |
| npm audit found a critical transitive advisory in the app lockfile | Updated `cross-spawn` from 7.0.6 to 7.1.2. The lockfile audit reported zero vulnerabilities afterward. |
| Local audio assembly produced non-monotonic timestamps and an invalid audio track | Decode timestamped narration to PCM, place each aligned cue at its planned playback position, then encode a single continuous audio stream. Check audio duration, decoded samples and peak level. |
