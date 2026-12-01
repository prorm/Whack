import type { ViralReelSpec } from "../types.ts";

export const pay06: ViralReelSpec = {
  id: "pay-06-unique-constraint-twins",
  title: "A SELECT is not a lock",
  conceptId: "sql-unique-constraints",
  // Same registry concept as duplicate deliveries: the twins are one event delivered twice at once.
  registryConcept: "payments.duplicate-retries",
  misconceptions: ["app_select_prevents_races"],
  registryMisconceptions: [],
  style: "crime_whiplash",
  toneLevel: 1,
  lines: [
    { speaker: "narrator", text: "Two identical twins walked into the same database at the exact same nanosecond, and walked out with double the money." },
    { speaker: "narrator", text: "The guard was a select query. Is [[SAY:evt_99|event ninety-nine]] here yet? No. And no. Both twins insert." },
    { speaker: "ravi", text: "That's a race! Your select and your insert aren't atomic. Both requests read not found before either one writes." },
    { speaker: "ravi", text: "Let the database enforce it. Unique on event ID. Twin B hits error [[SAY:23505,|two three five zero five,]] and you credit once." },
  ],
  shots: [
    {
      cue: "Two", mood: "crime", sfx: "whoosh",
      camera: { pos: [0, 2.0, 9.4], to: [0, 1.95, 8.4], look: [0, 1.1, -0.4] },
      actors: [
        { kind: "db", pos: [0, 0, -1.6], label: "POSTGRES" },
        { kind: "packet", pos: [-0.55, 0, 2.2], to: [-0.45, 0, 0.2], moveDur: 3.0, label: "evt_99", color: "cyan", walk: true },
        { kind: "packet", pos: [0.55, 0, 2.2], to: [0.45, 0, 0.2], moveDur: 3.0, label: "evt_99", color: "cyan", walk: true },
      ],
      overlays: [
        { type: "chip", text: "SURVEILLANCE · T+0.000000001 s", tone: "white", slot: "top" },
        { type: "stamp", text: "DOUBLE THE MONEY", tone: "crimson", slot: "top", tilt: -6, cue: "double", sfx: "ding" },
      ],
    },
    {
      cue: "guard", mood: "crime", whip: true,
      camera: { pos: [0, 1.8, 8.6], to: [0, 1.75, 7.8], look: [0, 1.0, 0] },
      actors: [
        { kind: "guard", pos: [0, 0, -0.2], label: "SELECT" },
        { kind: "packet", pos: [-1.7, 0, 1.0], to: [-0.8, 0, 0.5], moveDur: 1.2, label: "evt_99", color: "cyan", walk: true },
        { kind: "packet", pos: [1.7, 0, 1.0], to: [0.8, 0, 0.5], moveDur: 1.2, label: "evt_99", color: "cyan", walk: true },
      ],
      overlays: [
        { type: "code", title: "credit.ts · app-level check", slot: "top", cue: "Is", lines: ["const seen = await db.query(", "  `SELECT 1 FROM credits WHERE event_id = $1`)", "if (!seen.rows.length) insertCredit(evt)"], mark: [{ line: 2, tone: "crimson", cue: "insert" }] },
        { type: "ledger", title: "credits", slot: "mid", cue: "insert", rows: [
          { label: "evt_99 · twin A", value: "+₹1,000", tone: "amber", cue: "insert" },
          { label: "evt_99 · twin B", value: "+₹1,000", tone: "crimson", cue: "insert", at: 0.35 },
        ] },
      ],
    },
    {
      cue: "That's a race", mood: "alarm", sfx: "klaxon", whip: true,
      camera: { pos: [0, 2.0, 8.2], to: [0, 1.95, 7.4], look: [0, 1.3, 0], shake: 0.3 },
      actors: [
        { kind: "ravi", pos: [0, 0, 0], mood: "rage", action: "rant" },
      ],
      overlays: [
        { type: "ledger", title: "INTERLEAVING", slot: "top", rows: [
          { label: "A · SELECT evt_99", value: "not found", tone: "amber", cue: "select" },
          { label: "B · SELECT evt_99", value: "not found", tone: "amber", cue: "insert" },
          { label: "A · INSERT", value: "credited", tone: "crimson", cue: "read" },
          { label: "B · INSERT", value: "credited again", tone: "crimson", cue: "writes" },
        ] },
        { type: "stamp", text: "RACE CONDITION", tone: "amber", slot: "mid", tilt: 4, cue: "atomic", sfx: "clang" },
      ],
    },
    {
      cue: "Let the database", mood: "proof", sfx: "clang",
      camera: { pos: [0.2, 2.0, 9.2], to: [0, 1.95, 8.4], look: [0, 1.15, -0.3] },
      actors: [
        { kind: "db", pos: [0.6, 0, -1.0], label: "POSTGRES", gate: "UNIQUE(event_id)", gateAt: { cue: "Unique" }, blockColor: "crimson" },
        { kind: "packet", pos: [-1.5, 0, 1.4], to: [0.3, 0, 0.4], moveDur: 1.4, label: "evt_99 · A", color: "emerald", walk: true, cue: "Unique" },
        { kind: "packet", pos: [-1.9, 0, 1.6], to: [-0.4, 0, 1.0], moveDur: 1.2, label: "evt_99 · B", color: "crimson", walk: true, cue: "Twin", hitAt: { cue: "error" } },
      ],
      overlays: [
        { type: "code", title: "schema.sql", slot: "top", tone: "emerald", cue: "Unique", lines: ["ALTER TABLE credits", "  ADD CONSTRAINT one_credit_per_event", "  UNIQUE (event_id);"], mark: [{ line: 2, tone: "emerald" }] },
        { type: "stamp", text: "23505", sub: "unique_violation · TWIN B BLOCKED", tone: "crimson", slot: "mid", tilt: -4, cue: "error", sfx: "boom" },
        { type: "stamp", text: "CREDIT ONCE", tone: "emerald", slot: "center", cue: "once", sfx: "ding" },
      ],
    },
  ],
  transfer: {
    question: "Can an app-level SELECT alone stop duplicates under concurrent retries?",
    options: ["Yes — check first, then insert", "No — only a UNIQUE constraint holds under a race"],
    answerIndex: 1,
    explanation: "Two requests can both read 'not found' before either writes. A UNIQUE constraint makes the database reject the second insert.",
  },
};
