// node --test scripts/viral_studio.test.mjs  (no network: only the code checks that gate model drafts)
import assert from "node:assert/strict";
import test from "node:test";
import { VIRAL_REELS } from "../src/viral-reels/specs/index.ts";
import { validateDraft, verifyChecks } from "./viral_studio.mjs";

test("arithmetic in a draft's checks is re-computed by code", () => {
  const [sum, minus, chain, wrong, ratio, compare, falseCompare, words, percent, badPercent] = verifyChecks([
    "Refunded total: ₹150 + ₹250 = ₹400", "Remaining: ₹800 − ₹400 = ₹400", "₹300 + ₹200 = ₹500; ₹1,100 − ₹500 = ₹600; ₹550 ≤ ₹600",
    "₹640 − ₹200 = ₹460", "precision 30 / 50 = 0.6", "₹450 > ₹400 → 422", "₹350 > ₹400", "Fictional company, labelled DEMO",
    "Precision = 16 / 20 = 80%", "Recall = 16 / 80 = 25%",
  ]);
  for (const ok of [sum, minus, chain, ratio, compare, percent]) assert.equal(ok.verified, true, ok.text);
  assert.equal(badPercent.verified, false);
  assert.equal(wrong.verified, false);
  assert.equal(falseCompare.verified, false);
  assert.equal(words.verified, null);
});

test("every built-in reel passes the draft validator, and broken drafts are caught", () => {
  for (const spec of VIRAL_REELS) assert.deepEqual(validateDraft(spec), [], spec.id);
  const base = structuredClone(VIRAL_REELS[0]);
  base.shots[1].actors[0].kind = "dragon";
  base.shots[1].cue = "never spoken words";
  base.lines[0].text = "Hey [[BEEP:freaking]] [[BEEP:freaking]] [[BEEP:freaking]] " + base.lines[0].text;
  const errors = validateDraft(base).join(" ");
  assert.match(errors, /dragon/);
  assert.match(errors, /beeps/);
  const cue = structuredClone(VIRAL_REELS[0]);
  cue.shots[2].cue = "never spoken words";
  assert.match(validateDraft(cue).join(" "), /never spoken/);
  const real = structuredClone(VIRAL_REELS[0]);
  real.transfer.question = "Stripe captured ₹900. Approve?";
  assert.ok(validateDraft(real).length > 0, "a real company name is rejected");
});
