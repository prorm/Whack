// Screen-level censor beat: while a beeped word plays, a CENSORED tape strip slaps across the frame with an RGB-split
// glitch and a red edge pulse. (Ravi's own mouth bar is drawn in 3D by BaldStaffEng.)
import React from "react";
import { useCurrentFrame } from "remotion";
import { C, rng } from "../cast/kit";
import { FPS } from "./timeline";
import { FONT_DISPLAY } from "./fonts";

export const CensorOverlay: React.FC<{ beeps: [number, number][] }> = ({ beeps }) => {
  const frame = useCurrentFrame();
  const sec = frame / FPS;
  const index = beeps.findIndex(([a, b]) => sec >= a - 0.02 && sec <= b + 0.05);
  if (index < 0) return null;
  const r = rng(frame * 31 + 7);
  const bars = Array.from({ length: 6 }, () => ({ y: r() * 1920, h: 8 + r() * 40, x: (r() - 0.5) * 60, c: r() > 0.5 ? "rgba(56,189,248,0.35)" : "rgba(244,63,94,0.4)" }));
  const tilt = index % 2 === 0 ? -9 : 8;
  return (
    <>
      <div style={{ position: "absolute", inset: 0, boxShadow: `inset 0 0 160px ${C.crimson}`, mixBlendMode: "screen" }} />
      {bars.map((b, i) => <div key={i} style={{ position: "absolute", left: b.x, right: -b.x, top: b.y, height: b.h, background: b.c, mixBlendMode: "screen" }} />)}
      <div style={{ position: "absolute", left: -60, right: -60, top: 300, display: "flex", justifyContent: "center", transform: `rotate(${tilt}deg)` }}>
        <div style={{ width: "100%", textAlign: "center", background: "#000", color: "#fff", fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 92, letterSpacing: "0.3em", padding: "10px 0", borderTop: `10px solid ${C.crimson}`, borderBottom: `10px solid ${C.crimson}`, textShadow: `5px 0 ${C.cyan}, -5px 0 ${C.crimson}` }}>CENSORED</div>
      </div>
    </>
  );
};
