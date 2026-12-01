// Reel render CLI (local Remotion only, no network, no paid service).
//
//   node scripts/reel.mjs stills <id|spec.json>... [--reduced] [--scale=0.5]
//       → <media>/reels/qa/<id>[-reduced]/frame-<n>.png and contact.png (a sampled contact sheet)
//   node scripts/reel.mjs render <id|spec.json>... [--reduced]
//       → <media>/reels/<id>/<specHash>[.reduced].<sha256>.mp4 + .json manifest + .vtt + .txt + poster .jpg
//
// <id> is a golden reel id (reel-refunds-clean, -roast, -pov) or a path to a validated MotionLessonSpec JSON file.
// <media> is CAPX_MEDIA_DIR or ../outputs/capx-media. Set REMOTION_BROWSER to a local Chrome headless shell.
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GOLDEN_REELS } from "../../app/src/capx/motion/reels.ts";
import { contentHash, durationInFrames, sceneStarts, toVtt, transcript, validateLesson } from "../../app/src/capx/motion/spec.ts";
import { loadEnvironment } from "../../scripts/capx/platform/config.mjs";

loadEnvironment();
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const media = resolve(process.env.CAPX_MEDIA_DIR ?? join(root, "..", "outputs", "capx-media"));
const [mode = "stills", ...rest] = process.argv.slice(2);
const flags = Object.fromEntries(rest.filter((arg) => arg.startsWith("--")).map((arg) => { const [k, v = "1"] = arg.slice(2).split("="); return [k, v] }));
const reduced = flags.reduced === "1";
const targets = rest.filter((arg) => !arg.startsWith("--"));
if (!targets.length) throw new Error("Name at least one golden reel id or spec JSON file.");
const timedRender = mode === "timed";
if (timedRender && (targets.length !== 1 || !flags.timings || !flags.output)) throw new Error("Timed render needs one spec, --timings=FILE and --output=FILE.");
const wordTimings = timedRender ? JSON.parse(await readFile(resolve(flags.timings), "utf8")).words : undefined;
if (timedRender && (!Array.isArray(wordTimings) || !wordTimings.length)) throw new Error("The timed render needs aligned narration words.");

async function load(target) {
  const spec = Object.hasOwn(GOLDEN_REELS, target) ? GOLDEN_REELS[target].build() : JSON.parse(await readFile(resolve(target), "utf8"));
  const checked = validateLesson(spec);
  if (!checked.ok) throw new Error(`${target} failed validation:\n${checked.errors.join("\n")}`);
  return spec;
}

const browserExecutable = [process.env.REMOTION_BROWSER, "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell"].filter(Boolean).find((path) => existsSync(path)) ?? null;
const chromiumOptions = { gl: "swiftshader" };
console.log("Bundling Remotion project…");
const serveUrl = await bundle({ entryPoint: join(root, "src", "index.ts"), onProgress: () => {} });
const props = (spec) => ({ spec, reducedMotion: reduced, wordTimings });
const render = (comp, spec, outputLocation) => renderMedia({ composition: comp, serveUrl, codec: "h264", crf: 20, outputLocation,
  inputProps: props(spec), browserExecutable, chromiumOptions, scale: Number(flags.scale ?? 1), concurrency: Number(flags.concurrency ?? 3),
  pixelFormat: "yuv420p", imageFormat: "jpeg", jpegQuality: 92 });

/** Frames worth looking at: the hook at 1 s and 2.9 s, then early, middle and late in every scene, and each prediction reveal. */
export function sampleFrames(spec) {
  const starts = sceneStarts(spec);
  const picks = new Set([30, 87]);
  spec.scenes.forEach((scene, i) => {
    const s = starts[i], d = scene.durationInFrames;
    for (const at of [0.22, 0.5, 0.82]) picks.add(s + Math.round(d * at));
    if (scene.component === "prediction") picks.add(s + scene.props.thinkFrames + 30);
    if (scene.component === "counterfactual") picks.add(s + Math.round(d * 0.4));
  });
  return [...picks].filter((frame) => frame < durationInFrames(spec)).sort((a, b) => a - b);
}

for (const target of targets) {
  const spec = await load(target);
  const comp = await selectComposition({ serveUrl, id: "MotionLesson", inputProps: props(spec), browserExecutable, chromiumOptions });
  const specHash = contentHash(spec);
  if (timedRender) {
    await render(comp, spec, resolve(flags.output));
  } else if (mode === "stills") {
    const dir = join(media, "reels", "qa", spec.id + (reduced ? "-reduced" : ""));
    await mkdir(dir, { recursive: true });
    const frames = sampleFrames(spec);
    const scale = Number(flags.scale ?? 0.5);
    for (const frame of frames) {
      await renderStill({ composition: comp, serveUrl, output: join(dir, `frame-${String(frame).padStart(5, "0")}.png`), frame, inputProps: props(spec), browserExecutable, chromiumOptions, scale });
    }
    // Contact sheet: up to 18 frames, 6 per row, in frame order (frames.json lists the frame numbers).
    const files = frames.slice(0, 24).map((frame) => `frame-${String(frame).padStart(5, "0")}.png`);
    const columns = Math.min(6, files.length);
    const inputs = files.flatMap((name) => ["-i", join(dir, name)]);
    const labelled = files.map((name, i) => `[${i}:v]scale=270:-1[v${i}]`).join(";");
    const layout = files.map((_, i) => `${(i % columns) * 270}_${Math.floor(i / columns) * 480}`).join("|");
    execFileSync(process.env.FFMPEG_PATH || "ffmpeg", ["-loglevel", "error", "-y", ...inputs, "-filter_complex",
      `${labelled};${files.map((_, i) => `[v${i}]`).join("")}xstack=inputs=${files.length}:layout=${layout}:fill=black`, join(dir, "contact.png")]);
    await writeFile(join(dir, "frames.json"), JSON.stringify({ specId: spec.id, specHash, reduced, frames }, null, 2) + "\n");
    console.log(`${spec.id}${reduced ? " (reduced motion)" : ""}: ${frames.length} stills + contact sheet → ${dir}`);
  } else if (mode === "render") {
    const dir = join(media, "reels", spec.id);
    await mkdir(dir, { recursive: true });
    const base = specHash + (reduced ? ".reduced" : "");
    const staging = join(dir, `${base}.${randomUUID()}.partial.mp4`);
    try {
      await render(comp, spec, staging);
      const probe = JSON.parse(execFileSync(process.env.FFPROBE_PATH || "ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", staging], { encoding: "utf8" }));
      const video = probe.streams.find((stream) => stream.codec_type === "video");
      const durationSeconds = Number(probe.format.duration);
      if (!video || video.codec_name !== "h264" || Math.abs(durationSeconds - durationInFrames(spec) / spec.fps) > 0.25) throw new Error("The render differs from the validated timeline.");
      const bytes = await readFile(staging);
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      const video_name = `${base}.${sha256}.mp4`;
      await rename(staging, join(dir, video_name));
      const posterFrame = sceneStarts(spec)[1] + Math.round(spec.scenes[1].durationInFrames * 0.5);
      await renderStill({ composition: comp, serveUrl, output: join(dir, `${base}.jpg`), frame: posterFrame, inputProps: props(spec), browserExecutable, chromiumOptions, scale: 0.5, imageFormat: "jpeg", jpegQuality: 82 });
      await writeFile(join(dir, `${specHash}.vtt`), toVtt(spec));
      await writeFile(join(dir, `${specHash}.txt`), transcript(spec) + "\n");
      const manifest = { schema: "capable.reel-render/1", specId: spec.id, specHash, reduced, origin: spec.provenance.origin, model: spec.provenance.model,
        promptVersion: spec.provenance.promptVersion, codec: video.codec_name, width: video.width, height: video.height, fps: video.r_frame_rate, durationSeconds,
        sizeBytes: bytes.length, sha256, files: { video: video_name, poster: `${base}.jpg`, captions: `${specHash}.vtt`, transcript: `${specHash}.txt` },
        narration: null, renderer: "remotion 4.0.546 (local)", renderedAt: new Date().toISOString() };
      await writeFile(join(dir, `${base}.json`), JSON.stringify(manifest, null, 2) + "\n");
      console.log(`${spec.id}${reduced ? " (reduced)" : ""}: ${video.width}x${video.height} ${durationSeconds.toFixed(2)}s ${(bytes.length / 1e6).toFixed(1)} MB → ${join(dir, video_name)}`);
    } finally {
      await rm(staging, { force: true });
    }
  } else throw new Error("Use stills or render.");
}
