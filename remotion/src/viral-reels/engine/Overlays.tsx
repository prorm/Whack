// 2.5D glass HUD layer over the 3D stage: impact stamps, code diffs, ledger tables, backoff bars, chat, chips.
// Each overlay enters at its cue and leaves when a later overlay takes its slot or the shot ends.
import React from "react";
import { useCurrentFrame } from "remotion";
import type { Overlay, Slot, Tone, Word } from "../types";
import { C, clamp01, easeBack, easeOut, toneColor } from "../cast/kit";
import { FPS, findPhrase, type TimedShot } from "./timeline";
import { FONT_DISPLAY, FONT_MONO } from "./fonts";

const STACK_TOP = 130;
const STACK_GAP = 24;
const CENTER_Y = 900;
const CARD_W = 1080 - 140;

/** Monospace size that fits the longest line of a code card. */
export const codeFont = (lines: string[]) => Math.min(33, Math.floor((CARD_W - 130) / (Math.max(...lines.map((l) => l.length)) * 0.6)));
/** Stamp size that keeps the slab inside the frame. */
export const stampFont = (text: string) => Math.min(112, Math.floor(880 / (text.length * 0.66)));

/** Estimated on-screen height of an overlay, used to stack the top and mid slots without collisions. */
export function overlayHeight(o: Overlay): number {
  switch (o.type) {
    case "stamp": return stampFont(o.text) * 1.15 + 50 + (o.sub ? 64 : 0);
    case "chip": return 62;
    case "code": return 108 + o.lines.length * Math.max(52, codeFont(o.lines) * 1.6);
    case "ledger": return 84 + o.rows.length * 70;
    case "bars": return 470;
    case "chat": return 170 + o.bubbles.length * 76;
  }
}

/** Where each slot starts in this shot, and where the stacked top+mid content ends (px from the top). */
export function layoutShot(shot: TimedShot): { y: Record<Slot, number>; bottom: number } {
  const overlays = shot.shot.overlays ?? [];
  const slotOf = (o: Overlay): Slot => ("slot" in o && o.slot) || (o.type === "stamp" ? "center" : "top");
  const height = (slot: Slot) => Math.max(0, ...overlays.filter((o) => slotOf(o) === slot).map(overlayHeight));
  const top = STACK_TOP;
  const hTop = height("top");
  const mid = hTop > 0 ? top + hTop + STACK_GAP : top;
  const hMid = height("mid");
  return { y: { top, mid, center: CENTER_Y }, bottom: Math.max(hTop > 0 ? top + hTop : 0, hMid > 0 ? mid + hMid : 0) };
}

/** Time of a cue, searched from `after` onward (falls back to the shot start), plus an optional offset. */
export function cueTime(words: Word[], shot: TimedShot, cue: string | undefined, at: number | undefined, base: number): number {
  if (!cue) return base + (at ?? 0);
  const fromWord = Math.max(shot.wordIndex, words.findIndex((w) => w.startSec >= base - 0.06));
  let i: number;
  try { i = findPhrase(words, cue, fromWord < 0 ? shot.wordIndex : fromWord); } catch { i = findPhrase(words, cue, shot.wordIndex); }
  return Math.max(shot.start, words[i].startSec - 0.05) + (at ?? 0);
}

export interface TimedOverlay { overlay: Overlay; start: number; end: number }

export function timeOverlays(shot: TimedShot, words: Word[]): TimedOverlay[] {
  const list = (shot.shot.overlays ?? []).map((overlay) => ({ overlay, start: cueTime(words, shot, overlay.cue, overlay.at, shot.start), end: shot.end }));
  for (const item of list) {
    const slot = "slot" in item.overlay ? item.overlay.slot ?? "top" : "top";
    const next = list.filter((o) => o !== item && o.start > item.start && ("slot" in o.overlay ? o.overlay.slot ?? "top" : "top") === slot).sort((a, b) => a.start - b.start)[0];
    if (next) item.end = next.start;
  }
  return list;
}

const glass: React.CSSProperties = {
  background: "linear-gradient(160deg, rgba(17,24,43,0.86), rgba(7,10,18,0.78))",
  border: "1.5px solid rgba(148,163,184,0.22)",
  borderRadius: 26,
  boxShadow: "0 30px 80px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.08)",
  backdropFilter: "blur(14px)",
};

const money = /(₹[\d,]+|\b\d{3}\b|23505)/g;
function Highlighted({ text, color }: { text: string; color: string }) {
  const parts = text.split(money);
  return <>{parts.map((p, i) => (i % 2 === 1 ? <span key={i} style={{ color }}>{p}</span> : <React.Fragment key={i}>{p}</React.Fragment>))}</>;
}

export const OverlayLayer: React.FC<{ shot: TimedShot; words: Word[]; mood: string }> = ({ shot, words }) => {
  const frame = useCurrentFrame();
  const sec = frame / FPS;
  const items = timeOverlays(shot, words);
  return (
    <>
      {items.map((item, i) => {
        const t = sec - item.start;
        const out = sec - item.end;
        if (t < 0 || out > 0.25) return null;
        const exit = out > 0 ? clamp01(out / 0.25) : 0;
        return <OverlayView key={i} item={item} t={t} exit={exit} words={words} shot={shot} />;
      })}
    </>
  );
};

const OverlayView: React.FC<{ item: TimedOverlay; t: number; exit: number; words: Word[]; shot: TimedShot }> = ({ item, t, exit, words, shot }) => {
  const o = item.overlay;
  const slot = ("slot" in o ? o.slot : undefined) ?? (o.type === "stamp" ? "center" : "top");
  const top = layoutShot(shot).y[slot];
  const frame = useCurrentFrame();
  const sec = frame / FPS;
  const fade = 1 - exit;
  const rise = -40 * exit;

  if (o.type === "stamp") {
    const k = clamp01(t / 0.2);
    const scale = t < 0.2 ? 2.3 - 1.3 * easeOut(k) : 1 + 0.03 * Math.sin(t * 9) * Math.exp(-t * 3);
    const color = toneColor(o.tone);
    const flash = Math.max(0, 1 - t / 0.25);
    return (
      <div style={{ position: "absolute", left: 0, right: 0, top: top + 10, display: "flex", justifyContent: "center", opacity: Math.min(1, k * 3) * fade, transform: `translateY(${rise}px)` }}>
        <div style={{ transform: `rotate(${o.tilt ?? -3}deg) scale(${scale})`, filter: t < 0.12 ? `blur(${(1 - t / 0.12) * 6}px)` : undefined, textAlign: "center" }}>
          <div style={{
            fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: stampFont(o.text), lineHeight: 0.95, letterSpacing: "-0.02em", color,
            padding: "18px 34px 20px", border: `8px solid ${color}`, borderRadius: 18, background: "rgba(7,10,18,0.82)",
            boxShadow: `0 0 ${40 + flash * 80}px ${color}88, inset 0 0 30px ${color}33`, textShadow: `0 0 24px ${color}aa`, whiteSpace: "nowrap",
          }}>{o.text}</div>
          {o.sub && <div style={{ marginTop: 14, fontFamily: FONT_MONO, fontWeight: 700, fontSize: 34, color: C.white, background: color, display: "inline-block", padding: "6px 18px", borderRadius: 10, letterSpacing: "0.04em" }}>{o.sub}</div>}
        </div>
      </div>
    );
  }

  const enter = easeBack(clamp01(t / 0.32));
  const tilt = (1 - easeOut(clamp01(t / 0.6))) * 14;
  const bob = Math.sin(sec * 1.6) * 4;
  const frameStyle: React.CSSProperties = {
    position: "absolute", left: 70, right: 70, top: top + bob + rise,
    opacity: Math.min(1, enter) * fade,
    transform: `perspective(1600px) rotateX(${tilt * 0.6}deg) rotateY(${-tilt}deg) translateY(${(1 - enter) * 60}px) scale(${0.92 + 0.08 * enter})`,
    transformOrigin: "50% 0%",
  };

  if (o.type === "chip") {
    const color = toneColor(o.tone, C.white);
    return (
      <div style={{ ...frameStyle, left: 0, right: 0, display: "flex", justifyContent: "center", transform: `translateY(${(1 - enter) * 30 + rise}px)` }}>
        <div style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 32, color, padding: "12px 26px", borderRadius: 999, background: "rgba(7,10,18,0.8)", border: `2px solid ${color}66`, letterSpacing: "0.05em" }}>{o.text}</div>
      </div>
    );
  }

  if (o.type === "code") {
    const base = toneColor(o.tone, C.cyan);
    const size = codeFont(o.lines);
    return (
      <div style={{ ...frameStyle, ...glass, padding: 0, overflow: "hidden", borderColor: `${base}55` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 26px", borderBottom: "1px solid rgba(148,163,184,0.18)", background: "rgba(255,255,255,0.03)" }}>
          {[C.crimson, C.amber, C.emerald].map((c) => <span key={c} style={{ width: 16, height: 16, borderRadius: 8, background: c, opacity: 0.9 }} />)}
          <span style={{ marginLeft: 10, fontFamily: FONT_MONO, fontSize: 28, color: "#94A3B8" }}>{o.title}</span>
        </div>
        <div style={{ padding: "18px 0 22px" }}>
          {o.lines.map((line, i) => {
            const lineT = t - 0.1 - i * 0.14;
            const chars = Math.max(0, Math.floor(lineT * 70));
            const shown = line.slice(0, chars);
            const mark = o.mark?.find((m) => m.line === i);
            const markAt = mark ? cueTime(words, shot, mark.cue, mark.at, item.start) : Infinity;
            const mk = clamp01((sec - markAt) / 0.18);
            const mc = mark ? toneColor(mark.tone as Tone) : base;
            return (
              <div key={i} style={{ position: "relative", display: "flex", alignItems: "center", padding: "6px 26px 6px 30px", minHeight: 52, background: mk > 0 ? `${mc}${Math.round(mk * 40).toString(16).padStart(2, "0")}` : undefined, transform: mk > 0 && mk < 1 ? `scale(${1 + 0.03 * Math.sin(mk * Math.PI)})` : undefined }}>
                {mk > 0 && <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 8, background: mc, opacity: mk }} />}
                <span style={{ width: 44, fontFamily: FONT_MONO, fontSize: 24, color: "#475569" }}>{i + 1}</span>
                <span style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: size, color: mk > 0 ? C.white : "#CBD5E1", whiteSpace: "pre" }}>{shown}{chars < line.length && lineT > 0 ? <span style={{ background: base, color: base }}>_</span> : null}</span>
                {mk >= 1 && (mark?.tone === "crimson" || mark?.tone === "emerald") && <span style={{ marginLeft: "auto", fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 34, color: mc }}>{mark.tone === "crimson" ? "✗" : "✓"}</span>}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (o.type === "ledger") {
    return (
      <div style={{ ...frameStyle, ...glass, padding: "22px 30px 16px" }}>
        <div style={{ fontFamily: FONT_MONO, fontSize: 26, letterSpacing: "0.12em", color: "#94A3B8", marginBottom: 10 }}>{o.title}</div>
        {o.rows.map((row, i) => {
          const rt = sec - cueTime(words, shot, row.cue, row.at, item.start);
          if (rt < 0) return null;
          const k = easeBack(clamp01(rt / 0.25));
          const color = toneColor(row.tone, C.white);
          return (
            <div key={i} style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 20, padding: "10px 0", borderTop: i ? "1px solid rgba(148,163,184,0.14)" : undefined, transform: `translateX(${(1 - k) * -80}px)`, opacity: Math.min(1, k) }}>
              <span style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 31, color: "#E2E8F0" }}>{row.label}</span>
              <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 48, color, textShadow: `0 0 18px ${color}66`, whiteSpace: "nowrap" }}>{row.value}</span>
            </div>
          );
        })}
      </div>
    );
  }

  if (o.type === "bars") {
    const color = toneColor(o.tone, C.crimson);
    const H = 300;
    const scaleMax = o.cap ?? o.max ?? 16;
    return (
      <div style={{ ...frameStyle, ...glass, padding: "22px 30px 18px", overflow: "visible" }}>
        <div style={{ fontFamily: FONT_MONO, fontSize: 26, letterSpacing: "0.1em", color: "#94A3B8" }}>{o.title}</div>
        <div style={{ position: "relative", height: H, display: "flex", alignItems: "flex-end", gap: 16, marginTop: 50 }}>
          {o.cap && <div style={{ position: "absolute", left: -10, right: -10, bottom: H, borderTop: `4px dashed ${color}`, zIndex: 2 }}><span style={{ position: "absolute", right: 0, top: -50, fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 34, color }}>CAP {o.cap}{o.unit}</span></div>}
          {o.values.map((v, i) => {
            const bt = t - 0.15 - i * 0.2;
            const k = easeOut(clamp01(bt / 0.3));
            const jitter = o.jitter && v >= scaleMax ? 1 - 0.12 * Math.abs(Math.sin(sec * 3 + i * 1.7)) : 1;
            const h = (Math.min(v, o.cap ?? v) / scaleMax) * H * k * jitter;
            const overflow = !o.cap && v > scaleMax;
            return (
              <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%", position: "relative" }}>
                <div style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 26, color: k > 0.5 ? C.white : "transparent", marginBottom: 6, position: overflow ? "absolute" : "static", top: overflow ? -40 - Math.min(140, (v / scaleMax) * 18) * k : undefined }}>{v}{o.unit}</div>
                <div style={{ width: "100%", height: overflow ? H + Math.min(150, (v / scaleMax) * 18) * k : h, maxHeight: overflow ? undefined : H, borderRadius: "10px 10px 4px 4px", background: `linear-gradient(180deg, ${color}, ${color}66)`, boxShadow: `0 0 24px ${color}66`, opacity: k > 0 ? 1 : 0, transform: overflow ? `scaleY(${k})` : undefined, transformOrigin: "bottom" }} />
                <div style={{ fontFamily: FONT_MONO, fontSize: 22, color: "#64748B", marginTop: 8 }}>{o.labels?.[i] ?? `#${i + 1}`}</div>
              </div>
            );
          })}
        </div>
        {o.overflowLabel && t > 1.6 && <div style={{ position: "absolute", left: 30, bottom: -34, fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 46, color, transform: `rotate(-4deg) scale(${1 + 0.05 * Math.sin(sec * 8)})`, textShadow: `0 0 20px ${color}` }}>{o.overflowLabel}</div>}
      </div>
    );
  }

  if (o.type === "chat") {
    const shownBubbles = o.bubbles.map((b) => ({ ...b, at: cueTime(words, shot, b.cue, b.at, item.start) })).filter((b) => sec >= b.at);
    const elapsed = Math.max(0, sec - item.start);
    return (
      <div style={{ ...frameStyle, ...glass, left: 170, right: 170, padding: 0, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "18px 24px", background: "rgba(255,255,255,0.04)", borderBottom: "1px solid rgba(148,163,184,0.18)" }}>
          <div style={{ width: 54, height: 54, borderRadius: 27, background: `linear-gradient(135deg, ${C.violet}, ${C.cyan})` }} />
          <div>
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 32, color: C.white }}>{o.name}</div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 22, color: "#94A3B8" }}>no reply · {Math.min(5, Math.floor(elapsed * 1.3))}s</div>
          </div>
        </div>
        <div style={{ padding: "18px 22px 20px", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 12 }}>
          {shownBubbles.map((b, i) => {
            const k = easeBack(clamp01((sec - b.at) / 0.22));
            return <div key={i} style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 36, color: "#04130D", background: i === 0 ? C.emerald : C.crimson, padding: "12px 24px", borderRadius: "24px 24px 6px 24px", transform: `scale(${k})`, transformOrigin: "right bottom" }}><Highlighted text={b.text} color="#0B1020" /></div>;
          })}
          <div style={{ fontFamily: FONT_MONO, fontSize: 22, color: "#94A3B8" }}>{o.status} ✓✓</div>
        </div>
      </div>
    );
  }
  return null;
};
