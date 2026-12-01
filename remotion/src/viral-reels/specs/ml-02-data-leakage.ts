import type { ViralReelSpec } from "../types.ts";

export const ml02: ViralReelSpec = {
  id: "ml-02-data-leakage",
  course: "ml",
  title: "The feature that knew the answer",
  conceptId: "data-leakage",
  registryConcept: null,
  misconceptions: ["feature_leaks_the_label"],
  registryMisconceptions: [],
  style: "crime_whiplash",
  toneLevel: 1,
  lines: [
    { speaker: "narrator", text: "The model scored [[SAY:99.8%|ninety-nine point eight percent]] in the notebook. In production: [[SAY:61%.|sixty-one.]] Somebody leaked the answers." },
    { speaker: "narrator", text: "The suspect: a column called `chargeback_filed`. It only gets set after fraud is confirmed." },
    { speaker: "ravi", text: "That's the label wearing a fake mustache! When we decide, nobody has filed a chargeback yet." },
    { speaker: "ravi", text: "Train only on what you know at decision time. Drop it, retrain, and trust the honest score." },
  ],
  shots: [
    {
      cue: "The model", mood: "crime", sfx: "klaxon",
      camera: { pos: [0, 2.0, 8.6], to: [0, 1.95, 7.6], look: [0, 1.25, 0] },
      actors: [{ kind: "sirens", pos: [0, 0, 0] }, { kind: "model", pos: [0, 0, 0], label: "FRAUD MODEL v2", mood: "leak" }],
      overlays: [
        { type: "chip", text: "CASE FILE · MODEL v2 · DEMO", tone: "amber", slot: "top" },
        { type: "bars", title: "ACCURACY", slot: "mid", values: [99.8, 61], max: 100, unit: "%", labels: ["NOTEBOOK", "PRODUCTION"], tone: "crimson", cue: "notebook" },
        { type: "stamp", text: "ANSWERS LEAKED", tone: "crimson", slot: "center", tilt: -6, cue: "leaked", sfx: "boom" },
      ],
    },
    {
      cue: "suspect", mood: "crime", whip: true, sfx: "scratch",
      camera: { pos: [0, 1.8, 7.6], to: [0, 1.75, 6.8], look: [0, 1.0, 0] },
      actors: [
        { kind: "packet", pos: [0, 0, 0.4], label: "FEATURE", color: "crimson", sign: "chargeback_filed", shady: true },
        { kind: "guard", pos: [-1.4, 0, -0.4], label: "TRAIN" },
      ],
      overlays: [
        { type: "code", title: "features.py · v2", slot: "top", lines: ["X = df[['amount', 'country', 'hour',", "        'chargeback_filed']]  # set AFTER fraud", "y = df['is_fraud']"], mark: [{ line: 1, tone: "crimson", cue: "after" }] },
      ],
    },
    {
      cue: "That's the label", mood: "alarm", whip: true, sfx: "clang",
      camera: { pos: [0.2, 2.0, 8.0], to: [0, 1.95, 7.2], look: [0, 1.3, 0], shake: 0.3 },
      actors: [
        { kind: "ravi", pos: [0.85, 0, 0], rotY: -0.35, mood: "rage", action: "point" },
        { kind: "packet", pos: [-0.9, 0, 0.5], label: "FEATURE", color: "crimson", sign: "chargeback_filed", shady: true, hitAt: { cue: "yet" } },
      ],
      overlays: [
        { type: "stamp", text: "LABEL LEAK", sub: "KNOWN ONLY AFTER THE OUTCOME", tone: "crimson", slot: "top", tilt: -4, cue: "mustache", sfx: "boom" },
      ],
    },
    {
      cue: "Train only", mood: "proof", sfx: "ding",
      camera: { pos: [-0.3, 1.9, 8.4], to: [0, 1.85, 7.8], look: [0, 1.2, 0] },
      actors: [
        { kind: "model", pos: [-0.9, 0, -0.4], label: "FRAUD MODEL v3", mood: "ok" },
        { kind: "ravi", pos: [1.0, 0, 0.2], rotY: -0.4, mood: "calm", action: "cross" },
      ],
      overlays: [
        { type: "code", title: "features.py · v3", slot: "top", tone: "emerald", lines: ["X = known_at_decision_time(df)", "X = X.drop(columns=['chargeback_filed'])"], mark: [{ line: 1, tone: "emerald", cue: "Drop" }] },
        { type: "stamp", text: "HONEST SCORE: 84%", sub: "NOTEBOOK ≈ PRODUCTION", tone: "emerald", slot: "mid", cue: "honest", sfx: "clang" },
      ],
    },
  ],
  transfer: {
    question: "A churn model uses 'cancellation_date' as a feature. Is that a leak?",
    options: ["No — it predicts churn really well", "Yes — it is only known after the customer churns"],
    answerIndex: 1,
    explanation: "A cancellation date exists only once the customer has already left, so it carries the label. Use only what is known when you predict.",
  },
};
