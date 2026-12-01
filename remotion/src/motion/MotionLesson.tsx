// The trusted renderer: maps a validated MotionLessonSpec onto whitelisted scene components.
import React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame } from "remotion";
import { Backdrop, C, CaptionBar, Chip, FONT, SceneFrame, ramp, useStage } from "./stage";
import { Architecture, LedgerScene, PacketFlow, SplitCompare, TitleCard, type SceneProps } from "./scenesFlow";
import { BackoffTimeline, CodeDiff, Dag, IncidentTrace, NumberLine, Prediction, StateMachine, Summary, TestConsole } from "./scenesReason";
import { resolveText, sceneStarts, validateLesson, type ComponentId, type MotionLessonSpec } from "../../../app/src/capx/motion/spec.ts";

function Pending({ props }: SceneProps) {
  return <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", color: C.muted, fontFamily: FONT.mono, fontSize: 28 }}>{String(props.title ?? props.text ?? "scene pending")}</AbsoluteFill>;
}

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
  // Reel engine components: placeholders until the trusted scenes land (M2). They render a labelled static card.
  "character-stage": Pending,
  "chat-thread": Pending,
  "reaction-burst": Pending,
  "kinetic-caption": Pending,
  counterfactual: Pending,
};

export type MotionLessonProps = { spec: MotionLessonSpec; interactive?: boolean; reducedMotion?: boolean; showCaptions?: boolean; fonts?: React.ReactNode };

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

export const MotionLesson: React.FC<MotionLessonProps> = ({ spec, interactive, reducedMotion, showCaptions = true, fonts }) => {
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
              <Component spec={spec} props={item.props} duration={item.durationInFrames} interactive={interactive} />
            </SceneFrame>
          </Sequence>
        );
      })}
      <Chrome spec={spec} starts={starts} total={total} />
      {showCaptions && caption && <CaptionBar text={resolveText(caption.text, spec.facts)} age={local - caption.from} remaining={caption.to - local} />}
    </AbsoluteFill>
  );
};

/** Refuses to render anything the validator rejects. */
export function assertRenderable(spec: unknown): MotionLessonSpec {
  const result = validateLesson(spec);
  if (!result.ok) throw new Error(`MotionLessonSpec rejected:\n${result.errors.join("\n")}`);
  return spec as MotionLessonSpec;
}
