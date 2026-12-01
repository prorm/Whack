// The trusted renderer: maps a validated MotionLessonSpec onto whitelisted scene components.
import React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame } from "remotion";
import { Backdrop, C, CaptionBar, Chip, FONT, INOUT, SceneFrame, ramp, useStage } from "./stage";
import { CharacterStage, ChatThread, Counterfactual, KineticCaption, ReactionBurst } from "./scenesReel";
import { QaProbe } from "./qa";
import { Architecture, LedgerScene, PacketFlow, SplitCompare, TitleCard, type SceneProps } from "./scenesFlow";
import { BackoffTimeline, CodeDiff, Dag, IncidentTrace, NumberLine, Prediction, StateMachine, Summary, TestConsole } from "./scenesReason";
import { resolveText, sceneStarts, validateLesson, type CameraMove, type ComponentId, type MotionLessonSpec } from "../../../app/src/capx/motion/spec.ts";

const REGISTRY: Record<ComponentId, React.FC<SceneProps>> = {
  "title-card": TitleCard,
  architecture: Architecture,
  "packet-flow": PacketFlow,
  ledger: LedgerScene,
  "split-compare": SplitCompare,
  "backoff-timeline": BackoffTimeline,
  "code-diff": CodeDiff,
  "test-console": TestConsole,
  "number-line": NumberLine,
  "state-machine": StateMachine,
  "incident-trace": IncidentTrace,
  dag: Dag,
  prediction: Prediction,
  summary: Summary,
  // Reel engine scenes.
  "character-stage": CharacterStage,
  "chat-thread": ChatThread,
  "reaction-burst": ReactionBurst,
  "kinetic-caption": KineticCaption,
  counterfactual: Counterfactual,
};

/** Bounded camera move for one scene: a short push, pull, pan or punch. Reduced motion holds the frame still. */
const CameraRig: React.FC<{ camera?: CameraMove; duration: number; reduced?: boolean; children: React.ReactNode }> = ({ camera, duration, reduced, children }) => {
  const f = useCurrentFrame();
  if (!camera || camera.move === "none" || camera.strength === 0 || reduced) return <>{children}</>;
  const k = camera.strength;
  const t = ramp(f, 0, duration, 0, 1, INOUT);
  let scale = 1, x = 0;
  if (camera.move === "push-in") scale = 1 + 0.035 * k * t;
  else if (camera.move === "pull-out") scale = 1 + 0.035 * k * (1 - t);
  else if (camera.move === "pan-left") { scale = 1.04; x = 24 * k * (0.5 - t) }
  else if (camera.move === "pan-right") { scale = 1.04; x = -24 * k * (0.5 - t) }
  else if (camera.move === "punch") scale = 1 + 0.06 * k * (1 - ramp(f, 2, 18));
  return <AbsoluteFill style={{ transform: `translateX(${x}px) scale(${scale})`, transformOrigin: "50% 45%" }}>{children}</AbsoluteFill>;
};

/** Optional narration word timings (seconds from the lesson start), from an approved aligned recording. */
export type WordTiming = { text: string; start: number; end: number };
export type MotionLessonProps = { spec: MotionLessonSpec; interactive?: boolean; reducedMotion?: boolean; showCaptions?: boolean; fonts?: React.ReactNode; wordTimings?: WordTiming[]; qa?: boolean };

const Chrome: React.FC<{ spec: MotionLessonSpec; starts: number[]; total: number }> = ({ spec, starts, total }) => {
  const f = useCurrentFrame();
  const { portrait, pad, W } = useStage();
  return (
    <>
      <div style={{ position: "absolute", left: pad, right: pad, top: portrait ? 56 : 30, display: "flex", gap: 6 }}>
        {spec.scenes.map((scene, i) => {
          const start = starts[i];
          const p = Math.min(1, Math.max(0, (f - start) / scene.durationInFrames));
          return <div key={scene.id} style={{ flex: scene.durationInFrames, height: 5, borderRadius: 3, background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
            <div style={{ width: `${p * 100}%`, height: "100%", background: scene.component === "prediction" ? C.amber : C.signal }} />
          </div>;
        })}
      </div>
      <div style={{ position: "absolute", right: pad, top: portrait ? 76 : 44, display: "flex", gap: 12, opacity: 0.9 }}>
        <Chip color={C.muted} size={portrait ? 20 : 18}>{spec.kind === "revision-reel" ? "Revision" : "Explainer"}</Chip>
        <Chip color={C.blue} size={portrait ? 20 : 18}>Simulated values</Chip>
      </div>
      <div style={{ position: "absolute", left: pad, bottom: portrait ? 150 : 18, fontFamily: FONT.mono, fontSize: portrait ? 20 : 17, color: C.dim, letterSpacing: "0.08em", maxWidth: W - pad * 2,
        opacity: ramp(f, total - 120, total - 100, 0.0, 1) + (f < 90 ? 1 - ramp(f, 60, 90) : 0) }}>
        CAPABLE · {spec.id} v{spec.version} · values from the deterministic payments simulator · DEMO course
      </div>
    </>
  );
};

export const MotionLesson: React.FC<MotionLessonProps> = ({ spec, interactive, reducedMotion, showCaptions = true, fonts, wordTimings, qa }) => {
  const f = useCurrentFrame();
  const starts = sceneStarts(spec);
  const total = starts.at(-1)! + spec.scenes.at(-1)!.durationInFrames;
  const index = Math.max(0, starts.findIndex((start, i) => f >= start && f < start + spec.scenes[i].durationInFrames));
  const scene = spec.scenes[index];
  const local = f - starts[index];
  const caption = scene?.captions.find((item) => local >= item.from && local < item.to) ?? null;
  return (
    <AbsoluteFill style={{ backgroundColor: C.ink, fontFamily: FONT.sans }}>
      {fonts}
      <Backdrop tint={scene?.component === "prediction" ? "rgba(255,184,0,0.08)" : undefined} />
      {spec.scenes.map((item, i) => {
        const Component = REGISTRY[item.component];
        return (
          <Sequence key={item.id} from={starts[i]} durationInFrames={item.durationInFrames} name={`${item.id} · ${item.component}`}>
            <SceneFrame duration={item.durationInFrames} reduced={reducedMotion}>
              <CameraRig camera={item.camera} duration={item.durationInFrames} reduced={reducedMotion}>
                {item.component === "kinetic-caption"
                  ? <KineticCaption spec={spec} props={item.props} duration={item.durationInFrames} interactive={interactive} reduced={reducedMotion}
                    wordTimes={wordTimings?.filter((word) => word.start * spec.fps >= starts[i] && word.start * spec.fps < starts[i] + item.durationInFrames).map((word) => word.start * spec.fps - starts[i])} />
                  : <Component spec={spec} props={item.props} duration={item.durationInFrames} interactive={interactive} reduced={reducedMotion} />}
              </CameraRig>
            </SceneFrame>
          </Sequence>
        );
      })}
      <Chrome spec={spec} starts={starts} total={total} />
      {showCaptions && caption && !(wordTimings && scene.component === "kinetic-caption") &&
        <div data-qa-caption><CaptionBar text={resolveText(caption.text, spec.facts)} age={local - caption.from} remaining={caption.to - local} /></div>}
      {qa && <QaProbe />}
    </AbsoluteFill>
  );
};

/** Refuses to render anything the validator rejects. */
export function assertRenderable(spec: unknown): MotionLessonSpec {
  const result = validateLesson(spec);
  if (!result.ok) throw new Error(`MotionLessonSpec rejected:\n${result.errors.join("\n")}`);
  return spec as MotionLessonSpec;
}
