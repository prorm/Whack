# Viral reels: payments + ML courses (ready to drop into the demo UI)

Eleven reels: seven payments (`pay-01`…`pay-07`) and four ML (`ml-01` accuracy paradox, `ml-02` data leakage,
`ml-03` overfitting, `ml-04` precision vs recall; `course: "ml"` in the manifest). All are 1080×1920 (9:16), 30 fps, ~30 s MP4s with ElevenLabs narration, beeped words, SFX and burned-in captions.
Each reel ends on a 3.5 s "Pause & answer in CAPABLE" card with a fresh-number question.

| File | Use |
|---|---|
| `<id>.mp4` | the reel (H.264 + AAC, under 4 MB, `faststart`) |
| `<id>.jpg` | poster (540×960) |
| `<id>.vtt` | captions track (beeped words appear as `[BLEEP]`) |
| `manifest.json` | everything below, for every reel |

`manifest.json` → `reels[]`: `id`, `title`, `conceptId`, `registryConcept` (concept id in
`app/src/capx/motion/concepts.ts`, or `null`), `misconceptions`, `style`, `toneLevel` (1 = sarcastic), `src`, `poster`,
`captions`, `durationSec`, `bytes`, `sha256`, `voice`, `transfer { question, options, answerIndex, explanation }`.

Already wired: `app/src/capx/experience/ViralCut.tsx`

- `<ViralCutPlayer cut={cut} autoPlay />` plays one reel and then asks its end-card question (local practice check).
- `<ViralCutsForConcept conceptId=… toneMax=… />` is what the recommended reel feed (`ReelFeed.tsx`) uses.
- `<ViralCutsReview />` lists every reel (Reel review → "Viral cuts" tab).
- `loadViralManifest()` / `cutsForConcept()` in `app/src/capx/motion/viralCuts.ts` if you build your own UI.

Product rules to keep when you place them: reels are revision only (show one for a concept the learner has already
studied); watching or answering awards nothing; they are tone 1, so show them only when the learner's reel tone is
Sarcastic or higher; everything in them is fictional and labelled PAYLANE DEMO. Reels 04 and 05 have no registry
concept yet, and the ML reels have no registry concept at all, so the learner feed never picks them: place them
directly (e.g. filter `manifest.reels` by `course === "ml"`).

Plain HTML also works:

```html
<video src="/reels/pay-01-cumulative-refunds.mp4" poster="/reels/pay-01-cumulative-refunds.jpg" controls playsinline>
  <track kind="captions" src="/reels/pay-01-cumulative-refunds.vtt" srclang="en" label="English" default>
</video>
```

Regenerate: `cd remotion && npm run viral:audio && npm run viral:render` (ElevenLabs audio is cached in `outputs/`;
the committed `remotion/public/viral/*/audio.m4a` lets you re-render the video without any TTS call).
