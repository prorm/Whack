// Render the viral payments reels to app/public/reels/ and refresh app/public/reels/manifest.json.
//
//   node scripts/render_viral.mjs [id ...|--all] [--concurrency=4] [--crf=23] [--max-mb=4]
//
// One bundle serves every reel. Each MP4 is H.264 + AAC, 1080x1920 @ 30 fps. A file over --max-mb is re-encoded
// two-pass to a bitrate that fits. Also writes <id>.jpg (poster) and <id>.vtt (captions). Reels not rendered yet stay
// in the manifest with "src": null so the app can fall back to the interactive reel.
import { renderMedia, renderStill } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { VIRAL_REELS, VIRAL_REEL_IDS } from "../src/viral-reels/specs/index.ts";
import { toVtt } from "../src/viral-reels/engine/timeline.ts";
import { REPO, ROOT, args, browserExecutable, chromiumOptions, composition, makeBundle } from "./viral_lib.mjs";
import { checkSpec } from "./viral_check.mjs";

const { flags, rest } = args();
const ids = flags.all || !rest.length ? VIRAL_REEL_IDS : rest;
const concurrency = Number(flags.concurrency ?? 4);
const crf = Number(flags.crf ?? 23);
const maxBytes = Number(flags["max-mb"] ?? 4) * 1000 * 1000;
const PUBLIC = join(REPO, "app", "public", "reels");
const WORK = join(ROOT, "out", "viral");
mkdirSync(PUBLIC, { recursive: true });
mkdirSync(WORK, { recursive: true });

const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const probeSeconds = (path) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]).toString().trim());

function shrink(input, output, seconds) {
  const kbps = Math.max(450, Math.floor(((maxBytes * 0.94 * 8) / seconds - 128_000) / 1000));
  const log = join(tmpdir(), `viral-2pass-${Date.now()}`);
  const common = ["-y", "-hide_banner", "-loglevel", "error", "-i", input, "-c:v", "libx264", "-preset", "slow", "-b:v", `${kbps}k`, "-pix_fmt", "yuv420p", "-passlogfile", log];
  execFileSync("ffmpeg", [...common, "-pass", "1", "-an", "-f", "mp4", process.platform === "win32" ? "NUL" : "/dev/null"]);
  execFileSync("ffmpeg", [...common, "-pass", "2", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", output]);
  for (const ext of ["-0.log", "-0.log.mbtree"]) rmSync(log + ext, { force: true });
  return kbps;
}

const started = Date.now();
const serveUrl = await makeBundle();
const results = {};
for (const id of ids) {
  const spec = VIRAL_REELS.find((r) => r.id === id);
  if (!spec) throw new Error(`Unknown reel ${id}`);
  const comp = await composition(serveUrl, id);
  const data = comp.props.data;
  checkSpec(spec, data.words, data.meta.speechEndSec);
  const raw = join(WORK, `${id}.raw.mp4`);
  const t0 = Date.now();
  let last = -1;
  await renderMedia({
    composition: comp, serveUrl, codec: "h264", crf, pixelFormat: "yuv420p", audioCodec: "aac", audioBitrate: "128k", imageFormat: "jpeg", jpegQuality: 92,
    outputLocation: raw, inputProps: comp.props, concurrency, chromiumOptions, browserExecutable,
    onProgress: ({ progress }) => { const p = Math.floor(progress * 10); if (p !== last) { last = p; process.stdout.write(`\r  ${id} ${p * 10}%   `); } },
  });
  const renderSeconds = (Date.now() - t0) / 1000;
  const seconds = probeSeconds(raw);
  const final = join(PUBLIC, `${id}.mp4`);
  let reencodedKbps = null;
  if (statSync(raw).size > maxBytes) reencodedKbps = shrink(raw, final, seconds);
  else execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-i", raw, "-c", "copy", "-movflags", "+faststart", final]);
  // Poster: the first impact stamp (or 1.5 s), so the thumbnail already shows the joke.
  const posterFrame = Math.round(Math.min(comp.durationInFrames - 1, 1.5 * 30));
  await renderStill({ composition: comp, serveUrl, frame: posterFrame, output: join(PUBLIC, `${id}.jpg`), inputProps: comp.props, imageFormat: "jpeg", jpegQuality: 80, scale: 0.5, chromiumOptions, browserExecutable });
  writeFileSync(join(PUBLIC, `${id}.vtt`), toVtt(data.words));
  const bytes = statSync(final).size;
  results[id] = { renderSeconds, bytes, seconds, mode: data.meta.mode, voices: data.meta.voices, reencodedKbps };
  process.stdout.write(`\r  ${id.padEnd(36)} ${renderSeconds.toFixed(1).padStart(6)} s render · ${(bytes / 1e6).toFixed(2)} MB · ${seconds.toFixed(2)} s · ${data.meta.mode} voice${reencodedKbps ? ` · re-encoded ${reencodedKbps} kbps` : ""}\n`);
}

// Manifest: every reel, rendered or not. Rendered entries keep their numbers from earlier runs.
const manifestPath = join(PUBLIC, "manifest.json");
const previous = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : { reels: [] };
const manifest = {
  version: 1,
  generatedAt: new Date().toISOString(),
  note: "Viral cuts for the payments and ML courses (revision only). Watching awards nothing; the transfer question is practice. Every person and company is fictional (PAYLANE DEMO).",
  reels: VIRAL_REELS.map((spec) => {
    const file = join(PUBLIC, `${spec.id}.mp4`);
    const old = previous.reels?.find((r) => r.id === spec.id);
    const fresh = results[spec.id];
    const rendered = existsSync(file);
    const audio = join(ROOT, "public", "viral", spec.id, "meta.json");
    const meta = existsSync(audio) ? JSON.parse(readFileSync(audio, "utf8")) : null;
    return {
      id: spec.id, course: spec.course ?? "payments", title: spec.title, conceptId: spec.conceptId, registryConcept: spec.registryConcept,
      misconceptions: spec.misconceptions, registryMisconceptions: spec.registryMisconceptions, style: spec.style, toneLevel: spec.toneLevel,
      src: rendered ? `/reels/${spec.id}.mp4` : null,
      poster: rendered && existsSync(join(PUBLIC, `${spec.id}.jpg`)) ? `/reels/${spec.id}.jpg` : null,
      captions: rendered && existsSync(join(PUBLIC, `${spec.id}.vtt`)) ? `/reels/${spec.id}.vtt` : null,
      durationSec: fresh ? Math.round(fresh.seconds * 100) / 100 : rendered ? old?.durationSec ?? Math.round(probeSeconds(file) * 100) / 100 : meta?.durationSec ?? null,
      bytes: rendered ? statSync(file).size : null,
      sha256: rendered ? sha256(file) : null,
      voice: fresh?.mode ?? old?.voice ?? meta?.mode ?? null,
      renderSeconds: fresh ? Math.round(fresh.renderSeconds * 10) / 10 : old?.renderSeconds ?? null,
      transfer: spec.transfer,
    };
  }),
};
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
const total = Object.values(results).reduce((n, r) => n + r.renderSeconds, 0);
console.log(`rendered ${Object.keys(results).length} reel(s) in ${total.toFixed(1)} s (wall ${((Date.now() - started) / 1000).toFixed(1)} s) → app/public/reels/ · manifest updated`);
