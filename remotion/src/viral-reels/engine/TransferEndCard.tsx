// The last 3.5 s: a pause card with the fresh-number transfer question. The answer is never shown here: the learner
// answers it in CAPABLE, where checking it is practice only and awards nothing.
import React from "react";
import { useCurrentFrame } from "remotion";
import type { ViralReelSpec } from "../types";
import { C, clamp01, easeBack, easeOut } from "../cast/kit";
import { CARD_SECONDS, FPS } from "./timeline";
import { FONT_DISPLAY, FONT_MONO } from "./fonts";

const MONEY = /(\d[\d,.]*%|₹[\d,]+|\b\d+\s?s\b|#\d+|'[a-z.]+'|event_ids?|SELECT|UNIQUE|422|2\/2)/g;

export const TransferEndCard: React.FC<{ spec: ViralReelSpec; start: number }> = ({ spec, start }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS - start;
  if (t < 0) return null;
  const bg = clamp01(t / 0.3);
  const card = easeBack(clamp01((t - 0.08) / 0.4));
  const left = Math.max(0, Math.ceil(CARD_SECONDS - t));
  const ring = clamp01(t / CARD_SECONDS);
  const parts = spec.transfer.question.split(MONEY);
  return (
    <div style={{ position: "absolute", inset: 0, background: `rgba(5,7,13,${0.88 * bg})`, backdropFilter: `blur(${10 * bg}px)`, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: 940, transform: `translateY(${(1 - card) * 120}px) scale(${0.9 + 0.1 * card})`, opacity: Math.min(1, card * 1.4), borderRadius: 40, padding: "54px 56px 48px", background: "linear-gradient(165deg, rgba(20,28,48,0.97), rgba(8,11,20,0.97))", border: `2px solid ${C.amber}66`, boxShadow: `0 40px 120px rgba(0,0,0,0.6), 0 0 80px ${C.amber}22` }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 34 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 34, color: "#1A1200", background: C.amber, padding: "12px 24px", borderRadius: 999, letterSpacing: "0.02em" }}>
            <span style={{ display: "inline-flex", gap: 6 }}><i style={{ width: 9, height: 30, background: "#1A1200", borderRadius: 2 }} /><i style={{ width: 9, height: 30, background: "#1A1200", borderRadius: 2 }} /></span>
            PAUSE &amp; ANSWER IN CAPABLE
          </div>
          <svg width="92" height="92" viewBox="0 0 92 92">
            <circle cx="46" cy="46" r="38" fill="none" stroke="rgba(148,163,184,0.25)" strokeWidth="8" />
            <circle cx="46" cy="46" r="38" fill="none" stroke={C.amber} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${2 * Math.PI * 38}`} strokeDashoffset={`${2 * Math.PI * 38 * ring}`} transform="rotate(-90 46 46)" />
            <text x="46" y="58" textAnchor="middle" fontFamily="InterDisplay, Arial Black" fontWeight={900} fontSize="34" fill="#fff">{left}</text>
          </svg>
        </div>
        <div style={{ fontFamily: FONT_MONO, fontSize: 26, color: "#94A3B8", letterSpacing: "0.1em", marginBottom: 16 }}>FRESH NUMBERS · #{spec.conceptId}</div>
        <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 58, lineHeight: 1.16, color: C.white, letterSpacing: "-0.01em" }}>
          {parts.map((p, i) => (i % 2 === 1 ? <span key={i} style={{ color: C.amber }}>{p}</span> : <React.Fragment key={i}>{p}</React.Fragment>))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18, marginTop: 40 }}>
          {spec.transfer.options.map((option, i) => {
            const k = easeOut(clamp01((t - 0.35 - i * 0.12) / 0.3));
            return (
              <div key={option} style={{ display: "flex", alignItems: "center", gap: 22, padding: "22px 28px", borderRadius: 22, border: "2px solid rgba(148,163,184,0.28)", background: "rgba(255,255,255,0.04)", transform: `translateX(${(1 - k) * 60}px)`, opacity: k }}>
                <span style={{ width: 58, height: 58, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 32, color: C.bg, background: i === 0 ? C.cyan : C.violet }}>{String.fromCharCode(65 + i)}</span>
                <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 40, color: "#E2E8F0" }}>{option}</span>
              </div>
            );
          })}
        </div>
        <div style={{ marginTop: 36, fontFamily: FONT_MONO, fontSize: 22, color: "#64748B", letterSpacing: "0.06em" }}>CAPABLE · {spec.course === "ml" ? "PAYLANE ML DEMO" : "PAYLANE DEMO"} · practice only · watching awards nothing</div>
      </div>
    </div>
  );
};
