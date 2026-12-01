import type { ViralReelSpec } from "../types.ts";

export const pay02: ViralReelSpec = {
  id: "pay-02-duplicate-retries-amount",
  title: "Two coffees are not a duplicate",
  conceptId: "duplicate-payment-retries",
  registryConcept: "payments.duplicate-retries",
  misconceptions: ["retry_as_new_payment", "dedupe_by_amount"],
  registryMisconceptions: ["mc.retry-is-new-payment", "mc.dedupe-by-amount"],
  style: "crime_beep",
  toneLevel: 1,
  lines: [
    { speaker: "narrator", text: "All he did was buy two [[SAY:₹499|four ninety-nine]] coffees, and this [[BEEP:freaking]] intern's backend arrested him for fraud." },
    { speaker: "narrator", text: "Rewind. Metro Wi-Fi drops. His first payment retries. Same event, delivered twice. [[SAY:₹998|Nine ninety-eight]] charged." },
    { speaker: "ravi", text: "The intern panicked and wrote: same amount? Block it! Now the turret vaporizes his second coffee. On a date!" },
    { speaker: "ravi", text: "Amount is not identity! Two coffees are two events. A retry repeats the same event ID. Make event ID unique, and credit each one once." },
  ],
  shots: [
    {
      cue: "All", mood: "crime", sfx: "klaxon",
      camera: { pos: [0, 1.85, 7.4], to: [0, 1.8, 6.4], look: [0, 1.2, 0] },
      actors: [
        { kind: "sirens", pos: [0, 0, 0] },
        { kind: "person", pos: [0, 0, 0], color: "#38BDF8", cups: 2, cuffed: { cue: "arrested" } },
      ],
      overlays: [
        { type: "chip", text: "CASE FILE #499 · DEMO", tone: "amber", slot: "top" },
        { type: "stamp", text: "ARRESTED: FRAUD", tone: "crimson", slot: "top", tilt: -7, cue: "arrested", sfx: "clang" },
      ],
    },
    {
      cue: "Rewind", mood: "neutral", sfx: "scratch", whip: true,
      camera: { pos: [0, 2.2, 10.5], to: [0, 2.1, 9.6], look: [0, 1.0, 0] },
      actors: [
        { kind: "person", pos: [-1.5, 0, 0.6], color: "#38BDF8", cups: 1, rotY: 0.5 },
        { kind: "packet", pos: [-0.9, 0, 0.8], to: [0.9, 0, 0.2], moveDur: 2.2, label: "evt_41 ₹499", color: "cyan", walk: true },
        { kind: "packet", pos: [-1.6, 0, 1.4], to: [0.5, 0, 1.2], moveDur: 2.6, label: "evt_41 ₹499", color: "cyan", walk: true, cue: "delivered" },
        { kind: "db", pos: [1.45, 0, -0.6], label: "LEDGER" },
      ],
      overlays: [
        { type: "chip", text: "METRO WI-FI ▂▁▁▁ RECONNECTING…", tone: "amber", slot: "top" },
        { type: "ledger", title: "DELIVERIES", slot: "top", cue: "first", rows: [
          { label: "evt_41 · coffee", value: "₹499", tone: "cyan", cue: "first" },
          { label: "evt_41 · RETRY", value: "₹499", tone: "amber", cue: "delivered" },
        ] },
        { type: "stamp", text: "₹998 CHARGED", tone: "crimson", slot: "mid", tilt: -4, cue: "charged", sfx: "ding" },
      ],
    },
    {
      cue: "intern panicked", mood: "alarm", whip: true,
      camera: { pos: [0.2, 1.9, 9.4], to: [0, 1.8, 8.6], look: [0, 1.1, 0], shake: 0.25 },
      actors: [
        { kind: "intern", pos: [-1.25, 0, 0.7], mood: "typing", laptop: true, rotY: 0.4 },
        { kind: "turret", pos: [0.95, 0, -0.6], label: "if (sameAmount) BLOCK", fireAt: { cue: "vaporizes" }, target: [0.35, 1.05, 1.0] },
        { kind: "person", pos: [-0.15, 0, 0.9], color: "#38BDF8", cups: 2, zapAt: { cue: "vaporizes" } },
      ],
      overlays: [
        { type: "code", title: "dedupe.ts · intern's patch", slot: "top", lines: ["if (event.amount === last.amount) {", "  return block()  // same amount = fraud?!", "}"], mark: [{ line: 0, tone: "crimson", cue: "same amount" }] },
        { type: "stamp", text: "COFFEE #2 VAPORIZED", sub: "ON A DATE", tone: "crimson", slot: "mid", tilt: 5, cue: "date", sfx: "boom" },
      ],
    },
    {
      cue: "Amount is not", mood: "proof", sfx: "clang",
      camera: { pos: [0, 2.0, 9.6], to: [0, 1.9, 8.8], look: [0, 1.15, 0] },
      actors: [
        { kind: "db", pos: [0.75, 0, -0.9], label: "POSTGRES", gate: "UNIQUE(event_id)", gateAt: { cue: "unique" }, blockColor: "emerald" },
        { kind: "packet", pos: [-1.6, 0, 0.1], to: [0.1, 0, 0.1], moveDur: 1.6, label: "evt_41 RETRY", color: "amber", walk: true, cue: "retry", hitAt: { cue: "unique" } },
        { kind: "packet", pos: [-1.7, 0, 0.9], to: [0.5, 0, 0.8], moveDur: 1.8, label: "evt_42 ₹499", color: "emerald", walk: true, cue: "Two coffees" },
        { kind: "ravi", pos: [-1.05, 0, -0.4], rotY: 0.35, mood: "rage", action: "point" },
      ],
      overlays: [
        { type: "code", title: "schema.sql", slot: "top", tone: "emerald", cue: "unique", lines: ["ALTER TABLE credits", "  ADD UNIQUE (event_id);", "INSERT … ON CONFLICT DO NOTHING"], mark: [{ line: 1, tone: "emerald" }] },
        { type: "stamp", text: "CREDIT EACH EVENT ID ONCE", tone: "emerald", slot: "mid", cue: "once", sfx: "ding" },
      ],
    },
  ],
  transfer: {
    question: "Two ₹499 webhooks arrive 3 s apart with DIFFERENT event_ids. Credit once or twice?",
    options: ["Once — same amount means duplicate", "Twice — different event_ids are different payments"],
    answerIndex: 1,
    explanation: "Deduplicate by event_id, not by amount. Two event_ids are two purchases, so both are credited.",
  },
};
