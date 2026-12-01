import type { ViralReelSpec } from "../types.ts";

export const pay05: ViralReelSpec = {
  id: "pay-05-webhooks-lie",
  title: "Read the event type before you credit",
  conceptId: "webhook-event-classification",
  registryConcept: null,
  misconceptions: ["treat_any_webhook_as_capture"],
  registryMisconceptions: [],
  style: "beep_scold",
  toneLevel: 1,
  lines: [
    { speaker: "ravi", text: "Read the [[BEEP:freaking]] label! His card bounced for zero rupees, and you handed him the supercar keys?!" },
    { speaker: "narrator", text: "A sketchy webhook walks in wearing a sign: payment declined. The blindfolded intern doesn't read it." },
    { speaker: "narrator", text: "Pop! Confetti. [[SAY:₹49,900|Forty-nine thousand nine hundred]] credited. Order shipped." },
    { speaker: "ravi", text: "A webhook is not a payment! Check the type. If it isn't payment captured, return. Declined, failed, pending: credit nothing. Only a capture moves money." },
  ],
  shots: [
    {
      cue: "Read", mood: "alarm", sfx: "boom",
      camera: { pos: [0.2, 2.3, 5.2], to: [0, 2.25, 4.2], look: [0, 1.9, 0], shake: 0.5 },
      actors: [
        { kind: "ravi", pos: [0, 0, 0], mood: "rage", action: "rant", mug: true },
        { kind: "keys", pos: [-0.45, 2.6, 1.4], label: "SUPERCAR KEYS", cue: "supercar" },
      ],
      overlays: [{ type: "stamp", text: "CARD BOUNCED: ₹0", tone: "crimson", slot: "top", tilt: -5, cue: "bounced", sfx: "clang" }],
    },
    {
      cue: "sketchy", mood: "crime", whip: true,
      camera: { pos: [0, 1.95, 9.0], to: [0, 1.9, 8.2], look: [0, 1.2, 0] },
      actors: [
        { kind: "packet", pos: [1.9, 0, 0.6], to: [0.55, 0, 0.6], moveDur: 2.0, label: "WEBHOOK", color: "crimson", sign: "payment.declined · ₹0 BROKE", shady: true, walk: true },
        { kind: "intern", pos: [-1.05, 0, 0.4], rotY: 0.35, mood: "typing", blindfold: true, laptop: true, cue: "blindfolded" },
      ],
      overlays: [{ type: "chip", text: "POST /webhook · event.type = \"payment.declined\"", tone: "crimson", slot: "top", cue: "sign" }],
    },
    {
      cue: "Pop", mood: "alarm", sfx: "ding",
      camera: { pos: [0, 2.0, 8.0], to: [0, 2.1, 7.2], look: [0, 1.3, 0], shake: 0.3 },
      actors: [
        { kind: "confetti", pos: [0, 2.8, 0.6], burstAt: { at: 0 } },
        { kind: "intern", pos: [-0.8, 0, 0.5], rotY: 0.2, mood: "happy", blindfold: true },
        { kind: "packet", pos: [0.9, 0, 0.6], label: "WEBHOOK", color: "crimson", sign: "payment.declined · ₹0 BROKE", shady: true },
      ],
      overlays: [
        { type: "stamp", text: "+₹49,900 CREDITED", tone: "crimson", slot: "top", tilt: -4, cue: "credited", sfx: "klaxon" },
        { type: "chip", text: "ORDER SHIPPED · REFUND IMPOSSIBLE", tone: "amber", slot: "mid", cue: "shipped" },
      ],
    },
    {
      cue: "A webhook is not", mood: "proof", sfx: "clang",
      camera: { pos: [-0.2, 2.0, 8.0], to: [0, 1.95, 7.3], look: [0, 1.25, 0] },
      actors: [
        { kind: "ravi", pos: [0.95, 0, 0], rotY: -0.35, mood: "rage", action: "slam" },
        { kind: "packet", pos: [-0.75, 0, 0.6], label: "WEBHOOK", color: "crimson", sign: "payment.declined", shady: true, hitAt: { cue: "return" } },
      ],
      overlays: [
        { type: "code", title: "webhook.ts", slot: "top", tone: "emerald", cue: "type", lines: ["if (event.type !== 'payment.captured') {", "  return  // credit nothing", "}", "credit(event.order_id, event.amount)"], mark: [{ line: 0, tone: "emerald", cue: "isn't" }] },
        { type: "ledger", title: "EVENT TYPE → CREDIT", slot: "mid", cue: "Declined", rows: [
          { label: "payment.declined", value: "0", tone: "crimson", cue: "Declined" },
          { label: "payment.failed", value: "0", tone: "crimson", cue: "failed" },
          { label: "payment.pending", value: "0", tone: "amber", cue: "pending" },
          { label: "payment.captured", value: "credit", tone: "emerald", cue: "Only a capture" },
        ] },
      ],
    },
  ],
  transfer: {
    question: "POST /webhook arrives with event.type: 'payment.failed'. Credits added: 0 or 1?",
    options: ["0", "1"],
    answerIndex: 0,
    explanation: "Only a payment.captured event credits the order. A failed payment moved no money, so nothing is credited.",
  },
};
