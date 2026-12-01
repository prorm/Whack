import type { ViralReelSpec } from "../types.ts";

// Uncapped doubling from 1 s: retry #n fires 2^n − 1 seconds after the first failure.
// Retry #31 → 2^31 − 1 s ≈ 68.05 years → year 2094 when the chai was bought in 2026.
export const pay03: ViralReelSpec = {
  id: "pay-03-capped-exponential-backoff",
  title: "Cap the backoff before it outlives you",
  conceptId: "capped-exponential-backoff",
  registryConcept: "payments.capped-backoff",
  misconceptions: ["linear_vs_exponential", "ignore_delay_cap"],
  registryMisconceptions: ["mc.backoff-linear", "mc.backoff-uncapped"],
  style: "beep_horror",
  toneLevel: 1,
  lines: [
    { speaker: "ravi", text: "Do you have any [[BEEP:freaking]] idea what happens when [[SAY:10,000|ten thousand]] clients retry every one [[BEEP:freaking]] second? You just [[SAY:DDoS'd|D-DOSSED]] your own bank!" },
    { speaker: "narrator", text: "So he switched to doubling. One, two, four, eight. No cap." },
    { speaker: "narrator", text: "[[SAY:Retry #31|Retry thirty-one]] fires in the year [[SAY:2094.|twenty ninety-four.]] For a [[SAY:₹200|two hundred rupee]] chai." },
    { speaker: "ravi", text: "Double the delay, then cap it. Base one second, cap sixteen. Add jitter so [[SAY:10,000|ten thousand]] clients don't stampede together. Sixteen is the ceiling. Forever." },
  ],
  shots: [
    {
      cue: "Do", mood: "alarm", sfx: "klaxon",
      camera: { pos: [0, 2.1, 10.2], to: [0, 2.0, 9.0], look: [0, 1.25, -1], shake: 0.7 },
      actors: [
        { kind: "rack", pos: [0, 0, -2.4] },
        { kind: "crowd", pos: [0, 0, -0.6], count: 18, smashAt: { at: 0.4 } },
        { kind: "ravi", pos: [0, 0, 1.8], rotY: 0, mood: "rage", action: "rant" },
      ],
      overlays: [
        { type: "stamp", text: "10,000 RETRIES / SEC", tone: "crimson", slot: "top", tilt: -5, cue: "clients", sfx: "boom" },
      ],
    },
    {
      cue: "DDoS'd", mood: "alarm", sfx: "boom", whip: true,
      camera: { pos: [0, 2.0, 8.0], to: [0, 2.2, 9.2], look: [0, 1.3, -1.2], shake: 1 },
      actors: [{ kind: "rack", pos: [0, 0, -1.2], explodeAt: { at: 0.1 } }, { kind: "bank", pos: [0, 0, -3.6], label: "DEMO BANK" }],
      overlays: [{ type: "stamp", text: "SELF-DDoS", sub: "YOUR OWN BANK", tone: "crimson", slot: "top", tilt: 4, at: 0.15 }],
    },
    {
      cue: "doubling", mood: "horror",
      camera: { pos: [0, 1.6, 8.6], to: [0, 1.5, 8.0], look: [0, 1.0, 0] },
      actors: [{ kind: "intern", pos: [0, 0, 0.4], mood: "typing", laptop: true }],
      overlays: [
        { type: "bars", title: "DELAY BEFORE EACH RETRY", slot: "top", values: [1, 2, 4, 8, 16, 32, 64, 128], unit: "s", tone: "crimson", overflowLabel: "NO CAP → ∞" },
      ],
    },
    {
      cue: "Retry", mood: "horror", sfx: "scratch", whip: true,
      camera: { pos: [0.3, 1.5, 6.4], to: [0, 1.4, 5.6], look: [0, 0.9, 0] },
      actors: [{ kind: "skeleton", pos: [0, 0, 0], sign: "RETRY #31" }],
      overlays: [
        { type: "stamp", text: "68 YEARS LATER…", sub: "YEAR 2094", tone: "amber", slot: "top", tilt: -3, at: 0.2 },
        { type: "chip", text: "2^31 − 1 s ≈ 68 years · for a ₹200 chai", tone: "white", slot: "mid", cue: "chai" },
      ],
    },
    {
      cue: "Double the delay", mood: "proof", sfx: "clang",
      camera: { pos: [-0.4, 1.9, 8.6], to: [0, 1.85, 8.0], look: [0, 1.2, 0] },
      actors: [
        { kind: "ravi", pos: [1.0, 0, 0], rotY: -0.4, mood: "calm", action: "point" },
        { kind: "intern", pos: [-1.0, 0, 0.6], rotY: 0.35, mood: "happy", laptop: true },
      ],
      overlays: [
        { type: "bars", title: "CAPPED · BASE 1 s · CAP 16 s", slot: "top", values: [1, 2, 4, 8, 16, 16, 16, 16], cap: 16, unit: "s", tone: "emerald", jitter: true },
        { type: "stamp", text: "CAP = 16 s + JITTER", tone: "emerald", slot: "mid", cue: "jitter", sfx: "ding" },
      ],
    },
  ],
  transfer: {
    question: "Base 2 s, cap 16 s: 2 → 4 → 8 → 16 → ? What is the delay before retry #5?",
    options: ["32 s", "16 s"],
    answerIndex: 1,
    explanation: "Doubling 16 would give 32, but the cap is 16 s, so retry #5 (and every later retry) waits 16 s.",
  },
};
