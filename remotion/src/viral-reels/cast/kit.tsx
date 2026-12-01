// Shared building blocks for the procedural cast: palette, clocks, seeded randomness, label textures and boxes.
// Every animation reads the Remotion frame (never useFrame), so renders are deterministic.
import React, { createContext, useContext, useEffect, useMemo } from "react";
import * as THREE from "three";
import { useCurrentFrame } from "remotion";
import type { Tone, Vec3, When, Word } from "../types";
import { FPS, whenSec, type TimedShot } from "../engine/timeline";

export const C = {
  bg: "#070A12", emerald: "#10B981", crimson: "#F43F5E", amber: "#F59E0B", cyan: "#38BDF8", white: "#F8FAFC",
  ink: "#0B1020", slate: "#1E293B", steel: "#64748B", violet: "#8B5CF6", orange: "#FB923C", skin: "#C68B5E", skinLight: "#E0AC7E", gold: "#FACC15",
} as const;
export const toneColor = (tone: Tone | undefined, fallback: string = C.white) => (tone ? ({ crimson: C.crimson, emerald: C.emerald, amber: C.amber, cyan: C.cyan, white: C.white } as const)[tone] : fallback);

/** Reel-wide data every actor can read: word timings, speech energy, beep spans. */
export interface ReelCtx { words: Word[]; rms: number[]; beeps: [number, number][] }
export const ReelContext = createContext<ReelCtx>({ words: [], rms: [], beeps: [] });
export const ShotContext = createContext<TimedShot | null>(null);

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
export const easeInOut = (x: number) => { const t = clamp01(x); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const easeBack = (x: number) => { const t = clamp01(x); const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** mulberry32: the same seed always gives the same sequence. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Clock for the current shot: absolute seconds, seconds since the shot started, and resolvers for cues. */
export function useClock() {
  const frame = useCurrentFrame();
  const shot = useContext(ShotContext);
  const reel = useContext(ReelContext);
  const sec = frame / FPS;
  const start = shot?.start ?? 0;
  const at = (when: When | undefined, fallback = 0): number => (when && shot ? whenSec(when, shot, reel.words) : start + fallback);
  /** Seconds since `when` (negative before it). */
  const since = (when: When | undefined, fallback = 0) => sec - at(when, fallback);
  return { frame, sec, local: sec - start, dur: shot ? shot.end - shot.start : 1, at, since, reel, shot };
}

/** Speech energy at this frame, only while `speaker` is the one talking. */
export function useMouth(speaker: Word["speaker"]): { open: number; censored: boolean } {
  const { frame, sec, reel } = useClock();
  const word = reel.words.find((w) => sec >= w.startSec - 0.05 && sec <= w.endSec + 0.12);
  const talking = word?.speaker === speaker;
  const censored = reel.beeps.some(([a, b]) => sec >= a - 0.04 && sec <= b + 0.06) && talking;
  const energy = reel.rms[frame] ?? 0;
  return { open: talking ? energy : 0, censored };
}

const textureCache = new Map<string, THREE.CanvasTexture>();
/** A crisp label texture drawn on a canvas (system fonts only, so nothing loads asynchronously). */
export function useLabel(text: string, opts: { bg?: string; fg?: string; w?: number; h?: number; font?: string; border?: string; mono?: boolean; size?: number } = {}) {
  const { bg = C.ink, fg = C.white, w = 512, h = 128, border, mono, size } = opts;
  const key = JSON.stringify([text, bg, fg, w, h, border, mono, size]);
  const texture = useMemo(() => {
    const cached = textureCache.get(key);
    if (cached) return cached;
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext("2d")!;
    if (bg !== "transparent") { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    if (border) { g.strokeStyle = border; g.lineWidth = Math.max(6, h * 0.06); g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth); }
    g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle";
    const family = mono ? "Consolas, 'Courier New', monospace" : "'Arial Black', Impact, 'Segoe UI', sans-serif";
    let px = size ?? Math.floor(h * 0.56);
    g.font = `900 ${px}px ${family}`;
    while (g.measureText(text).width > w * 0.9 && px > 10) { px -= 2; g.font = `900 ${px}px ${family}`; }
    g.fillText(text, w / 2, h / 2 + px * 0.04);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    textureCache.set(key, t);
    return t;
  }, [key]);
  return texture;
}

/** A flat label plane facing +z. */
export const Label: React.FC<{ text: string; w: number; h: number; position?: Vec3; rotation?: Vec3; bg?: string; fg?: string; border?: string; mono?: boolean; glow?: number }> = ({ text, w, h, position, rotation, bg, fg, border, mono, glow = 0.35 }) => {
  const map = useLabel(text, { bg, fg, border, mono, w: 512, h: Math.max(64, Math.round(512 * (h / w))) });
  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={[w, h]} />
      <meshStandardMaterial map={map} emissiveMap={map} emissive="#ffffff" emissiveIntensity={glow} roughness={0.6} toneMapped={false} transparent={bg === "transparent"} alphaTest={bg === "transparent" ? 0.05 : 0} depthWrite={bg !== "transparent"} />
    </mesh>
  );
};

/** Box helper: <B s={[w,h,d]} p={[x,y,z]} c="#hex" />. */
export const B: React.FC<{ s: Vec3; p?: Vec3; r?: Vec3; c: string; e?: string; ei?: number; rough?: number; metal?: number; opacity?: number; children?: React.ReactNode }> = ({ s, p, r, c, e, ei = 1, rough = 0.55, metal = 0.05, opacity, children }) => (
  <mesh position={p} rotation={r} castShadow>
    <boxGeometry args={s} />
    <meshStandardMaterial color={c} emissive={e ?? "#000000"} emissiveIntensity={e ? ei : 0} roughness={rough} metalness={metal} transparent={opacity !== undefined} opacity={opacity ?? 1} />
    {children}
  </mesh>
);

/** Soft contact shadow under an actor. */
export const Shadow: React.FC<{ r?: number; opacity?: number }> = ({ r = 0.6, opacity = 0.45 }) => (
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
    <circleGeometry args={[r, 32]} />
    <meshBasicMaterial color="#000000" transparent opacity={opacity} depthWrite={false} />
  </mesh>
);

/** Position an actor: pop in at its cue, then glide from pos to `to` over moveDur. */
export const Placement: React.FC<{ pos: Vec3; to?: Vec3; moveDur?: number; rotY?: number; scale?: number; when?: When; children: React.ReactNode }> = ({ pos, to, moveDur = 1.5, rotY = 0, scale = 1, when, children }) => {
  const { since } = useClock();
  const t = since(when, 0);
  if (when && (when.cue || when.at) && t < 0) return null;
  const appear = when && (when.cue || when.at) ? easeBack(t / 0.28) : 1;
  const p = to ? lerp3(pos, to, easeInOut(t / moveDur)) : pos;
  return <group position={p} rotation={[0, rotY, 0]} scale={scale * Math.max(0.001, appear)}>{children}</group>;
};

export function useDispose(obj: { dispose: () => void }) { useEffect(() => () => obj.dispose(), [obj]); }
