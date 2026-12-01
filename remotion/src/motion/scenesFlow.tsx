// Flow scenes: kinetic title, architecture camera tour, packet flow, ledger and side-by-side comparison.
import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { C, CLAMP, Chip, FONT, Glyph, Heading, INOUT, Kicker, OUT, Panel, Stamp, TONE, lerp, pop, ramp, useStage } from "./stage";
import { formatPaise, textOf, traceOf, type MotionLessonSpec, type Trace } from "./data";

export interface SceneProps { spec: MotionLessonSpec; props: Record<string, unknown>; duration: number; interactive?: boolean; reduced?: boolean }

// ---------------------------------------------------------------- title card
export const TitleCard: React.FC<SceneProps> = ({ spec, props }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W, H } = useStage();
  const title = textOf(spec, props.title);
  const words = title.split(" ");
  const size = portrait ? 104 : 120;
  return (
    <AbsoluteFill style={{ justifyContent: "center", padding: `0 ${pad}px` }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0, opacity: 0.5 }}>
        {Array.from({ length: 7 }, (_, i) => {
          const y = H * (i < 3 ? 0.08 + i * 0.07 : 0.72 + (i - 3) * 0.07);
          const len = ramp(f, 4 + i * 3, 50 + i * 3) * W;
          return <line key={i} x1={0} x2={len} y1={y} y2={y} stroke={i === 3 ? C.signal : "rgba(255,255,255,0.06)"} strokeWidth={i === 3 ? 2 : 1} strokeDasharray={i === 3 ? "0" : "6 10"} />;
        })}
      </svg>
      <div style={{ position: "relative" }}>
        <Kicker size={portrait ? 30 : 26} style={{ opacity: ramp(f, 0, 14), transform: `translateY(${(1 - ramp(f, 0, 14)) * 12}px)` }}>{textOf(spec, props.kicker)}</Kicker>
        <div style={{ display: "flex", flexWrap: "wrap", gap: `0 ${size * 0.26}px`, marginTop: 28, maxWidth: portrait ? W - pad * 2 : 1500 }}>
          {words.map((word, i) => {
            const p = pop(f, 6 + i * 4, 30, 15, 200);
            return <div key={i} style={{ fontFamily: FONT.display, fontWeight: 900, fontSize: size, lineHeight: 1, letterSpacing: "-0.045em", color: C.text,
              opacity: interpolate(p, [0, 0.35], [0, 1], CLAMP), transform: `translateY(${(1 - p) * size * 0.4}px)`, filter: `blur(${(1 - Math.min(1, p)) * 10}px)` }}>{word}</div>;
          })}
        </div>
        {props.subtitle ? <div style={{ marginTop: 40, maxWidth: portrait ? W - pad * 2 : 1200, fontFamily: FONT.sans, fontSize: portrait ? 44 : 40, lineHeight: 1.3,
          color: C.muted, opacity: ramp(f, 30, 50), transform: `translateY(${(1 - ramp(f, 30, 50)) * 16}px)` }}>{textOf(spec, props.subtitle)}</div> : null}
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- architecture: a camera tour across the stops
type Stop = { label: string; kind: string; detail: string };
export const Architecture: React.FC<SceneProps> = ({ spec, props, duration }) => {
  const f = useCurrentFrame();
  const { portrait, W, H } = useStage();
  const stops = props.stops as Stop[];
  const n = stops.length;
  const gap = portrait ? 420 : 560;
  // World coordinates: stops along one axis, the camera follows the active stop.
  const pos = (i: number) => (portrait ? { x: W / 2, y: 520 + i * gap } : { x: 360 + i * gap, y: H / 2 + 10 });
  const tourStart = 20;
  const tourEnd = duration - 70;
  const per = (tourEnd - tourStart) / n;
  const active = Math.min(n - 1, Math.max(0, Math.floor((f - tourStart) / per)));
  const local = (f - tourStart - active * per) / per;
  const travel = ramp(local, 0, 0.35, 0, 1, INOUT);
  const focus = active === 0 ? 0 : lerp(active - 1, active, travel);
  const zoomOut = ramp(f, tourEnd, tourEnd + 40, 0, 1, INOUT);
  const focusPoint = pos(focus);
  const center = portrait ? { x: W / 2, y: (pos(0).y + pos(n - 1).y) / 2 } : { x: (pos(0).x + pos(n - 1).x) / 2, y: H / 2 };
  const cam = { x: lerp(focusPoint.x, center.x, zoomOut), y: lerp(focusPoint.y, center.y, zoomOut) };
  const scale = lerp(portrait ? 1.05 : 1.15, portrait ? 0.62 : 0.78, zoomOut) * ramp(f, 0, 20, 0.92, 1);
  const tx = W / 2 - cam.x * scale;
  const ty = (portrait ? H * 0.46 : H / 2 + 20) - cam.y * scale;
  const packetT = Math.min(n - 1, Math.max(0, (f - tourStart) / per - 0.15));
  const packetA = pos(Math.floor(packetT));
  const packetB = pos(Math.min(n - 1, Math.floor(packetT) + 1));
  const frac = ramp(packetT % 1, 0, 0.5, 0, 1, INOUT);
  const packet = { x: lerp(packetA.x, packetB.x, frac), y: lerp(packetA.y, packetB.y, frac) };
  return (
    <AbsoluteFill>
      <Heading text={textOf(spec, props.title)} />
      <AbsoluteFill style={{ transform: `translate(${tx}px, ${ty}px) scale(${scale})`, transformOrigin: "0 0" }}>
        <svg style={{ position: "absolute", overflow: "visible", left: 0, top: 0 }} width={1} height={1}>
          {stops.slice(1).map((_, i) => {
            const a = pos(i), b = pos(i + 1);
            const drawn = ramp(f, tourStart + i * per + per * 0.1, tourStart + (i + 1) * per + per * 0.1);
            return <g key={i}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(255,255,255,0.12)" strokeWidth={3} strokeDasharray="10 12" />
              <line x1={a.x} y1={a.y} x2={lerp(a.x, b.x, drawn)} y2={lerp(a.y, b.y, drawn)} stroke={C.signal} strokeWidth={4} />
            </g>;
          })}
          <circle cx={packet.x} cy={packet.y} r={16} fill={C.signal} opacity={ramp(f, tourStart, tourStart + 10) * (1 - zoomOut * 0.6)} />
          <circle cx={packet.x} cy={packet.y} r={34} fill="none" stroke={C.signal} strokeWidth={2} opacity={0.4 * (1 - zoomOut)} />
        </svg>
        {stops.map((stop, i) => {
          const p = pos(i);
          const lit = f >= tourStart + i * per;
          const isActive = i === active && zoomOut < 0.5;
          const appear = pop(f, tourStart + i * per - 6);
          const boxW = portrait ? 620 : 420;
          return (
            <div key={i} style={{ position: "absolute", left: p.x - boxW / 2, top: p.y - 92, width: boxW, opacity: Math.max(0.25, Math.min(1, appear)) }}>
              <Panel glow={isActive ? C.signal : lit ? "rgba(61,245,200,0.4)" : undefined} style={{ padding: "26px 30px", display: "flex", gap: 22, alignItems: "center" }}>
                <Glyph kind={stop.kind} size={76} color={lit ? C.signal : C.dim} />
                <div>
                  <Kicker size={18} color={lit ? C.signal : C.dim}>{`${i + 1} · ${stop.kind}`}</Kicker>
                  <div style={{ fontFamily: FONT.display, fontWeight: 800, fontSize: 40, color: C.text, letterSpacing: "-0.02em", marginTop: 6 }}>{textOf(spec, stop.label)}</div>
                </div>
              </Panel>
              <div style={{ marginTop: 22, fontFamily: FONT.sans, fontSize: 30, lineHeight: 1.32, color: C.muted, minHeight: 80,
                opacity: isActive ? ramp(local, 0.3, 0.5) : zoomOut > 0.5 ? 0.85 : lit ? 0.45 : 0 }}>{textOf(spec, stop.detail)}</div>
            </div>
          );
        })}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- packet flow: deliveries through gateway → handler → ledger
export const PacketFlow: React.FC<SceneProps> = ({ spec, props, duration }) => {
  const f = useCurrentFrame();
  const { portrait, W } = useStage();
  const trace = traceOf(spec, String(props.trace));
  const dedupe = trace.id === "idempotent" || trace.steps.some((step) => step.duplicate && !step.applied);
  const steps = trace.steps;
  const intro = 26;
  const outro = 64;
  const slot = (duration - intro - outro) / steps.length;
  const nodes = portrait
    ? [{ x: W / 2, y: 470, label: "Payment gateway", kind: "gateway" }, { x: W / 2, y: 900, label: "Webhook handler", kind: "service" }, { x: W / 2, y: 1330, label: "Ledger", kind: "database" }]
    : [{ x: 300, y: 470, label: "Payment gateway", kind: "gateway" }, { x: 960, y: 470, label: "Webhook handler", kind: "service" }, { x: 1620, y: 470, label: "Ledger", kind: "database" }];
  const step = Math.min(steps.length - 1, Math.max(0, Math.floor((f - intro) / slot)));
  const t = (f - intro - step * slot) / slot;
  const current = steps[step];
  const started = f >= intro;
  const last = step === steps.length - 1;
  // Ledger total: previous total until the credit lands at t = 0.68, then the step's total.
  const prevCredited = step > 0 ? steps[step - 1].creditedPaise : 0;
  const total = !started ? 0 : t < 0.68 ? prevCredited : current.creditedPaise;
  const creditFlash = current.applied && t >= 0.68 && t < 0.9 ? 1 - ramp(t, 0.68, 0.9) : 0;
  const memory = dedupe ? [...new Set(steps.slice(0, step + (t > 0.4 ? 1 : 0)).map((item) => item.eventId))] : [];
  const along = (a: (typeof nodes)[number], b: (typeof nodes)[number], p: number) => ({ x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p) });
  const inbound = started && t < 0.36 ? along(nodes[0], nodes[1], ramp(t, 0, 0.36, 0, 1, INOUT)) : null;
  const credit = started && current.applied && t >= 0.42 && t < 0.68 ? along(nodes[1], nodes[2], ramp(t, 0.42, 0.68, 0, 1, INOUT)) : null;
  const ackP = ramp(t, 0.72, 0.97, 0, 1, INOUT);
  const ackLost = !last;
  const ack = started && t >= 0.72 && (!ackLost || ackP < 0.55) ? along(nodes[1], nodes[0], ackP) : null;
  const handlerState = !started || t < 0.36 ? "idle" : current.applied ? "credit" : "replay";
  const handlerColor = handlerState === "credit" ? (current.tone === "bad" ? C.bad : C.signal) : handlerState === "replay" ? C.amber : C.line;
  const boxW = portrait ? 640 : 440;
  const amountLabel = `${current.eventId} · ${formatPaise(current.amountPaise)}`;
  const finalAt = duration - outro + 6;
  return (
    <AbsoluteFill>
      <Heading text={textOf(spec, props.title)} />
      <svg width={W} height={2000} style={{ position: "absolute", left: 0, top: 0 }}>
        {[0, 1].map((i) => <line key={i} x1={nodes[i].x} y1={nodes[i].y} x2={nodes[i + 1].x} y2={nodes[i + 1].y} stroke="rgba(255,255,255,0.14)" strokeWidth={3} strokeDasharray="8 12" strokeDashoffset={-f * 1.2} />)}
      </svg>
      {nodes.map((node, i) => {
        const glow = i === 1 ? handlerColor : i === 2 && creditFlash > 0 ? (current.tone === "bad" ? C.bad : C.signal) : undefined;
        return (
          <div key={node.label} style={{ position: "absolute", left: node.x - boxW / 2, top: node.y - 86, width: boxW, transform: `scale(${pop(f, 4 + i * 5) * 0.06 + 0.94})`, opacity: Math.min(1, pop(f, 4 + i * 5)) }}>
            <Panel glow={glow === C.line ? undefined : glow} style={{ padding: "22px 26px", minHeight: 172 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
                <Glyph kind={node.kind} size={56} color={glow && glow !== C.line ? glow : C.muted} />
                <div style={{ fontFamily: FONT.display, fontWeight: 800, fontSize: 36, color: C.text, letterSpacing: "-0.02em" }}>{node.label}</div>
              </div>
              {i === 0 && <div style={{ marginTop: 16, display: "flex", gap: 10, alignItems: "center" }}>
                <Chip color={C.blue} size={22}>{`Delivery ${started ? step + 1 : 0} of ${steps.length}`}</Chip>
                {started && ackLost && t > 0.85 && <Chip color={C.amber} size={22}>No reply · retry</Chip>}
              </div>}
              {i === 1 && <div style={{ marginTop: 16, fontFamily: FONT.mono, fontSize: 22, color: C.muted }}>
                {dedupe ? <>processed IDs: {memory.length ? memory.map((id) => <span key={id} style={{ color: C.signal }}>{id} </span>) : "none yet"}</> : <>processed IDs: <span style={{ color: C.bad }}>not stored</span></>}
                {handlerState === "replay" && <div style={{ marginTop: 10 }}><Chip color={C.amber} size={22}>seen · replay stored result</Chip></div>}
                {handlerState === "credit" && <div style={{ marginTop: 10 }}><Chip color={current.tone === "bad" ? C.bad : C.signal} size={22}>{current.tone === "bad" ? "credit again" : "credit"}</Chip></div>}
              </div>}
              {i === 2 && <div style={{ marginTop: 10, display: "flex", alignItems: "baseline", gap: 18 }}>
                <div style={{ fontFamily: FONT.display, fontWeight: 900, fontSize: 64, letterSpacing: "-0.03em", color: creditFlash > 0 ? (current.tone === "bad" ? C.bad : C.signal) : C.text,
                  transform: `scale(${1 + creditFlash * 0.08})`, transformOrigin: "left center" }}>{formatPaise(total)}</div>
                <div style={{ fontFamily: FONT.mono, fontSize: 22, color: C.muted }}>{steps.slice(0, step + (t >= 0.68 ? 1 : 0)).filter((item) => item.applied).length} credits</div>
              </div>}
            </Panel>
          </div>
        );
      })}
      {inbound && <Packet x={inbound.x} y={inbound.y} label={amountLabel} color={step === 0 ? C.blue : C.amber} retry={step > 0} />}
      {credit && <Packet x={credit.x} y={credit.y} label={`+${formatPaise(current.amountPaise)}`} color={current.tone === "bad" ? C.bad : C.signal} />}
      {ack && <Packet x={ack.x} y={ack.y} label={ackLost && ackP > 0.4 ? "reply lost" : "200 OK"} color={ackLost && ackP > 0.4 ? C.dim : C.signal} small fade={ackLost ? 1 - ramp(ackP, 0.4, 0.55) : 1} />}
      {started && ackLost && t >= 0.72 && ackP >= 0.45 && ackP < 0.75 && (
        <div style={{ position: "absolute", left: lerp(nodes[1].x, nodes[0].x, 0.5) - 30, top: lerp(nodes[1].y, nodes[0].y, 0.5) - 70, fontSize: 60, color: C.bad, fontWeight: 900,
          opacity: 1 - ramp(ackP, 0.6, 0.75), transform: `scale(${pop(f, intro + step * slot + slot * 0.82)})` }}>✕</div>
      )}
      {!portrait && <div style={{ position: "absolute", left: 140, right: 140, top: 640, display: "flex", gap: 18 }}>
        {steps.map((item, i) => {
          const doneAt = intro + i * slot + slot * (item.applied ? 0.7 : 0.46);
          const p = pop(f, doneAt);
          const color = item.applied ? (item.tone === "bad" ? C.bad : C.signal) : C.amber;
          return <div key={i} style={{ flex: 1, padding: "14px 18px", borderRadius: 14, border: `1.5px solid ${f >= doneAt ? color + "88" : C.line}`, background: f >= doneAt ? color + "12" : "rgba(255,255,255,0.02)",
            fontFamily: FONT.mono, fontSize: 22, color: f >= doneAt ? C.text : C.dim, opacity: 0.35 + 0.65 * Math.min(1, f >= doneAt ? p : 0) }}>
            <div style={{ color: C.dim, fontSize: 18 }}>{`delivery ${i + 1} · ${item.eventId}`}</div>
            <div style={{ marginTop: 6, color: f >= doneAt ? color : C.dim, fontWeight: 700 }}>{f < doneAt ? "…" : item.applied ? `credited · total ${formatPaise(item.creditedPaise)}` : `replayed · total ${formatPaise(item.creditedPaise)}`}</div>
          </div>;
        })}
      </div>}
      <div style={{ position: "absolute", left: 0, right: 0, top: portrait ? 1560 : 790, display: "flex", justifyContent: "center", gap: 24 }}>
        <Stamp at={finalAt} color={trace.steps.filter((item) => item.applied).length > 1 && trace.id !== "distinct" ? C.bad : C.signal}
          text={`${steps.length} deliveries → ${formatPaise(trace.creditedPaise)}`} size={portrait ? 42 : 46} />
      </div>
    </AbsoluteFill>
  );
};

const Packet: React.FC<{ x: number; y: number; label: string; color: string; small?: boolean; retry?: boolean; fade?: number }> = ({ x, y, label, color, small, retry, fade = 1 }) => {
  const f = useCurrentFrame();
  return (
    <div style={{ position: "absolute", left: x, top: y - (small ? 120 : 132), transform: "translateX(-50%)", opacity: fade, display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ padding: small ? "8px 16px" : "12px 22px", borderRadius: 999, background: `${color}22`, border: `2px solid ${color}`, color, fontFamily: FONT.mono,
        fontSize: small ? 22 : 26, fontWeight: 700, whiteSpace: "nowrap", boxShadow: `0 0 30px ${color}55` }}>{retry ? "↻ " : ""}{label}</div>
      <div style={{ width: small ? 14 : 18, height: small ? 14 : 18, borderRadius: 99, background: color, marginTop: 10, boxShadow: `0 0 ${18 + Math.sin(f / 3) * 6}px ${color}` }} />
    </div>
  );
};

// ---------------------------------------------------------------- ledger table
/** The ledger total after the last row that has landed: always a real simulator state, never an interpolation. */
function stateAt(trace: Trace, metric: string, f: number, start: number, slot: number) {
  const landed = trace.steps.filter((_, i) => f >= start + i * slot + 6);
  const last = landed.at(-1);
  return last ? (metric === "refunded" ? last.refundedPaise : last.creditedPaise) : 0;
}

const resultLabel = (step: Trace["steps"][number], metric: string) => {
  if (step.status === 422) return "422 refused";
  if (!step.applied) return step.type === "refund.requested" ? "dropped" : "skipped";
  if (step.type === "refund.requested") return "refunded";
  return metric === "refunded" ? "captured" : "credited";
};

const LedgerRows: React.FC<{ trace: Trace; f: number; start: number; slot: number; metric: string; compact?: boolean; highlightDuplicates?: boolean }> = ({ trace, f, start, slot, metric, compact, highlightDuplicates }) => {
  const size = compact ? 26 : 28;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? 10 : 12 }}>
      {trace.steps.map((step, i) => {
        const at = start + i * slot;
        const p = pop(f, at, 30, 16, 200);
        if (f < at) return <div key={i} style={{ height: compact ? 58 : 64 }} />;
        const color = TONE[step.tone] ?? C.muted;
        const repeated = highlightDuplicates && trace.steps.slice(0, i).some((other) => other.eventId === step.eventId);
        return (
          <div key={i} style={{ display: "grid", gridTemplateColumns: compact ? "1.1fr 1.3fr 0.9fr" : "1fr 1.6fr 0.9fr 1fr", alignItems: "center", gap: 14, height: compact ? 58 : 64,
            padding: "0 20px", borderRadius: 14, background: step.applied ? `${color}14` : "rgba(255,255,255,0.03)", border: `1.5px solid ${step.applied ? `${color}55` : C.line}`,
            fontFamily: FONT.mono, fontSize: size, color: C.text, opacity: Math.min(1, p * 1.4), transform: `translateX(${(1 - p) * 40}px)` }}>
            <span style={{ color: repeated ? C.amber : C.blue }}>{step.eventId}</span>
            {!compact && <span style={{ color: C.muted, fontSize: size - 4 }}>{step.type}</span>}
            <span style={{ textAlign: "right" }}>{formatPaise(step.amountPaise)}</span>
            <span style={{ textAlign: "right", color, fontWeight: 700 }}>{resultLabel(step, metric)}</span>
          </div>
        );
      })}
    </div>
  );
};

export const LedgerScene: React.FC<SceneProps> = ({ spec, props, duration }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W, top } = useStage();
  const trace = traceOf(spec, String(props.trace));
  const start = 30;
  const slot = Math.min(70, (duration - 140) / trace.steps.length);
  const settled = start + trace.steps.length * slot;
  const total = stateAt(trace, props.highlight === "refunds" ? "refunded" : "credited", f, start, slot);
  return (
    <AbsoluteFill>
      <Heading text={textOf(spec, props.title)} />
      <div style={{ position: "absolute", left: pad, top: top + 110, width: W - pad * 2 }}>
        <Panel style={{ padding: portrait ? 28 : 36 }}>
          <div style={{ display: "grid", gridTemplateColumns: portrait ? "1.1fr 1.3fr 0.9fr" : "1fr 1.6fr 0.9fr 1fr", gap: 14, padding: "0 20px 16px", fontFamily: FONT.mono, fontSize: 20, color: C.dim, letterSpacing: "0.12em", textTransform: "uppercase" }}>
            <span>Event ID</span>{!portrait && <span>Type</span>}<span style={{ textAlign: "right" }}>Amount</span>{!portrait && <span style={{ textAlign: "right" }}>Result</span>}
          </div>
          <LedgerRows trace={trace} f={f} start={start} slot={slot} metric={props.highlight === "refunds" ? "refunded" : "credited"} compact={portrait} highlightDuplicates={props.highlight === "duplicates"} />
          <div style={{ marginTop: 26, display: "flex", justifyContent: "space-between", alignItems: "baseline", borderTop: `1px solid ${C.line}`, paddingTop: 22, opacity: ramp(f, start, start + 12) }}>
            <Kicker color={C.muted} size={22}>{props.highlight === "refunds" ? "Refunded" : "Credited"}</Kicker>
            <div style={{ fontFamily: FONT.display, fontWeight: 900, fontSize: portrait ? 72 : 80, color: C.signal, letterSpacing: "-0.03em" }}>{formatPaise(total)}</div>
          </div>
        </Panel>
        {props.highlight === "duplicates" && <div style={{ marginTop: 30, display: "flex", gap: 16, flexWrap: "wrap", opacity: ramp(f, settled + 20, settled + 40) }}>
          <Chip color={C.blue} size={24}>{new Set(trace.steps.map((item) => item.eventId)).size} distinct event IDs</Chip>
          <Chip color={C.signal} size={24}>{trace.steps.filter((item) => item.applied).length} real purchases</Chip>
        </div>}
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- side-by-side comparison
export const SplitCompare: React.FC<SceneProps> = ({ spec, props, duration }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W, top } = useStage();
  const left = traceOf(spec, String(props.left));
  const right = traceOf(spec, String(props.right));
  const metric = String(props.metric);
  const steps = Math.max(left.steps.length, right.steps.length);
  const start = 34;
  const slot = Math.min(64, (duration - 200) / steps);
  const settled = start + steps * slot;
  const verdictAt = settled + 40;
  const colW = portrait ? W - pad * 2 : (W - pad * 2 - 48) / 2;
  const column = (trace: Trace, verdict: string, good: boolean, i: number) => {
    const color = good ? C.signal : C.bad;
    return (
      <div style={{ width: colW, opacity: ramp(f, 8 + i * 6, 22 + i * 6), transform: `translateY(${(1 - ramp(f, 8 + i * 6, 26 + i * 6)) * 30}px)` }}>
        <Panel glow={f >= verdictAt ? color : undefined} style={{ padding: portrait ? 26 : 32 }}>
          <Kicker color={good ? C.signal : C.bad} size={22}>{trace.label}</Kicker>
          <div style={{ marginTop: 20 }}><LedgerRows trace={trace} f={f} start={start} slot={slot} metric={metric} compact /></div>
          <div style={{ marginTop: 22, display: "flex", justifyContent: "space-between", alignItems: "baseline", borderTop: `1px solid ${C.line}`, paddingTop: 18 }}>
            <Kicker color={C.muted} size={20}>{metric === "refunded" ? "Refunded" : "Credited"}</Kicker>
            <div style={{ fontFamily: FONT.display, fontWeight: 900, fontSize: portrait ? 60 : 68, letterSpacing: "-0.03em", color: f >= settled ? color : C.text }}>
              {formatPaise(stateAt(trace, metric, f, start, slot))}</div>
          </div>
        </Panel>
        <div style={{ marginTop: portrait ? 20 : 26, minHeight: 70 }}><Stamp at={verdictAt + i * 10} color={color} text={textOf(spec, verdict)} size={portrait ? 36 : 38} rotate={good ? 2 : -3} /></div>
      </div>
    );
  };
  return (
    <AbsoluteFill>
      <Heading text={textOf(spec, props.title)} />
      <div style={{ position: "absolute", left: pad, top: portrait ? top + 100 : top + 96, width: W - pad * 2, display: "flex", flexDirection: portrait ? "column" : "row", gap: portrait ? 26 : 48 }}>
        {column(left, String(props.leftVerdict), false, 0)}
        {column(right, String(props.rightVerdict), true, 1)}
      </div>
    </AbsoluteFill>
  );
};

export { OUT };
