// Visual QA before any batch render: 9 evenly spaced stills of a viral reel stitched into a 3×3 contact sheet.
//
//   node scripts/render_contact_sheet.mjs [id ...|--all] [--frames=30,120] [--beeps] [--scale=0.5]
//   → remotion/out/qa/<id>/f-NN.jpg, remotion/out/qa_contact_sheet_<id>.jpg
//     (the default reel, pay-01-cumulative-refunds, is also copied to remotion/out/qa_contact_sheet.jpg)
//
// Look for: no black canvases, lit faces, readable captions, the CENSORED bar during beeps, clean 9:16 framing.
// --beeps adds one still in the middle of every beeped word (beep-N.jpg next to the stills). One bundle serves all ids.
import { renderStill } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { VIRAL_REEL_IDS } from "../src/viral-reels/specs/index.ts";
import { ROOT, args, browserExecutable, chromiumOptions, composition, makeBundle } from "./viral_lib.mjs";

const DEFAULT = "pay-01-cumulative-refunds";
const { flags, rest } = args();
const ids = flags.all ? VIRAL_REEL_IDS : rest.length ? rest : [DEFAULT];
const scale = Number(flags.scale ?? 0.5);
const started = Date.now();
const serveUrl = await makeBundle();

for (const id of ids) {
  const t0 = Date.now();
  const out = join(ROOT, "out", "qa", id);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const comp = await composition(serveUrl, id);
  const n = comp.durationInFrames;
  const frames = flags.frames ? flags.frames.split(",").map(Number) : Array.from({ length: 9 }, (_, i) => Math.round(n * (0.04 + (0.92 * i) / 8)));
  const data = comp.props.data;
  const beeps = data.words.filter((w) => w.isBeep).map((w) => Math.round(((w.startSec + w.endSec) / 2) * 30));
  const still = (frame, file) => renderStill({ composition: comp, serveUrl, frame, output: file, inputProps: comp.props, imageFormat: "jpeg", jpegQuality: 88, scale, chromiumOptions, browserExecutable });
  for (const [i, frame] of frames.entries()) await still(frame, join(out, `f-${String(i).padStart(2, "0")}.jpg`));
  if (flags.beeps) for (const [i, frame] of beeps.entries()) await still(frame, join(out, `beep-${i}.jpg`));
  if (!flags.frames) {
    const sheet = join(ROOT, "out", `qa_contact_sheet_${id}.jpg`);
    execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-i", join(out, "f-%02d.jpg"), "-vf", "scale=360:640,tile=3x3:padding=6:color=0x070A12", "-frames:v", "1", "-q:v", "3", sheet]);
    if (id === DEFAULT) copyFileSync(sheet, join(ROOT, "out", "qa_contact_sheet.jpg"));
  }
  console.log(`  ${id.padEnd(36)} ${frames.length + (flags.beeps ? beeps.length : 0)} stills · ${n} frames · ${data.meta.mode} audio · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)} s → remotion/out/qa_contact_sheet_<id>.jpg`);
