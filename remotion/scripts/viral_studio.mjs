// Reel studio: a learner or reviewer picks a part of a reel and asks to explain it or change it. An agent (Claude)
// drafts a new reel spec in the engine's closed vocabulary, code validates it (cues, tone lint, real names, layout
// bounds, answer index) and sends failures back for repair, the voice is generated (ElevenLabs within the budget
// guard, else the $0 dry run), and the browser plays the draft at once in a Remotion <Player>. An MP4 render is a
// separate, optional step. Drafts are labelled AI DRAFT · NOT REVIEWED; numbers are model-written and listed with the
// model's own arithmetic checks for a reviewer. Nothing here grades or awards anything.
//
// Mounted by scripts/capable_server.mjs:
//   GET  /api/viral-studio/status                → { enabled, model, voice }
//   GET  /api/viral-studio/reels/<id>            → base spec + its parts (shots with time ranges and spoken text)
//   POST /api/viral-studio/jobs                  → { baseId, part, mode: explain|change, request } → { id }
//   GET  /api/viral-studio/jobs/<id>             → status, stage timings, spec + audio data when ready, render state
//   POST /api/viral-studio/jobs/<id>/render      → start the MP4 render
//   GET  /viral-assets/{viral,fonts}/…           → audio/words/fonts for the in-browser player
//   GET  /viral-studio/media/<id>.mp4            → rendered drafts
// Only loopback clients may use it unless VIRAL_STUDIO=1; VIRAL_STUDIO=0 turns it off.
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { VIRAL_REELS } from "../src/viral-reels/specs/index.ts";
import { buildTimeline, estimateWords, tokenizeLine, wordCount } from "../src/viral-reels/engine/timeline.ts";
import { checkSpec } from "./viral_check.mjs";
import { BudgetError, chooseDryrunEngine, generateReelAudio, ledger, ledgerTotal, resolveEngine } from "./viral_audio_lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = resolve(ROOT, "..");
const PUBLIC = join(ROOT, "public");
const OUT = join(REPO, "outputs", "viral-studio");
mkdirSync(OUT, { recursive: true });

const MODEL = process.env.VIRAL_DRAFT_MODEL ?? "claude-opus-5-5";
// "low" drafted in ~33 s in tests vs 39–55 s at "medium" with the same checks passing; raise it if drafts need more repairs.
const EFFORT = process.env.VIRAL_DRAFT_EFFORT ?? "low";
// List prices per million tokens for the cost ledger (claude-opus-5-5: $4 in / $20 out, cache read $0.20, write 1.25×).
const PRICE = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 };
const DRAFT_ESTIMATE_USD = 0.25;
const MAX_REPAIRS = 2;

const KINDS = ["ravi", "intern", "bot", "packet", "person", "skeleton", "db", "rack", "vault", "crowd", "bus", "turret", "bank", "keys", "card3d", "guard", "confetti", "sirens", "model"];
const OVERLAYS = ["stamp", "code", "ledger", "bars", "chat", "chip"];
const TONES = ["crimson", "emerald", "amber", "cyan", "white"];
const STYLES = ["beep_scold", "crime_beep", "beep_horror", "horror_whiplash", "crime_whiplash", "ai_cube_beep"];
const SPEAKERS = ["ravi", "narrator", "intern"];
const MOODS = ["alarm", "proof", "neutral", "horror", "crime"];

// ------------------------------------------------------------------------------------------------ prompt
const TYPES = readFileSync(join(ROOT, "src", "viral-reels", "types.ts"), "utf8");
const exemplar = (id) => JSON.stringify(VIRAL_REELS.find((r) => r.id === id));
const SYSTEM = `You are the reel director for CAPABLE, a skills platform. You write storyboards for ~25-30 second vertical
explainer reels that a fixed 3D engine renders. You never write code; you only output a spec in the engine's data format.

The TypeScript contract (the only vocabulary the engine understands):
<types>
${TYPES}
</types>

Stage and framing (world units, metres): actors stand on the floor at y=0; the camera default is pos [0,1.9,8.5]
looking at [0,1.25,0]. Keep actors within x -1.6..1.6 and z -3..1.6 so they stay in a 9:16 frame; two people side by
side sit at x≈±1. A close-up on Ravi uses camera pos [0,2.3,5.8] → to [0,2.25,4.9], look [0,1.95,0]. Wider scenes pull
z to 9.5-10.5. Overlays stack at the top of the frame; at most one code/ledger/bars panel per slot.

Rules (code checks every one; a failure comes back to you as an error list):
- 3 to 5 lines, 45 to 80 spoken words in total, speakers "ravi" (furious on-call staff engineer), "narrator", "intern".
- 3 to 5 shots. The first shot's cue is the first spoken word. Every other cue, and every overlay/row/mark/actor cue,
  must be words actually spoken (in order) at or after that shot starts. Prefer distinctive single words as cues.
- Tone level 1: sarcasm aimed at fictional characters and bad assumptions; never insult the viewer; no profanity. At
  most two [[BEEP:freaking]] slots. Everything is fictional and labelled DEMO: never name a real company, product,
  bank or person (no Stripe, Visa, Google, etc.). The company is "Paylane" (fictional).
- Money and numbers: write amounts with [[SAY:₹640|six forty]] so captions show figures and the voice says words.
  Numbers must be arithmetically consistent; list every calculation you rely on in "checks".
- End with a transfer question using FRESH numbers different from the reel's, 2 options, a correct answerIndex and a
  one-sentence explanation. It is practice only.
- Keep toneLevel 1, keep the base reel's course, style and registry fields unless the request needs otherwise.

Output exactly one JSON object and nothing else: {"spec": <ViralReelSpec>, "checks": [strings], "notes": "one sentence
saying what you changed and why"}.

Two finished reels for reference (quality and pacing bar):
<example>${exemplar("pay-01-cumulative-refunds")}</example>
<example>${exemplar("ml-03-overfitting")}</example>`;

function parts(spec) {
  const words = readJson(join(PUBLIC, "viral", spec.id, "words.json")) ?? estimateWords(spec).words;
  const meta = readJson(join(PUBLIC, "viral", spec.id, "meta.json"));
  const speechEnd = meta?.speechEndSec ?? estimateWords(spec).speechEnd;
  const tl = buildTimeline(spec, words, speechEnd);
  return tl.shots.map((shot) => ({
    index: shot.index, start: shot.start, end: shot.end, mood: shot.shot.mood ?? "neutral",
    text: words.filter((w) => w.startSec >= shot.start - 0.01 && w.startSec < shot.end).map((w) => w.word).join(" "),
  }));
}

function userPrompt({ base, part, mode, request, id }) {
  const list = parts(base);
  const focus = part === null || part === undefined ? null : list[part];
  return `Base reel (JSON):\n${JSON.stringify(base)}\n
Its parts as spoken:\n${list.map((p) => `#${p.index} [${p.start.toFixed(1)}–${p.end.toFixed(1)} s] ${p.text}`).join("\n")}\n
${focus ? `The viewer selected part #${focus.index}: "${focus.text}"` : "The viewer did not select a part (the whole reel)."}
Mode: ${mode === "explain" ? `EXPLAIN — make a new reel that explains ${focus ? "that part" : "the reel's idea"} more slowly and step by step, with one worked example and the arithmetic on screen. Reuse the base reel's characters and visual language.` : "CHANGE — make a new version of the base reel that applies the viewer's change. Keep everything the request does not touch."}
Viewer's request: ${JSON.stringify(request)}
Use id "${id}". Return the JSON object now.`;
}

// ------------------------------------------------------------------------------------------------ validation
export function validateDraft(spec) {
  const errors = [];
  const isVec = (v) => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n));
  if (!spec || typeof spec !== "object") return ["The output has no spec object."];
  if (!Array.isArray(spec.lines) || spec.lines.length < 2 || spec.lines.length > 6) errors.push("lines must be an array of 2-6 lines.");
  if (!Array.isArray(spec.shots) || spec.shots.length < 2 || spec.shots.length > 6) errors.push("shots must be an array of 2-6 shots.");
  if (errors.length) return errors;
  if (!STYLES.includes(spec.style)) errors.push(`style must be one of ${STYLES.join(", ")}.`);
  if (spec.toneLevel !== 1) errors.push("toneLevel must be 1.");
  for (const [i, line] of spec.lines.entries()) {
    if (!SPEAKERS.includes(line.speaker)) errors.push(`lines[${i}].speaker must be ravi, narrator or intern.`);
    if (typeof line.text !== "string" || !line.text.trim()) errors.push(`lines[${i}].text is empty.`);
  }
  const words = wordCount(spec);
  if (words < 40 || words > 90) errors.push(`The script has ${words} spoken words; keep it between 45 and 80.`);
  const beeps = spec.lines.reduce((n, l) => n + tokenizeLine(l.text).filter((t) => t.isBeep).length, 0);
  if (beeps > 2) errors.push(`${beeps} beeps; use at most two.`);
  for (const [i, shot] of spec.shots.entries()) {
    if (typeof shot.cue !== "string") errors.push(`shots[${i}].cue is missing.`);
    if (shot.mood && !MOODS.includes(shot.mood)) errors.push(`shots[${i}].mood must be one of ${MOODS.join(", ")}.`);
    if (!Array.isArray(shot.actors)) { errors.push(`shots[${i}].actors must be an array.`); continue; }
    for (const [j, a] of shot.actors.entries()) {
      if (!KINDS.includes(a.kind)) errors.push(`shots[${i}].actors[${j}].kind "${a.kind}" is not a known actor (${KINDS.join(", ")}).`);
      if (!isVec(a.pos)) errors.push(`shots[${i}].actors[${j}].pos must be [x, y, z].`);
      else if (Math.abs(a.pos[0]) > 2.6 || a.pos[2] < -4.5 || a.pos[2] > 2.5) errors.push(`shots[${i}].actors[${j}] at ${JSON.stringify(a.pos)} is outside the frame (x -1.6..1.6, z -3..1.6).`);
    }
    for (const [j, o] of (shot.overlays ?? []).entries()) {
      if (!OVERLAYS.includes(o.type)) errors.push(`shots[${i}].overlays[${j}].type "${o.type}" is unknown (${OVERLAYS.join(", ")}).`);
      if (o.tone && !TONES.includes(o.tone)) errors.push(`shots[${i}].overlays[${j}].tone must be one of ${TONES.join(", ")}.`);
      if (o.type === "stamp" && typeof o.text !== "string") errors.push(`shots[${i}].overlays[${j}] stamp needs text.`);
      if (o.type === "code" && !Array.isArray(o.lines)) errors.push(`shots[${i}].overlays[${j}] code needs lines.`);
      if (o.type === "ledger" && !Array.isArray(o.rows)) errors.push(`shots[${i}].overlays[${j}] ledger needs rows.`);
      if (o.type === "bars" && !Array.isArray(o.values)) errors.push(`shots[${i}].overlays[${j}] bars needs values.`);
      if (o.type === "chat" && !Array.isArray(o.bubbles)) errors.push(`shots[${i}].overlays[${j}] chat needs bubbles.`);
    }
    if (shot.camera) for (const k of ["pos", "to", "look", "lookTo"]) if (shot.camera[k] !== undefined && !isVec(shot.camera[k])) errors.push(`shots[${i}].camera.${k} must be [x, y, z].`);
  }
  const t = spec.transfer;
  if (!t || typeof t.question !== "string" || !Array.isArray(t.options) || t.options.length < 2 || typeof t.explanation !== "string") errors.push("transfer needs question, 2+ options and an explanation.");
  if (errors.length) return errors;
  try {
    const { words: est, speechEnd } = estimateWords(spec);
    checkSpec(spec, est, speechEnd);
  } catch (error) { errors.push(error.message); }
  return errors;
}

/**
 * Re-check the model's arithmetic. Every "a ± b … = c" (₹, %, s and plain numbers, ×, ÷, /) in a check line is
 * evaluated by code; a false equation sends the draft back for repair. Non-arithmetic lines are left unverified.
 */
export function verifyChecks(checks) {
  const equation = /(₹?\d[\d,]*(?:\.\d+)?%?(?:\s*[-+*/]\s*₹?\d[\d,]*(?:\.\d+)?%?)+)\s*=\s*(₹?\d[\d,]*(?:\.\d+)?%?)/g;
  const value = (t) => Number(t.replace(/[₹,%\s]/g, ""));
  return checks.map((text) => {
    const results = [];
    const normal = text.replace(/[−–]/g, "-").replace(/×/g, "*").replace(/÷/g, "/");
    for (const match of normal.matchAll(equation)) {
      const tokens = match[1].match(/[-+*/]|₹?\d[\d,]*(?:\.\d+)?%?/g) ?? [];
      // Left-to-right with × and ÷ first: enough for the one- and two-step sums these reels use.
      const nums = [], ops = [];
      for (const t of tokens) (/^[-+*/]$/.test(t.trim()) ? ops : nums).push(t.trim());
      if (nums.length !== ops.length + 1) continue;
      let values = nums.map(value), operators = [...ops];
      for (let i = 0; i < operators.length;) {
        if (operators[i] === "*" || operators[i] === "/") { values.splice(i, 2, operators[i] === "*" ? values[i] * values[i + 1] : values[i] / values[i + 1]); operators.splice(i, 1); }
        else i++;
      }
      let total = values[0];
      operators.forEach((op, i) => { total = op === "+" ? total + values[i + 1] : total - values[i + 1]; });
      const expected = value(match[2]);
      // "16 / 20 = 80%": a percentage result of a plain ratio means ×100.
      if (match[2].includes("%") && !nums.some((n) => n.includes("%"))) total *= 100;
      results.push(Math.abs(total - expected) <= Math.max(0.011, Math.abs(expected) * 0.005));
    }
    // Comparisons the reel's verdict rests on ("₹450 > ₹400 → 422").
    for (const [, a, op, b] of normal.matchAll(/(₹?\d[\d,]*(?:\.\d+)?%?)\s*(>=|<=|≥|≤|>|<)\s*(₹?\d[\d,]*(?:\.\d+)?%?)/g)) {
      const x = value(a), y = value(b);
      results.push(op === ">" ? x > y : op === "<" ? x < y : op === ">=" || op === "≥" ? x >= y : x <= y);
    }
    return { text, verified: results.length ? results.every(Boolean) : null };
  });
}

// ------------------------------------------------------------------------------------------------ Claude
let client;
function anthropic() {
  if (client) return client;
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("The reel studio needs ANTHROPIC_API_KEY in .env.");
  const require = createRequire(join(REPO, "app", "package.json"));
  const Anthropic = require("@anthropic-ai/sdk");
  client = new (Anthropic.default ?? Anthropic)();
  return client;
}

function usd(usage) {
  return ((usage.input_tokens ?? 0) * PRICE.input + (usage.output_tokens ?? 0) * PRICE.output
    + (usage.cache_read_input_tokens ?? 0) * PRICE.cacheRead + (usage.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite) / 1e6;
}

async function draft(job) {
  const cap = Number(process.env.MAX_TEST_BUDGET_USD ?? 5);
  if (ledgerTotal() + DRAFT_ESTIMATE_USD > cap) throw new BudgetError(`The draft was refused by the budget guard (ledger $${ledgerTotal().toFixed(2)} + ~$${DRAFT_ESTIMATE_USD} > MAX_TEST_BUDGET_USD $${cap}).`);
  const base = VIRAL_REELS.find((r) => r.id === job.baseId);
  const messages = [{ role: "user", content: userPrompt({ base, part: job.part, mode: job.mode, request: job.request, id: job.draftId }) }];
  for (let attempt = 0; attempt <= MAX_REPAIRS; attempt++) {
    const started = Date.now();
    const response = await anthropic().beta.messages.create({
      model: MODEL, max_tokens: 16000,
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      messages, output_config: { effort: EFFORT },
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    });
    const cost = usd(response.usage);
    job.usd += cost;
    job.attempts.push({ ms: Date.now() - started, inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens, cacheRead: response.usage.cache_read_input_tokens ?? 0, usd: Math.round(cost * 1e5) / 1e5 });
    ledger({ modality: "text", test: `viral-studio:draft:${job.mode}`, model: response.model ?? MODEL, usd: Math.round(cost * 1e6) / 1e6, latency_ms: Date.now() - started,
      input_tokens: response.usage.input_tokens, output_tokens: response.usage.output_tokens, bytes_out: 0, ok: response.stop_reason !== "refusal", error: response.stop_reason === "refusal" ? "refusal" : null, extra: { job: job.id, attempt } });
    if (response.stop_reason === "refusal") throw new Error("The model declined this request.");
    const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    let parsed = null;
    try { parsed = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); } catch { /* reported below */ }
    const spec = parsed?.spec;
    const errors = parsed ? validateDraft(spec) : ["The reply was not a single JSON object."];
    const checked = verifyChecks(Array.isArray(parsed?.checks) ? parsed.checks.map(String) : []);
    for (const c of checked) if (c.verified === false) errors.push(`This arithmetic in your checks is wrong: "${c.text}". Fix the numbers in the reel and the check.`);
    if (!errors.length) {
      spec.id = job.draftId;
      spec.course = base.course ?? spec.course;
      spec.draft = { baseId: base.id, mode: job.mode, part: job.part, request: job.request, model: response.model ?? MODEL, checks: checked.map((c) => (c.verified === true ? `✓ ${c.text}` : c.text)), notes: String(parsed.notes ?? "") };
      return spec;
    }
    job.repairs.push(errors);
    messages.push({ role: "assistant", content: text }, { role: "user", content: `The engine's checks failed:\n- ${errors.join("\n- ")}\nFix every error and return the whole JSON object again.` });
  }
  throw new Error(`The draft still failed the checks after ${MAX_REPAIRS} repairs: ${job.repairs.at(-1).join(" ")}`);
}

// ------------------------------------------------------------------------------------------------ jobs
const jobs = new Map();
let chain = Promise.resolve();

function stage(job, name, fn) {
  const entry = { name, startedAt: Date.now(), ms: null };
  job.stages.push(entry);
  job.status = name;
  return Promise.resolve().then(fn).then((value) => { entry.ms = Date.now() - entry.startedAt; return value; });
}

async function run(job) {
  try {
    const spec = await stage(job, "drafting", () => draft(job));
    job.spec = spec;
    writeFileSync(join(OUT, `${job.draftId}.spec.json`), JSON.stringify(spec, null, 2));
    await stage(job, "voicing", async () => {
      let { engine, note } = resolveEngine(process.env.TTS_MODE ?? "auto", [spec]);
      job.voiceNote = note;
      try { await generateReelAudio(spec, engine); } catch (error) {
        if (!(error instanceof BudgetError)) throw error;
        engine = chooseDryrunEngine();
        job.voiceNote = error.message;
        await generateReelAudio(spec, engine);
      }
      const dir = join(PUBLIC, "viral", spec.id);
      job.data = { meta: readJson(join(dir, "meta.json")), words: readJson(join(dir, "words.json")), rms: readJson(join(dir, "rms.json")) };
      job.usd += job.data.meta.usd ?? 0;
    });
    job.status = "ready";
    job.readyMs = Date.now() - job.createdAt;
  } catch (error) {
    job.status = "failed";
    job.error = error.message;
  }
}

let bundlePromise = null;
async function render(job) {
  job.render = { status: "rendering", progress: 0, startedAt: Date.now(), ms: null, bundleMs: null, url: null };
  try {
    const { bundle } = await import("@remotion/bundler");
    const { renderMedia, selectComposition } = await import("@remotion/renderer");
    const b0 = Date.now();
    bundlePromise ??= bundle({ entryPoint: join(ROOT, "src", "index.ts"), onProgress: () => {} });
    const serveUrl = await bundlePromise;
    job.render.bundleMs = Date.now() - b0;
    const inputProps = { reelId: job.spec.id, spec: job.spec, data: job.data };
    const chromiumOptions = { gl: process.env.VIRAL_GL ?? "angle" };
    const composition = await selectComposition({ serveUrl, id: "ViralDraft", inputProps, chromiumOptions });
    const output = join(OUT, `${job.spec.id}.mp4`);
    await renderMedia({ composition, serveUrl, codec: "h264", crf: 26, pixelFormat: "yuv420p", audioCodec: "aac", imageFormat: "jpeg", jpegQuality: 92,
      outputLocation: output, inputProps, concurrency: Number(process.env.VIRAL_RENDER_CONCURRENCY ?? 4), chromiumOptions,
      onProgress: ({ progress }) => { job.render.progress = Math.round(progress * 100) / 100; } });
    job.render.ms = Date.now() - job.render.startedAt;
    job.render.status = "done";
    job.render.url = `/viral-studio/media/${job.spec.id}.mp4`;
    job.render.bytes = statSync(output).size;
  } catch (error) {
    job.render.status = "failed";
    job.render.error = error.message;
  }
}

const view = (job) => ({
  id: job.id, status: job.status, baseId: job.baseId, part: job.part, mode: job.mode, request: job.request, error: job.error ?? null,
  createdAt: job.createdAt, elapsedMs: Date.now() - job.createdAt, readyMs: job.readyMs ?? null,
  stages: job.stages.map((s) => ({ name: s.name, ms: s.ms ?? Date.now() - s.startedAt, done: s.ms !== null })),
  attempts: job.attempts, repairs: job.repairs, usd: Math.round(job.usd * 1e4) / 1e4, voiceNote: job.voiceNote ?? null,
  spec: job.status === "ready" ? job.spec : null, data: job.status === "ready" ? job.data : null,
  render: job.render ? { ...job.render, elapsedMs: Date.now() - job.render.startedAt } : null,
});

// ------------------------------------------------------------------------------------------------ HTTP
function readJson(path) { try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; } }
function send(response, status, body) {
  const text = JSON.stringify(body);
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Content-Length": Buffer.byteLength(text) });
  response.end(text);
}
async function body(request) {
  let size = 0; const chunks = [];
  for await (const chunk of request) { size += chunk.length; if (size > 16_000) throw new Error("too large"); chunks.push(chunk); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}
const TYPES_OUT = { ".m4a": "audio/mp4", ".json": "application/json", ".woff2": "font/woff2", ".ttf": "font/ttf", ".mp4": "video/mp4" };
function serveFile(request, response, root, rel) {
  const path = resolve(root, "." + rel);
  if (!path.startsWith(root + sep) || !existsSync(path) || !statSync(path).isFile() || !TYPES_OUT[extname(path)]) return send(response, 404, { error: "Not found." });
  const size = statSync(path).size;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? "");
  const headers = { "Content-Type": TYPES_OUT[extname(path)], "Accept-Ranges": "bytes", "Cache-Control": "no-cache" };
  if (range) {
    const start = range[1] ? Number(range[1]) : size - Number(range[2]);
    const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
    response.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
    return createReadStream(path, { start, end }).pipe(response);
  }
  response.writeHead(200, { ...headers, "Content-Length": size });
  createReadStream(path).pipe(response);
}

const allowed = (request) => process.env.VIRAL_STUDIO !== "0" && (process.env.VIRAL_STUDIO === "1" || ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(request.socket.remoteAddress));
const REEL_ID = /^[a-z0-9-]{3,64}$/;

/** Returns true when the request belonged to the studio. */
export async function handleViralStudio(request, response, pathname) {
  const studio = pathname.startsWith("/api/viral-studio/") || pathname.startsWith("/viral-assets/") || pathname.startsWith("/viral-studio/media/");
  if (!studio) return false;
  if (!allowed(request)) { send(response, 403, { error: "The reel studio is only available on this machine." }); return true; }
  if (pathname.startsWith("/viral-assets/viral/")) { serveFile(request, response, join(PUBLIC, "viral"), pathname.slice("/viral-assets/viral".length)); return true; }
  if (pathname.startsWith("/viral-assets/fonts/")) { serveFile(request, response, join(PUBLIC, "fonts"), pathname.slice("/viral-assets/fonts".length)); return true; }
  if (pathname.startsWith("/viral-studio/media/")) { serveFile(request, response, OUT, pathname.slice("/viral-studio/media".length)); return true; }
  const api = pathname.slice("/api/viral-studio/".length).split("/");
  if (request.method === "GET" && api[0] === "status") {
    send(response, 200, { enabled: Boolean(process.env.ANTHROPIC_API_KEY), model: MODEL, effort: EFFORT, voice: process.env.ELEVENLABS_API_KEY ? "elevenlabs (within budget) or dry run" : "dry run", busy: [...jobs.values()].some((j) => ["queued", "drafting", "voicing"].includes(j.status)) });
    return true;
  }
  if (request.method === "GET" && api[0] === "reels" && REEL_ID.test(api[1] ?? "")) {
    const spec = VIRAL_REELS.find((r) => r.id === api[1]);
    if (!spec) send(response, 404, { error: "Unknown reel." });
    else send(response, 200, { id: spec.id, title: spec.title, course: spec.course ?? "payments", parts: parts(spec) });
    return true;
  }
  if (request.method === "POST" && api[0] === "jobs" && api.length === 1) {
    let input;
    try { input = await body(request); } catch { send(response, 400, { error: "Invalid request." }); return true; }
    const base = VIRAL_REELS.find((r) => r.id === input.baseId);
    const requestText = typeof input.request === "string" ? input.request.trim().slice(0, 400) : "";
    const mode = input.mode === "change" ? "change" : "explain";
    const part = Number.isInteger(input.part) ? input.part : null;
    if (!base || !requestText) { send(response, 400, { error: "Choose a reel and write what you want explained or changed." }); return true; }
    if (part !== null && (part < 0 || part >= base.shots.length)) { send(response, 400, { error: "That part does not exist." }); return true; }
    const id = randomUUID();
    const draftId = `draft-${base.id.slice(0, 5)}-${createHash("sha256").update(id).digest("hex").slice(0, 6)}`;
    const job = { id, draftId, baseId: base.id, part, mode, request: requestText, status: "queued", stages: [], attempts: [], repairs: [], usd: 0, createdAt: Date.now() };
    jobs.set(id, job);
    chain = chain.then(() => run(job));
    send(response, 202, { id });
    return true;
  }
  const job = jobs.get(api[1] ?? "");
  if (api[0] === "jobs" && !job) { send(response, 404, { error: "Unknown job." }); return true; }
  if (request.method === "GET" && api[0] === "jobs" && api.length === 2) { send(response, 200, view(job)); return true; }
  if (request.method === "POST" && api[0] === "jobs" && api[2] === "render") {
    if (job.status !== "ready") send(response, 409, { error: "The draft is not ready yet." });
    else if (job.render?.status === "rendering") send(response, 202, view(job));
    else { void render(job); send(response, 202, view(job)); }
    return true;
  }
  send(response, 404, { error: "Endpoint not found." });
  return true;
}
