// One composition renders every viral reel: the spec picks the shots, generate_reel_audio.mjs supplies the voice,
// word timings and speech energy. Without generated audio the reel still renders silently on estimated timings.
import React, { useMemo } from "react";
import { AbsoluteFill, staticFile, useCurrentFrame, type CalculateMetadataFunction } from "remotion";
import { Audio } from "@remotion/media";
import { ThreeCanvas } from "@remotion/three";
import type { ReelAudioMeta, ReelData, Word } from "../types";
import { viralReel } from "../specs/index";
import { C, ReelContext, ShotContext, clamp01 } from "../cast/kit";
import { buildTimeline, estimateWords, FPS, HEIGHT, WIDTH, type Timeline } from "./timeline";
import { CameraRig } from "./CameraRig";
import { ActorView, Stage } from "./Stage";
import { OverlayLayer, timeOverlays } from "./Overlays";
import { KineticCaptions } from "./KineticCaptions";
import { CensorOverlay } from "./CensorOverlay";
import { TransferEndCard } from "./TransferEndCard";
import { FONT_DISPLAY, FONT_MONO, useFontsReady } from "./fonts";
import { FontFaces } from "../../design-system";

export interface ViralReelProps { reelId: string; data?: ReelData; [key: string]: unknown }

/** Load the generated audio data from public/viral/<id>/, or estimate it when the audio step has not run. */
export async function loadReelData(reelId: string): Promise<ReelData> {
  const spec = viralReel(reelId);
  try {
    const base = `viral/${reelId}`;
    const [meta, words, rms] = await Promise.all([
      fetch(staticFile(`${base}/meta.json`)).then((r) => { if (!r.ok) throw new Error("no audio"); return r.json() as Promise<ReelAudioMeta>; }),
      fetch(staticFile(`${base}/words.json`)).then((r) => r.json() as Promise<Word[]>),
      fetch(staticFile(`${base}/rms.json`)).then((r) => r.json() as Promise<number[]>),
    ]);
    return { meta, words, rms };
  } catch {
    const { words, speechEnd } = estimateWords(spec);
    const tl = buildTimeline(spec, words, speechEnd);
    const rms = Array.from({ length: tl.durationInFrames }, (_, f) => { const s = f / FPS; return words.some((w) => s >= w.startSec && s <= w.endSec) ? 0.5 + 0.4 * Math.abs(Math.sin(f * 0.9)) : 0; });
    return { meta: { id: reelId, mode: "estimate", durationSec: tl.duration, speechEndSec: speechEnd, hasAudio: false, voices: {}, characters: 0, usd: 0, generatedAt: "" }, words, rms };
  }
}

export const calculateViralMetadata: CalculateMetadataFunction<ViralReelProps> = async ({ props }) => {
  const data = props.data ?? (await loadReelData(props.reelId));
  const tl = buildTimeline(viralReel(props.reelId), data.words, data.meta.speechEndSec);
  return { durationInFrames: tl.durationInFrames, fps: FPS, width: WIDTH, height: HEIGHT, props: { ...props, data } };
};

export const ViralReel: React.FC<ViralReelProps> = ({ reelId, data }) => {
  useFontsReady();
  const frame = useCurrentFrame();
  const sec = frame / FPS;
  const spec = viralReel(reelId);
  const reel = data!;
  const timeline: Timeline = useMemo(() => buildTimeline(spec, reel.words, reel.meta.speechEndSec), [spec, reel]);
  const shot = timeline.shots.find((s) => sec >= s.start && sec < s.end) ?? timeline.shots[timeline.shots.length - 1];
  const mood = shot.shot.mood ?? "neutral";
  const impacts = useMemo(() => timeline.shots.flatMap((s) => timeOverlays(s, reel.words).filter((o) => o.overlay.type === "stamp").map((o) => o.start)), [timeline, reel.words]);
  const ctx = useMemo(() => ({ words: reel.words, rms: reel.rms, beeps: timeline.beeps }), [reel, timeline]);

  // 2D punch-in on every stamp impact, whip blur and a two-frame flash on whip cuts.
  const punch = impacts.reduce((p, t) => { const d = sec - t; return d >= 0 && d < 0.3 ? Math.max(p, 0.045 * (1 - d / 0.3)) : p; }, 0);
  const local = sec - shot.start;
  const whip = shot.shot.whip && local < 0.22 ? 1 - local / 0.22 : 0;
  const flash = shot.shot.whip && local < 0.07 ? 1 - local / 0.07 : 0;
  const inCard = sec >= timeline.cardStart;

  return (
    <AbsoluteFill style={{ background: C.bg, overflow: "hidden" }}>
      <FontFaces />
      {reel.meta.hasAudio && <Audio src={staticFile(`viral/${reelId}/audio.m4a`)} />}
      <AbsoluteFill style={{ transform: `scale(${1 + punch})`, filter: whip > 0 ? `blur(${whip * 10}px)` : undefined }}>
        <ThreeCanvas width={WIDTH} height={HEIGHT} camera={{ fov: 40, position: [0, 1.9, 8.5], near: 0.1, far: 80 }} gl={{ antialias: true, preserveDrawingBuffer: true }}>
          <ReelContext.Provider value={ctx}>
            <ShotContext.Provider value={shot}>
              <CameraRig impacts={impacts} />
              <Stage mood={mood} course={spec.course} />
              {shot.shot.actors.map((actor, i) => <ActorView key={`${shot.index}-${i}`} actor={actor} />)}
            </ShotContext.Provider>
          </ReelContext.Provider>
        </ThreeCanvas>
      </AbsoluteFill>
      {/* vignette + scanlines */}
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, transparent 55%, rgba(0,0,0,0.65) 100%)", pointerEvents: "none" }} />
      <AbsoluteFill style={{ backgroundImage: "repeating-linear-gradient(0deg, rgba(255,255,255,0.025) 0 2px, transparent 2px 5px)", pointerEvents: "none" }} />
      {!inCard && <OverlayLayer shot={shot} words={reel.words} mood={mood} />}
      {!inCard && <CensorOverlay beeps={timeline.beeps} />}
      <KineticCaptions words={reel.words} proof={mood === "proof"} hideAfter={timeline.cardStart} />
      <Hud spec={spec} timeline={timeline} sec={sec} />
      <TransferEndCard spec={spec} start={timeline.cardStart} />
      {flash > 0 && <AbsoluteFill style={{ background: "#fff", opacity: flash * 0.7 }} />}
      {reel.meta.mode !== "elevenlabs" && <div style={{ position: "absolute", right: 34, bottom: 40, fontFamily: FONT_MONO, fontSize: 20, color: "rgba(148,163,184,0.55)" }}>{reel.meta.mode === "estimate" ? "SILENT PREVIEW" : "DRY-RUN VOICE"}</div>}
    </AbsoluteFill>
  );
};

const Hud: React.FC<{ spec: ReturnType<typeof viralReel>; timeline: Timeline; sec: number }> = ({ spec, timeline, sec }) => (
  <>
    <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 8, display: "flex", gap: 4, padding: "0 6px" }}>
      {timeline.shots.map((s) => <div key={s.index} style={{ flex: s.end - s.start, background: "rgba(255,255,255,0.15)", borderRadius: 4, overflow: "hidden" }}><div style={{ height: "100%", width: `${clamp01((sec - s.start) / (s.end - s.start)) * 100}%`, background: C.emerald }} /></div>)}
      <div style={{ flex: timeline.duration - timeline.cardStart, background: "rgba(245,158,11,0.3)", borderRadius: 4 }} />
    </div>
    <div style={{ position: "absolute", left: 44, right: 44, top: 40, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <span style={{ width: 22, height: 22, borderRadius: 6, background: C.emerald, boxShadow: `0 0 18px ${C.emerald}` }} />
        <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 900, fontSize: 40, letterSpacing: "0.08em", color: C.white }}>CAPABLE</span>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <span style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 22, color: C.cyan, border: `2px solid ${C.cyan}55`, padding: "6px 14px", borderRadius: 10 }}>#{spec.conceptId}</span>
        <span style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 22, color: "#1A1200", background: C.amber, padding: "6px 14px", borderRadius: 10 }}>{spec.course === "ml" ? "PAYLANE ML · DEMO" : "PAYLANE · DEMO"}</span>
      </div>
    </div>
  </>
);
