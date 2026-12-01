// Educational Motion Compiler render CLI. Bundles once, then renders contact-sheet stills or MP4s for the
// whitelisted lesson compositions. Everything runs locally; no network or paid service is involved.
//
//   node scripts/motion.mjs stills [lessonId...]          → <media>/qa/<id>/frame-<n>.png
//   node scripts/motion.mjs render [lessonId...] [--scale=0.5] → <media>/<id>.mp4 + .vtt + .txt + .jpg + manifest.json
//
// <media> is CAPX_MEDIA_DIR or ../outputs/capx-media (gitignored). Set REMOTION_BROWSER to a Chrome headless shell.
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildLesson, LESSON_IDS } from "../../app/src/capx/motion/lessons.ts";
import { contentHash, durationInFrames, sceneStarts, toVtt, transcript, validateLesson } from "../../app/src/capx/motion/spec.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const media = resolve(process.env.CAPX_MEDIA_DIR ?? join(root, "..", "outputs", "capx-media"));
const [mode = "stills", ...rest] = process.argv.slice(2);
const flags = Object.fromEntries(rest.filter((arg) => arg.startsWith("--")).map((arg) => arg.slice(2).split("=")));
const ids = rest.filter((arg) => !arg.startsWith("--"));
// render-spec <file.json>: any validated MotionLessonSpec (for example a reviewed A9 draft) through the generic
// MotionLesson composition. Store each content-addressed draft privately until the exact spec is approved and published.
if (mode === "render-spec") {
  const { readFile: read } = await import("node:fs/promises");
  const spec = JSON.parse(await read(resolve(ids[0]), "utf8"));
  const checked = validateLesson(spec);
  if (!checked.ok) throw new Error(`Spec rejected:\n${checked.errors.join("\n")}`);
  const serveUrl = await bundle({ entryPoint: join(root, "src", "index.ts"), onProgress: () => {} });
  const browser = [process.env.REMOTION_BROWSER, "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell"].filter(Boolean).find((path) => existsSync(path)) ?? null;
  const comp = await selectComposition({ serveUrl, id: "MotionLesson", inputProps: { spec }, browserExecutable: browser, chromiumOptions: { gl: "swiftshader" } });
  const specHash = contentHash(spec);
  const dir = join(media, "drafts", spec.id);
  await mkdir(dir, { recursive: true });
  const staging = join(dir, specHash + "." + randomUUID());
  const stagingVideo = staging + ".partial.mp4";
  const stagingManifest = staging + ".partial.json";
  try {
    await renderMedia({ composition: comp, serveUrl, codec: "h264", crf: 20, outputLocation: stagingVideo, inputProps: { spec }, browserExecutable: browser,
      chromiumOptions: { gl: "swiftshader" }, scale: Number(flags.scale ?? 1), concurrency: Number(flags.concurrency ?? 3),
      pixelFormat: "yuv420p", imageFormat: "jpeg", jpegQuality: 92 });
    const probe = JSON.parse(execFileSync(process.env.FFPROBE_PATH || "ffprobe",
      ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", stagingVideo], { encoding: "utf8" }));
    const video = probe.streams.find(stream => stream.codec_type === "video");
    const durationSeconds = Number(probe.format.duration);
    if (!video || video.codec_name !== "h264" || !Number.isFinite(durationSeconds) ||
        Math.abs(durationSeconds - durationInFrames(spec) / spec.fps) > 0.25) throw new Error("The rendered video differs from the validated lesson timeline.");
    const bytes = await readFile(stagingVideo);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const output = join(dir, specHash + "." + sha256 + ".mp4");
    const manifest = {
      schema: "capable.motion-render/1", spec, specHash, codec: video.codec_name, width: video.width, height: video.height,
      durationSeconds, sizeBytes: bytes.length, sha256, renderedAt: new Date().toISOString(),
    };
    await writeFile(stagingManifest, JSON.stringify(manifest, null, 2) + "\n");
    await writeFile(join(dir, specHash + ".vtt"), toVtt(spec));
    await writeFile(join(dir, specHash + ".txt"), transcript(spec) + "\n");
    await rename(stagingVideo, output);
    await rename(stagingManifest, join(dir, specHash + ".json"));
    console.log(`${spec.id}: ${video.width}x${video.height} ${video.codec_name} ${durationSeconds.toFixed(2)}s → ${output}`);
  } finally {
    await Promise.all([rm(stagingVideo, { force: true }), rm(stagingManifest, { force: true })]);
  }
  process.exit(0);
}
const lessons = (ids.length ? ids : LESSON_IDS).map((id) => {
  if (!LESSON_IDS.includes(id)) throw new Error(`Unknown lesson ${id}`);
  const spec = buildLesson(id);
  const checked = validateLesson(spec);
  if (!checked.ok) throw new Error(`${id} failed validation:\n${checked.errors.join("\n")}`);
  return spec;
});
const candidates = [process.env.REMOTION_BROWSER, "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell"].filter(Boolean);
const browserExecutable = candidates.find((path) => existsSync(path)) ?? null;
const chromiumOptions = { gl: "swiftshader" };

console.log(`Bundling Remotion project…`);
const serveUrl = await bundle({ entryPoint: join(root, "src", "index.ts"), onProgress: () => {} });

async function composition(spec) {
  return selectComposition({ serveUrl, id: spec.id, inputProps: { spec }, browserExecutable, chromiumOptions });
}

if (mode === "stills") {
  for (const spec of lessons) {
    const comp = await composition(spec);
    const dir = join(media, "qa", spec.id);
    await mkdir(dir, { recursive: true });
    const starts = sceneStarts(spec);
    // Representative frames: mid-scene, late-scene and the prediction reveal of each scene.
    const frames = spec.scenes.flatMap((scene, i) => {
      const s = starts[i];
      const picks = [s + Math.round(scene.durationInFrames * 0.45), s + scene.durationInFrames - 20];
      if (scene.component === "prediction") picks.unshift(s + scene.props.thinkFrames - 10);
      return picks;
    });
    const scale = Number(flags.scale ?? 0.5);
    for (const frame of frames) {
      await renderStill({ composition: comp, serveUrl, output: join(dir, `frame-${String(frame).padStart(5, "0")}.png`), frame, inputProps: { spec }, browserExecutable, chromiumOptions, scale });
    }
    console.log(`${spec.id}: ${frames.length} stills → ${dir}`);
  }
} else if (mode === "render") {
  await mkdir(media, { recursive: true });
  const manifestPath = join(media, "manifest.json");
  const manifest = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, "utf8")) : { schema: "capable.motion-media/1", items: {} };
  for (const spec of lessons) {
    const comp = await composition(spec);
    const scale = Number(flags.scale ?? 1);
    const output = join(media, `${spec.id}.mp4`);
    const temp = output + ".partial.mp4";
    const started = Date.now();
    let last = -1;
    await renderMedia({ composition: comp, serveUrl, codec: "h264", crf: 20, outputLocation: temp, inputProps: { spec }, browserExecutable, chromiumOptions, scale,
      concurrency: Number(flags.concurrency ?? 3), pixelFormat: "yuv420p", imageFormat: "jpeg", jpegQuality: 92,
      onProgress: ({ progress }) => { const pct = Math.floor(progress * 10); if (pct !== last) { last = pct; process.stdout.write(`${spec.id} ${pct * 10}%\n`) } } });
    await rename(temp, output);
    await writeFile(join(media, `${spec.id}.vtt`), toVtt(spec));
    await writeFile(join(media, `${spec.id}.txt`), transcript(spec) + "\n");
    const poster = join(media, `${spec.id}.jpg`);
    const posterFrame = sceneStarts(spec)[1] + Math.round(spec.scenes[1].durationInFrames * 0.6);
    await renderStill({ composition: comp, serveUrl, output: poster, frame: posterFrame, inputProps: { spec }, browserExecutable, chromiumOptions, scale: 0.5, imageFormat: "jpeg", jpegQuality: 82 });
    const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", output], { encoding: "utf8" }));
    const video = probe.streams.find((stream) => stream.codec_type === "video");
    const bytes = await readFile(output);
    manifest.items[spec.id] = {
      id: spec.id, version: spec.version, kind: spec.kind, title: spec.title, aspect: spec.aspect, locale: spec.locale,
      binding: spec.binding, reviewTopic: spec.reviewTopic, misconceptionIds: spec.misconceptionIds,
      specHash: contentHash(spec), durationFrames: durationInFrames(spec), durationSeconds: Number(probe.format.duration),
      codec: video.codec_name, width: video.width, height: video.height, fps: video.r_frame_rate, sizeBytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"), files: { video: `${spec.id}.mp4`, captions: `${spec.id}.vtt`, transcript: `${spec.id}.txt`, poster: `${spec.id}.jpg` },
      narration: spec.narration.mode, captions: "WebVTT from spec", reviewStatus: spec.provenance.reviewStatus, reviewer: spec.provenance.reviewer,
      origin: spec.provenance.origin, renderedAt: new Date().toISOString(), renderSeconds: Math.round((Date.now() - started) / 1000), renderer: "remotion 4.0.546 (local)",
    };
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
    console.log(`${spec.id}: ${video.width}x${video.height} ${video.codec_name} ${Number(probe.format.duration).toFixed(2)}s ${(bytes.length / 1e6).toFixed(1)} MB in ${manifest.items[spec.id].renderSeconds}s`);
  }
} else {
  throw new Error("Use stills or render.");
}
