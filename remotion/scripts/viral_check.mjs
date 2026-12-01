// Static checks for the viral reel specs: every cue resolves, word budget, tone lint on everything a viewer can see or
// hear (beeped words count as [BLEEP]), and the answer index points at a real option. No network, no spend.
//   node scripts/viral_check.mjs
import { VIRAL_REELS } from "../src/viral-reels/specs/index.ts";
import { buildTimeline, estimateWords, findPhrase, visibleText, whenSec, wordCount } from "../src/viral-reels/engine/timeline.ts";
import { lintLines } from "../../app/src/capx/motion/tone.ts";

const WHEN_KEYS = ["shatterAt", "gateAt", "hitAt", "fireAt", "zapAt", "cuffed", "explodeAt", "smashAt", "coinsAt", "driveAt", "flyAt", "burstAt"];

/** Throws on the first broken cue; returns the estimated timeline. */
export function checkSpec(spec, words, speechEnd) {
  const tl = buildTimeline(spec, words, speechEnd);
  for (const shot of tl.shots) {
    for (const o of shot.shot.overlays ?? []) {
      whenSec(o, shot, words);
      for (const r of o.rows ?? o.mark ?? o.bubbles ?? []) if (r.cue) findPhrase(words, r.cue, shot.wordIndex);
    }
    for (const a of shot.shot.actors) {
      if (a.cue || a.at) whenSec(a, shot, words);
      for (const k of WHEN_KEYS) if (a[k]) whenSec(a[k], shot, words);
    }
  }
  const findings = lintLines(visibleText(spec).map((text, i) => ({ where: `${spec.id}#${i}`, text })), spec.toneLevel);
  if (findings.length) throw new Error(`${spec.id} fails the tone lint:\n${findings.map((f) => `  ${f.rule}: ${f.text}`).join("\n")}`);
  if (!spec.transfer.options[spec.transfer.answerIndex]) throw new Error(`${spec.id}: transfer answerIndex out of range`);
  return tl;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}` || process.argv[1].endsWith("viral_check.mjs")) {
  let failed = 0;
  for (const spec of VIRAL_REELS) {
    try {
      const { words, speechEnd } = estimateWords(spec);
      const tl = checkSpec(spec, words, speechEnd);
      console.log(`ok  ${spec.id.padEnd(36)} ${String(wordCount(spec)).padStart(3)} words · est ${tl.duration.toFixed(1)} s · ${tl.shots.length} shots · ${tl.beeps.length} beeps`);
    } catch (error) {
      failed++;
      console.error(`ERR ${spec.id}: ${error.message}`);
    }
  }
  if (failed) process.exit(1);
}
