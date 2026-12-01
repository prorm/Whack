// Shared bits for the viral reel render scripts: one bundle per run, GL settings, and composition lookup.
import { bundle } from "@remotion/bundler";
import { selectComposition } from "@remotion/renderer";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const REPO = resolve(ROOT, "..");
/** ANGLE uses the GPU on Windows/macOS; set VIRAL_GL=swiftshader on a GPU-less Linux box. */
export const chromiumOptions = { gl: process.env.VIRAL_GL ?? "angle" };
export const browserExecutable = [process.env.REMOTION_BROWSER].filter(Boolean).find((p) => existsSync(p)) ?? null;

export function args(argv = process.argv.slice(2)) {
  const flags = {}; const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) { rest.push(a); continue; }
    const [k, v] = a.slice(2).split("=");
    if (v !== undefined) flags[k] = v;
    else if (argv[i + 1] && !argv[i + 1].startsWith("--")) flags[k] = argv[++i];
    else flags[k] = "1";
  }
  return { flags, rest };
}

export async function makeBundle() {
  const started = Date.now();
  const serveUrl = await bundle({ entryPoint: join(ROOT, "src", "index.ts"), onProgress: () => {} });
  console.log(`bundled in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  return serveUrl;
}

export const composition = (serveUrl, id) => selectComposition({ serveUrl, id, inputProps: { reelId: id }, chromiumOptions, browserExecutable });
