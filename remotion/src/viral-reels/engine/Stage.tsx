// The neon fintech command center every shot plays in: obsidian floor with a cyan grid, a wall of dim screens,
// and a lighting rig whose rim colour follows the shot's mood.
import React, { useMemo } from "react";
import * as THREE from "three";
import type { Actor, Mood } from "../types";
import { C, Placement, useClock } from "../cast/kit";
import { BaldStaffEng } from "../cast/BaldStaffEng";
import { InternDev } from "../cast/InternDev";
import { CopilotBot } from "../cast/CopilotBot";
import { Bank, Bus, ModelNet, Card3D, Confetti, Crowd, Database, Guard, Keys, Packet, Person, Rack, Sirens, Skeleton2094, Turret, Vault } from "../cast/Props";

const MOOD: Record<Mood, { rim: string; fill: string; key: number; screen: string; fog: string }> = {
  alarm: { rim: C.crimson, fill: "#FFE4E6", key: 2.4, screen: C.crimson, fog: "#12060B" },
  proof: { rim: C.emerald, fill: "#ECFDF5", key: 2.6, screen: C.emerald, fog: "#04110C" },
  neutral: { rim: C.cyan, fill: "#F0F9FF", key: 2.5, screen: C.cyan, fog: "#070A12" },
  horror: { rim: C.violet, fill: "#C7D2FE", key: 1.3, screen: C.violet, fog: "#05040C" },
  crime: { rim: C.amber, fill: "#FEF3C7", key: 1.8, screen: C.amber, fog: "#0C0904" },
};

function screenTexture(seed: number, titles: string[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 288;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#050812"; g.fillRect(0, 0, 512, 288);
  g.strokeStyle = "rgba(255,255,255,0.08)"; g.lineWidth = 1;
  for (let x = 0; x < 512; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 288); g.stroke(); }
  for (let y = 0; y < 288; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  g.strokeStyle = "#ffffff"; g.lineWidth = 4; g.beginPath();
  let y = 200; let s = seed;
  for (let x = 0; x <= 512; x += 16) { s = (s * 9301 + 49297) % 233280; y = Math.max(40, Math.min(250, y + (s / 233280 - 0.5) * 70)); if (x === 0) g.moveTo(x, y); else g.lineTo(x, y); }
  g.stroke();
  g.fillStyle = "#ffffff"; g.font = "900 26px Consolas, monospace"; g.fillText(titles[seed % 3], 18, 36);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const SCREENS: Record<string, string[]> = { payments: ["p99 LATENCY", "REFUNDS / MIN", "WEBHOOK QUEUE"], ml: ["VALIDATION AUC", "TRAINING LOSS", "FEATURE DRIFT"] };

export const Stage: React.FC<{ mood: Mood; course?: string }> = ({ mood, course = "payments" }) => {
  const { frame } = useClock();
  const m = MOOD[mood];
  const screens = useMemo(() => { const t = SCREENS[course] ?? SCREENS.payments; return [screenTexture(1, t), screenTexture(2, t), screenTexture(3, t)]; }, [course]);
  const pulse = mood === "alarm" ? 0.6 + 0.4 * Math.max(0, Math.sin(frame * 0.4)) : mood === "horror" ? (Math.sin(frame * 0.9) > 0.85 ? 0.2 : 0.8) : 0.85;
  return (
    <>
      <color attach="background" args={[C.bg]} />
      <fog attach="fog" args={[m.fog, 11, 26]} />
      <ambientLight intensity={mood === "horror" ? 0.25 : 0.45} />
      <hemisphereLight args={["#94A3B8", "#0B1020", 0.6]} />
      <directionalLight position={[3, 6, 6]} intensity={m.key} color="#FFFFFF" />
      <directionalLight position={[-4, 4, -5]} intensity={3.2 * pulse} color={m.rim} />
      <directionalLight position={[4, 2.5, -4]} intensity={1.6 * pulse} color={m.rim} />
      <pointLight position={[0, 2.8, 4.5]} intensity={14} distance={10} color={m.fill} />
      {/* floor + grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#0A0F1C" roughness={0.85} metalness={0.2} />
      </mesh>
      <gridHelper args={[60, 60, m.rim, "#1B2A44"]} position={[0, 0.004, 0]} />
      {/* back wall of screens */}
      <mesh position={[0, 3, -8]}><planeGeometry args={[30, 8]} /><meshStandardMaterial color="#060912" roughness={0.9} /></mesh>
      {[-3.6, 0, 3.6].map((x, i) => (
        <group key={x} position={[x, 2.9, -7.9]}>
          <mesh><planeGeometry args={[3.2, 1.8]} /><meshStandardMaterial map={screens[i]} emissiveMap={screens[i]} emissive={m.screen} emissiveIntensity={0.9 * pulse} color="#111827" toneMapped={false} /></mesh>
          <mesh position={[0, -1.02, 0.01]}><planeGeometry args={[3.2, 0.06]} /><meshBasicMaterial color={m.screen} toneMapped={false} /></mesh>
        </group>
      ))}
      {[-7, 7].map((x) => <mesh key={x} position={[x, 2.5, -6]}><boxGeometry args={[0.08, 5, 0.08]} /><meshBasicMaterial color={m.rim} toneMapped={false} /></mesh>)}
    </>
  );
};

export const ActorView: React.FC<{ actor: Actor }> = ({ actor }) => {
  const a = actor;
  const when = a.cue || a.at !== undefined ? { cue: a.cue, at: a.at } : undefined;
  let body: React.ReactNode = null;
  switch (a.kind) {
    case "ravi": body = <BaldStaffEng mood={a.mood} action={a.action} mug={a.mug} paddle={a.paddle} />; break;
    case "intern": body = <InternDev mood={a.mood} blindfold={a.blindfold} laptop={a.laptop} />; break;
    case "bot": body = <CopilotBot mood={a.mood} shatterAt={a.shatterAt} medal={a.medal} label={a.label} />; break;
    case "packet": body = <Packet label={a.label} color={a.color} sign={a.sign} shady={a.shady} hitAt={a.hitAt} walk={a.walk} moveDur={a.moveDur} when={when} />; break;
    case "person": body = <Person color={a.color} cups={a.cups} zapAt={a.zapAt} cuffed={a.cuffed} />; break;
    case "skeleton": body = <Skeleton2094 sign={a.sign} />; break;
    case "db": body = <Database label={a.label} gate={a.gate} gateAt={a.gateAt} blockColor={a.blockColor} />; break;
    case "rack": body = <Rack explodeAt={a.explodeAt} />; break;
    case "vault": body = <Vault label={a.label} fire={a.fire} coinsAt={a.coinsAt} />; break;
    case "crowd": body = <Crowd count={a.count} smashAt={a.smashAt} />; break;
    case "bus": body = <Bus label={a.label} driveFrom={a.driveFrom} driveTo={a.driveTo} driveAt={a.driveAt} />; break;
    case "turret": body = <Turret label={a.label} fireAt={a.fireAt} target={a.target} origin={a.pos} />; break;
    case "bank": body = <Bank label={a.label} />; break;
    case "keys": body = <Keys label={a.label} />; break;
    case "card3d": body = <Card3D label={a.label} color={a.color} flyAt={a.flyAt} />; break;
    case "guard": body = <Guard label={a.label} />; break;
    case "confetti": body = <Confetti burstAt={a.burstAt} />; break;
    case "sirens": body = <Sirens />; break;
    case "model": body = <ModelNet label={a.label} mood={a.mood} />; break;
  }
  return <Placement pos={a.pos} to={a.to} moveDur={a.moveDur} rotY={a.rotY} scale={a.scale} when={when}>{body}</Placement>;
};
