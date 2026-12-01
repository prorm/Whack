// Shared primitives for the Educational Motion Compiler. Every scene is a pure function of the frame and of
// simulator output, so a render is deterministic and the same components drive the in-app interactive player.
import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

export const C = {
  ink: "#05060A",
  ink2: "#0B0D14",
  panel: "rgba(18,21,32,0.86)",
  panelSolid: "#111521",
  line: "rgba(255,255,255,0.10)",
  lineStrong: "rgba(255,255,255,0.22)",
  text: "#F4F3EE",
  muted: "rgba(244,243,238,0.62)",
  dim: "rgba(244,243,238,0.30)",
  signal: "#3DF5C8",
  signalDeep: "#0FB894",
  bad: "#FF5A4F",
  amber: "#FFB800",
  violet: "#A396FF",
  blue: "#5AADFF",
} as const;
export const TONE: Record<string, string> = { ok: C.signal, bad: C.bad, retry: C.amber, lost: C.dim, info: C.blue };

export const FONT = {
  display: "'InterDisplay', 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
  sans: "'InterDisplay', 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
  mono: "'JetBrainsMono', 'JetBrains Mono', ui-monospace, Consolas, monospace",
};

export const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const INOUT = Easing.bezier(0.65, 0, 0.35, 1);

/** Clamped tween between two frames. */
export const ramp = (f: number, a: number, b: number, from = 0, to = 1, easing = OUT) =>
  b <= a ? (f >= b ? to : from) : interpolate(f, [a, b], [from, to], { ...CLAMP, easing });
export const pop = (f: number, at: number, fps = 30, damping = 14, stiffness = 180) =>
  spring({ frame: f - at, fps, config: { damping, stiffness, mass: 1 } });
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Stage geometry. Scenes lay out in design pixels; portrait renders stack instead of placing side by side. */
export function useStage() {
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const portrait = height > width;
  return { W: width, H: height, portrait, fps, durationInFrames, pad: portrait ? 72 : 112, top: portrait ? 210 : 150 };
}

/** Scene wrapper: an enter and exit move that keeps the background continuous between scenes. */
export const SceneFrame: React.FC<{ duration: number; children: React.ReactNode; reduced?: boolean }> = ({ duration, children, reduced }) => {
  const f = useCurrentFrame();
  const enter = reduced ? 1 : ramp(f, 0, 16);
  const exit = reduced ? 1 : ramp(f, duration - 12, duration, 1, 0, INOUT);
  return (
    <AbsoluteFill style={{ opacity: Math.min(enter, exit), transform: `translateY(${(1 - enter) * 28}px) scale(${lerp(0.985, 1, exit)})`,
      filter: enter < 1 ? `blur(${(1 - enter) * 8}px)` : undefined }}>
      {children}
    </AbsoluteFill>
  );
};

/** Calm, deterministic backdrop: a slow drifting glow and a faint measurement grid. */
export const Backdrop: React.FC<{ tint?: string }> = ({ tint = "rgba(61,245,200,0.09)" }) => {
  const f = useCurrentFrame();
  const { portrait } = useStage();
  const x = 50 + Math.sin(f / 140) * 14;
  const y = 36 + Math.cos(f / 170) * 10;
  return (
    <AbsoluteFill style={{ backgroundColor: C.ink }}>
      <AbsoluteFill style={{ backgroundImage: `radial-gradient(ellipse at ${x}% ${y}%, ${tint}, transparent 58%), radial-gradient(ellipse at ${100 - x}% ${100 - y * 0.6}%, rgba(90,173,255,0.07), transparent 62%)` }} />
      <AbsoluteFill style={{ backgroundImage: "linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)",
        backgroundSize: portrait ? "60px 60px" : "64px 64px", backgroundPosition: `0 ${(f * 0.3) % 64}px`, maskImage: "radial-gradient(ellipse at 50% 45%, black 30%, transparent 80%)" }} />
    </AbsoluteFill>
  );
};

export const Kicker: React.FC<{ children: React.ReactNode; color?: string; size?: number; style?: React.CSSProperties }> = ({ children, color = C.signal, size = 22, style }) => (
  <div style={{ fontFamily: FONT.mono, fontSize: size, letterSpacing: "0.16em", textTransform: "uppercase", color, fontWeight: 700, ...style }}>{children}</div>
);

/** Scene heading that slides in, with an underline that draws itself. */
export const Heading: React.FC<{ text: string; at?: number; size?: number; color?: string }> = ({ text, at = 0, size, color = C.text }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W } = useStage();
  const p = pop(f, at + 2);
  const fontSize = size ?? (portrait ? 64 : 58);
  return (
    <div style={{ position: "absolute", left: pad, top: portrait ? 140 : 76, width: W - pad * 2 }}>
      <div style={{ fontFamily: FONT.display, fontWeight: 800, fontSize, letterSpacing: "-0.03em", lineHeight: 1.04, color,
        opacity: interpolate(p, [0, 0.4], [0, 1], CLAMP), transform: `translateX(${(1 - p) * -40}px)` }}>{text}</div>
      <div style={{ marginTop: 18, height: 4, width: `${ramp(f, at + 8, at + 34) * (portrait ? 46 : 22)}%`, background: `linear-gradient(90deg, ${C.signal}, transparent)`, borderRadius: 2 }} />
    </div>
  );
};

export const Panel: React.FC<{ style?: React.CSSProperties; children: React.ReactNode; glow?: string }> = ({ style, children, glow }) => (
  <div style={{ background: C.panel, border: `1.5px solid ${glow ?? C.line}`, borderRadius: 22, boxShadow: glow ? `0 0 0 1px ${glow}33, 0 18px 60px ${glow}22` : "0 18px 60px rgba(0,0,0,0.35)", ...style }}>
    {children}
  </div>
);

export const Chip: React.FC<{ children: React.ReactNode; color?: string; size?: number; style?: React.CSSProperties }> = ({ children, color = C.muted, size = 22, style }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: `${size * 0.28}px ${size * 0.6}px`, borderRadius: 999, border: `1.5px solid ${color}66`,
    color, fontFamily: FONT.mono, fontSize: size, fontWeight: 700, letterSpacing: "0.04em", background: `${color}14`, whiteSpace: "nowrap", ...style }}>{children}</span>
);

/** A rubber-stamp verdict that lands with a short, damped settle. */
export const Stamp: React.FC<{ text: string; at: number; color: string; size?: number; rotate?: number }> = ({ text, at, color, size = 40, rotate = -4 }) => {
  const f = useCurrentFrame();
  const p = pop(f, at, 30, 11, 260);
  if (f < at) return null;
  return (
    <div style={{ display: "inline-block", padding: `${size * 0.24}px ${size * 0.5}px`, border: `4px solid ${color}`, color, borderRadius: 14, fontFamily: FONT.display,
      fontWeight: 900, fontSize: size, letterSpacing: "-0.01em", transform: `rotate(${rotate}deg) scale(${lerp(1.6, 1, p)})`, opacity: Math.min(1, p * 1.6),
      background: `${color}12`, boxShadow: `0 0 40px ${color}33` }}>{text}</div>
  );
};

/** Simple glyphs for architecture stops, drawn in SVG so they stay crisp at any size. */
export const Glyph: React.FC<{ kind: string; size: number; color: string }> = ({ kind, size, color }) => {
  const s = { fill: "none", stroke: color, strokeWidth: 2.4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg width={size} height={size} viewBox="0 0 48 48">
      {kind === "client" && <><rect x="14" y="5" width="20" height="38" rx="4" {...s} /><path d="M21 37h6" {...s} /></>}
      {kind === "gateway" && <><path d="M24 5l15 6v11c0 10-6.5 17-15 21C15.5 39 9 32 9 22V11z" {...s} /><path d="M17 24l5 5 9-10" {...s} /></>}
      {kind === "service" && <><path d="M17 12l-9 12 9 12M31 12l9 12-9 12" {...s} /><path d="M27 9l-6 30" {...s} /></>}
      {kind === "queue" && <><rect x="6" y="14" width="10" height="20" rx="2" {...s} /><rect x="19" y="14" width="10" height="20" rx="2" {...s} /><rect x="32" y="14" width="10" height="20" rx="2" {...s} /></>}
      {kind === "database" && <><ellipse cx="24" cy="11" rx="14" ry="5" {...s} /><path d="M10 11v26c0 2.8 6.3 5 14 5s14-2.2 14-5V11" {...s} /><path d="M10 24c0 2.8 6.3 5 14 5s14-2.2 14-5" {...s} /></>}
    </svg>
  );
};

/** Caption bar. Captions are timed per scene in the spec and never overlap. */
export const CaptionBar: React.FC<{ text: string | null; age: number; remaining: number }> = ({ text, age, remaining }) => {
  const { portrait, W } = useStage();
  if (!text) return null;
  const opacity = Math.min(ramp(age, 0, 6), ramp(remaining, 0, 5));
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: portrait ? 250 : 58, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
      <div style={{ maxWidth: portrait ? W - 120 : 1360, padding: portrait ? "18px 30px" : "14px 30px", borderRadius: 16, background: "rgba(5,6,10,0.84)",
        border: `1px solid ${C.line}`, color: C.text, fontFamily: FONT.sans, fontWeight: 600, fontSize: portrait ? 42 : 38, lineHeight: 1.28, textAlign: "center",
        opacity, transform: `translateY(${(1 - opacity) * 10}px)` }}>{text}</div>
    </div>
  );
};
