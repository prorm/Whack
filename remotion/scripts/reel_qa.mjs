// Layer A reel QA. Hard gates only; any failure exits non-zero.
//
//   node scripts/reel_qa.mjs <golden-id | spec.json> [--concept=<id> --misconception=<id> --format=<f> --tone=<n>]
//        [--video=<mp4>] [--require-audio] [--narration=<word-timings.json>]
//   node scripts/reel_qa.mjs --selftest      renders deliberately broken reels and asserts the gates reject them
//
// Writes <media>/reels/qa-reports/<specId>/<specHash>.json with every gate, the measured layout boxes and a contact sheet.
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { alignmentGate, audioGates, layoutGates, staticGates } from "../../app/src/capx/motion/qa.ts";
import { GOLDEN_CONCEPT, GOLDEN_MISCONCEPTION, GOLDEN_REELS, refundPovReel } from "../../app/src/capx/motion/reels.ts";
import { captionCues, contentHash, durationInFrames, sceneStarts } from "../../app/src/capx/motion/spec.ts";
import { sidecarFor } from "../../app/src/capx/motion/variants.ts";
import { loadEnvironment } from "../../scripts/capx/platform/config.mjs";

loadEnvironment();
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const media = resolve(process.env.CAPX_MEDIA_DIR ?? join(root, "..", "outputs", "capx-media"));
const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((arg) => arg.startsWith("--")).map((arg) => { const [k, v = "1"] = arg.slice(2).split("="); return [k, v] }));
const browserExecutable = [process.env.REMOTION_BROWSER, "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell"].filter(Boolean).find((path) => existsSync(path)) ?? null;
const chromiumOptions = { gl: "swiftshader" };
let serveUrl;

async function serve() {
  serveUrl ??= await bundle({ entryPoint: join(root, "src", "index.ts"), onProgress: () => {} });
  return serveUrl;
}

function frameSample(spec) {
  const starts = sceneStarts(spec);
  const picks = new Set();
  spec.scenes.forEach((scene, i) => {
    for (const at of [0.35, 0.7, 0.95]) picks.add(starts[i] + Math.min(scene.durationInFrames - 1, Math.round(scene.durationInFrames * at)));
    if (scene.component === "prediction") picks.add(starts[i] + scene.props.thinkFrames + 40);
  });
  return [...picks].sort((a, b) => a - b);
}

async function measureLayout(spec, dir, { reduced = false, wordTimings } = {}) {
  const url = await serve();
  const inputProps = { spec, qa: true, reducedMotion: reduced, wordTimings };
  const comp = await selectComposition({ serveUrl: url, id: "MotionLesson", inputProps, browserExecutable, chromiumOptions });
  const frames = [];
  for (const frame of frameSample(spec)) {
    let report = null;
    await renderStill({ composition: comp, serveUrl: url, frame, inputProps, browserExecutable, chromiumOptions, scale: 0.5,
      output: join(dir, `${reduced ? "reduced" : "frame"}-${String(frame).padStart(5, "0")}.png`),
      onBrowserLog: (log) => { if (log.text.startsWith("CAPX_QA ")) report = JSON.parse(log.text.slice(8)) } });
    if (!report) throw new Error(`The layout probe did not report frame ${frame}.`);
    frames.push(report);
  }
  return frames;
}

function contactSheet(dir, frames) {
    const files = frames.slice(0, 24).map(({ frame }) => `frame-${String(frame).padStart(5, "0")}.png`);
    const columns = Math.min(6, files.length);
    execFileSync(process.env.FFMPEG_PATH || "ffmpeg", ["-loglevel", "error", "-y", ...files.flatMap((name) => ["-i", join(dir, name)]), "-filter_complex",
      `${files.map((_, i) => `[${i}:v]scale=270:-1[v${i}]`).join(";")};${files.map((_, i) => `[v${i}]`).join("")}xstack=inputs=${files.length}:layout=${files.map((_, i) => `${(i % columns) * 270}_${Math.floor(i / columns) * 480}`).join("|")}:fill=black`,
      join(dir, "contact.png")]);
    return join(dir, "contact.png");
}

function measureAudio(video) {
  if (!video) return { hasAudio: false, integratedLufs: null, truePeakDb: null };
  const probe = JSON.parse(execFileSync(process.env.FFPROBE_PATH || "ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", video], { encoding: "utf8" }));
  if (!probe.streams.some((stream) => stream.codec_type === "audio")) return { hasAudio: false, integratedLufs: null, truePeakDb: null };
  const run = spawnSync(process.env.FFMPEG_PATH || "ffmpeg", ["-hide_banner", "-nostats", "-i", video, "-filter_complex", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8" });
  const text = run.stderr ?? "";
  const integrated = text.match(/Integrated loudness:\s*I:\s*(-?[\d.]+) LUFS/);
  const peak = text.match(/True peak:\s*Peak:\s*(-?[\d.]+|-inf) dBFS/);
  return { hasAudio: true, integratedLufs: integrated ? Number(integrated[1]) : null, truePeakDb: peak && peak[1] !== "-inf" ? Number(peak[1]) : null };
}

export async function qa(spec, meta, options = {}) {
  const sidecar = meta ? sidecarFor(spec, meta) : null;
  const gates = staticGates(spec, sidecar);
  const specHash = contentHash(spec);
  const id = /^[a-z0-9][a-z0-9-]{2,79}$/u.test(spec.id) ? spec.id : "invalid-spec";
  const dir = join(media, "reels", "qa-reports", id, specHash.slice(0, 16));
  // Keep the previously verified preview available while the narrated render is inspected.
  const voiceDir = join(dir, "narrated");
  const work = options.requireAudio ? voiceDir : dir;
  await mkdir(work, { recursive: true });
  const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const timing = options.narration ? await readFile(options.narration) : null;
  const words = timing ? JSON.parse(timing).words : null;
  let frames = [];
  if (gates[0].ok) {
    frames = await measureLayout(spec, work, { wordTimings: words ?? undefined });
    gates.push(...layoutGates(frames));
    try {
      await measureLayout(spec, work, { reduced: true, wordTimings: words ?? undefined });
      gates.push({ id: "reduced-motion-render", ok: true, detail: `Rendered ${frameSample(spec).length} reduced-motion frames.`, applicable: true });
    } catch (error) {
      gates.push({ id: "reduced-motion-render", ok: false, detail: String(error.message).slice(0, 200), applicable: true });
    }
  }
  const required = options.requireAudio || spec.narration.mode !== "silent-captions";
  gates.push(...audioGates(measureAudio(options.video), required));
  gates.push(required && !words?.length
    ? { id: "caption-narration-alignment", ok: false, detail: "Narration requires aligned word timings.", applicable: true }
    : alignmentGate(captionCues(spec, { narrateKinetic: Boolean(words) }), words));
  const contact = frames.length ? contactSheet(work, frames) : null;
  const report = { schema: "capable.reel-qa/1", layer: "A", specId: spec.id, specHash, origin: spec.provenance.origin, model: spec.provenance.model,
    sidecar, ok: gates.every((item) => item.ok), gates, contactSheet: contact, frames: frames.map(({ frame, boxes }) => ({ frame, boxes: boxes.length })),
    durationSeconds: durationInFrames(spec) / spec.fps, video: options.video ?? null,
    videoSha256: options.video ? hash(await readFile(options.video)) : null, timingSha256: timing ? hash(timing) : null, checkedAt: new Date().toISOString() };
  const reportPath = join(dir, options.requireAudio ? "voice-report.json" : "report.json");
  await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
  await writeFile(join(work, "layout.json"), JSON.stringify(frames, null, 2) + "\n");
  return { ...report, reportPath };
}

function print(report) {
  console.log(`\n${report.ok ? "PASS" : "FAIL"} ${report.specId} (${report.specHash.slice(0, 12)})`);
  for (const item of report.gates) console.log(`  ${item.applicable === false ? "n/a " : item.ok ? "ok  " : "FAIL"} ${item.id}: ${item.detail}`);
  console.log(`  report → ${report.reportPath}${report.contactSheet ? `\n  contact sheet → ${report.contactSheet}` : ""}`);
}

if (flags.selftest) {
  // Deliberately broken reels. Each must be rejected by the named gate.
  const golden = { conceptId: GOLDEN_CONCEPT, misconceptionId: GOLDEN_MISCONCEPTION, format: "pov", toneLevel: 1 };
  const base = refundPovReel();
  const cases = [];
  const longWord = structuredClone(base); longWord.id = "selftest-clipped-caption";
  longWord.scenes[0].props.text = "Refunds" + "x".repeat(60) + " " + "add up."; longWord.scenes[0].props.emphasis = [];
  cases.push(["clipped or off-screen kinetic caption", longWord, golden, {}, ["layout-safe-area"]]);
  const silent = structuredClone(base); silent.id = "selftest-silent";
  const silentVideo = (await readdir(join(media, "reels", "reel-refunds-pov"))).find((name) => name.endsWith(".mp4"));
  cases.push(["silent when narration is required", silent, golden, { requireAudio: true, video: silentVideo ? join(media, "reels", "reel-refunds-pov", silentVideo) : undefined }, ["audio-present"]]);
  const money = structuredClone(base); money.id = "selftest-literal-money"; money.scenes[1].props.messages[1].text = "Customer got ₹700 back on a ₹640 order.";
  cases.push(["literal money (factually unbound)", money, golden, {}, ["validator"]]);
  const wrongFact = structuredClone(base); wrongFact.id = "selftest-wrong-fact"; wrongFact.facts.refund.overRefund = "₹1";
  cases.push(["fact that disagrees with the simulator", wrongFact, golden, {}, ["validator"]]);
  const long = structuredClone(base); long.id = "selftest-over-long"; long.scenes.push({ ...structuredClone(long.scenes[2]), id: "again", durationInFrames: 300 });
  cases.push(["over-long reel", long, golden, {}, ["validator"]]);
  const rude = structuredClone(base); rude.id = "selftest-tone"; rude.scenes[1].props.messages[3].text = "You are so stupid if you missed this.";
  cases.push(["insults the learner", rude, golden, {}, ["tone-lint"]]);
  const untrusted = structuredClone(base); untrusted.id = "selftest-untrusted"; untrusted.scenes[0].component = "iframe-embed";
  cases.push(["untrusted component", untrusted, golden, {}, ["validator"]]);
  const malformed = structuredClone(base); malformed.id = "selftest-malformed"; delete malformed.scenes[0].props.style;
  cases.push(["malformed props", malformed, golden, {}, ["validator"]]);
  const wrongConcept = structuredClone(base); wrongConcept.id = "selftest-wrong-misconception";
  cases.push(["assigned to the wrong misconception", wrongConcept, { ...golden, misconceptionId: "mc.visible-tests-are-proof" }, {}, ["concept-and-misconception"]]);
  const results = [];
  for (const [label, spec, meta, options, expected] of cases) {
    const report = await qa(spec, meta, options);
    const failed = report.gates.filter((item) => !item.ok).map((item) => item.id);
    const ok = !report.ok && expected.every((id) => failed.includes(id));
    results.push({ label, expected, failed, ok });
    console.log(`${ok ? "rejected as expected" : "NOT REJECTED"}: ${label} → failed ${failed.join(", ") || "nothing"}`);
  }
  await mkdir(join(media, "reels", "qa-reports"), { recursive: true });
  await writeFile(join(media, "reels", "qa-reports", "selftest.json"), JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2) + "\n");
  process.exit(results.every((item) => item.ok) ? 0 : 1);
}

const target = args.find((arg) => !arg.startsWith("--"));
if (!target) throw new Error("Name a golden reel id or a spec JSON file, or pass --selftest.");
const golden = Object.hasOwn(GOLDEN_REELS, target) ? GOLDEN_REELS[target] : null;
const spec = golden ? golden.build() : JSON.parse(await readFile(resolve(target), "utf8"));
const meta = golden ? { conceptId: GOLDEN_CONCEPT, misconceptionId: GOLDEN_MISCONCEPTION, format: golden.format, toneLevel: golden.toneLevel }
  : flags.concept ? { conceptId: flags.concept, misconceptionId: flags.misconception, format: flags.format, toneLevel: Number(flags.tone ?? 0) } : null;
let video = flags.video;
if (!video && golden) {
  const dir = join(media, "reels", spec.id);
  const name = existsSync(dir) ? (await readdir(dir)).find((file) => file.startsWith(contentHash(spec)) && file.endsWith(".mp4") && !file.includes(".reduced.")) : null;
  video = name ? join(dir, name) : undefined;
}
const report = await qa(spec, meta, { video, requireAudio: Boolean(flags["require-audio"]), narration: flags.narration });
print(report);
if (report.contactSheet && video) await copyFile(report.contactSheet, join(dirname(video), `${report.specHash}.contact.png`)).catch(() => {});
process.exit(report.ok ? 0 : 1);
