import type { ViralReelSpec } from "../types.ts";

export const pay04: ViralReelSpec = {
  id: "pay-04-timeout-not-failure",
  title: "A timeout is not a failure",
  conceptId: "retries-timeout-vs-failure",
  // The registry has no timeout concept yet: this cut is reviewer-only until one exists.
  registryConcept: null,
  misconceptions: ["timeout_means_failed"],
  registryMisconceptions: [],
  style: "horror_whiplash",
  toneLevel: 1,
  lines: [
    { speaker: "narrator", text: "She left him on Delivered for five seconds, so he panicked and sent [[SAY:₹5,000|five thousand rupees]] again. And again." },
    { speaker: "narrator", text: "Here's the horror. Packet one reached the bank. The bank charged the card. [[SAY:₹5,000|Five thousand]] gone." },
    { speaker: "narrator", text: "But the [[SAY:200 OK|two hundred OK]] got hit by a bus on the way back. The client saw a timeout and retried blindly. [[SAY:₹10,000|Ten thousand]] charged." },
    { speaker: "ravi", text: "A timeout is not a failure! It's an unknown state. Retry with the same idempotency key, or ask the gateway for the status first." },
  ],
  shots: [
    {
      cue: "She", mood: "horror", sfx: "whoosh",
      camera: { pos: [0, 1.7, 6.8], to: [0, 1.65, 6.0], look: [0, 1.1, 0] },
      actors: [{ kind: "intern", pos: [0, 0, 0.3], mood: "panic" }],
      overlays: [
        { type: "chat", name: "Payment Gateway", status: "Delivered", bubbles: [
          { text: "Pay ₹5,000", at: 0.2 },
          { text: "Pay ₹5,000", cue: "again" },
          { text: "Pay ₹5,000", cue: "And again" },
        ] },
      ],
    },
    {
      cue: "horror", mood: "horror", sfx: "scratch", whip: true,
      camera: { pos: [0, 2.0, 10.0], to: [0.4, 1.9, 9.0], look: [0, 1.0, -0.5] },
      actors: [
        { kind: "bank", pos: [1.0, 0, -1.6], label: "DEMO BANK" },
        { kind: "packet", pos: [-1.6, 0, 0.8], to: [0.6, 0, -0.4], moveDur: 2.2, label: "PAY ₹5,000", color: "cyan", walk: true },
      ],
      overlays: [{ type: "stamp", text: "CARD CHARGED ₹5,000", tone: "amber", slot: "top", tilt: -3, cue: "charged", sfx: "ding" }],
    },
    {
      cue: "But the", mood: "alarm", whip: true,
      camera: { pos: [0, 1.9, 9.6], to: [0, 1.85, 8.8], look: [0, 0.9, 0], shake: 0.3 },
      actors: [
        { kind: "bank", pos: [1.7, 0, -2.8], label: "DEMO BANK" },
        { kind: "intern", pos: [-1.35, 0, -1.2], rotY: 0.5, mood: "panic" },
        { kind: "packet", pos: [1.4, 0, 0.2], to: [-0.2, 0, 0.2], moveDur: 1.2, label: "200 OK", color: "emerald", walk: true, hitAt: { cue: "bus" } },
        { kind: "bus", pos: [0, 0, 0.2], label: "NETWORK_TUNNEL", driveFrom: -6, driveTo: 6, driveAt: { cue: "bus" } },
        { kind: "packet", pos: [-1.8, 0, 1.4], to: [1.6, 0, 0.6], moveDur: 1.5, label: "PAY ₹5,000 AGAIN", color: "crimson", walk: true, cue: "retried" },
      ],
      overlays: [
        { type: "stamp", text: "TIMEOUT", sub: "CLIENT SAW NOTHING", tone: "amber", slot: "top", tilt: 4, cue: "timeout", sfx: "boom" },
        { type: "stamp", text: "₹10,000 CHARGED", tone: "crimson", slot: "mid", tilt: -5, cue: "charged", sfx: "klaxon" },
      ],
    },
    {
      cue: "A timeout is not", mood: "proof", sfx: "clang",
      camera: { pos: [0.3, 2.0, 7.8], to: [0, 1.95, 7.0], look: [0, 1.3, 0] },
      actors: [
        { kind: "ravi", pos: [0.85, 0, 0], rotY: -0.3, mood: "rage", action: "slam" },
        { kind: "intern", pos: [-1.1, 0, 0.7], rotY: 0.4, mood: "panic" },
      ],
      overlays: [
        { type: "stamp", text: "TIMEOUT = UNKNOWN STATE", tone: "amber", slot: "top", cue: "unknown", sfx: "clang" },
        { type: "code", title: "pay.ts · safe retry", slot: "mid", tone: "emerald", cue: "Retry", lines: ["await pay(order, { idempotencyKey: order.key })", "// or first: GET /payments/{id} → status"], mark: [{ line: 0, tone: "emerald", cue: "idempotency" }, { line: 1, tone: "emerald", cue: "status" }] },
      ],
    },
  ],
  transfer: {
    question: "The gateway times out after 5 s. Did the bank definitely NOT charge the card?",
    options: ["Right — a timeout means it failed", "No — the state is unknown until you check"],
    answerIndex: 1,
    explanation: "A timeout only says no answer arrived. The charge may have succeeded, so check the status or retry with the same idempotency key.",
  },
};
