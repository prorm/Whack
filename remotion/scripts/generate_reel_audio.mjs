// Voice, beeps, SFX and lip-sync energy for the viral payments reels.
//
//   node scripts/generate_reel_audio.mjs [--only pay-01-cumulative-refunds[,…]] [--mode elevenlabs|dryrun]
//   TTS_MODE=elevenlabs npm run viral:audio      ← the paid, real-voice run (needs ELEVENLABS_API_KEY and budget)
//
// Modes
//   elevenlabs  POST /v1/text-to-speech/{voice}/with-timestamps; character alignment → word timings. Every call goes
//               through the cost ledger (reports/cost_log.jsonl) and is refused past MAX_TEST_BUDGET_USD.
//   dryrun      $0. Edge neural voices with word boundaries (edge-tts in the repo .venv), else Windows SAPI with
//               estimated timings, else a rhythmic placeholder track. Same words.json/rms.json contract.
//   TTS_MODE unset: elevenlabs when a key is present and the budget allows it, otherwise dryrun (with a warning).
//
// For each reel writes remotion/public/viral/<id>/{audio.m4a, words.json, rms.json, meta.json}.
// TTS results are cached by (engine, voice, model, text) in outputs/viral-reels/tts-cache, so re-runs cost $0.
//
// The [BEEP] trick: the clean word is spoken (natural cadence), its exact span is read from the alignment, then FFmpeg
// mutes the voice over that span and lays a 1000 Hz sine at −5 dB on the same milliseconds. SFX are synthesised in the
// same filtergraph (aevalsrc) at −14 dB.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { VIRAL_REELS } from "../src/viral-reels/specs/index.ts";
import { buildTimeline, estimateLine, FPS, LEAD_IN, LINE_GAP, layoutWords, norm, spokenLine, tokenizeLine } from "../src/viral-reels/engine/timeline.ts";
import { checkSpec } from "./viral_check.mjs";
import { loadEnvironment } from "../../scripts/capx/platform/config.mjs";

loadEnvironment();
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = resolve(ROOT, "..");
const PUBLIC = join(ROOT, "public", "viral");
const CACHE = join(REPO, "outputs", "viral-reels", "tts-cache");
const RATE = 44100;
mkdirSync(CACHE, { recursive: true });

const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`)); if (i < 0) return undefined; return argv[i].includes("=") ? argv[i].split("=")[1] : argv[i + 1]; };
const only = flag("only")?.split(",").map((s) => s.trim()).filter(Boolean);
const reels = only ? VIRAL_REELS.filter((r) => only.includes(r.id)) : VIRAL_REELS;
if (only && reels.length !== only.length) throw new Error(`Unknown reel id in --only. Known: ${VIRAL_REELS.map((r) => r.id).join(", ")}`);

// ---------------------------------------------------------------------------------------------------- ledger + budget
const LEDGER = join(REPO, "reports", "cost_log.jsonl");
const runId = `viral-reels-${Date.now().toString(36)}`;
function ledgerTotal() {
  if (!existsSync(LEDGER)) return 0;
  return readFileSync(LEDGER, "utf8").split("\n").reduce((sum, line) => { try { return sum + (JSON.parse(line).usd ?? 0); } catch { return sum; } }, 0);
}
function pricePer1k(model) {
  const models = JSON.parse(readFileSync(join(REPO, "config", "models.json"), "utf8"));
  const find = (node) => { if (!node || typeof node !== "object") return null; if (node[model]?.price?.per_1k_chars != null) return node[model].price.per_1k_chars; for (const v of Object.values(node)) { const hit = find(v); if (hit != null) return hit; } return null; };
  const price = find(models);
  if (price == null) throw new Error(`No per_1k_chars price for ${model} in config/models.json; add it before a paid run.`);
  return price;
}
function ledger(entry) {
  appendFileSync(LEDGER, JSON.stringify({ ts: new Date().toISOString(), run_id: runId, modality: "tts", input_tokens: 0, output_tokens: 0, thought_tokens: 0, images: 0, video_seconds: 0, ...entry }) + "\n");
}
class BudgetError extends Error {}

// ---------------------------------------------------------------------------------------------------- mode
const key = process.env.ELEVENLABS_API_KEY?.trim();
const requested = (flag("mode") ?? process.env.TTS_MODE ?? "auto").toLowerCase();
if (!["auto", "elevenlabs", "dryrun"].includes(requested)) throw new Error(`TTS_MODE must be elevenlabs or dryrun, not ${requested}`);
const MODEL = process.env.VIRAL_TTS_MODEL ?? "eleven_multilingual_v2";
const EL_VOICES = {
  ravi: process.env.VIRAL_VOICE_RAVI ?? "SOYHLrjzK2X1ezoPC6cr", // Harry — fierce
  narrator: process.env.VIRAL_VOICE_NARRATOR ?? "nPczCjzI2devNBz1zQrb", // Brian — deep, resonant
  intern: process.env.VIRAL_VOICE_INTERN ?? "TX3LPaxmHKxFdv7VOQHJ", // Liam — young
};
const EL_SETTINGS = {
  ravi: { stability: 0.28, similarity_boost: 0.8, style: 0.75, use_speaker_boost: true },
  narrator: { stability: 0.45, similarity_boost: 0.8, style: 0.45, use_speaker_boost: true },
  intern: { stability: 0.35, similarity_boost: 0.8, style: 0.6, use_speaker_boost: true },
};
const EDGE_VOICES = {
  ravi: { voice: "en-IN-PrabhatNeural", rate: "+28%", pitch: "-3Hz" },
  narrator: { voice: "en-US-GuyNeural", rate: "+22%", pitch: "-6Hz" },
  intern: { voice: "en-US-EricNeural", rate: "+14%", pitch: "+8Hz" },
};
const venvPython = [join(REPO, ".venv", "Scripts", "python.exe"), join(REPO, ".venv", "bin", "python")].find(existsSync) ?? "python";
const hasEdge = () => spawnSync(venvPython, ["-c", "import edge_tts"], { stdio: "ignore" }).status === 0;
const hasSapi = () => process.platform === "win32";

function chooseDryrunEngine() {
  const forced = process.env.DRYRUN_ENGINE;
  if (forced) return forced;
  if (hasEdge()) return "edge";
  if (hasSapi()) return "sapi";
  return "placeholder";
}

// ---------------------------------------------------------------------------------------------------- audio helpers
function decode(path, tempo = 1) {
  const filter = tempo !== 1 ? ["-af", `atempo=${tempo.toFixed(4)}`] : [];
  const raw = execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", path, ...filter, "-f", "f32le", "-ac", "1", "-ar", String(RATE), "pipe:1"], { maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
}
function writeWav(path, samples) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), i * 2);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + data.length, 4); header.write("WAVE", 8); header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22); header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write("data", 36); header.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([header, data]));
}
const hash = (...parts) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 24);

/** Map engine word boundaries onto our tokens by walking a normalised character stream. */
function alignBoundaries(tokens, boundaries) {
  const tokNorm = tokens.map((t) => norm(t.spoken).replace(/[₹#]/g, ""));
  let stream = ""; const owner = [];
  tokNorm.forEach((n, i) => { for (const _ of n) owner.push(i); stream += n; });
  const times = tokens.map(() => ({ start: Infinity, end: -Infinity }));
  let cursor = 0;
  for (const b of boundaries) {
    const n = norm(b.text).replace(/[₹#]/g, "");
    if (!n) continue;
    let at = stream.indexOf(n, cursor);
    if (at < 0 || at - cursor > 24) at = stream.indexOf(n.slice(0, 3), cursor);
    if (at < 0 || at - cursor > 24) continue;
    const endAt = Math.min(stream.length, at + n.length);
    for (let c = at; c < endAt; c++) { const i = owner[c]; times[i].start = Math.min(times[i].start, b.start); times[i].end = Math.max(times[i].end, b.end); }
    cursor = endAt;
  }
  return fillGaps(times);
}
/** Tokens no boundary covered get an even share of the gap between their neighbours. */
function fillGaps(times) {
  for (let i = 0; i < times.length; i++) {
    if (Number.isFinite(times[i].start)) continue;
    let j = i; while (j < times.length && !Number.isFinite(times[j].start)) j++;
    const from = i > 0 ? times[i - 1].end : 0;
    const to = j < times.length ? times[j].start : from + 0.3 * (j - i);
    const step = Math.max(0.05, (to - from) / (j - i));
    for (let k = i; k < j; k++) times[k] = { start: from + step * (k - i), end: from + step * (k - i + 1) };
    i = j - 1;
  }
  return times;
}

// ---------------------------------------------------------------------------------------------------- engines
async function ttsElevenLabs(line, tokens) {
  const { text, ranges } = spokenLine(tokens);
  const voice = EL_VOICES[line.speaker];
  const id = hash("elevenlabs", voice, MODEL, EL_SETTINGS[line.speaker], text);
  const mp3 = join(CACHE, `${id}.mp3`), meta = join(CACHE, `${id}.json`);
  let alignment, cached = existsSync(mp3) && existsSync(meta);
  if (cached) alignment = JSON.parse(readFileSync(meta, "utf8"));
  else {
    const usd = (text.length / 1000) * pricePer1k(MODEL);
    const cap = Number(process.env.MAX_TEST_BUDGET_USD ?? 5);
    const spent = ledgerTotal();
    if (spent + usd > cap) throw new BudgetError(`ElevenLabs refused by the budget guard: $${spent.toFixed(4)} spent + $${usd.toFixed(4)} > MAX_TEST_BUDGET_USD $${cap}.`);
    const started = Date.now();
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`, {
      method: "POST", headers: { "xi-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ text, model_id: MODEL, voice_settings: EL_SETTINGS[line.speaker] }),
    });
    if (!response.ok) {
      const error = `${response.status} ${(await response.text()).slice(0, 300)}`;
      ledger({ test: `viral-tts:${line.speaker}`, model: MODEL, usd: 0, latency_ms: Date.now() - started, bytes_out: 0, ok: false, error, extra: { chars: text.length, voice } });
      throw new Error(`ElevenLabs ${error}`);
    }
    const body = await response.json();
    const audio = Buffer.from(body.audio_base64, "base64");
    writeFileSync(mp3, audio);
    alignment = body.alignment ?? body.normalized_alignment;
    writeFileSync(meta, JSON.stringify(alignment));
    ledger({ test: `viral-tts:${line.speaker}`, model: MODEL, usd: Math.round(usd * 1e6) / 1e6, latency_ms: Date.now() - started, bytes_out: audio.length, ok: true, error: null, extra: { chars: text.length, voice, provider: "elevenlabs" } });
  }
  const starts = alignment.character_start_times_seconds, ends = alignment.character_end_times_seconds;
  let times;
  if (alignment.characters.length === text.length) {
    times = ranges.map(([a, b]) => {
      let s = a; while (s < b - 1 && /\s/.test(text[s])) s++;
      return { start: starts[s], end: ends[b - 1] };
    });
  } else {
    // Alignment length differs (normalised text): fall back to boundary matching on the aligned characters.
    const words = []; let current = null;
    alignment.characters.forEach((ch, i) => {
      if (/\s/.test(ch)) { if (current) words.push(current); current = null; return; }
      if (!current) current = { text: "", start: starts[i], end: ends[i] };
      current.text += ch; current.end = ends[i];
    });
    if (current) words.push(current);
    times = alignBoundaries(tokens, words);
  }
  return { path: mp3, times, chars: cached ? 0 : text.length };
}

function ttsEdge(line, tokens) {
  const { text } = spokenLine(tokens);
  const v = EDGE_VOICES[line.speaker];
  const id = hash("edge", v, text);
  const mp3 = join(CACHE, `${id}.mp3`), meta = join(CACHE, `${id}.json`);
  if (!existsSync(mp3) || !existsSync(meta)) {
    const run = spawnSync(venvPython, [join(ROOT, "scripts", "viral_edge_tts.py"), v.voice, v.rate, v.pitch, mp3, meta], { input: Buffer.from(text, "utf8"), encoding: "utf8" });
    if (run.status !== 0) throw new Error(`edge-tts failed: ${run.stderr || run.stdout}`);
  }
  const boundaries = JSON.parse(readFileSync(meta, "utf8"));
  if (!boundaries.length) throw new Error("edge-tts returned no word boundaries");
  return { path: mp3, times: alignBoundaries(tokens, boundaries), chars: 0 };
}

function ttsSapi(line, tokens) {
  const { text } = spokenLine(tokens);
  const id = hash("sapi", line.speaker, text);
  const wav = join(CACHE, `${id}.wav`);
  if (!existsSync(wav)) {
    const rate = line.speaker === "ravi" ? 3 : 1;
    const script = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer;
      try { $s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::Male) } catch {}; $s.Rate = ${rate};
      $s.SetOutputToWaveFile('${wav.replace(/'/g, "''")}'); $s.Speak([Console]::In.ReadToEnd()); $s.Dispose()`;
    const run = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { input: text, encoding: "utf8" });
    if (run.status !== 0 || !existsSync(wav)) throw new Error(`SAPI failed: ${run.stderr}`);
  }
  // SAPI gives no reliable word events from a console host: scale estimated timings to the real audio length.
  const pcm = decode(wav);
  const est = estimateLine(tokens);
  const scale = (pcm.length / RATE - 0.15) / est[est.length - 1].end;
  return { path: wav, times: est.map((t) => ({ start: t.start * scale, end: t.end * scale })), chars: 0 };
}

function ttsPlaceholder(line, tokens) {
  const times = estimateLine(tokens);
  const total = times[times.length - 1].end + 0.1;
  const pcm = new Float32Array(Math.ceil(total * RATE));
  const f0 = line.speaker === "ravi" ? 150 : 115;
  for (const { start, end } of times) {
    const a = Math.floor(start * RATE), b = Math.floor(end * RATE);
    for (let i = a; i < b && i < pcm.length; i++) {
      const x = (i - a) / (b - a);
      const env = Math.sin(Math.PI * x) ** 0.6;
      const t = i / RATE;
      pcm[i] = 0.35 * env * (Math.sin(2 * Math.PI * f0 * t) * 0.6 + Math.sin(2 * Math.PI * f0 * 2.01 * t) * 0.3 + Math.sin(2 * Math.PI * f0 * 3.02 * t) * 0.1);
    }
  }
  const wav = join(CACHE, `${hash("placeholder", line.speaker, spokenLine(tokens).text)}.wav`);
  writeWav(wav, pcm);
  return { path: wav, times, chars: 0 };
}

// ---------------------------------------------------------------------------------------------------- mixing
const SFX = {
  boom: { d: 1.3, expr: "0.9*sin(2*PI*(52*t-9*t*t))*exp(-2.6*t)+0.35*(random(0)*2-1)*exp(-40*t)", post: "lowpass=f=900" },
  klaxon: { d: 1.1, expr: "0.5*sgn(sin(2*PI*if(lt(mod(t,0.36),0.18),620,465)*t))*(1-exp(-30*t))*exp(-0.6*t)", post: "lowpass=f=2400" },
  scratch: { d: 0.55, expr: "0.8*(random(0)*2-1)*abs(sin(2*PI*7*t))*exp(-1.5*t)", post: "bandpass=f=1800:width_type=h:w=1400" },
  clang: { d: 1.4, expr: "0.5*(sin(2*PI*523*t)+0.7*sin(2*PI*1307*t)+0.45*sin(2*PI*2093*t)+0.3*sin(2*PI*3371*t))*exp(-4.5*t)+0.4*(random(0)*2-1)*exp(-60*t)", post: "anull" },
  ding: { d: 1.2, expr: "0.25*(random(0)*2-1)*exp(-80*t)+if(gt(t,0.06),0.45*(sin(2*PI*2093*(t-0.06))+0.6*sin(2*PI*3136*(t-0.06)))*exp(-5*(t-0.06)),0)", post: "anull" },
  whoosh: { d: 0.45, expr: "0.7*(random(0)*2-1)*sin(PI*t/0.45)", post: "highpass=f=900,lowpass=f=6000" },
};
const SFX_GAIN = 0.1995; // −14 dB
// ffmpeg's sine source is generated at 1/8 amplitude: ×8 brings it to full scale, ×0.5623 puts its peak at −5 dBFS.
const BEEP_GAIN = 0.5623 * 8;
const BEEP_PAD = 0.02;

function mix(voiceWav, timeline, out) {
  const D = timeline.duration.toFixed(3);
  const spans = timeline.beeps.map(([a, b]) => `between(t,${(a - BEEP_PAD).toFixed(3)},${(b + BEEP_PAD).toFixed(3)})`);
  const B = spans.length ? spans.join("+") : "0";
  const parts = [
    `[0:a]asetnsamples=n=32:p=0,volume='if(${B},0,1)':eval=frame,apad=whole_dur=${D}[v]`,
    `sine=frequency=1000:sample_rate=${RATE}:duration=${D},asetnsamples=n=32:p=0,volume='if(${B},${BEEP_GAIN},0)':eval=frame[bp]`,
  ];
  const labels = ["[v]", "[bp]"];
  timeline.sfx.forEach((event, i) => {
    const s = SFX[event.kind];
    parts.push(`aevalsrc=exprs='${s.expr}':s=${RATE}:d=${s.d},${s.post},volume=${SFX_GAIN},adelay=${Math.round(event.at * 1000)}:all=1,apad=whole_dur=${D}[s${i}]`);
    labels.push(`[s${i}]`);
  });
  parts.push(`${labels.join("")}amix=inputs=${labels.length}:normalize=0:duration=first,atrim=0:${D},alimiter=limit=0.97,aformat=channel_layouts=stereo[out]`);
  execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-i", voiceWav, "-filter_complex", parts.join(";"), "-map", "[out]", "-c:a", "aac", "-b:a", "192k", "-ar", String(RATE), out]);
}

/** Per-frame speech energy for the mouths: RMS per 1/30 s, normalised to the 95th percentile, fast attack / soft release. */
function rmsEnvelope(pcm, frames) {
  const win = RATE / FPS;
  const raw = Array.from({ length: frames }, (_, f) => {
    let sum = 0; const a = Math.floor(f * win), b = Math.min(pcm.length, Math.floor((f + 1) * win));
    for (let i = a; i < b; i++) sum += pcm[i] * pcm[i];
    return b > a ? Math.sqrt(sum / (b - a)) : 0;
  });
  const sorted = raw.filter((v) => v > 0.002).sort((x, y) => x - y);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] || 1;
  let prev = 0;
  return raw.map((v) => { const n = Math.min(1, v / p95); prev = Math.max(n, prev * 0.62); return Math.round(prev * 1000) / 1000; });
}

/**
 * Jump-cut pacing: any pause between two words longer than MAX_GAP is cut down to MAX_GAP (keeping the tail of the
 * previous word and the breath before the next), and every later timing shifts left by the removed amount.
 */
const MAX_GAP = Number(process.env.VIRAL_MAX_GAP ?? 0.2);
function tighten(pcm, times) {
  const keep = []; // [startSample, endSample)
  const out = times.map((t) => ({ ...t }));
  let cursor = 0, removed = 0;
  for (let i = 1; i < times.length; i++) {
    const gap = times[i].start - times[i - 1].end;
    if (gap <= MAX_GAP) continue;
    const cutFrom = Math.floor((times[i - 1].end + MAX_GAP * 0.6) * RATE);
    const cutTo = Math.floor((times[i].start - MAX_GAP * 0.4) * RATE);
    if (cutTo <= cutFrom) continue;
    keep.push([cursor, cutFrom]);
    removed += (cutTo - cutFrom) / RATE;
    cursor = cutTo;
    for (let k = i; k < out.length; k++) { out[k].start = times[k].start - removed; out[k].end = times[k].end - removed; }
  }
  keep.push([cursor, pcm.length]);
  const length = keep.reduce((n, [a, b]) => n + (b - a), 0);
  const result = new Float32Array(length);
  let at = 0;
  for (const [a, b] of keep) {
    const slice = pcm.subarray(a, b);
    // 4 ms fades at each splice so the cut never clicks.
    const fade = Math.min(176, Math.floor(slice.length / 2));
    result.set(slice, at);
    for (let i = 0; i < fade; i++) { result[at + i] *= i / fade; result[at + slice.length - 1 - i] *= i / fade; }
    at += slice.length;
  }
  return { pcm: result, times: out };
}

// ---------------------------------------------------------------------------------------------------- main
/** Reels must land at or under this length; a slower voice is sped up (pitch kept) to fit, at most MAX_TEMPO. */
const TARGET_SECONDS = Number(process.env.VIRAL_TARGET_SECONDS ?? 29.9);
const MAX_TEMPO = Number(process.env.VIRAL_MAX_TEMPO ?? 1.25);

async function generate(spec, engine) {
  const voices = {};
  let chars = 0;
  const lines = [];
  for (const line of spec.lines) {
    const tokens = tokenizeLine(line.text);
    const result = engine === "elevenlabs" ? await ttsElevenLabs(line, tokens) : engine === "edge" ? ttsEdge(line, tokens) : engine === "sapi" ? ttsSapi(line, tokens) : ttsPlaceholder(line, tokens);
    voices[line.speaker] = engine === "elevenlabs" ? EL_VOICES[line.speaker] : engine === "edge" ? EDGE_VOICES[line.speaker].voice : engine;
    chars += result.chars;
    lines.push({ tokens, result });
  }
  /** Decode every line at a tempo, trim, jump-cut long pauses, and lay out the words. */
  const assemble = (tempo) => {
    const perLine = [], pcms = [];
    for (const { tokens, result } of lines) {
      let pcm = decode(result.path, tempo);
      const times = result.times.map((t) => ({ start: t.start / tempo, end: t.end / tempo }));
      // Trim leading/trailing silence the engine added beyond the first/last word, keeping a little air.
      const first = Math.max(0, times[0].start - 0.04), last = times[times.length - 1].end + 0.1;
      pcm = pcm.subarray(Math.floor(first * RATE), Math.min(pcm.length, Math.ceil(last * RATE)));
      const shifted = times.map((t) => ({ start: t.start - first, end: Math.min(t.end - first, pcm.length / RATE) }));
      const tight = tighten(pcm, shifted);
      perLine.push({ tokens, times: tight.times, duration: tight.pcm.length / RATE });
      pcms.push(tight.pcm);
    }
    return { pcms, ...layoutWords(spec.lines, perLine) };
  };
  let tempo = 1;
  let built = assemble(tempo);
  let timeline = checkSpec(spec, built.words, built.speechEnd);
  if (timeline.duration > TARGET_SECONDS) {
    // Speech scales with tempo; the end card and gaps do not. Solve for the tempo that lands on the target.
    const fixed = timeline.duration - built.speechEnd + LEAD_IN;
    tempo = Math.min(MAX_TEMPO, (built.speechEnd - LEAD_IN) / (TARGET_SECONDS - fixed) * 1.01);
    built = assemble(tempo);
    timeline = checkSpec(spec, built.words, built.speechEnd);
  }
  const { pcms, words, speechEnd } = built;

  // Voice track: lead-in, lines, gaps — exactly the offsets layoutWords used. Peak-normalised to −1 dBFS.
  const voice = new Float32Array(Math.ceil(timeline.duration * RATE));
  let at = Math.round(LEAD_IN * RATE);
  pcms.forEach((pcm) => { voice.set(pcm.subarray(0, Math.max(0, Math.min(pcm.length, voice.length - at))), at); at += pcm.length + Math.round(LINE_GAP * RATE); });
  let peak = 0; for (const s of voice) peak = Math.max(peak, Math.abs(s));
  if (peak > 0) { const g = 0.89 / peak; for (let i = 0; i < voice.length; i++) voice[i] *= g; }

  const dir = join(PUBLIC, spec.id);
  mkdirSync(dir, { recursive: true });
  const voiceWav = join(CACHE, `${spec.id}.voice.wav`);
  writeWav(voiceWav, voice);
  mix(voiceWav, timeline, join(dir, "audio.m4a"));
  writeFileSync(join(dir, "words.json"), JSON.stringify(words, null, 1));
  writeFileSync(join(dir, "rms.json"), JSON.stringify(rmsEnvelope(voice, timeline.durationInFrames)));
  const usd = engine === "elevenlabs" ? Math.round((chars / 1000) * pricePer1k(MODEL) * 1e6) / 1e6 : 0;
  const meta = { id: spec.id, mode: engine, durationSec: timeline.duration, speechEndSec: speechEnd, hasAudio: true, voices, characters: chars, usd, generatedAt: new Date().toISOString(),
    tempo: Math.round(tempo * 1000) / 1000, beeps: timeline.beeps, sfx: timeline.sfx };
  writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 2));
  return meta;
}

let engine;
if (requested === "dryrun") engine = chooseDryrunEngine();
else if (requested === "elevenlabs") { if (!key) throw new Error("TTS_MODE=elevenlabs needs ELEVENLABS_API_KEY in .env."); engine = "elevenlabs"; }
else engine = key ? "elevenlabs" : chooseDryrunEngine();

// Pre-flight budget check for the whole run (uncached lines only), so a paid run never stops half-way.
if (engine === "elevenlabs") {
  const uncached = reels.flatMap((spec) => spec.lines).filter((line) => {
    const { text } = spokenLine(tokenizeLine(line.text));
    return !existsSync(join(CACHE, `${hash("elevenlabs", EL_VOICES[line.speaker], MODEL, EL_SETTINGS[line.speaker], text)}.mp3`));
  }).reduce((n, line) => n + spokenLine(tokenizeLine(line.text)).text.length, 0);
  const cap = Number(process.env.MAX_TEST_BUDGET_USD ?? 5);
  const cost = (uncached / 1000) * pricePer1k(MODEL);
  const spent = ledgerTotal();
  console.log(`ElevenLabs pre-flight · ${uncached} new characters · est $${cost.toFixed(4)} · ledger $${spent.toFixed(4)} / cap $${cap}`);
  if (spent + cost > cap) {
    const message = `ElevenLabs refused by the budget guard: $${spent.toFixed(4)} spent + $${cost.toFixed(4)} > MAX_TEST_BUDGET_USD $${cap}.`;
    if (requested === "elevenlabs") throw new BudgetError(`${message} Raise MAX_TEST_BUDGET_USD in .env to allow this run.`);
    console.warn(`! ${message}\n! Using the $0 dry run instead. Raise MAX_TEST_BUDGET_USD and run TTS_MODE=elevenlabs for the real voice.`);
    engine = chooseDryrunEngine();
  }
}

console.log(`viral:audio · ${reels.length} reel(s) · engine ${engine}${requested === "auto" ? " (auto)" : ""}`);
const results = [];
for (const spec of reels) {
  const started = Date.now();
  let meta;
  try {
    meta = await generate(spec, engine);
  } catch (error) {
    if (error instanceof BudgetError && requested === "auto") {
      console.warn(`! ${error.message}\n! Falling back to the $0 dry run. Raise MAX_TEST_BUDGET_USD and run TTS_MODE=elevenlabs for the real voice.`);
      engine = chooseDryrunEngine();
      meta = await generate(spec, engine);
    } else throw error;
  }
  results.push(meta);
  const flagOut = meta.durationSec < 25 || meta.durationSec > 30 ? "  ← outside 25–30 s" : "";
  console.log(`  ${spec.id.padEnd(36)} ${meta.mode.padEnd(10)} ${meta.durationSec.toFixed(2)} s · tempo ${meta.tempo.toFixed(2)} · ${meta.beeps.length} beeps · ${meta.sfx.length} sfx · $${meta.usd.toFixed(4)} · ${((Date.now() - started) / 1000).toFixed(1)} s${flagOut}`);
}
const spent = results.reduce((s, m) => s + m.usd, 0);
console.log(`done · spend this run $${spent.toFixed(4)} · audio in remotion/public/viral/<id>/`);
