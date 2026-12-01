// Voice, beeps, SFX and lip-sync energy for the viral reels (CLI over viral_audio_lib.mjs).
//
//   node scripts/generate_reel_audio.mjs [--only pay-01-cumulative-refunds[,…]] [--mode elevenlabs|dryrun]
//   TTS_MODE=elevenlabs npm run viral:audio      ← the paid, real-voice run (needs ELEVENLABS_API_KEY and budget)
//
// TTS_MODE unset: ElevenLabs when a key is present and the budget allows it, otherwise the $0 dry run (with a note).
// For each reel writes remotion/public/viral/<id>/{audio.m4a, words.json, rms.json, meta.json}.
import { VIRAL_REELS } from "../src/viral-reels/specs/index.ts";
import { BudgetError, chooseDryrunEngine, generateReelAudio, resolveEngine } from "./viral_audio_lib.mjs";

const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`)); if (i < 0) return undefined; return argv[i].includes("=") ? argv[i].split("=")[1] : argv[i + 1]; };
const only = flag("only")?.split(",").map((s) => s.trim()).filter(Boolean);
const reels = only ? VIRAL_REELS.filter((r) => only.includes(r.id)) : VIRAL_REELS;
if (only && reels.length !== only.length) throw new Error(`Unknown reel id in --only. Known: ${VIRAL_REELS.map((r) => r.id).join(", ")}`);
const requested = (flag("mode") ?? process.env.TTS_MODE ?? "auto").toLowerCase();

let { engine, note, preflight } = resolveEngine(requested, reels);
if (preflight) console.log(`ElevenLabs pre-flight · ${preflight.characters} new characters · est $${preflight.usd.toFixed(4)} · ledger $${preflight.spent.toFixed(4)} / cap $${preflight.cap}`);
if (note) console.warn(`! ${note}`);
console.log(`viral:audio · ${reels.length} reel(s) · engine ${engine}${requested === "auto" ? " (auto)" : ""}`);
const results = [];
for (const spec of reels) {
  const started = Date.now();
  let meta;
  try {
    meta = await generateReelAudio(spec, engine);
  } catch (error) {
    if (!(error instanceof BudgetError) || requested !== "auto") throw error;
    console.warn(`! ${error.message}\n! Falling back to the $0 dry run.`);
    engine = chooseDryrunEngine();
    meta = await generateReelAudio(spec, engine);
  }
  results.push(meta);
  const flagOut = meta.durationSec < 25 || meta.durationSec > 30.2 ? "  ← outside 25–30 s" : "";
  console.log(`  ${spec.id.padEnd(36)} ${meta.mode.padEnd(10)} ${meta.durationSec.toFixed(2)} s · tempo ${meta.tempo.toFixed(2)} · ${meta.beeps.length} beeps · ${meta.sfx.length} sfx · $${meta.usd.toFixed(4)} · ${((Date.now() - started) / 1000).toFixed(1)} s${flagOut}`);
}
console.log(`done · spend this run $${results.reduce((s, m) => s + m.usd, 0).toFixed(4)} · audio in remotion/public/viral/<id>/`);
