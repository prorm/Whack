// Bob and Alice: original, fictional characters for CAPABLE reels, drawn in plain SVG so they render identically in the
// Remotion MP4 and in the in-app player. Bob is an overconfident junior engineer; Alice is the calm senior who finds the
// bug. Every pose is a bounded enum (expression, reaction); nothing here accepts free-form geometry.
import React from "react";
import { C } from "./stage";

export type Who = "bob" | "alice";
export type Expression = "neutral" | "smug" | "confident" | "worried" | "panic" | "facepalm" | "calm" | "pointing" | "relieved" | "cheer";

const PALETTE = {
  bob: { skin: "#C98B5F", skinShade: "#A86F48", hair: "#24170F", top: "#139E82", topShade: "#0C7A64", accent: "#3DF5C8" },
  alice: { skin: "#8E5B3C", skinShade: "#734630", hair: "#15131F", top: "#5B4BC4", topShade: "#463A9C", accent: "#A396FF" },
} as const;

/** Mouth, eye and brow geometry per expression, in the 200×260 character box (face centre ≈ 100,92). */
function face(expression: Expression, talking: boolean) {
  const open = talking ? 1 : 0;
  switch (expression) {
    case "smug": return { brows: ["M70 66 Q82 58 92 64", "M108 60 Q122 52 134 58"], eyes: "lidded", mouth: "M84 122 Q104 128 120 114", fill: false };
    case "confident": return { brows: ["M70 62 Q82 54 92 60", "M108 60 Q120 54 132 62"], eyes: "open", mouth: open ? "M80 116 Q100 140 120 116 Z" : "M80 116 Q100 134 120 116", fill: Boolean(open) };
    case "worried": return { brows: ["M70 64 Q82 58 94 66", "M106 66 Q118 58 130 64"], eyes: "open", mouth: "M84 124 Q92 118 100 124 Q108 130 116 122", fill: false };
    case "panic": return { brows: ["M68 56 Q82 48 94 58", "M106 58 Q118 48 132 56"], eyes: "wide", mouth: "M90 116 Q100 104 110 116 Q110 138 100 140 Q90 138 90 116 Z", fill: true };
    case "facepalm": return { brows: ["M72 66 L94 66", "M106 66 L128 66"], eyes: "closed", mouth: "M86 126 Q100 118 114 126", fill: false };
    case "calm": return { brows: ["M72 64 Q82 60 92 63", "M108 63 Q118 60 128 64"], eyes: "soft", mouth: open ? "M86 118 Q100 132 114 118 Z" : "M86 118 Q100 128 114 118", fill: Boolean(open) };
    case "pointing": return { brows: ["M72 62 Q82 58 92 62", "M108 62 Q118 58 128 62"], eyes: "open", mouth: open ? "M86 116 Q100 132 114 116 Z" : "M88 120 L112 120", fill: Boolean(open) };
    case "relieved": return { brows: ["M72 62 Q82 58 92 62", "M108 62 Q118 58 128 62"], eyes: "closed", mouth: "M84 116 Q100 132 116 116", fill: false };
    case "cheer": return { brows: ["M70 58 Q82 50 94 58", "M106 58 Q118 50 130 58"], eyes: "happy", mouth: "M80 112 Q100 146 120 112 Z", fill: true };
    default: return { brows: ["M72 64 L92 63", "M108 63 L128 64"], eyes: "open", mouth: open ? "M88 118 Q100 130 112 118 Z" : "M88 120 Q100 124 112 120", fill: Boolean(open) };
  }
}

function Eyes({ kind, blink }: { kind: string; blink: boolean }) {
  const ink = "#121018";
  if (kind === "closed" || blink) return <g stroke={ink} strokeWidth={4} strokeLinecap="round" fill="none"><path d="M72 88 Q82 94 92 88" /><path d="M108 88 Q118 94 128 88" /></g>;
  if (kind === "happy") return <g stroke={ink} strokeWidth={4.5} strokeLinecap="round" fill="none"><path d="M72 90 Q82 80 92 90" /><path d="M108 90 Q118 80 128 90" /></g>;
  if (kind === "lidded") return <g><ellipse cx={82} cy={88} rx={10} ry={6} fill="#fff" /><ellipse cx={118} cy={88} rx={10} ry={6} fill="#fff" /><circle cx={85} cy={89} r={4} fill={ink} /><circle cx={121} cy={89} r={4} fill={ink} />
    <path d="M70 84 L94 84 M106 84 L130 84" stroke={ink} strokeWidth={4} strokeLinecap="round" /></g>;
  const ry = kind === "wide" ? 13 : kind === "soft" ? 8 : 10;
  const pupil = kind === "wide" ? 3.5 : 5;
  return <g><ellipse cx={82} cy={88} rx={10} ry={ry} fill="#fff" /><ellipse cx={118} cy={88} rx={10} ry={ry} fill="#fff" />
    <circle cx={83} cy={89} r={pupil} fill={ink} /><circle cx={119} cy={89} r={pupil} fill={ink} /></g>;
}

/** One character. `frame` drives idle breathing, blinking and talking; `still` (reduced motion) freezes them. */
export const Character: React.FC<{ who: Who; expression: Expression; height: number; frame: number; talking?: boolean; still?: boolean; flip?: boolean; headOnly?: boolean }> =
  ({ who, expression, height, frame, talking = false, still = false, flip = false, headOnly = false }) => {
    const p = PALETTE[who];
    const t = still ? 0 : frame;
    const breathe = still ? 0 : Math.sin(t / 14) * 1.6;
    const blink = !still && t % 97 > 92;
    const mouthOpen = talking && !still && Math.floor(t / 4) % 2 === 0;
    const f = face(expression, mouthOpen);
    const ink = "#121018";
    const armUp = expression === "cheer";
    const point = expression === "pointing";
    const palm = expression === "facepalm";
    return (
      <svg width={headOnly ? height : (height * 200) / 260} height={height} viewBox={headOnly ? "34 10 132 150" : "0 0 200 260"} style={{ overflow: headOnly ? "hidden" : "visible", transform: flip ? "scaleX(-1)" : undefined }} aria-hidden>
        {/* body */}
        <g transform={`translate(0 ${breathe})`}>
          <path d="M34 260 Q36 186 100 178 Q164 186 166 260 Z" fill={p.top} />
          <path d="M100 178 Q132 182 150 204 L140 260 L100 260 Z" fill={p.topShade} opacity={0.55} />
          {who === "bob" ? <><path d="M76 182 Q100 206 124 182" stroke={p.accent} strokeWidth={5} fill="none" strokeLinecap="round" />
            <path d="M58 186 Q100 214 142 186" stroke="#2A2F3A" strokeWidth={9} fill="none" strokeLinecap="round" /><circle cx={58} cy={186} r={9} fill="#2A2F3A" /><circle cx={142} cy={186} r={9} fill="#2A2F3A" /></>
            : <><path d="M82 180 L100 214 L118 180" fill="#F4F3EE" /><path d="M82 180 L100 214 L72 236 Z M118 180 L100 214 L128 236 Z" fill={p.topShade} /></>}
          {/* arms */}
          {armUp ? <><path d="M44 214 Q22 160 34 124" stroke={p.top} strokeWidth={22} strokeLinecap="round" fill="none" /><circle cx={34} cy={120} r={12} fill={p.skin} />
            <path d="M156 214 Q178 160 166 124" stroke={p.top} strokeWidth={22} strokeLinecap="round" fill="none" /><circle cx={166} cy={120} r={12} fill={p.skin} /></>
            : point ? <><path d="M156 214 Q190 196 214 168" stroke={p.top} strokeWidth={22} strokeLinecap="round" fill="none" /><circle cx={218} cy={164} r={11} fill={p.skin} />
              <path d="M222 160 L240 146" stroke={p.skin} strokeWidth={7} strokeLinecap="round" /></> : null}
          {/* neck and head */}
          <rect x={86} y={150} width={28} height={34} rx={10} fill={p.skinShade} />
          <ellipse cx={100} cy={96} rx={52} ry={60} fill={p.skin} />
          <ellipse cx={48} cy={98} rx={9} ry={13} fill={p.skinShade} /><ellipse cx={152} cy={98} rx={9} ry={13} fill={p.skinShade} />
          {who === "bob"
            ? <path d="M48 84 Q44 34 92 30 Q86 18 100 14 Q104 26 112 28 Q120 16 132 22 Q124 30 130 34 Q160 48 152 86 Q142 60 120 56 Q96 66 72 56 Q56 64 48 84 Z" fill={p.hair} />
            : <><circle cx={100} cy={30} r={22} fill={p.hair} /><path d="M46 96 Q40 38 100 36 Q160 38 154 96 Q150 64 128 54 Q100 70 70 56 Q52 66 46 96 Z" fill={p.hair} /></>}
          <Eyes kind={f.eyes} blink={blink} />
          {who === "alice" && <g stroke={ink} strokeWidth={3} fill="none" opacity={0.85}><rect x={68} y={78} width={28} height={22} rx={6} /><rect x={104} y={78} width={28} height={22} rx={6} /><path d="M96 88 L104 88" /></g>}
          <g stroke={ink} strokeWidth={4.5} strokeLinecap="round" fill="none">{f.brows.map((d, i) => <path key={i} d={d} />)}</g>
          <path d={f.mouth} stroke={ink} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill={f.fill ? "#5A1F24" : "none"} />
          <ellipse cx={72} cy={112} rx={9} ry={5} fill="#E06A5A" opacity={expression === "panic" || expression === "worried" ? 0 : 0.22} />
          <ellipse cx={128} cy={112} rx={9} ry={5} fill="#E06A5A" opacity={expression === "panic" || expression === "worried" ? 0 : 0.22} />
          {palm && <g><path d="M152 236 Q164 186 140 150" stroke={p.top} strokeWidth={24} strokeLinecap="round" fill="none" />
            <path d="M140 150 Q126 118 112 98" stroke={p.skin} strokeWidth={17} strokeLinecap="round" fill="none" />
            <g transform="rotate(-18 96 82)"><rect x={66} y={68} width={58} height={30} rx={14} fill={p.skin} stroke={p.skinShade} strokeWidth={3} />
              <path d="M74 70 L74 64 M86 69 L86 61 M98 69 L98 62 M110 70 L110 65" stroke={p.skin} strokeWidth={9} strokeLinecap="round" /></g></g>}
        </g>
      </svg>
    );
  };

/** A small head-only avatar for chat threads and UI cards. */
export const Avatar: React.FC<{ who: Who; size: number }> = ({ who, size }) => (
  <div style={{ width: size, height: size, borderRadius: size, overflow: "hidden", background: who === "bob" ? "rgba(61,245,200,0.18)" : "rgba(163,150,255,0.2)", flex: "none", display: "grid", placeItems: "center" }}>
    <Character who={who} expression={who === "bob" ? "confident" : "calm"} height={size} frame={0} still headOnly />
  </div>
);

export const CAST_COLOR: Record<Who, string> = { bob: C.signal, alice: C.violet };
export const CAST_NAME: Record<Who, string> = { bob: "Bob", alice: "Alice" };
