import type { ViralReelSpec } from "../types.ts";

export const pay01: ViralReelSpec = {
  id: "pay-01-cumulative-refunds",
  title: "Subtract every refund (or become a free ATM)",
  conceptId: "cumulative-refunds",
  registryConcept: "payments.cumulative-refunds",
  misconceptions: ["check_original_amount", "confuse_refunded_remaining"],
  registryMisconceptions: ["mc.refund-vs-capture-only", "mc.confuses-refunded-with-remaining"],
  style: "beep_scold",
  toneLevel: 1,
  lines: [
    { speaker: "ravi", text: "Hey! Do you know what the [[BEEP:freaking]] happens when you don't [[BEEP:freaking]] subtract previous refunds?! You just turned Paylane into a free ATM!" },
    { speaker: "ravi", text: "[[SAY:₹640|Six forty]] captured. [[SAY:₹200|Two hundred]] already refunded. Now [[SAY:₹500|five hundred]] more walks in, and your code checks it against the original [[SAY:₹640.|six forty.]]" },
    { speaker: "ravi", text: "Approved. [[SAY:₹700|Seven hundred]] out the door on a [[SAY:₹640|six forty]] payment. Sixty rupees from thin air." },
    { speaker: "ravi", text: "Remaining is captured minus every refund. That's [[SAY:₹440.|four forty.]] [[SAY:₹500|Five hundred]] is bigger. [[SAY:422.|Four twenty-two.]] Rejected." },
  ],
  shots: [
    {
      cue: "Hey", mood: "alarm", sfx: "boom",
      camera: { pos: [0, 2.3, 5.8], to: [0, 2.25, 4.9], look: [0, 1.95, 0], shake: 0.6 },
      actors: [{ kind: "ravi", pos: [0, 0, 0], mood: "rage", action: "rant", mug: true }],
      overlays: [{ type: "chip", text: "PAYLANE · REFUNDS SERVICE", tone: "crimson", slot: "top" }],
    },
    {
      cue: "free ATM", mood: "alarm", sfx: "klaxon", whip: true,
      camera: { pos: [0, 1.9, 9.5], to: [0, 1.8, 8.6], look: [0, 1.2, 0] },
      actors: [
        { kind: "vault", pos: [0.15, 0, -0.6], label: "PAYLANE ATM", coinsAt: { at: 0.15 } },
        { kind: "intern", pos: [-1.25, 0, 0.9], mood: "panic", rotY: 0.4 },
      ],
      overlays: [{ type: "stamp", text: "FREE ATM?!", tone: "crimson", slot: "top", tilt: -6, at: 0.2 }],
    },
    {
      cue: "₹640", mood: "neutral",
      camera: { pos: [0.4, 1.8, 8.4], to: [0.1, 1.7, 7.6], look: [0, 1.15, 0] },
      actors: [
        { kind: "ravi", pos: [1.05, 0, 0], rotY: -0.45, mood: "rage", action: "point", mug: true },
        { kind: "intern", pos: [-1.0, 0, 0.6], rotY: 0.35, mood: "typing", laptop: true },
      ],
      overlays: [
        { type: "ledger", title: "PAYMENT pay_8821 · DEMO", slot: "top", rows: [
          { label: "CAPTURED", value: "₹640", tone: "cyan", cue: "captured" },
          { label: "ALREADY REFUNDED", value: "₹200", tone: "amber", cue: "already" },
          { label: "NEW REFUND REQUEST", value: "₹500", tone: "white", cue: "walks" },
        ] },
        { type: "code", title: "refund.ts · intern's patch", slot: "mid", cue: "code", lines: ["if (amount <= payment.captured) {", "  approve(amount)", "}"], mark: [{ line: 0, tone: "crimson", cue: "original" }] },
      ],
    },
    {
      cue: "Approved", mood: "alarm", sfx: "ding", whip: true,
      camera: { pos: [0, 2.0, 7.6], to: [0, 1.9, 6.9], look: [0, 1.3, 0], shake: 0.35 },
      actors: [
        { kind: "vault", pos: [0, 0, -0.8], label: "PAYLANE ATM", coinsAt: { at: 0 }, fire: false },
        { kind: "ravi", pos: [-1.2, 0, 0.8], rotY: 0.5, mood: "rage", action: "shake" },
      ],
      overlays: [
        { type: "stamp", text: "₹700 OUT", sub: "ON A ₹640 PAYMENT", tone: "crimson", slot: "top", tilt: -4, at: 0.1, sfx: "clang" },
        { type: "stamp", text: "+₹60 FROM THIN AIR", tone: "amber", slot: "mid", tilt: 3, cue: "Sixty" },
      ],
    },
    {
      cue: "Remaining", mood: "proof", sfx: "scratch",
      camera: { pos: [-0.3, 1.9, 8.4], to: [0, 1.85, 7.8], look: [0, 1.2, 0] },
      actors: [
        { kind: "ravi", pos: [1.05, 0, 0], rotY: -0.4, mood: "calm", action: "cross" },
        { kind: "intern", pos: [-1.0, 0, 0.6], rotY: 0.35, mood: "happy", laptop: true },
      ],
      overlays: [
        { type: "code", title: "refund.ts · fixed", slot: "top", tone: "emerald", lines: ["const remaining = captured - refunded", "if (amount > remaining) {", "  return reply(422)", "}"], mark: [{ line: 0, tone: "emerald" }, { line: 2, tone: "emerald", cue: "bigger" }] },
        { type: "ledger", title: "REMAINING", slot: "mid", cue: "minus", rows: [
          { label: "₹640 − ₹200", value: "₹440", tone: "emerald", cue: "₹440" },
          { label: "REQUEST", value: "₹500 > ₹440", tone: "crimson", cue: "bigger" },
        ] },
        { type: "stamp", text: "422 REJECTED", sub: "INVARIANT HOLDS", tone: "emerald", slot: "center", cue: "Rejected", sfx: "clang" },
      ],
    },
  ],
  transfer: {
    question: "₹900 captured. ₹350 refunded. Next request: ₹600. Approve or 422?",
    options: ["Approve", "422 — reject it"],
    answerIndex: 1,
    explanation: "Remaining = ₹900 − ₹350 = ₹550. ₹600 is more than ₹550, so the refund is rejected with 422.",
  },
};
