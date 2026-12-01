// Reel engine scenes: character stage, chat thread, reaction burst, kinetic caption and the counterfactual payoff.
// Each is a pure function of the frame, the validated props and simulator output. Motion intensity is a bounded prop;
// intensity 0 and reduced motion render calm, static equivalents. No decorative shaking, no free-form transforms.
import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { Avatar, CAST_COLOR, CAST_NAME, Character, type Expression, type Who } from "./characters";
import { backoffOf, formatPaise, textOf, traceOf } from "./data";
import type { SceneProps } from "./scenesFlow";
import { C, Chip, FONT, Heading, INOUT, Kicker, Panel, Stamp, TONE, lerp, pop, ramp, useStage } from "./stage";

const rnd = (i: number) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x) };

// ---------------------------------------------------------------- particles shared by reactions
export const Burst: React.FC<{ kind: "error" | "sweat" | "confetti" | "shock" | "cheer"; intensity: number; at: number; cx: number; cy: number; radius: number; reduced?: boolean }> =
  ({ kind, intensity, at, cx, cy, radius, reduced }) => {
    const f = useCurrentFrame();
    if (f < at) return null;
    const still = reduced || intensity === 0;
    const count = still ? 6 : intensity === 1 ? 12 : 22;
    const t = still ? 1 : Math.min(1, (f - at) / 26);
    const fade = still ? 1 : 1 - ramp(f, at + 30, at + 52);
    const colors = kind === "confetti" || kind === "cheer" ? [C.signal, C.amber, C.violet, C.blue, C.bad] : kind === "sweat" ? [C.blue] : [C.bad, C.amber];
    return (
      <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }} width={1} height={1} aria-hidden>
        {Array.from({ length: count }, (_, i) => {
          const angle = (i / count) * Math.PI * 2 + rnd(i) * 0.6
          const dist = radius * (0.55 + rnd(i + 9) * 0.6) * (still ? 1 : 0.3 + 0.7 * t)
          const x = cx + Math.cos(angle) * dist
          const y = cy + Math.sin(angle) * dist + (kind === "sweat" && !still ? t * 40 : 0)
          const color = colors[i % colors.length]
          if (kind === "sweat") return <path key={i} d={`M${x} ${y - 14} Q${x + 9} ${y} ${x} ${y + 8} Q${x - 9} ${y} ${x} ${y - 14} Z`} fill={color} opacity={0.85 * fade} />
          if (kind === "confetti" || kind === "cheer") return <rect key={i} x={x - 7} y={y - 4} width={14} height={8} rx={2} fill={color} opacity={fade} transform={`rotate(${rnd(i + 3) * 180} ${x} ${y})`} />
          return <path key={i} d={`M${cx + Math.cos(angle) * dist * 0.55} ${cy + Math.sin(angle) * dist * 0.55} L${x} ${y}`} stroke={color} strokeWidth={kind === "shock" ? 5 : 7} strokeLinecap="round" opacity={fade} />
        })}
      </svg>
    );
  };

// ---------------------------------------------------------------- speech bubble
const Bubble: React.FC<{ text: string; color: string; at: number; tail: "left" | "right" | "center"; width: number; size: number; reduced?: boolean }> = ({ text, color, at, tail, width, size, reduced }) => {
  const f = useCurrentFrame();
  if (f < at) return null;
  const p = reduced ? 1 : Math.min(1, pop(f, at, 30, 13, 220));
  const shown = reduced ? text.length : Math.min(text.length, Math.floor((f - at) * 2.4));
  return (
    <div style={{ position: "relative", width, opacity: Math.min(1, p * 1.4), transform: `scale(${lerp(0.86, 1, p)})`, transformOrigin: tail === "right" ? "bottom right" : tail === "left" ? "bottom left" : "bottom center" }}>
      <div style={{ background: "#F7F6F2", color: "#121018", borderRadius: 30, padding: `${size * 0.5}px ${size * 0.66}px`, fontFamily: FONT.sans, fontWeight: 750, fontSize: size, lineHeight: 1.22,
        boxShadow: `0 0 0 4px ${color}, 0 22px 60px rgba(0,0,0,0.45)` }}>
        <span>{text.slice(0, shown)}</span><span style={{ opacity: 0 }}>{text.slice(shown)}</span>
      </div>
      <svg width={44} height={34} style={{ position: "absolute", bottom: -30, left: tail === "left" ? 70 : tail === "center" ? width / 2 - 22 : undefined, right: tail === "right" ? 70 : undefined }}>
        <path d="M4 0 L40 0 L14 32 Z" fill="#F7F6F2" stroke={color} strokeWidth={4} strokeLinejoin="round" />
        <rect x={2} y={-4} width={40} height={6} fill="#F7F6F2" />
      </svg>
    </div>
  );
};

// ---------------------------------------------------------------- character stage
type Line = { speaker: Who; text: string; expression: Expression };
export const CharacterStage: React.FC<SceneProps> = ({ spec, props, duration, reduced }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W, H } = useStage();
  const lines = (props.lines as Line[]).map((line) => ({ ...line, text: textOf(spec, line.text) }));
  const cast = props.cast === "bob-alice" ? (["bob", "alice"] as Who[]) : [props.cast as Who];
  const intensity = Number(props.intensity);
  const entrance = String(props.entrance);
  const start = entrance === "none" ? 2 : 10;
  const slot = (duration - start - 12) / lines.length;
  const active = Math.min(lines.length - 1, Math.max(0, Math.floor((f - start) / slot)));
  const expressions: Record<Who, Expression> = { bob: "neutral", alice: "calm" };
  lines.slice(0, active + 1).forEach((line) => { expressions[line.speaker] = line.expression });
  const reaction = String(props.reaction);
  const reactor = lines[lines.length - 1].speaker;
  const reactAt = Math.round(duration * 0.62);
  const height = portrait ? (cast.length === 2 ? 640 : 760) : 560;
  const groundY = portrait ? H - 430 : H - 120;
  const xOf = (who: Who) => cast.length === 1 ? W / 2 : who === "bob" ? W * 0.29 : W * 0.71;
  const width = (height * 200) / 260;
  return (
    <AbsoluteFill>
      {props.title ? <Heading text={textOf(spec, props.title)} /> : null}
      <div style={{ position: "absolute", left: 0, right: 0, top: groundY - 8, height: 3, background: `linear-gradient(90deg, transparent, ${C.lineStrong}, transparent)` }} />
      {cast.map((who, i) => {
        const enter = entrance === "none" || reduced ? 1 : entrance === "pop" ? Math.min(1, pop(f, i * 5, 30, 12, 200)) : ramp(f, i * 5, 18 + i * 5, 0, 1, INOUT);
        const dx = entrance === "slide" && !reduced ? (1 - enter) * (who === "bob" ? -260 : 260) : 0;
        const talking = lines[active]?.speaker === who && f >= start && f < start + (active + 1) * slot - 10;
        return <div key={who} style={{ position: "absolute", left: xOf(who) - width / 2 + dx, top: groundY - height, opacity: Math.min(1, enter * 1.5),
          transform: entrance === "pop" && !reduced ? `scale(${lerp(0.8, 1, enter)})` : undefined, transformOrigin: "bottom center" }}>
          <Character who={who} expression={expressions[who]} height={height} frame={f} talking={talking} still={reduced} flip={cast.length === 2 && who === "alice"} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: -64, textAlign: "center" }}><Chip color={CAST_COLOR[who]} size={portrait ? 26 : 22}>{CAST_NAME[who]}</Chip></div>
        </div>;
      })}
      {lines.map((line, i) => i === active && <div key={i} style={{ position: "absolute", top: portrait ? (props.title ? 330 : 250) : 120,
        left: cast.length === 1 ? pad : line.speaker === "bob" ? pad : undefined, right: cast.length === 1 ? pad : line.speaker === "alice" ? pad : undefined,
        display: "flex", justifyContent: cast.length === 1 ? "center" : line.speaker === "bob" ? "flex-start" : "flex-end" }}>
        <Bubble text={line.text} color={CAST_COLOR[line.speaker]} at={start + i * slot} tail={cast.length === 1 ? "center" : line.speaker === "bob" ? "left" : "right"}
          width={portrait ? W - pad * 2 - 40 : 900} size={portrait ? 50 : 44} reduced={reduced} />
      </div>)}
      {reaction !== "none" && <Burst kind={reaction === "sweat" ? "sweat" : reaction === "cheer" ? "cheer" : reaction === "facepalm" || reaction === "nod" ? "sweat" : "shock"}
        intensity={reaction === "nod" ? 0 : intensity} at={reactAt} cx={xOf(reactor) + (reactor === "bob" ? 110 : -110)} cy={groundY - height * 0.78} radius={portrait ? 120 : 90} reduced={reduced} />}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- chat thread
type Message = { speaker: "bob" | "alice" | "pager" | "ci-bot" | "ops"; text: string; tone: string };
const SYSTEM_SPEAKERS: Record<string, { name: string; color: string; glyph: string }> = {
  pager: { name: "Pager", color: C.bad, glyph: "!" }, "ci-bot": { name: "CI", color: C.signal, glyph: "✓" }, ops: { name: "Ops", color: C.blue, glyph: "◎" },
};
export const ChatThread: React.FC<SceneProps> = ({ spec, props, duration, reduced }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W } = useStage();
  const messages = (props.messages as Message[]).map((message) => ({ ...message, text: textOf(spec, message.text) }));
  const slot = (duration - 24) / messages.length;
  const size = portrait ? 44 : 34;
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: pad, right: pad, top: portrait ? 150 : 90, display: "flex", alignItems: "center", gap: 18 }}>
        <div style={{ fontFamily: FONT.display, fontWeight: 900, fontSize: portrait ? 54 : 48, color: C.text, letterSpacing: "-0.02em" }}>{textOf(spec, props.channel)}</div>
        <Chip color={C.dim} size={portrait ? 22 : 20}>DEMO workspace</Chip>
      </div>
      <div style={{ position: "absolute", left: pad, width: W - pad * 2, top: portrait ? 270 : 190, display: "flex", flexDirection: "column", gap: portrait ? 22 : 16 }}>
        {messages.map((message, i) => {
          const at = 8 + i * slot;
          if (f < at && !reduced) return null;
          const typing = !reduced && f < at + 10;
          const p = reduced ? 1 : Math.min(1, pop(f, at, 30, 14, 210));
          const person = message.speaker === "bob" || message.speaker === "alice";
          const meta = person ? { name: CAST_NAME[message.speaker as Who], color: CAST_COLOR[message.speaker as Who], glyph: "" } : SYSTEM_SPEAKERS[message.speaker];
          return (
            <div key={i} style={{ display: "flex", gap: 20, alignItems: "flex-start", opacity: Math.min(1, p * 1.3), transform: `translateY(${(1 - p) * 30}px)` }}>
              {person ? <Avatar who={message.speaker as Who} size={portrait ? 96 : 72} />
                : <div style={{ width: portrait ? 96 : 72, height: portrait ? 96 : 72, borderRadius: 22, background: `${meta.color}22`, border: `2px solid ${meta.color}`, color: meta.color,
                  display: "grid", placeItems: "center", fontFamily: FONT.display, fontWeight: 900, fontSize: portrait ? 42 : 34, flex: "none" }}>{meta.glyph}</div>}
              <Panel style={{ flex: 1, padding: portrait ? "18px 26px" : "14px 22px", borderLeft: `6px solid ${TONE[message.tone] ?? C.line}` }}>
                <div style={{ fontFamily: FONT.mono, fontWeight: 700, fontSize: portrait ? 24 : 20, color: meta.color, letterSpacing: "0.04em" }}>{meta.name}</div>
                <div style={{ marginTop: 6, fontFamily: FONT.sans, fontWeight: 600, fontSize: size, lineHeight: 1.25, color: C.text }}>
                  {typing ? <span style={{ color: C.dim, letterSpacing: "0.2em" }}>{".".repeat(1 + (Math.floor(f / 4) % 3))}</span> : message.text}
                </div>
              </Panel>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- reaction burst (a short punctuation scene)
export const ReactionBurst: React.FC<SceneProps> = ({ spec, props, reduced }) => {
  const f = useCurrentFrame();
  const { W, H, portrait } = useStage();
  const kind = props.kind as "error" | "sweat" | "confetti";
  const intensity = Number(props.intensity);
  const p = reduced || intensity === 0 ? 1 : Math.min(1, pop(f, 2, 30, 10, 240));
  const color = kind === "confetti" ? C.signal : kind === "sweat" ? C.blue : C.bad;
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <Burst kind={kind} intensity={intensity} at={0} cx={W / 2} cy={H * 0.42} radius={portrait ? 330 : 260} reduced={reduced} />
      <div style={{ fontFamily: FONT.display, fontWeight: 900, fontSize: portrait ? 112 : 104, color, letterSpacing: "-0.03em", textAlign: "center", lineHeight: 1.02,
        maxWidth: W - 160, marginTop: -H * 0.16, transform: `scale(${lerp(1.4, 1, p)})`, opacity: Math.min(1, p * 1.5), textShadow: `0 0 60px ${color}55` }}>{textOf(spec, props.label)}</div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- kinetic caption
export const KineticCaption: React.FC<SceneProps & { wordTimes?: number[] }> = ({ spec, props, duration, reduced, wordTimes }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W } = useStage();
  const text = textOf(spec, props.text);
  const emphasis = (props.emphasis as string[]).map((word) => word.toLowerCase());
  const punch = props.style === "punch";
  const words = text.split(/\s+/).filter(Boolean);
  // Words that belong to an emphasised phrase: match every phrase word-by-word in order.
  const marked = new Set<number>();
  const lower = words.map((word) => word.toLowerCase().replace(/[^\p{L}\p{N}₹.,-]/gu, "").replace(/[.,]$/, ""));
  for (const phrase of emphasis) {
    const parts = phrase.split(/\s+/)
    for (let i = 0; i + parts.length <= lower.length; i++) if (parts.every((part, j) => lower[i + j].startsWith(part))) parts.forEach((_, j) => marked.add(i + j))
  }
  const span = Math.max(1, duration * 0.62);
  const size = portrait ? (punch ? 104 : 88) : (punch ? 96 : 80);
  return (
    <AbsoluteFill style={{ justifyContent: "center", padding: `0 ${pad}px` }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: `${size * 0.12}px ${size * 0.26}px`, maxWidth: W - pad * 2, marginTop: portrait ? -120 : 0 }}>
        {words.map((word, i) => {
          const at = wordTimes?.[i] ?? 4 + (i / Math.max(1, words.length)) * span;
          const p = reduced ? 1 : Math.min(1, punch ? pop(f, at, 30, 11, 260) : ramp(f, at, at + 10));
          const strong = marked.has(i);
          const color = strong ? (punch ? C.amber : C.signal) : C.text;
          return <span key={i} style={{ fontFamily: FONT.display, fontWeight: 900, fontSize: strong ? size * 1.12 : size, lineHeight: 1.04, letterSpacing: "-0.035em", color,
            opacity: reduced ? 1 : Math.min(1, p * 1.4), transform: punch && !reduced ? `translateY(${(1 - p) * 40}px) scale(${lerp(1.25, 1, p)})` : `translateY(${(1 - p) * 16}px)`,
            textDecoration: strong ? `underline ${color} 8px` : undefined, textUnderlineOffset: 14 }}>{word}</span>;
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- counterfactual payoff
type Phase = { label: string; color: string };
export const Counterfactual: React.FC<SceneProps> = ({ spec, props, duration, reduced }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W, H } = useStage();
  const intensity = Number(props.intensity);
  const cast = String(props.cast);
  const aEnd = Math.round(duration * 0.46), bEnd = Math.round(duration * 0.56);
  const phase: Phase = f < aEnd ? { label: "What if: your answer", color: C.amber } : f < bEnd ? { label: "◀◀ Rewind", color: C.blue } : { label: "Replay: the correct guard", color: C.signal };
  const width = W - pad * 2;
  const meterTop = portrait ? 700 : 400;
  const castWho: Who | null = cast === "bob" || cast === "alice" ? cast : cast === "bob-alice" ? (f < bEnd ? "bob" : "alice") : null;
  let body: React.ReactNode
  let overflowAt = -1
  let wrongDone = aEnd - 10
  let burstX = W / 2
  if (props.backoff) {
    // Backoff mode: delays that keep doubling (the misconception) against the capped schedule from the simulator.
    const data = backoffOf(spec, String(props.backoff));
    const capped = data.delays;
    const uncapped = capped.map((_, i) => data.params.baseSeconds * 2 ** i);
    const scaleMax = Math.max(...uncapped) * 1.08;
    const chartH = portrait ? 520 : 300;
    const bars = (values: number[], from: number, to: number, wrong: boolean) => values.map((value, i) => {
      const at = from + (i / values.length) * (to - from);
      const grow = reduced ? 1 : ramp(f, at, at + 12);
      const h = (value / scaleMax) * chartH * grow;
      const over = value > data.params.capSeconds;
      const barW = width / values.length - 18;
      return <div key={`${wrong}-${i}`} style={{ position: "absolute", left: i * (width / values.length) + 9, bottom: 0, width: barW, height: h, borderRadius: "12px 12px 4px 4px",
        background: over && wrong ? "repeating-linear-gradient(45deg, rgba(255,90,79,0.7) 0 12px, rgba(255,90,79,0.3) 12px 24px)" : wrong ? "rgba(255,184,0,0.35)" : "rgba(61,245,200,0.4)",
        border: `2px solid ${over && wrong ? C.bad : wrong ? C.amber : C.signal}` }}>
        <div style={{ position: "absolute", top: -48, left: 0, right: 0, textAlign: "center", fontFamily: FONT.mono, fontWeight: 800, fontSize: portrait ? 30 : 24, color: over && wrong ? C.bad : C.text, opacity: grow }}>{value}s</div>
      </div>;
    });
    const showWrong = f < bEnd;
    const capY = chartH - (data.params.capSeconds / scaleMax) * chartH;
    overflowAt = Math.round(duration * 0.06 + (uncapped.findIndex((value) => value > data.params.capSeconds) / uncapped.length) * (aEnd - duration * 0.12)) + 12;
    body = <div style={{ position: "absolute", left: pad, top: meterTop - 120, width, height: chartH, opacity: f >= aEnd && f < bEnd && !reduced ? 1 - ramp(f, aEnd, bEnd) * 0.8 : 1 }}>
      {showWrong ? bars(uncapped, duration * 0.06, aEnd - duration * 0.06, true) : bars(capped, bEnd + 4, duration * 0.84, false)}
      <div style={{ position: "absolute", left: -10, right: -10, top: capY, height: 4, background: C.signal, boxShadow: `0 0 20px ${C.signal}` }} />
      <div style={{ position: "absolute", right: 0, top: capY - 46, fontFamily: FONT.mono, fontWeight: 800, fontSize: portrait ? 28 : 22, color: C.signal }}>cap {data.params.capSeconds}s</div>
    </div>
    wrongDone = aEnd - 6
  } else {
    // Ledger mode: replay the wrong trace step by step, rewind, then replay the right trace.
    const metric = String(props.metric) === "refunded" ? "refundedPaise" : "creditedPaise";
    const wrong = traceOf(spec, String(props.wrong));
    const right = traceOf(spec, String(props.right));
    const limit = metric === "refundedPaise" ? wrong.creditedPaise : wrong.steps[0].amountPaise;
    const limitLabel = metric === "refundedPaise" ? `Captured ${formatPaise(limit)}` : `One payment ${formatPaise(limit)}`;
    const trace = f < bEnd ? wrong : right;
    const from = f < bEnd ? duration * 0.05 : bEnd + 6;
    const to = f < bEnd ? aEnd - duration * 0.08 : duration * 0.84;
    const slot = (to - from) / trace.steps.length;
    const stepIndex = Math.min(trace.steps.length - 1, Math.floor((f - from) / slot));
    const value = (index: number) => index < 0 ? 0 : trace.steps[index][metric];
    const partial = f < from ? 0 : lerp(value(stepIndex - 1), value(stepIndex), reduced ? 1 : ramp(f, from + stepIndex * slot, from + stepIndex * slot + 14, 0, 1, INOUT));
    const rewinding = f >= aEnd && f < bEnd;
    const shown = rewinding ? lerp(wrong.steps.at(-1)![metric], 0, reduced ? 1 : ramp(f, aEnd, bEnd - 4, 0, 1, INOUT)) : partial;
    const scaleMax = Math.max(limit, wrong.steps.at(-1)![metric]) * 1.12;
    const px = (paise: number) => (paise / scaleMax) * width;
    const over = shown > limit;
    const firstOver = wrong.steps.findIndex((step) => step[metric] > limit);
    overflowAt = firstOver < 0 ? -1 : Math.round(duration * 0.05 + firstOver * ((aEnd - duration * 0.13) / wrong.steps.length)) + 14;
    burstX = pad + px(limit);
    const label = metric === "refundedPaise" ? "Refunded" : "Credited";
    const rows = trace.steps.map((step, i) => {
      const at = from + i * slot;
      if (f < at || rewinding) return null;
      const verb = step.type === "payment.captured" ? (metric === "refundedPaise" ? "Capture" : `Delivery ${i + 1}`) : `Refund ${i}`;
      const rejected = !step.applied && step.status >= 400;
      const okColor = step.applied ? (step[metric] > limit ? C.bad : C.signal) : rejected ? C.signal : C.amber;
      return <div key={`${trace.id}-${i}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: portrait ? "16px 22px" : "12px 18px", borderRadius: 16,
        background: "rgba(255,255,255,0.04)", border: `1.5px solid ${okColor}55`, opacity: reduced ? 1 : ramp(f, at, at + 8) }}>
        <span style={{ fontFamily: FONT.sans, fontWeight: 700, fontSize: portrait ? 38 : 30, color: C.text }}>{verb} {formatPaise(step.amountPaise)}</span>
        <span style={{ fontFamily: FONT.mono, fontWeight: 800, fontSize: portrait ? 32 : 26, color: okColor }}>{step.status} {step.applied ? (step[metric] > limit ? "✗ over" : "✓") : rejected ? "✓ rejected" : "↺ replayed"}</span>
      </div>;
    });
    body = <>
      <div style={{ position: "absolute", left: pad, top: meterTop - 250, width, textAlign: "center" }}>
        <Kicker color={C.muted} size={portrait ? 28 : 24}>{label}</Kicker>
        <div style={{ marginTop: 28, fontFamily: FONT.display, fontWeight: 900, fontSize: portrait ? 150 : 120, letterSpacing: "-0.04em", lineHeight: 1, color: over ? C.bad : rewinding ? C.blue : C.text,
          textShadow: over ? `0 0 50px ${C.bad}66` : undefined }}>{formatPaise(Math.round(shown / 100) * 100)}</div>
      </div>
      <div style={{ position: "absolute", left: pad, top: meterTop, width, height: portrait ? 64 : 48, borderRadius: 18, background: "rgba(255,255,255,0.06)", border: `2px solid ${C.line}`, overflow: "visible" }}>
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: px(Math.min(shown, limit)), borderRadius: 16, background: `linear-gradient(90deg, ${C.signalDeep}, ${C.signal})` }} />
        {over && <div style={{ position: "absolute", left: px(limit), top: -6, bottom: -6, width: px(shown - limit), borderRadius: "0 16px 16px 0",
          background: "repeating-linear-gradient(45deg, rgba(255,90,79,0.9) 0 12px, rgba(255,90,79,0.4) 12px 24px)", boxShadow: `0 0 30px ${C.bad}88` }} />}
        <div style={{ position: "absolute", left: px(limit) - 2, top: -30, bottom: -30, width: 5, background: C.amber }} />
        <div style={{ position: "absolute", left: Math.min(px(limit) - 2, width - 300), top: portrait ? 92 : 70, fontFamily: FONT.mono, fontWeight: 800, fontSize: portrait ? 28 : 22, color: C.amber, whiteSpace: "nowrap" }}>▲ {limitLabel}</div>
      </div>
      <div style={{ position: "absolute", left: pad, top: meterTop + (portrait ? 160 : 120), width: castWho && portrait ? width * 0.66 : width, display: "flex", flexDirection: "column", gap: 14 }}>{rows}</div>
      {rewinding && !reduced && <div style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(0deg, rgba(90,173,255,0.06) 0 3px, transparent 3px 9px)", opacity: 0.9 }} />}
    </>
  }
  const wrongVerdictAt = Math.max(wrongDone - 18, 20);
  const rightVerdictAt = Math.round(duration * 0.86);
  const stampTop = portrait ? H - 560 : H - 250;
  const characterH = portrait ? 430 : 300;
  return (
    <AbsoluteFill>
      <Heading text={textOf(spec, props.title)} size={portrait ? 56 : 52} />
      <div style={{ position: "absolute", left: pad, top: portrait ? 300 : 190 }}><Chip color={phase.color} size={portrait ? 30 : 24}>{phase.label}</Chip></div>
      {body}
      {f < aEnd && overflowAt > 0 && <Burst kind="error" intensity={intensity} at={overflowAt} cx={burstX} cy={props.backoff ? meterTop - 120 : meterTop + 30} radius={portrait ? 220 : 170} reduced={reduced} />}
      {f < bEnd && f >= wrongVerdictAt && <div style={{ position: "absolute", left: pad, top: stampTop }}><Stamp at={wrongVerdictAt} color={C.bad} text={textOf(spec, props.wrongVerdict)} size={portrait ? 48 : 40} rotate={-4} /></div>}
      {f >= rightVerdictAt && <div style={{ position: "absolute", left: pad, top: stampTop }}><Stamp at={rightVerdictAt} color={C.signal} text={textOf(spec, props.rightVerdict)} size={portrait ? 48 : 40} rotate={2} /></div>}
      {castWho && <div style={{ position: "absolute", right: portrait ? pad - 30 : pad, top: portrait ? H - 330 - characterH : H - 40 - characterH }}>
        <Character who={castWho} frame={f} height={characterH} still={reduced}
          expression={f < bEnd ? (f >= overflowAt && overflowAt > 0 ? (castWho === "bob" ? "panic" : "worried") : "confident") : f >= rightVerdictAt ? (castWho === "bob" ? "relieved" : "pointing") : "calm"} />
        {castWho === "bob" && f < bEnd && overflowAt > 0 && <Burst kind="sweat" intensity={intensity} at={overflowAt + 6} cx={(characterH * 200) / 260 / 2 + 60} cy={characterH * 0.2} radius={70} reduced={reduced} />}
      </div>}
    </AbsoluteFill>
  );
};
