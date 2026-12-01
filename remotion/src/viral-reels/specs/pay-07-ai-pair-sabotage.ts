import type { ViralReelSpec } from "../types.ts";

export const pay07: ViralReelSpec = {
  id: "pay-07-ai-pair-sabotage",
  title: "Green visible tests are not proof",
  conceptId: "ai-assisted-debugging",
  // The AI Pair trap is the refund invariant: the patch compares with the capture only.
  registryConcept: "payments.cumulative-refunds",
  misconceptions: ["green_visible_tests_prove_correctness", "leak_secrets_to_copilot"],
  registryMisconceptions: ["mc.visible-tests-are-proof"],
  style: "ai_cube_beep",
  toneLevel: 1,
  lines: [
    { speaker: "ravi", text: "Oh, the AI passed all two [[BEEP:freaking]] visible tests? Cool! Now explain why the [[BEEP:freaking]] vault is on fire!" },
    { speaker: "ravi", text: "First. Never paste your [[SAY:.env|dot env]] file into the chat. Secret blocked." },
    { speaker: "narrator", text: "The AI pair's refund patch: two out of two tests green. It only checks against the original capture." },
    { speaker: "ravi", text: "Write the test it missed. Capture [[SAY:₹640,|six forty,]] refund [[SAY:₹200,|two hundred,]] then refund [[SAY:₹500.|five hundred.]] Patch approves it. The invariant says [[SAY:422.|four twenty-two.]]" },
    { speaker: "ravi", text: "Green visible tests are a hint, not proof." },
  ],
  shots: [
    {
      cue: "Oh", mood: "alarm", sfx: "klaxon",
      camera: { pos: [0, 2.0, 8.4], to: [0, 1.95, 7.4], look: [0, 1.35, -0.3], shake: 0.4 },
      actors: [
        { kind: "vault", pos: [-0.1, 0, -2.4], label: "REFUND VAULT", fire: true, scale: 1.15 },
        { kind: "bot", pos: [1.0, 1.75, 0.5], mood: "smug", medal: "2/2 LGTM", label: "AI PAIR · SCRIPTED SIM" },
        { kind: "ravi", pos: [-0.9, 0, 0.6], rotY: 0.45, mood: "rage", action: "shake" },
      ],
      overlays: [{ type: "stamp", text: "2/2 GREEN", sub: "VAULT ON FIRE", tone: "crimson", slot: "top", tilt: -5, cue: "fire", sfx: "boom" }],
    },
    {
      cue: "First", mood: "neutral", whip: true,
      camera: { pos: [0, 2.0, 7.2], to: [0, 1.95, 6.6], look: [0, 1.45, 0] },
      actors: [
        { kind: "card3d", pos: [-0.9, 1.7, 1.0], label: ".env  API_KEY=••••", color: "amber", flyAt: { cue: "blocked" } },
        { kind: "ravi", pos: [0.7, 0, 0], rotY: -0.35, mood: "rage", action: "slap", paddle: "SECRET BLOCKED" },
      ],
      overlays: [{ type: "stamp", text: "SECRET BLOCKED", sub: "NEVER PASTE .env INTO THE CHAT", tone: "emerald", slot: "top", cue: "blocked", sfx: "clang" }],
    },
    {
      cue: "The AI pair", mood: "neutral",
      camera: { pos: [0, 2.0, 7.6], to: [0, 2.0, 6.8], look: [0, 1.6, 0] },
      actors: [{ kind: "bot", pos: [0, 1.8, 0], mood: "troll", medal: "2/2 LGTM", label: "AI PAIR · SCRIPTED SIM" }],
      overlays: [
        { type: "code", title: "AI patch · refund.ts", slot: "top", lines: ["if (amount > payment.captured) {", "  return reply(422)", "}", "approve(amount)"], mark: [{ line: 0, tone: "crimson", cue: "original" }] },
        { type: "ledger", title: "VISIBLE TESTS", slot: "mid", cue: "tests", rows: [
          { label: "✓ refund ≤ capture is approved", value: "PASS", tone: "emerald", cue: "tests" },
          { label: "✓ refund > capture is 422", value: "PASS", tone: "emerald", cue: "green" },
        ] },
      ],
    },
    {
      cue: "Write the test", mood: "alarm", sfx: "scratch", whip: true,
      camera: { pos: [0, 2.0, 7.8], to: [0, 1.95, 7.0], look: [0, 1.55, 0], shake: 0.2 },
      actors: [{ kind: "bot", pos: [0.2, 1.8, 0], mood: "shatter", shatterAt: { cue: "invariant" }, label: "AI PAIR · SCRIPTED SIM" }],
      overlays: [
        { type: "code", title: "hidden.test.ts · counterexample", slot: "top", lines: ["capture(640)", "refund(200)", "expect(refund(500)).toBe(422)", "// AI patch: approved ✗"], mark: [{ line: 0, tone: "cyan", cue: "Capture" }, { line: 1, tone: "cyan", cue: "refund" }, { line: 2, tone: "amber", cue: "then" }, { line: 3, tone: "crimson", cue: "approve" }] },
        { type: "stamp", text: "COUNTEREXAMPLE: FAIL", tone: "crimson", slot: "mid", tilt: -4, cue: "invariant", sfx: "boom" },
        { type: "code", title: "real fix", slot: "center", tone: "emerald", cue: "422", lines: ["if (amount > captured - refunded) return reply(422)"], mark: [{ line: 0, tone: "emerald" }] },
      ],
    },
    {
      cue: "Green visible", mood: "proof", sfx: "clang",
      camera: { pos: [0, 2.1, 6.8], to: [0, 2.1, 6.0], look: [0, 1.7, 0] },
      actors: [{ kind: "ravi", pos: [0, 0, 0], mood: "calm", action: "cross" }],
      overlays: [{ type: "stamp", text: "GREEN ≠ PROOF", sub: "FIND THE COUNTEREXAMPLE", tone: "amber", slot: "top", cue: "hint" }],
    },
  ],
  transfer: {
    question: "2/2 visible tests pass on an AI patch. Does that prove the refund invariant holds?",
    options: ["Yes — the tests are green", "No — look for the case the tests miss"],
    answerIndex: 1,
    explanation: "Visible tests only cover the cases someone thought of. Two partial refunds break the capture-only check: the invariant needs captured − refunded.",
  },
};
