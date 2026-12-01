// Pure timing core shared by the audio script (Node, type-stripped) and the composition (bundled).
// Tokenises the script markup, estimates timings when no audio exists, and resolves every cue to seconds.
import type { Line, Overlay, SfxKind, Shot, Speaker, ViralReelSpec, When, Word } from "../types.ts";

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const CARD_SECONDS = 3.5;
export const LEAD_IN = 0.2;
export const LINE_GAP = 0.16;

export interface Token { display: string; spoken: string; isBeep: boolean; isCode: boolean }

const MARKUP = /\[\[(BEEP|SAY):([^\]]+)\]\]|`([^`]+)`|(\S+)/g;

/** Split one line into display/spoken tokens. Punctuation glued to markup (e.g. `[[BEEP:x]]!`) stays with the token. */
export function tokenizeLine(text: string): Token[] {
  const tokens: Token[] = [];
  let match: RegExpExecArray | null;
  MARKUP.lastIndex = 0;
  while ((match = MARKUP.exec(text))) {
    const [, kind, body, code, plain] = match;
    if (kind === "BEEP") tokens.push({ display: "[BLEEP]", spoken: body.trim(), isBeep: true, isCode: false });
    else if (kind === "SAY") {
      const [shown, spoken = shown] = body.split("|");
      tokens.push({ display: shown.trim(), spoken: spoken.trim(), isBeep: false, isCode: false });
    } else if (code) tokens.push({ display: code, spoken: code.replace(/[_.()=]/g, " ").replace(/\s+/g, " ").trim(), isBeep: false, isCode: true });
    else {
      // Glue trailing punctuation that follows a markup token ("[[BEEP:x]]!" lexes as two matches).
      const prev = tokens[tokens.length - 1];
      const end = match.index;
      if (prev && /^[!?.,;:…]+$/.test(plain) && text[end - 1] !== " ") { prev.display += plain; prev.spoken += plain; continue; }
      tokens.push({ display: plain, spoken: plain, isBeep: false, isCode: false });
    }
  }
  return tokens;
}

/** The text sent to TTS and the [start, end) character range of each token inside it. */
export function spokenLine(tokens: Token[]): { text: string; ranges: [number, number][] } {
  let text = "";
  const ranges: [number, number][] = [];
  tokens.forEach((token, i) => {
    if (i > 0) text += " ";
    const start = text.length;
    text += token.spoken;
    ranges.push([start, text.length]);
  });
  return { text, ranges };
}

export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9₹#]/g, "");

/** Rough timings for a line when no TTS ran: syllable-ish weight per word plus punctuation pauses. */
export function estimateLine(tokens: Token[], pace = 1): { start: number; end: number }[] {
  let t = 0;
  return tokens.map((token) => {
    const letters = token.spoken.replace(/[^a-z0-9]/gi, "").length;
    const dur = Math.max(0.14, (0.1 + letters * 0.05) / pace);
    const start = t;
    t += dur;
    if (/[.!?…]$/.test(token.display)) t += 0.24;
    else if (/[,;:]$/.test(token.display)) t += 0.1;
    return { start, end: start + dur };
  });
}

/** Lay out lines one after another with LEAD_IN and LINE_GAP, producing global word timings. */
export function layoutWords(lines: Line[], perLine: { tokens: Token[]; times: { start: number; end: number }[]; duration: number }[]): { words: Word[]; offsets: number[]; speechEnd: number } {
  const words: Word[] = [];
  const offsets: number[] = [];
  let t = LEAD_IN;
  perLine.forEach(({ tokens, times, duration }, lineIndex) => {
    offsets.push(t);
    tokens.forEach((token, i) => words.push({
      word: token.display, spoken: token.spoken, startSec: round(t + times[i].start), endSec: round(t + times[i].end),
      isBeep: token.isBeep, isCode: token.isCode, speaker: lines[lineIndex].speaker as Speaker, line: lineIndex,
    }));
    t += duration + LINE_GAP;
  });
  return { words, offsets, speechEnd: round(t - LINE_GAP) };
}

export function estimateWords(spec: ViralReelSpec): { words: Word[]; speechEnd: number } {
  const perLine = spec.lines.map((line) => {
    const tokens = tokenizeLine(line.text);
    const times = estimateLine(tokens);
    return { tokens, times, duration: (times[times.length - 1]?.end ?? 0) + 0.1 };
  });
  const { words, speechEnd } = layoutWords(spec.lines, perLine);
  return { words, speechEnd };
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Index of the first word at or after `from` where the phrase starts. Throws if the phrase is never spoken. */
export function findPhrase(words: Word[], phrase: string, from = 0): number {
  const want = phrase.split(/\s+/).map(norm).filter(Boolean);
  const said = words.map((w) => norm(w.isBeep ? w.spoken : w.word));
  const alt = words.map((w) => norm(w.spoken));
  for (let i = from; i <= words.length - want.length; i++) {
    if (want.every((w, k) => said[i + k] === w || alt[i + k] === w || said[i + k].startsWith(w) || alt[i + k].startsWith(w))) return i;
  }
  throw new Error(`Cue "${phrase}" is never spoken after word ${from}.`);
}

export interface TimedShot { shot: Shot; index: number; start: number; end: number; wordIndex: number }
export interface SfxEvent { kind: SfxKind; at: number }
export interface Timeline {
  words: Word[];
  shots: TimedShot[];
  beeps: [number, number][];
  speechEnd: number;
  cardStart: number;
  duration: number;
  durationInFrames: number;
  sfx: SfxEvent[];
}

/** Seconds (absolute) at which a `When` happens inside a shot. */
export function whenSec(when: When, shot: TimedShot, words: Word[]): number {
  if (when.cue) {
    const i = findPhrase(words, when.cue, shot.wordIndex);
    return Math.max(shot.start, words[i].startSec - 0.05);
  }
  return shot.start + (when.at ?? 0);
}

export function buildTimeline(spec: ViralReelSpec, words: Word[], speechEnd: number): Timeline {
  const shots: TimedShot[] = [];
  let from = 0;
  spec.shots.forEach((shot, index) => {
    const wordIndex = index === 0 ? 0 : findPhrase(words, shot.cue, from);
    const start = index === 0 ? 0 : Math.max(shots[index - 1].start + 0.6, words[wordIndex].startSec - 0.12);
    shots.push({ shot, index, start: round(start), end: 0, wordIndex });
    from = wordIndex + 1;
  });
  const cardStart = round(speechEnd + 0.25);
  const duration = round(cardStart + CARD_SECONDS);
  shots.forEach((s, i) => { s.end = i + 1 < shots.length ? shots[i + 1].start : cardStart; });
  const beeps = words.filter((w) => w.isBeep).map((w) => [w.startSec, w.endSec] as [number, number]);
  const sfx: SfxEvent[] = [{ kind: "boom", at: 0.05 }];
  for (const s of shots) {
    if (s.shot.sfx) sfx.push({ kind: s.shot.sfx, at: s.start });
    if (s.shot.whip && !s.shot.sfx) sfx.push({ kind: "whoosh", at: Math.max(0, s.start - 0.12) });
    for (const o of s.shot.overlays ?? []) if (o.type === "stamp" && o.sfx) sfx.push({ kind: o.sfx, at: whenSec(o, s, words) });
  }
  sfx.push({ kind: "ding", at: cardStart + 0.1 });
  return { words, shots, beeps, speechEnd, cardStart, duration, durationInFrames: Math.ceil(duration * FPS), sfx };
}

/** Every human-readable string a viewer can see or hear, for the tone lint. Beeped words appear as [BLEEP]. */
export function visibleText(spec: ViralReelSpec): string[] {
  const out = [spec.title, ...spec.lines.map((l) => tokenizeLine(l.text).map((t) => t.display).join(" ")), spec.transfer.question, ...spec.transfer.options, spec.transfer.explanation];
  const visit = (o: Overlay) => {
    if (o.type === "stamp") out.push(o.text, o.sub ?? "");
    if (o.type === "code") out.push(o.title, ...o.lines);
    if (o.type === "ledger") out.push(o.title, ...o.rows.flatMap((r) => [r.label, r.value]));
    if (o.type === "bars") out.push(o.title, o.overflowLabel ?? "");
    if (o.type === "chat") out.push(o.name, o.status ?? "", ...o.bubbles.map((b) => b.text));
    if (o.type === "chip") out.push(o.text);
  };
  for (const shot of spec.shots) {
    shot.overlays?.forEach(visit);
    for (const a of shot.actors) for (const key of ["label", "sign", "gate", "medal", "paddle"] as const) {
      const v = (a as unknown as Record<string, unknown>)[key];
      if (typeof v === "string") out.push(v);
    }
  }
  return out.filter(Boolean);
}

/** Speech-only word count (what the brief's 75–105 word budget measures). */
export const wordCount = (spec: ViralReelSpec) => spec.lines.reduce((n, l) => n + tokenizeLine(l.text).length, 0);

/** Caption chunks: 2–4 words, broken at sentence ends, speaker or line changes and long pauses. */
export interface Chunk { words: Word[]; start: number; end: number }

export function chunkWords(words: Word[]): Chunk[] {
  const chunks: Chunk[] = [];
  let current: Word[] = [];
  const flush = () => { if (current.length) chunks.push({ words: current, start: current[0].startSec, end: current[current.length - 1].endSec }); current = []; };
  words.forEach((w, i) => {
    const prev = words[i - 1];
    if (prev && (w.speaker !== prev.speaker || w.line !== prev.line || w.startSec - prev.endSec > 0.4)) flush();
    const letters = current.reduce((n, x) => n + x.word.length, 0);
    if (current.length >= 4 || (current.length >= 3 && letters + w.word.length > 16) || (current.length >= 2 && letters + w.word.length > 20)) flush();
    current.push(w);
    if (/[.!?…:]$/.test(w.word) && current.length >= 1) flush();
  });
  flush();
  // Each chunk stays until the next one starts (or briefly after its last word).
  chunks.forEach((c, i) => { const next = chunks[i + 1]; c.end = next ? Math.min(next.start - 0.02, c.end + 0.6) : c.end + 0.5; });
  return chunks;
}

const vttTime = (s: number) => { const ms = Math.max(0, Math.round(s * 1000)); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`; };

/** WebVTT captions matching the burned-in chunks (beeped words stay [BLEEP]). */
export function toVtt(words: Word[]): string {
  const cues = chunkWords(words).map((c, i) => `${i + 1}\n${vttTime(c.start)} --> ${vttTime(c.end)}\n${c.words.map((w) => w.word).join(" ")}\n`);
  return `WEBVTT\n\n${cues.join("\n")}`;
}
