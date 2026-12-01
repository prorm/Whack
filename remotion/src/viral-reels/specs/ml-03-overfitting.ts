import type { ViralReelSpec } from "../types.ts";

export const ml03: ViralReelSpec = {
  id: "ml-03-overfitting",
  course: "ml",
  title: "100% on training data means it memorized",
  conceptId: "overfitting",
  registryConcept: null,
  misconceptions: ["training_score_is_generalisation"],
  registryMisconceptions: [],
  style: "beep_horror",
  toneLevel: 1,
  lines: [
    { speaker: "ravi", text: "Training accuracy [[SAY:100%?|one hundred percent?]] Of course! It [[BEEP:freaking]] memorized every row, typos included!" },
    { speaker: "narrator", text: "A thousand deep trees. Training: [[SAY:100%.|one hundred.]] Validation: [[SAY:64%.|sixty-four.]] It learned the noise, not the pattern." },
    { speaker: "narrator", text: "New payments arrive. The memorizer panics." },
    { speaker: "ravi", text: "Hold out data the model never trains on. Watch the gap. When validation stops improving, stop training. Simpler: [[SAY:88%|eighty-eight]] and [[SAY:86%.|eighty-six.]] That generalizes." },
  ],
  shots: [
    {
      cue: "Training", mood: "alarm", sfx: "boom",
      camera: { pos: [0, 2.3, 5.8], to: [0, 2.25, 4.9], look: [0, 1.95, 0], shake: 0.5 },
      actors: [{ kind: "ravi", pos: [0, 0, 0], mood: "rage", action: "rant", mug: true }],
      overlays: [{ type: "stamp", text: "TRAIN: 100%", sub: "SUSPICIOUSLY PERFECT", tone: "amber", slot: "top", tilt: -5, at: 0.4, sfx: "ding" }],
    },
    {
      cue: "A thousand", mood: "horror", whip: true,
      camera: { pos: [0, 1.8, 8.6], to: [0, 1.75, 8.0], look: [0, 1.0, 0] },
      actors: [
        { kind: "model", pos: [0.8, 0, -0.5], label: "1,000 DEEP TREES", mood: "memorize" },
        { kind: "intern", pos: [-1.0, 0, 0.5], rotY: 0.35, mood: "happy", laptop: true },
      ],
      overlays: [
        { type: "bars", title: "ACCURACY · SAME MODEL", slot: "top", values: [100, 64], max: 100, unit: "%", labels: ["TRAINING", "VALIDATION"], tone: "amber", cue: "Training" },
        { type: "stamp", text: "36-POINT GAP", sub: "LEARNED THE NOISE", tone: "crimson", slot: "mid", tilt: 4, cue: "noise", sfx: "clang" },
      ],
    },
    {
      cue: "New payments", mood: "horror", whip: true, sfx: "klaxon",
      camera: { pos: [0, 2.0, 9.0], to: [0, 1.95, 8.2], look: [0, 1.1, 0], shake: 0.4 },
      actors: [
        { kind: "model", pos: [0.6, 0, -0.8], label: "1,000 DEEP TREES", mood: "leak" },
        { kind: "packet", pos: [-2.0, 0, 0.8], to: [-0.2, 0, 0.6], moveDur: 1.4, label: "NEW PAYMENT", color: "cyan", walk: true },
        { kind: "intern", pos: [-1.3, 0, -0.6], rotY: 0.4, mood: "panic" },
      ],
      overlays: [{ type: "stamp", text: "NEVER SEEN THIS ROW", tone: "crimson", slot: "top", tilt: -3, cue: "panics" }],
    },
    {
      cue: "Hold out", mood: "proof", sfx: "scratch",
      camera: { pos: [-0.3, 1.9, 8.4], to: [0, 1.85, 7.8], look: [0, 1.2, 0] },
      actors: [
        { kind: "ravi", pos: [1.0, 0, 0], rotY: -0.4, mood: "calm", action: "point" },
        { kind: "model", pos: [-0.9, 0, -0.3], label: "SIMPLER MODEL", mood: "ok" },
      ],
      overlays: [
        { type: "code", title: "train.py", slot: "top", tone: "emerald", lines: ["train, val = split(data, holdout=0.2)", "fit(model, train, early_stopping=val)"], mark: [{ line: 0, tone: "emerald", cue: "Hold" }, { line: 1, tone: "emerald", cue: "stop training" }] },
        { type: "bars", title: "AFTER · SMALL GAP", slot: "mid", values: [88, 86], max: 100, unit: "%", labels: ["TRAINING", "VALIDATION"], tone: "emerald", cue: "Simpler" },
      ],
    },
  ],
  transfer: {
    question: "Model A: train 99%, validation 70%. Model B: train 90%, validation 88%. Which does better on new data?",
    options: ["Model A — higher training score", "Model B — the small gap generalizes"],
    answerIndex: 1,
    explanation: "Validation estimates performance on unseen data: 88% beats 70%. A's 29-point gap is overfitting.",
  },
};
