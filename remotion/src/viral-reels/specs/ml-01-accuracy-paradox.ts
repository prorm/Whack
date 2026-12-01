import type { ViralReelSpec } from "../types.ts";

// 10,000 payments, 100 fraud. "Legit" for everything → 9,900 / 10,000 = 99% accuracy, recall 0 / 100 = 0%.
// Transfer: 2,000 emails, 40 spam, model marks none → 1,960 / 2,000 = 98% accuracy, recall 0%.
export const ml01: ViralReelSpec = {
  id: "ml-01-accuracy-paradox",
  course: "ml",
  title: "99% accuracy, zero fraud caught",
  conceptId: "imbalanced-metrics",
  registryConcept: null,
  misconceptions: ["accuracy_on_imbalanced_data"],
  registryMisconceptions: [],
  style: "beep_scold",
  toneLevel: 1,
  lines: [
    { speaker: "ravi", text: "[[SAY:99%|Ninety-nine percent]] accuracy?! Congratulations, your [[BEEP:freaking]] fraud model just approved every single fraudster!" },
    { speaker: "narrator", text: "[[SAY:10,000|Ten thousand]] payments. [[SAY:100|One hundred]] are fraud. The intern's model says legit to all of them." },
    { speaker: "narrator", text: "[[SAY:9,900|Nine thousand nine hundred]] right. [[SAY:99%|Ninety-nine percent]] accuracy. Zero fraud caught." },
    { speaker: "ravi", text: "On imbalanced data, accuracy lies. Measure recall: fraud caught over all fraud. Zero over [[SAY:100|one hundred]] is zero percent." },
  ],
  shots: [
    {
      cue: "99%", mood: "alarm", sfx: "boom",
      camera: { pos: [0, 2.3, 5.8], to: [0, 2.25, 4.9], look: [0, 1.95, 0], shake: 0.5 },
      actors: [{ kind: "ravi", pos: [0, 0, 0], mood: "rage", action: "rant", mug: true }],
      overlays: [{ type: "stamp", text: "99% ACCURACY?!", tone: "amber", slot: "top", tilt: -5, at: 0.3, sfx: "ding" }],
    },
    {
      cue: "10,000", mood: "neutral", whip: true,
      camera: { pos: [0, 2.0, 9.8], to: [0, 1.95, 9.0], look: [0, 1.1, -0.4] },
      actors: [
        { kind: "model", pos: [0.9, 0, -1.2], label: "FRAUD MODEL v1" },
        { kind: "packet", pos: [-2.0, 0, 0.6], to: [0.2, 0, 0.6], moveDur: 2.2, label: "LEGIT ✓", color: "emerald", walk: true },
        { kind: "packet", pos: [-2.4, 0, 1.4], to: [0.0, 0, 1.4], moveDur: 2.4, label: "FRAUD", color: "crimson", shady: true, walk: true, cue: "fraud" },
        { kind: "intern", pos: [-1.3, 0, -1.0], rotY: 0.4, mood: "happy", laptop: true },
      ],
      overlays: [
        { type: "ledger", title: "TEST SET · PAYLANE DEMO", slot: "top", rows: [
          { label: "PAYMENTS", value: "10,000", tone: "cyan", cue: "payments" },
          { label: "FRAUD", value: "100 (1%)", tone: "crimson", cue: "fraud" },
          { label: "MODEL SAYS", value: "legit × 10,000", tone: "amber", cue: "legit" },
        ] },
      ],
    },
    {
      cue: "9,900", mood: "alarm", sfx: "klaxon",
      camera: { pos: [0, 2.0, 8.4], to: [0, 1.95, 7.6], look: [0, 1.2, 0], shake: 0.3 },
      actors: [
        { kind: "model", pos: [0, 0, -0.6], label: "FRAUD MODEL v1", mood: "leak" },
        { kind: "packet", pos: [-1.2, 0, 1.0], to: [1.6, 0, 0.9], moveDur: 2.0, label: "FRAUD · APPROVED", color: "crimson", shady: true, walk: true },
      ],
      overlays: [
        { type: "ledger", title: "CONFUSION MATRIX", slot: "top", rows: [
          { label: "legit → said legit", value: "9,900", tone: "emerald", cue: "9,900" },
          { label: "fraud → said legit", value: "100", tone: "crimson", cue: "accuracy" },
          { label: "fraud → said fraud", value: "0", tone: "crimson", cue: "Zero" },
        ] },
        { type: "stamp", text: "0 FRAUD CAUGHT", tone: "crimson", slot: "mid", tilt: 4, cue: "caught", sfx: "clang" },
      ],
    },
    {
      cue: "On imbalanced", mood: "proof", sfx: "scratch",
      camera: { pos: [-0.3, 1.9, 8.4], to: [0, 1.85, 7.8], look: [0, 1.2, 0] },
      actors: [
        { kind: "ravi", pos: [1.0, 0, 0], rotY: -0.4, mood: "calm", action: "point" },
        { kind: "intern", pos: [-1.0, 0, 0.6], rotY: 0.35, mood: "panic", laptop: true },
      ],
      overlays: [
        { type: "code", title: "metrics.py", slot: "top", tone: "emerald", cue: "recall", lines: ["recall = caught_fraud / all_fraud", "# 0 / 100 = 0 %", "report(precision, recall, not accuracy)"], mark: [{ line: 0, tone: "emerald" }, { line: 1, tone: "crimson", cue: "Zero over" }] },
        { type: "stamp", text: "RECALL = 0%", sub: "ACCURACY LIED", tone: "emerald", slot: "mid", cue: "zero percent", sfx: "clang" },
      ],
    },
  ],
  transfer: {
    question: "2,000 emails, 40 are spam. A model marks none of them as spam. Accuracy? Spam caught?",
    options: ["98% accuracy, 0% recall", "98% accuracy, 98% recall"],
    answerIndex: 0,
    explanation: "1,960 of 2,000 are right, so accuracy is 98%, but it caught 0 of the 40 spam emails: recall is 0%.",
  },
};
