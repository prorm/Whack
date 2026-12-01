import type { ViralReelSpec } from "../types.ts";

// 100 fraud in total. High threshold: 50 flagged, 30 fraud → precision 30/50 = 60%, recall 30/100 = 30%.
// Low threshold: 200 flagged, 80 fraud → precision 80/200 = 40%, recall 80/100 = 80%.
// Transfer: 40 flagged, 30 fraud, 60 fraud total → precision 75%, recall 50%.
export const ml04: ViralReelSpec = {
  id: "ml-04-precision-recall",
  course: "ml",
  title: "One dial: precision vs recall",
  conceptId: "precision-recall-threshold",
  registryConcept: null,
  misconceptions: ["precision_and_recall_move_together"],
  registryMisconceptions: [],
  style: "crime_beep",
  toneLevel: 1,
  lines: [
    { speaker: "narrator", text: "The fraud team wants every fraudster caught. Support wants zero angry customers. One dial controls both." },
    { speaker: "ravi", text: "Dial up: [[SAY:50|fifty]] flagged, [[SAY:30|thirty]] really fraud. Precision [[SAY:60%.|sixty percent.]] But only [[SAY:30|thirty]] of [[SAY:100|a hundred]] caught. Recall [[SAY:30%.|thirty.]]" },
    { speaker: "ravi", text: "Dial down: [[SAY:200|two hundred]] flagged, [[SAY:80|eighty]] caught. Recall [[SAY:80%,|eighty,]] precision [[SAY:40%.|forty.]] Pick the trade-off on purpose." },
  ],
  shots: [
    {
      cue: "The fraud team", mood: "crime", sfx: "whoosh",
      camera: { pos: [0, 2.0, 9.0], to: [0, 1.95, 8.2], look: [0, 1.2, 0] },
      actors: [
        { kind: "model", pos: [0, 0, -0.6], label: "FRAUD MODEL · THRESHOLD", mood: "ok" },
        { kind: "intern", pos: [-1.3, 0, 0.6], rotY: 0.45, mood: "panic" },
        { kind: "guard", pos: [1.3, 0, 0.5], rotY: -0.45, label: "SUPPORT" },
      ],
      overlays: [{ type: "stamp", text: "ONE DIAL. TWO TEAMS.", tone: "amber", slot: "top", tilt: -4, cue: "dial", sfx: "clang" }],
    },
    {
      cue: "Dial up", mood: "neutral", whip: true, sfx: "scratch",
      camera: { pos: [0.2, 1.9, 8.4], to: [0, 1.85, 7.6], look: [0, 1.2, 0] },
      actors: [
        { kind: "ravi", pos: [1.0, 0, 0], rotY: -0.4, mood: "rage", action: "point" },
        { kind: "packet", pos: [-0.65, 0, 0.6], label: "FLAGGED", color: "amber", sign: "threshold 0.9" },
      ],
      overlays: [
        { type: "ledger", title: "DIAL UP · 100 FRAUD IN TOTAL", slot: "top", rows: [
          { label: "FLAGGED", value: "50", tone: "white", cue: "flagged" },
          { label: "REALLY FRAUD", value: "30", tone: "cyan", cue: "really" },
          { label: "PRECISION 30 / 50", value: "60%", tone: "emerald", cue: "Precision" },
          { label: "RECALL 30 / 100", value: "30%", tone: "crimson", cue: "Recall" },
        ] },
      ],
    },
    {
      cue: "Dial down", mood: "proof", whip: true, sfx: "clang",
      camera: { pos: [-0.2, 1.9, 8.4], to: [0, 1.85, 7.6], look: [0, 1.2, 0] },
      actors: [
        { kind: "ravi", pos: [1.0, 0, 0], rotY: -0.4, mood: "calm", action: "cross" },
        { kind: "packet", pos: [-0.65, 0, 0.6], label: "FLAGGED", color: "emerald", sign: "threshold 0.3" },
      ],
      overlays: [
        { type: "ledger", title: "DIAL DOWN", slot: "top", rows: [
          { label: "FLAGGED", value: "200", tone: "white", cue: "flagged" },
          { label: "RECALL 80 / 100", value: "80%", tone: "emerald", cue: "Recall" },
          { label: "PRECISION 80 / 200", value: "40%", tone: "amber", cue: "precision" },
        ] },
        { type: "stamp", text: "CHOOSE THE TRADE-OFF", sub: "ON PURPOSE", tone: "emerald", slot: "mid", cue: "trade-off", sfx: "ding" },
      ],
    },
  ],
  transfer: {
    question: "A model flags 40 payments; 30 are fraud. There are 60 fraud payments in total. Precision? Recall?",
    options: ["75% precision, 50% recall", "50% precision, 75% recall"],
    answerIndex: 0,
    explanation: "Precision = 30 / 40 flagged = 75%. Recall = 30 / 60 fraud = 50%.",
  },
};
