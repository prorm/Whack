// Kinetic captions: 2–4 heavy uppercase words per chunk in the lower-centre safe zone (66–76 % of the height).
// The active word pops in amber (emerald on proof shots); beeped words become a red glitch [BLEEP] box.
import React, { useMemo } from "react";
import { useCurrentFrame } from "remotion";
import type { Word } from "../types";
import { C, easeOut } from "../cast/kit";
import { chunkWords, FPS, HEIGHT } from "./timeline";
import { FONT_DISPLAY, FONT_MONO } from "./fonts";

const SPEAKER = { ravi: { name: "RAVI · ON-CALL", color: C.crimson }, narrator: { name: "NARRATOR", color: C.cyan }, intern: { name: "INTERN", color: C.violet } } as const;

export const KineticCaptions: React.FC<{ words: Word[]; proof: boolean; hideAfter: number }> = ({ words, proof, hideAfter }) => {
  const frame = useCurrentFrame();
  const sec = frame / FPS;
  const chunks = useMemo(() => chunkWords(words), [words]);
  if (sec >= hideAfter) return null;
  const chunk = chunks.find((c) => sec >= c.start - 0.06 && sec < c.end);
  if (!chunk) return null;
  const enter = easeOut(Math.min(1, (sec - chunk.start + 0.06) / 0.12));
  const accent = proof ? C.emerald : C.amber;
  const who = SPEAKER[chunk.words[0].speaker];
  return (
    <div style={{ position: "absolute", left: 50, right: 50, top: HEIGHT * 0.66, height: HEIGHT * 0.1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
      <div style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 24, letterSpacing: "0.14em", color: who.color, marginBottom: 10, padding: "4px 14px", borderRadius: 8, background: "rgba(7,10,18,0.7)" }}>{who.name}</div>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: "6px 34px", transform: `translateY(${(1 - enter) * 24}px) scale(${0.94 + 0.06 * enter})` }}>
        {chunk.words.map((w, i) => {
          const active = sec >= w.startSec - 0.03 && sec <= w.endSec + 0.05;
          const spoken = sec > w.endSec;
          const since = (sec - w.startSec) * FPS;
          const kick = active ? 1 - easeOut(Math.min(1, since / 5)) : 0;
          const pop = 1 + 0.05 * kick;
          if (w.isBeep) {
            const jx = Math.sin(frame * 7.1 + i) * 5, jy = Math.cos(frame * 5.3) * 3;
            return (
              <span key={i} style={{ fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 70, color: "#fff", background: C.crimson, padding: "2px 18px", borderRadius: 8, transform: `translate(${jx}px, ${jy}px) skewX(-8deg) scale(${pop})`, textShadow: `4px 0 ${C.cyan}, -4px 0 #ff00aa`, boxShadow: `0 0 30px ${C.crimson}`, display: "inline-block" }}>
                {w.word}
              </span>
            );
          }
          return (
            <span key={i} style={{
              fontFamily: w.isCode ? FONT_MONO : FONT_DISPLAY, fontWeight: 900, fontSize: w.isCode ? 66 : 84, lineHeight: 1.02, textTransform: w.isCode ? "none" : "uppercase",
              color: active ? accent : spoken ? "#FFFFFF" : "rgba(255,255,255,0.88)", display: "inline-block", transform: `translateY(${-10 * kick}px) scale(${pop})`,
              WebkitTextStroke: "12px #000", paintOrder: "stroke fill", textShadow: active ? `0 0 28px ${accent}99, 0 6px 0 #000` : "0 6px 0 #000", letterSpacing: "-0.01em",
            }}>{w.word}</span>
          );
        })}
      </div>
    </div>
  );
};
