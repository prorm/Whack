// Reasoning scenes: backoff timeline, code diff, test console, number line, state machine, incident trace,
// dependency graph, prediction pause and summary.
import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, Chip, FONT, Heading, INOUT, Kicker, Panel, Stamp, TONE, lerp, pop, ramp, useStage } from "./stage";
import { backoffOf, formatPaise, refundOf, textOf, timeoutOf } from "./data";
import type { SceneProps } from "./scenesFlow";

// ---------------------------------------------------------------- capped exponential backoff on a time axis
export const BackoffTimeline: React.FC<SceneProps> = ({ spec, props, duration }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W, top } = useStage();
  const data = backoffOf(spec, String(props.source));
  const totalSeconds = data.starts.at(-1)!;
  const axisW = W - pad * 2 - (portrait ? 20 : 80);
  const x = (seconds: number) => pad + 40 + (seconds / totalSeconds) * axisW;
  const axisY = portrait ? 1020 : 600;
  const sweepEnd = duration - 60;
  const playhead = ramp(f, 24, sweepEnd, 0, totalSeconds, INOUT);
  const cap = data.params.capSeconds;
  return (
    <AbsoluteFill>
      <Heading text={textOf(spec, props.title)} />
      <svg width={W} height={portrait ? 1500 : 1000} style={{ position: "absolute", left: 0, top: 0 }}>
        <line x1={x(0)} x2={x(totalSeconds)} y1={axisY} y2={axisY} stroke={C.lineStrong} strokeWidth={3} />
        {Array.from({ length: Math.floor(totalSeconds / 2) + 1 }, (_, i) => i * 2).map((second) => (
          <g key={second} opacity={0.55}>
            <line x1={x(second)} x2={x(second)} y1={axisY} y2={axisY + 14} stroke={C.dim} strokeWidth={2} />
            <text x={x(second)} y={axisY + 46} fill={C.dim} fontFamily={FONT.mono} fontSize={portrait ? 22 : 22} textAnchor="middle">{second}s</text>
          </g>
        ))}
        {data.delays.map((delay, i) => {
          const a = data.starts[i], b = data.starts[i + 1];
          const visible = ramp(playhead, a, b, 0, 1, INOUT);
          const capped = delay === cap;
          const color = capped ? C.amber : C.signal;
          const h = 50 + Math.min(delay, cap) * (portrait ? 34 : 24);
          const midX = (x(a) + x(b)) / 2;
          return (
            <g key={i} opacity={visible > 0 ? 1 : 0}>
              <path d={`M ${x(a)} ${axisY} Q ${midX} ${axisY - h * 2} ${x(b)} ${axisY}`} fill="none" stroke={color} strokeWidth={4} pathLength={1} strokeDasharray="1" strokeDashoffset={1 - visible} />
              <text x={midX} y={axisY - h - 18} fill={color} fontFamily={FONT.mono} fontSize={portrait ? 30 : 30} fontWeight={700} textAnchor="middle" opacity={ramp(visible, 0.5, 1)}>{delay}s</text>
              {capped && <text x={midX} y={axisY - h - 56} fill={C.amber} fontFamily={FONT.mono} fontSize={20} textAnchor="middle" opacity={ramp(visible, 0.6, 1)}>CAPPED</text>}
            </g>
          );
        })}
        {data.starts.map((start, i) => {
          const p = pop(f, 24 + ((start / totalSeconds) * (sweepEnd - 24)) - 2, 30, 12, 240);
          const reached = playhead >= start - 0.001;
          return (
            <g key={i} opacity={reached ? 1 : 0.15} transform={`translate(${x(start)} ${axisY}) scale(${reached ? Math.max(0.2, p) : 1})`}>
              <circle r={22} fill={i === 0 ? C.blue : C.ink2} stroke={i === 0 ? C.blue : C.signal} strokeWidth={4} />
              <text y={8} fill={C.text} fontFamily={FONT.mono} fontSize={22} fontWeight={700} textAnchor="middle">{i + 1}</text>
            </g>
          );
        })}
        <line x1={x(playhead)} x2={x(playhead)} y1={axisY - 300} y2={axisY + 70} stroke={C.signal} strokeWidth={2} strokeDasharray="4 8" opacity={0.6} />
      </svg>
      <div style={{ position: "absolute", left: pad, top: portrait ? axisY + 120 : axisY + 110, display: "flex", gap: 18, flexWrap: "wrap", opacity: ramp(f, sweepEnd - 10, sweepEnd + 14) }}>
        <Chip color={C.signal} size={portrait ? 26 : 24}>{`base ${data.facts.base} · doubles`}</Chip>
        <Chip color={C.amber} size={portrait ? 26 : 24}>{`cap ${data.facts.cap}`}</Chip>
        <Chip color={C.blue} size={portrait ? 26 : 24}>{`${data.facts.attempts} attempts in ${data.facts.total}`}</Chip>
      </div>
      <div style={{ position: "absolute", left: pad, top: top + 96, fontFamily: FONT.mono, fontSize: portrait ? 26 : 24, color: C.muted, opacity: ramp(f, 10, 26) }}>
        delay(n) = min(cap, base × 2^(n−1))
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- code diff in an editor window
type DiffLine = { kind: "same" | "del" | "add"; text: string };
export function lineDiff(before: string[], after: string[]): DiffLine[] {
  const m = before.length, n = after.length;
  const table = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) {
    table[i][j] = before[i] === after[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  }
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (before[i] === after[j]) { out.push({ kind: "same", text: before[i] }); i++; j++ }
    else if (table[i + 1][j] >= table[i][j + 1]) out.push({ kind: "del", text: before[i++] });
    else out.push({ kind: "add", text: after[j++] });
  }
  while (i < m) out.push({ kind: "del", text: before[i++] });
  while (j < n) out.push({ kind: "add", text: after[j++] });
  return out;
}

const SYNTAX = /(\/\/.*$)|('[^']*'|"[^"]*")|\b(async|function|return|const|await|if|let)\b|(\b\d+\b)/g;
function highlight(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(SYNTAX)) {
    if (match.index! > last) parts.push(text.slice(last, match.index));
    const color = match[1] ? C.dim : match[2] ? C.amber : match[3] ? C.violet : C.blue;
    parts.push(<span key={match.index} style={{ color }}>{match[0]}</span>);
    last = match.index! + match[0].length;
  }
  parts.push(text.slice(last));
  return parts;
}

export const CodeDiff: React.FC<SceneProps> = ({ spec, props, duration }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W, top } = useStage();
  const lines = lineDiff(props.before as string[], props.after as string[]);
  const dels = lines.filter((line) => line.kind === "del").length;
  const adds = lines.filter((line) => line.kind === "add");
  const delAt = 40;
  const addStart = delAt + 30;
  const perAdd = Math.max(14, Math.min(36, (duration - addStart - 100) / Math.max(1, adds.length)));
  const fontSize = portrait ? 24 : lines.length > 10 ? 25 : 28;
  const lineH = fontSize * 1.55;
  let addIndex = -1;
  let lineNo = 0;
  return (
    <AbsoluteFill>
      <Heading text={textOf(spec, props.title)} />
      <div style={{ position: "absolute", left: pad, top: top + (portrait ? 100 : 80), width: W - pad * 2 }}>
        <Panel style={{ overflow: "hidden", padding: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 24px", borderBottom: `1px solid ${C.line}`, background: "rgba(255,255,255,0.03)" }}>
            {["#FF5F57", "#FEBC2E", "#28C840"].map((color) => <span key={color} style={{ width: 14, height: 14, borderRadius: 99, background: color, opacity: 0.7 }} />)}
            <span style={{ marginLeft: 14, fontFamily: FONT.mono, fontSize: 22, color: C.muted }}>{textOf(spec, props.file)}</span>
            <span style={{ marginLeft: "auto", fontFamily: FONT.mono, fontSize: 20, color: C.dim }}>{`−${dels} +${adds.length}`}</span>
          </div>
          <div style={{ padding: "12px 0" }}>
            {lines.map((line, i) => {
              if (line.kind === "add") addIndex++;
              const myAdd = addIndex;
              const typed = line.kind === "add" ? ramp(f, addStart + myAdd * perAdd, addStart + myAdd * perAdd + perAdd * 0.85, 0, 1) : 1;
              if (line.kind === "add" && typed <= 0) return null;
              if (line.kind !== "del") lineNo++;
              const bg = line.kind === "del" ? `rgba(255,90,79,${0.18 * ramp(f, delAt, delAt + 8)})` : line.kind === "add" ? "rgba(61,245,200,0.12)" : "transparent";
              const shown = line.kind === "add" ? line.text.slice(0, Math.ceil(line.text.length * typed)) : line.text;
              return (
                <div key={i} style={{ display: "flex", height: lineH, overflow: "hidden", opacity: line.kind === "del" && f >= delAt + 8 ? 0.62 : 1, background: bg, alignItems: "center",
                  borderLeft: `4px solid ${line.kind === "add" ? C.signal : line.kind === "del" && f >= delAt ? C.bad : "transparent"}` }}>
                  <span style={{ width: 70, textAlign: "right", paddingRight: 18, fontFamily: FONT.mono, fontSize: fontSize - 6, color: C.dim }}>{line.kind === "del" ? "−" : lineNo}</span>
                  <span style={{ fontFamily: FONT.mono, fontSize, color: C.text, whiteSpace: "pre", textDecoration: line.kind === "del" && f >= delAt + 8 ? "line-through" : undefined }}>
                    {highlight(shown)}{line.kind === "add" && typed < 1 ? <span style={{ background: C.signal, width: 3, display: "inline-block", height: fontSize }}>&nbsp;</span> : null}
                  </span>
                </div>
              );
            })}
          </div>
        </Panel>
        <div style={{ marginTop: 18, display: "flex", gap: 16, alignItems: "flex-start", opacity: ramp(f, duration - 110, duration - 88), maxWidth: portrait ? undefined : 1300 }}>
          <span style={{ fontSize: 34, color: C.signal }}>→</span>
          <div style={{ fontFamily: FONT.sans, fontSize: portrait ? 32 : 32, color: C.text, lineHeight: 1.35 }}>{textOf(spec, props.note)}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- test console: visible tests vs the authored regression test
export const TestConsole: React.FC<SceneProps> = ({ spec, props, duration }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W, top } = useStage();
  const data = refundOf(spec, String(props.source));
  const start = 30;
  const slot = (duration - start - 90) / data.tests.length;
  const cell = (status: number, expected: number, at: number) => {
    if (f < at) return <span style={{ color: C.dim }}>{"…"}</span>;
    const pass = status === expected;
    const p = pop(f, at, 30, 12, 240);
    return <span style={{ color: pass ? C.signal : C.bad, fontWeight: 800, display: "inline-block", transform: `scale(${lerp(1.4, 1, Math.min(1, p))})` }}>
      {pass ? `✓ ${status}` : `✗ got ${status}`}</span>;
  };
  return (
    <AbsoluteFill>
      <Heading text={textOf(spec, props.title)} />
      <div style={{ position: "absolute", left: pad, top: top + 100, width: W - pad * 2 }}>
        <Panel style={{ padding: portrait ? "24px 24px" : "28px 36px", fontFamily: FONT.mono }}>
          <div style={{ color: C.dim, fontSize: 22, marginBottom: 18 }}>$ npm test refunds</div>
          <div style={{ display: "grid", gridTemplateColumns: portrait ? "1.6fr 1fr 1fr" : "2.4fr 0.8fr 1fr 1fr", gap: 18, fontSize: 20, color: C.dim, letterSpacing: "0.1em", textTransform: "uppercase", paddingBottom: 14, borderBottom: `1px solid ${C.line}` }}>
            <span>Test</span>{!portrait && <span>Expect</span>}<span>AI suggestion</span><span>Fixed guard</span>
          </div>
          {data.tests.map((test, i) => {
            const at = start + i * slot;
            const visible = ramp(f, at, at + 10);
            const running = f >= at && f < at + slot * 0.45;
            return (
              <div key={test.label} style={{ display: "grid", gridTemplateColumns: portrait ? "1.6fr 1fr 1fr" : "2.4fr 0.8fr 1fr 1fr", gap: 18, alignItems: "center", padding: "20px 0",
                borderBottom: `1px solid ${C.line}`, opacity: visible, fontSize: portrait ? 26 : 28, color: C.text,
                background: test.authored && f >= at ? "rgba(163,150,255,0.08)" : undefined }}>
                <span>{running ? <span style={{ color: C.amber }}>{"◐ "}</span> : null}{test.label}{test.authored && <div style={{ marginTop: 8 }}><Chip color={C.violet} size={18}>your regression test</Chip></div>}</span>
                {!portrait && <span style={{ color: C.muted }}>{test.expected}</span>}
                {cell(test.suggested, test.expected, at + slot * 0.45)}
                {cell(test.fixed, test.expected, at + slot * 0.6)}
              </div>
            );
          })}
          <div style={{ marginTop: 22, fontSize: portrait ? 24 : 26, color: C.muted, opacity: ramp(f, duration - 90, duration - 70) }}>
            Visible tests passed both. Only the authored case separates them.
          </div>
        </Panel>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- number line: capture − refunds = remaining
export const NumberLine: React.FC<SceneProps> = ({ spec, props, duration }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W } = useStage();
  const data = refundOf(spec, String(props.source));
  const capture = data.params.capturePaise;
  const [first, second = 0] = data.params.refunds;
  const remaining = capture - first;
  const over = Math.max(0, second - remaining);
  const scaleMax = Math.max(capture, first + second) * 1.04;
  const left = pad + 20;
  const width = W - pad * 2 - 40;
  const px = (paise: number) => (paise / scaleMax) * width;
  const y = portrait ? 620 : 380;
  const barH = portrait ? 130 : 96;
  const span = duration - 60;
  const t1 = span * 0.05, t2 = span * 0.27, t3 = span * 0.5, t4 = span * 0.72;
  const capW = px(capture) * ramp(f, t1, t1 + 34, 0, 1, INOUT);
  const firstW = px(first) * ramp(f, t2, t2 + 30, 0, 1, INOUT);
  const reqW = px(second) * ramp(f, t4, t4 + 40, 0, 1, INOUT);
  const overShow = over > 0 && f >= t4 + 36;
  const label = (text: string, x: number, yy: number, color: string, at: number, align: "left" | "center" | "right" = "left") => (
    <div style={{ position: "absolute", left: x, top: yy, transform: align === "center" ? "translateX(-50%)" : align === "right" ? "translateX(-100%)" : undefined, opacity: ramp(f, at, at + 14),
      fontFamily: FONT.mono, fontSize: portrait ? 28 : 28, color, fontWeight: 700, whiteSpace: "nowrap" }}>{text}</div>
  );
  return (
    <AbsoluteFill>
      <Heading text={textOf(spec, props.title)} />
      {label(`Captured ${formatPaise(capture)}`, left, y - 62, C.blue, t1 + 10)}
      <div style={{ position: "absolute", left, top: y, width: capW, height: barH, borderRadius: 14, background: "rgba(90,173,255,0.16)", border: `2px solid ${C.blue}` }} />
      <div style={{ position: "absolute", left, top: y, width: firstW, height: barH, borderRadius: "14px 0 0 14px", background: "rgba(61,245,200,0.32)", borderRight: firstW > 0 ? `3px solid ${C.signal}` : undefined }} />
      {label(`Refunded ${formatPaise(first)}`, left + 16, y + barH / 2 - 18, C.text, t2 + 24)}
      <div style={{ position: "absolute", left: left + px(first), top: y + barH + 18, width: px(remaining) * ramp(f, t3, t3 + 28), height: 16, opacity: f >= t3 + 2 ? 1 : 0,
        borderLeft: `3px solid ${C.signal}`, borderRight: `3px solid ${C.signal}`, borderBottom: `3px solid ${C.signal}`, borderRadius: "0 0 8px 8px" }} />
      {label(`Left ${formatPaise(remaining)}`, left + px(first) + px(remaining) / 2, y + barH + 46, C.signal, t3 + 18, "center")}
      <div style={{ position: "absolute", left: left + px(capture) - 2, top: y - 30, width: 4, height: barH * 2 + 200, background: C.amber, opacity: ramp(f, t3, t3 + 20) * (0.6 + 0.4 * Math.sin(f / 5)) }} />
      {label("limit", left + px(capture) + 12, y - 30, C.amber, t3 + 10)}
      <div style={{ position: "absolute", left: left + px(first), top: y + barH + 130, width: reqW, height: barH * 0.8, borderRadius: 14, overflow: "hidden",
        background: "rgba(255,184,0,0.18)", border: `2px solid ${C.amber}`, opacity: reqW > 4 ? 1 : 0 }}>
        {overShow && <div style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: px(over) * ramp(f, t4 + 36, t4 + 50), background: "repeating-linear-gradient(45deg, rgba(255,90,79,0.65) 0 10px, rgba(255,90,79,0.25) 10px 20px)" }} />}
      </div>
      {label(`Request ${formatPaise(second)}`, left + px(first) + 16, y + barH + 130 + barH * 0.4 - 18, C.text, t4 + 20)}
      {overShow && label(`+${formatPaise(over)} over the limit`, left + px(capture) - 14, y + barH + 146 + barH * 0.8, C.bad, t4 + 44, "right")}
      <div style={{ position: "absolute", left, top: y + barH * 2 + (portrait ? 330 : 250), width: W - pad * 2 - 40, display: "flex", gap: 20, flexWrap: "wrap", opacity: ramp(f, duration - 70, duration - 50) }}>
        <Chip color={C.signal} size={portrait ? 28 : 26}>{`remaining = ${formatPaise(capture)} − ${formatPaise(first)} = ${formatPaise(remaining)}`}</Chip>
        <Chip color={over ? C.bad : C.signal} size={portrait ? 28 : 26}>{over ? `${formatPaise(second)} > ${formatPaise(remaining)} → HTTP 422` : `${formatPaise(second)} ≤ ${formatPaise(remaining)} → HTTP 200`}</Chip>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- state machine: captured, declined and the unknown timeout
export const StateMachine: React.FC<SceneProps> = ({ spec, props, duration }) => {
  const f = useCurrentFrame();
  const { portrait, W } = useStage();
  const data = timeoutOf(spec, String(props.source));
  const span = duration - 40;
  const pts = portrait
    ? { sent: { x: W / 2, y: 430 }, captured: { x: W / 2 - 240, y: 680 }, failed: { x: W / 2 + 260, y: 680 }, unknown: { x: W / 2 - 240, y: 940 }, newKey: { x: W / 2 - 240, y: 1230 }, sameKey: { x: W / 2 + 240, y: 1230 } }
    : { sent: { x: 240, y: 470 }, captured: { x: 700, y: 330 }, failed: { x: 700, y: 640 }, unknown: { x: 1160, y: 330 }, newKey: { x: 1620, y: 230 }, sameKey: { x: 1620, y: 470 } };
  const labels: Record<string, [string, string]> = {
    sent: [data.states[0].label, C.blue], captured: [data.states[1].label, C.signal], failed: [data.states[3].label, C.muted], unknown: [data.states[2].label, C.amber],
    newKey: [`New key: ${data.facts.newKeyTotal}`, C.bad], sameKey: [`Same key: ${data.facts.sameKeyTotal}`, C.signal],
  };
  const order: [keyof typeof pts, keyof typeof pts, number, string][] = [
    ["sent", "failed", 0.08, "declined"], ["sent", "captured", 0.24, "approved"], ["captured", "unknown", 0.42, "reply lost"], ["unknown", "newKey", 0.62, "retry"], ["unknown", "sameKey", 0.8, "retry"],
  ];
  const boxW = portrait ? 400 : 380;
  return (
    <AbsoluteFill>
      <Heading text={textOf(spec, props.title)} />
      <svg width={W} height={2000} style={{ position: "absolute", left: 0, top: 0 }}>
        {order.map(([a, b, at, label]) => {
          const p = ramp(f, span * at, span * at + 26, 0, 1, INOUT);
          const A = pts[a], B = pts[b];
          const color = labels[b][1];
          return <g key={a + b} opacity={p > 0 ? 1 : 0}>
            <line x1={A.x} y1={A.y} x2={lerp(A.x, B.x, p)} y2={lerp(A.y, B.y, p)} stroke={color} strokeWidth={4} strokeDasharray={b === "failed" ? "8 10" : undefined} />
            <circle cx={lerp(A.x, B.x, p)} cy={lerp(A.y, B.y, p)} r={10} fill={color} opacity={p < 1 ? 1 : 0} />
            <text x={(A.x + B.x) / 2} y={(A.y + B.y) / 2 - 16} fill={C.muted} fontFamily={FONT.mono} fontSize={22} textAnchor="middle" opacity={ramp(p, 0.6, 1)}>{label}</text>
          </g>;
        })}
      </svg>
      {(Object.keys(pts) as (keyof typeof pts)[]).map((key) => {
        const first = key === "sent" ? 0 : order.find(([, b]) => b === key)![2];
        const at = key === "sent" ? 4 : span * first + 20;
        const p = pop(f, at);
        const [text, color] = labels[key];
        const P = pts[key];
        const glow = key === "unknown" ? 0.5 + 0.5 * Math.sin(f / 6) : 1;
        return (
          <div key={key} style={{ position: "absolute", left: P.x - boxW / 2, top: P.y - 50, width: boxW, opacity: Math.min(1, p), transform: `scale(${0.9 + 0.1 * Math.min(1, p)})` }}>
            <Panel glow={color} style={{ padding: "18px 22px", textAlign: "center", borderColor: `${color}${key === "unknown" ? Math.round(80 + glow * 150).toString(16) : "aa"}` }}>
              <div style={{ fontFamily: FONT.display, fontWeight: 800, fontSize: portrait ? 32 : 30, color, letterSpacing: "-0.01em" }}>{text}</div>
            </Panel>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- incident trace: log lines with the cause pinned
type LogLine = { time: string; text: string; tone: string };
export const IncidentTrace: React.FC<SceneProps> = ({ spec, props, duration }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W, top } = useStage();
  const lines = props.lines as LogLine[];
  const pin = Number(props.pin);
  const per = (duration * 0.6) / lines.length;
  const pinAt = duration * 0.7;
  return (
    <AbsoluteFill>
      <Heading text={textOf(spec, props.title)} />
      <div style={{ position: "absolute", left: pad, top: top + 110, width: W - pad * 2 }}>
        <Panel style={{ padding: portrait ? 26 : "30px 36px" }}>
          <Kicker color={C.dim} size={20}>production log · ORDER-DEMO-9 · synthetic</Kicker>
          <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 8 }}>
            {lines.map((line, i) => {
              const at = 16 + i * per;
              const text = textOf(spec, line.text);
              const typed = ramp(f, at, at + per * 0.7, 0, 1);
              const pinned = i === pin && f >= pinAt;
              const dim = f >= pinAt && i !== pin;
              return (
                <div key={i} style={{ display: "flex", gap: 22, alignItems: "center", padding: "14px 18px", borderRadius: 12, opacity: f < at ? 0 : dim ? 0.38 : 1,
                  background: pinned ? "rgba(255,90,79,0.12)" : "transparent", border: `2px solid ${pinned ? C.bad : "transparent"}`, transform: pinned ? `scale(${1 + 0.02 * pop(f, pinAt)})` : undefined, transformOrigin: "left center" }}>
                  <span style={{ width: 12, height: 12, borderRadius: 99, background: TONE[line.tone] ?? C.muted, flex: "none" }} />
                  <span style={{ fontFamily: FONT.mono, fontSize: portrait ? 24 : 28, color: C.dim, flex: "none" }}>{line.time}</span>
                  <span style={{ fontFamily: FONT.mono, fontSize: portrait ? 24 : 28, color: C.text, whiteSpace: portrait ? "normal" : "pre" }}>{text.slice(0, Math.ceil(text.length * typed))}</span>
                  {pinned && <span style={{ marginLeft: "auto", flex: "none" }}><Chip color={C.bad} size={20}>pinned · cause</Chip></span>}
                </div>
              );
            })}
          </div>
        </Panel>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- dependency graph with animated edges
type DagNode = { id: string; label: string };
export const Dag: React.FC<SceneProps> = ({ spec, props, duration }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W, H } = useStage();
  const nodes = props.nodes as DagNode[];
  const edges = (props.edges as [string, string][]).filter(([a, b]) => nodes.some((n) => n.id === a) && nodes.some((n) => n.id === b));
  const layer = new Map<string, number>();
  const depth = (id: string, seen = new Set<string>()): number => {
    if (layer.has(id)) return layer.get(id)!;
    if (seen.has(id)) return 0;
    seen.add(id);
    const parents = edges.filter(([, b]) => b === id).map(([a]) => a);
    const value = parents.length ? Math.max(...parents.map((p) => depth(p, seen))) + 1 : 0;
    layer.set(id, value);
    return value;
  };
  nodes.forEach((node) => depth(node.id));
  const layers = Math.max(...layer.values()) + 1;
  const pos = new Map<string, { x: number; y: number }>();
  for (let l = 0; l < layers; l++) {
    const inLayer = nodes.filter((node) => layer.get(node.id) === l);
    inLayer.forEach((node, i) => {
      const along = (i + 1) / (inLayer.length + 1);
      pos.set(node.id, portrait ? { x: pad + along * (W - pad * 2), y: 400 + l * ((H - 900) / Math.max(1, layers - 1)) } : { x: pad + 140 + l * ((W - pad * 2 - 280) / Math.max(1, layers - 1)), y: 260 + along * 620 });
    });
  }
  const per = (duration - 80) / layers;
  return (
    <AbsoluteFill>
      <Heading text={textOf(spec, props.title)} />
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        {edges.map(([a, b]) => {
          const A = pos.get(a)!, B = pos.get(b)!;
          const p = ramp(f, 20 + layer.get(b)! * per - per * 0.5, 20 + layer.get(b)! * per, 0, 1, INOUT);
          return <path key={a + b} d={`M ${A.x} ${A.y} C ${portrait ? A.x : (A.x + B.x) / 2} ${portrait ? (A.y + B.y) / 2 : A.y}, ${portrait ? B.x : (A.x + B.x) / 2} ${portrait ? (A.y + B.y) / 2 : B.y}, ${B.x} ${B.y}`}
            fill="none" stroke={C.signal} strokeWidth={3} pathLength={1} strokeDasharray="1" strokeDashoffset={1 - p} opacity={0.8} />;
        })}
      </svg>
      {nodes.map((node) => {
        const P = pos.get(node.id)!;
        const p = pop(f, 16 + layer.get(node.id)! * per);
        return <div key={node.id} style={{ position: "absolute", left: P.x, top: P.y, transform: `translate(-50%, -50%) scale(${Math.min(1, p)})` }}>
          <Panel glow={C.signal} style={{ padding: "14px 22px", fontFamily: FONT.display, fontWeight: 700, fontSize: 28, color: C.text, whiteSpace: "nowrap" }}>{textOf(spec, node.label)}</Panel>
        </div>;
      })}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- prediction pause and reveal
export const Prediction: React.FC<SceneProps> = ({ spec, props, duration, interactive }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W, top } = useStage();
  const think = Number(props.thinkFrames);
  const choices = (props.choices as string[]).map((choice) => textOf(spec, choice));
  const answer = Number(props.answerIndex);
  const revealed = f >= think;
  const ring = ramp(f, 10, think, 0, 1, (x) => x);
  const R = portrait ? 56 : 50;
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: pad, top: portrait ? 130 : 80, display: "flex", alignItems: "center", gap: 26 }}>
        <svg width={R * 2 + 12} height={R * 2 + 12}>
          <circle cx={R + 6} cy={R + 6} r={R} stroke="rgba(255,255,255,0.12)" strokeWidth={8} fill="none" />
          <circle cx={R + 6} cy={R + 6} r={R} stroke={revealed ? C.signal : C.amber} strokeWidth={8} fill="none" strokeDasharray={2 * Math.PI * R}
            strokeDashoffset={2 * Math.PI * R * (1 - ring)} transform={`rotate(-90 ${R + 6} ${R + 6})`} strokeLinecap="round" />
          <text x={R + 6} y={R + 18} textAnchor="middle" fontFamily={FONT.display} fontWeight={900} fontSize={R * 0.8} fill={revealed ? C.signal : C.amber}>{revealed ? "✓" : "?"}</text>
        </svg>
        <Kicker color={revealed ? C.signal : C.amber} size={portrait ? 32 : 30}>{revealed ? "Reveal" : interactive ? "Your turn · predict" : "Pause and predict"}</Kicker>
      </div>
      <div style={{ position: "absolute", left: pad, top: top + (portrait ? 250 : 110), width: W - pad * 2 }}>
        <div style={{ fontFamily: FONT.display, fontWeight: 800, fontSize: portrait ? 56 : 54, lineHeight: 1.12, letterSpacing: "-0.025em", color: C.text, maxWidth: 1500,
          opacity: ramp(f, 4, 20), transform: `translateY(${(1 - ramp(f, 4, 20)) * 20}px)` }}>{textOf(spec, props.question)}</div>
        <div style={{ marginTop: portrait ? 50 : 44, display: "flex", flexDirection: portrait || choices.length > 2 ? "column" : "row", gap: 18 }}>
          {choices.map((choice, i) => {
            const correct = i === answer;
            const p = pop(f, 18 + i * 6);
            const state = !revealed ? "open" : correct ? "right" : "wrong";
            const color = state === "right" ? C.signal : state === "wrong" ? C.dim : C.text;
            return (
              <div key={i} style={{ flex: 1, display: "flex", alignItems: "center", gap: 22, padding: portrait ? "24px 28px" : "22px 28px", borderRadius: 18,
                border: `2px solid ${state === "right" ? C.signal : C.line}`, background: state === "right" ? "rgba(61,245,200,0.12)" : "rgba(255,255,255,0.03)",
                opacity: Math.min(1, p) * (state === "wrong" ? 0.45 : 1), transform: `translateY(${(1 - Math.min(1, p)) * 24}px) scale(${state === "right" ? 1 + 0.03 * pop(f, think) : 1})` }}>
                <span style={{ width: 54, height: 54, borderRadius: 14, display: "grid", placeItems: "center", flex: "none", border: `2px solid ${color}`, color, fontFamily: FONT.mono, fontWeight: 800, fontSize: 26 }}>
                  {state === "right" ? "✓" : String.fromCharCode(65 + i)}</span>
                <span style={{ fontFamily: FONT.sans, fontWeight: 600, fontSize: portrait ? 36 : 34, color, lineHeight: 1.25 }}>{choice}</span>
              </div>
            );
          })}
        </div>
        <div style={{ marginTop: 34, fontFamily: FONT.sans, fontSize: portrait ? 34 : 32, lineHeight: 1.38, color: C.muted, maxWidth: 1400,
          opacity: ramp(f, think + 14, think + 34), transform: `translateY(${(1 - ramp(f, think + 14, think + 34)) * 16}px)` }}>{textOf(spec, props.explanation)}</div>
      </div>
      {!revealed && <div style={{ position: "absolute", right: pad, top: portrait ? 160 : 100, fontFamily: FONT.mono, fontSize: 22, color: C.dim }}>{interactive ? "answer below the video" : "pause the video to think"}</div>}
      <div style={{ position: "absolute", bottom: 0, left: 0, height: 6, width: `${ramp(f, 0, duration) * 100}%`, background: "transparent" }} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- summary
export const Summary: React.FC<SceneProps> = ({ spec, props }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W, top } = useStage();
  const points = (props.points as string[]).map((point) => textOf(spec, point));
  return (
    <AbsoluteFill>
      <Heading text={textOf(spec, props.title)} />
      <div style={{ position: "absolute", left: pad, top: top + (portrait ? 320 : 120), width: W - pad * 2, display: "flex", flexDirection: "column", gap: portrait ? 44 : 26 }}>
        {points.map((point, i) => {
          const p = pop(f, 14 + i * 12);
          return (
            <div key={i} style={{ display: "flex", gap: 26, alignItems: "flex-start", opacity: Math.min(1, p), transform: `translateX(${(1 - Math.min(1, p)) * 50}px)` }}>
              <svg width={52} height={52} viewBox="0 0 52 52" style={{ flex: "none", marginTop: 4 }}>
                <circle cx={26} cy={26} r={23} fill="rgba(61,245,200,0.14)" stroke={C.signal} strokeWidth={3} />
                <path d="M15 27l7 7 15-16" fill="none" stroke={C.signal} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - ramp(f, 20 + i * 12, 36 + i * 12)} />
              </svg>
              <div style={{ fontFamily: FONT.display, fontWeight: 700, fontSize: portrait ? 56 : 46, lineHeight: 1.18, letterSpacing: "-0.02em", color: C.text }}>{point}</div>
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: pad, bottom: portrait ? 420 : 250, opacity: ramp(f, 40 + points.length * 12, 60 + points.length * 12) }}>
        <Stamp at={40 + points.length * 12} color={C.signal} text="CAPABLE · learn it, then prove it unseen" size={portrait ? 30 : 30} rotate={0} />
      </div>
    </AbsoluteFill>
  );
};
