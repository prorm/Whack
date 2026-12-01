// Frame-driven camera: dolly from `pos` to `to`, optional orbit, whip-pan entries, and screen-shake on impacts.
// Runs in useLayoutEffect keyed on the frame so the camera is placed before @remotion/three renders the frame.
import { useLayoutEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Actor, Vec3 } from "../types";
import { easeInOut, easeOut, lerp3, useClock } from "../cast/kit";
import { layoutShot } from "./Overlays";
import { HEIGHT } from "./timeline";

/** Approximate world-space top of an actor (for framing under the overlays). */
function actorTop(a: Actor): number {
  const y = (a.to ?? a.pos)[1];
  const s = a.scale ?? 1;
  const tall: Partial<Record<Actor["kind"], number>> = { ravi: 2.75, intern: 2.45, person: 2.3, guard: 2.5, skeleton: 2.1, db: "gate" in a && a.gate ? 2.45 : 1.9, rack: 2.2, vault: "fire" in a && a.fire ? 2.9 : 2.3, bank: 2.8, bot: 0.75, packet: "sign" in a && a.sign ? 1.95 : 1.05, crowd: 1.3, turret: 1.6, keys: 0.25, card3d: 0.3, model: 2.5 };
  return y + (tall[a.kind] ?? 0) * s;
}

const DEFAULT_POS: Vec3 = [0, 1.9, 8.5];
const DEFAULT_LOOK: Vec3 = [0, 1.25, 0];

/** Deterministic pseudo-noise in [-1, 1]. */
const noise = (f: number, seed: number) => Math.sin(f * 1.7 + seed) * 0.5 + Math.sin(f * 3.1 + seed * 2.3) * 0.3 + Math.sin(f * 7.3 + seed * 0.7) * 0.2;

export const CameraRig: React.FC<{ impacts: number[] }> = ({ impacts }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const { frame, sec, local, dur, shot } = useClock();
  useLayoutEffect(() => {
    const cam = shot?.shot.camera ?? {};
    const k = easeInOut(Math.min(1, local / Math.max(0.5, dur)));
    const base = lerp3(cam.pos ?? DEFAULT_POS, cam.to ?? cam.pos ?? DEFAULT_POS, k);
    const baseLook = lerp3(cam.look ?? DEFAULT_LOOK, cam.lookTo ?? cam.look ?? DEFAULT_LOOK, k);
    // Glass cards and stamps own the upper frame: lift camera and target together until the tallest actor's head
    // sits just under the stacked overlays (never more than 1.6 units).
    let lift = 0;
    if (shot) {
      const { bottom } = layoutShot(shot);
      if (bottom > 0) {
        const fov = ((cam.fov ?? 40) * Math.PI) / 180;
        const h = 2 * Math.abs(base[2] - baseLook[2]) * Math.tan(fov / 2);
        const f = Math.min(0.62, (bottom + 50) / HEIGHT);
        const head = Math.max(0, ...shot.shot.actors.map(actorTop));
        lift = Math.max(0, Math.min(1.6, head - (0.5 - f) * h - baseLook[1]));
      }
    }
    const up = (v: Vec3): Vec3 => [v[0], v[1] + lift, v[2]];
    let p = up(base);
    const look = up(baseLook);
    if (cam.orbit) {
      const a = cam.orbit * k;
      const dx = p[0] - look[0], dz = p[2] - look[2];
      p = [look[0] + dx * Math.cos(a) + dz * Math.sin(a), p[1], look[2] - dx * Math.sin(a) + dz * Math.cos(a)];
    }
    // Whip-pan: the first 0.22 s of a whip shot slides in from the right.
    let whip = 0;
    if (shot?.shot.whip && local < 0.22) whip = (1 - easeOut(local / 0.22)) * 3.2;
    // Shake: the shot's base level plus a decaying kick after every impact.
    let amp = (cam.shake ?? 0) * 0.04;
    for (const t of impacts) { const d = sec - t; if (d >= 0 && d < 0.45) amp += 0.14 * (1 - d / 0.45); }
    const sx = noise(frame, 1) * amp, sy = noise(frame, 7) * amp;
    camera.position.set(p[0] + whip + sx, p[1] + sy, p[2]);
    camera.lookAt(look[0] + whip * 0.9 + sx * 0.5, look[1] + sy * 0.5, look[2]);
    camera.rotateZ(noise(frame, 13) * amp * 0.4 + whip * 0.02);
    const fov = cam.fov ?? 40;
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }, [camera, frame, sec, local, dur, shot, impacts]);
  return null;
};
