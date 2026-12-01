// Procedural props and minor actors: packets (webhook NPCs, twins), customer, skeleton, Postgres with the UNIQUE laser
// gate, server rack, vault/ATM with coins and fire, crowd, bus, laser turret, bank, keys, cards, guard, confetti, sirens.
import React, { useMemo } from "react";
import type { Tone, Vec3, When } from "../types";
import { B, C, Label, Shadow, clamp01, easeOut, rng, toneColor, useClock } from "./kit";

// ------------------------------------------------------------------------------------------------ packet / webhook NPC
export const Packet: React.FC<{ label: string; color?: Tone; sign?: string; shady?: boolean; hitAt?: When; walk?: boolean; moveDur?: number; when?: When }> = ({ label, color = "cyan", sign, shady, hitAt, walk, moveDur = 1.5, when }) => {
  const { frame, since } = useClock();
  const tint = toneColor(color);
  const moving = walk && since(when, 0) >= 0 && since(when, 0) <= moveDur;
  const step = moving ? Math.sin(frame * 0.9) : 0;
  const h = hitAt ? since(hitAt, 99) : -1;
  const hit = h >= 0;
  const k = hit ? Math.min(h, 1.4) : 0;
  const knock: Vec3 = hit ? [-2.4 * easeOut(k / 0.7), Math.max(0, 2.2 * k - 3.4 * k * k), 0.4 * k] : [0, 0, 0];
  return (
    <group position={knock} rotation={[0, 0, hit ? k * 5 : 0]}>
      <Shadow r={0.45} opacity={hit ? 0.15 : 0.4} />
      <B s={[0.14, 0.3, 0.14]} p={[-0.16, 0.15 + Math.max(0, step) * 0.08, step * 0.1]} c="#0F172A" />
      <B s={[0.14, 0.3, 0.14]} p={[0.16, 0.15 + Math.max(0, -step) * 0.08, -step * 0.1]} c="#0F172A" />
      <group position={[0, 0.6 + Math.abs(step) * 0.04, 0]}>
        {/* envelope body */}
        <B s={[0.86, 0.6, 0.46]} c="#E2E8F0" rough={0.5} />
        <B s={[0.88, 0.06, 0.48]} p={[0, 0.27, 0]} c={tint} e={tint} ei={0.9} />
        <B s={[0.62, 0.05, 0.02]} p={[-0.1, 0.12, 0.24]} r={[0, 0, -0.35]} c="#94A3B8" />
        <B s={[0.62, 0.05, 0.02]} p={[0.1, 0.12, 0.24]} r={[0, 0, 0.35]} c="#94A3B8" />
        <Label text={label} w={0.84} h={0.2} position={[0, -0.14, 0.236]} bg={C.ink} fg={tint} mono glow={0.9} />
        {/* eyes */}
        {shady ? (
          <B s={[0.6, 0.1, 0.04]} p={[0, 0.42, 0.12]} c="#050505" rough={0.1} metal={0.6} />
        ) : (
          <>
            <B s={[0.12, 0.12, 0.04]} p={[-0.14, 0.42, 0.12]} c="#FFFFFF" />
            <B s={[0.12, 0.12, 0.04]} p={[0.14, 0.42, 0.12]} c="#FFFFFF" />
            <B s={[0.06, 0.06, 0.02]} p={[-0.13, 0.42, 0.145]} c="#0B0F19" />
            <B s={[0.06, 0.06, 0.02]} p={[0.15, 0.42, 0.145]} c="#0B0F19" />
          </>
        )}
        <B s={[0.5, 0.24, 0.3]} p={[0, 0.42, 0]} c="#E2E8F0" />
        {sign && (
          <group position={[0, 1.0, 0.05]} rotation={[0, 0, Math.sin(frame * 0.2) * 0.05]}>
            <B s={[0.05, 0.6, 0.05]} p={[0, -0.32, 0]} c="#7C4A1E" />
            <B s={[1.5, 0.34, 0.04]} c={tint} e={tint} ei={0.5} />
            <Label text={sign} w={1.44} h={0.28} position={[0, 0, 0.025]} bg="#120308" fg={tint} mono glow={1} />
          </group>
        )}
      </group>
      {hit && h < 0.5 && <pointLight color={tint} intensity={20 * (1 - h / 0.5)} distance={3} position={[0, 0.8, 0.6]} />}
    </group>
  );
};

// ------------------------------------------------------------------------------------------------ customer / person
export const Person: React.FC<{ color?: string; cups?: number; zapAt?: When; cuffed?: When }> = ({ color = C.cyan, cups = 0, zapAt, cuffed }) => {
  const { frame, since } = useClock();
  const zap = zapAt ? since(zapAt, 99) : -1;
  const cuff = cuffed ? since(cuffed, 99) >= 0 : false;
  const arm = cuff ? -0.9 : -0.75;
  const cupShown = (i: number) => !(i === 1 && zap >= 0.15);
  return (
    <group>
      <Shadow r={0.55} />
      <B s={[0.26, 0.74, 0.3]} p={[-0.16, 0.37, 0]} c="#1E293B" />
      <B s={[0.26, 0.74, 0.3]} p={[0.16, 0.37, 0]} c="#1E293B" />
      <B s={[0.8, 0.84, 0.46]} p={[0, 1.16, 0]} c={color} rough={0.7} />
      {[-1, 1].map((side, i) => (
        <group key={side} position={[side * 0.5, 1.48, 0]} rotation={[arm, 0, cuff ? side * 0.35 : side * -0.05]}>
          <B s={[0.2, 0.66, 0.22]} p={[0, -0.3, 0]} c={color} rough={0.7} />
          <B s={[0.18, 0.14, 0.2]} p={[0, -0.66, 0]} c={C.skin} />
          {cups > i && cupShown(i) && (
            <group position={[0, -0.78, 0.08]} rotation={[-arm, 0, 0]}>
              <mesh><cylinderGeometry args={[0.1, 0.08, 0.24, 16]} /><meshStandardMaterial color="#FFFFFF" /></mesh>
              <B s={[0.21, 0.08, 0.01]} p={[0, 0, 0.095]} c="#7C4A1E" />
              {[0, 1].map((s) => <mesh key={s} position={[(s - 0.5) * 0.06, 0.2 + ((frame * 0.02 + s * 0.5) % 1) * 0.3, 0]}><sphereGeometry args={[0.03, 6, 6]} /><meshBasicMaterial color="#CBD5E1" transparent opacity={0.4} /></mesh>)}
            </group>
          )}
        </group>
      ))}
      {cuff && (
        <group position={[0, 0.98, 0.42]}>
          <mesh position={[-0.12, 0, 0]}><torusGeometry args={[0.09, 0.025, 8, 20]} /><meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} /></mesh>
          <mesh position={[0.12, 0, 0]}><torusGeometry args={[0.09, 0.025, 8, 20]} /><meshStandardMaterial color="#CBD5E1" metalness={0.9} roughness={0.2} /></mesh>
          <B s={[0.12, 0.02, 0.02]} c="#CBD5E1" metal={0.9} />
        </group>
      )}
      {zap >= 0 && zap < 1.2 && <Burst at={[0.5, 0.75, 0.2]} t={zap} color={C.crimson} count={26} seed={5} />}
      <group position={[0, 1.86, 0]}>
        <B s={[0.68, 0.64, 0.62]} c={C.skin} rough={0.45} />
        <B s={[0.72, 0.16, 0.66]} p={[0, 0.36, 0]} c="#111827" />
        <B s={[0.12, 0.12, 0.02]} p={[-0.14, 0.04, 0.32]} c="#FFFFFF" />
        <B s={[0.12, 0.12, 0.02]} p={[0.14, 0.04, 0.32]} c="#FFFFFF" />
        <B s={[0.06, 0.07, 0.02]} p={[-0.14, 0.04, 0.335]} c="#0B0F19" />
        <B s={[0.06, 0.07, 0.02]} p={[0.14, 0.04, 0.335]} c="#0B0F19" />
        <B s={[0.2, cuff ? 0.12 : 0.04, 0.02]} p={[0, -0.16, 0.32]} c="#3A0A10" />
      </group>
    </group>
  );
};

/** Particle burst: deterministic cubes flying out from a point. */
export const Burst: React.FC<{ at: Vec3; t: number; color: string; count?: number; seed?: number; speed?: number }> = ({ at, t, color, count = 30, seed = 1, speed = 2.4 }) => {
  const parts = useMemo(() => { const r = rng(seed); return Array.from({ length: count }, () => ({ v: [(r() - 0.5) * 2, r() * 1.6 + 0.3, (r() - 0.3) * 1.6] as Vec3, s: 0.04 + r() * 0.08, spin: r() * 10 })); }, [count, seed]);
  return (
    <group position={at}>
      {parts.map((p, i) => (
        <mesh key={i} position={[p.v[0] * t * speed, p.v[1] * t * speed - 4.5 * t * t, p.v[2] * t * speed]} rotation={[p.spin * t, p.spin * t * 0.6, 0]} scale={Math.max(0.001, 1 - t / 1.3)}>
          <boxGeometry args={[p.s, p.s, p.s]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.3} />
        </mesh>
      ))}
      {t < 0.25 && <pointLight color={color} intensity={30 * (1 - t / 0.25)} distance={4} />}
    </group>
  );
};

// ------------------------------------------------------------------------------------------------ skeleton 2094
export const Skeleton2094: React.FC<{ sign: string }> = ({ sign }) => {
  const { frame } = useClock();
  const bone = "#E7E5E4";
  const sway = Math.sin(frame * 0.05) * 0.03;
  const dust = useMemo(() => { const r = rng(2094); return Array.from({ length: 26 }, () => ({ x: (r() - 0.5) * 3, z: (r() - 0.5) * 2, y0: r() * 3, sp: 0.004 + r() * 0.006 })); }, []);
  return (
    <group>
      <Shadow r={0.7} />
      {/* office chair */}
      <B s={[0.9, 0.1, 0.8]} p={[0, 0.62, -0.05]} c="#1F2937" />
      <B s={[0.9, 0.9, 0.1]} p={[0, 1.1, -0.45]} c="#1F2937" />
      <B s={[0.08, 0.58, 0.08]} p={[0, 0.3, -0.05]} c="#475569" metal={0.6} />
      <group rotation={[0, 0, sway]}>
        {/* pelvis + legs (sitting) */}
        <B s={[0.5, 0.14, 0.3]} p={[0, 0.74, 0]} c={bone} />
        {[-0.16, 0.16].map((x) => (
          <group key={x}>
            <B s={[0.08, 0.08, 0.5]} p={[x, 0.74, 0.3]} c={bone} />
            <B s={[0.08, 0.6, 0.08]} p={[x, 0.42, 0.55]} c={bone} />
            <B s={[0.12, 0.05, 0.2]} p={[x, 0.1, 0.62]} c={bone} />
          </group>
        ))}
        {/* spine + ribs */}
        <B s={[0.07, 0.72, 0.07]} p={[0, 1.15, -0.05]} c={bone} />
        {[0, 1, 2, 3].map((i) => <B key={i} s={[0.56 - i * 0.06, 0.05, 0.3]} p={[0, 1.38 - i * 0.13, 0.02]} c={bone} />)}
        {/* arms holding the sign */}
        {[-1, 1].map((side) => <B key={side} s={[0.07, 0.62, 0.07]} p={[side * 0.34, 1.32, 0.2]} r={[-0.9, 0, side * 0.25]} c={bone} />)}
        {/* skull */}
        <group position={[0, 1.78, 0]} rotation={[0.1, 0, -0.12]}>
          <B s={[0.56, 0.5, 0.52]} c={bone} rough={0.7} />
          <B s={[0.14, 0.14, 0.04]} p={[-0.13, 0.04, 0.25]} c="#0A0A0A" />
          <B s={[0.14, 0.14, 0.04]} p={[0.13, 0.04, 0.25]} c="#0A0A0A" />
          <B s={[0.06, 0.08, 0.04]} p={[0, -0.08, 0.25]} c="#0A0A0A" />
          <B s={[0.36, 0.12, 0.46]} p={[0, -0.3, 0.02]} c={bone} />
          {[-0.12, -0.04, 0.04, 0.12].map((x) => <B key={x} s={[0.02, 0.1, 0.02]} p={[x, -0.24, 0.255]} c="#57534E" />)}
          {/* cobweb */}
          <B s={[0.5, 0.008, 0.008]} p={[0.3, 0.3, 0.2]} r={[0, 0, 0.7]} c="#F5F5F4" e="#ffffff" ei={0.3} />
          <B s={[0.5, 0.008, 0.008]} p={[0.32, 0.22, 0.2]} r={[0, 0, 0.2]} c="#F5F5F4" e="#ffffff" ei={0.3} />
        </group>
        {/* sign */}
        <group position={[0, 1.26, 0.62]} rotation={[-0.1, 0, 0.05]}>
          <B s={[1.4, 0.44, 0.04]} c={C.amber} e={C.amber} ei={0.4} />
          <Label text={sign} w={1.34} h={0.38} position={[0, 0, 0.025]} bg="#1A1200" fg={C.amber} glow={1} />
        </group>
      </group>
      {/* the chai, still waiting */}
      <group position={[0.75, 0, 0.6]}>
        <mesh position={[0, 0.12, 0]}><cylinderGeometry args={[0.09, 0.07, 0.24, 14]} /><meshStandardMaterial color="#D6D3D1" roughness={0.8} /></mesh>
        <Label text="₹200 CHAI" w={0.44} h={0.1} position={[0, 0.34, 0]} bg="#0B1020" fg={C.amber} glow={0.8} />
      </group>
      {dust.map((d, i) => <mesh key={i} position={[d.x, (d.y0 + frame * d.sp) % 3, d.z]}><sphereGeometry args={[0.015, 5, 5]} /><meshBasicMaterial color="#A8A29E" transparent opacity={0.5} /></mesh>)}
    </group>
  );
};

// ------------------------------------------------------------------------------------------------ Postgres + UNIQUE gate
export const Database: React.FC<{ label?: string; gate?: string; gateAt?: When; blockColor?: Tone }> = ({ label = "POSTGRES", gate, gateAt, blockColor = "emerald" }) => {
  const { frame, since } = useClock();
  const g = gate ? since(gateAt, 0) : -1;
  const drop = clamp01(g / 0.35);
  const laser = toneColor(blockColor);
  return (
    <group>
      <Shadow r={1.0} />
      <mesh position={[0, 0.9, 0]} castShadow><cylinderGeometry args={[0.85, 0.85, 1.8, 40]} /><meshStandardMaterial color="#1E3A5F" metalness={0.55} roughness={0.3} /></mesh>
      <mesh position={[0, 1.81, 0]}><cylinderGeometry args={[0.85, 0.85, 0.03, 40]} /><meshStandardMaterial color="#3B82F6" emissive="#1D4ED8" emissiveIntensity={0.5} /></mesh>
      {[0.4, 0.9, 1.4].map((y, i) => (
        <mesh key={y} position={[0, y, 0]}><cylinderGeometry args={[0.865, 0.865, 0.05, 40]} /><meshStandardMaterial color={C.cyan} emissive={C.cyan} emissiveIntensity={0.8 + 0.6 * Math.max(0, Math.sin(frame * 0.25 - i))} /></mesh>
      ))}
      <Label text={label} w={1.1} h={0.26} position={[0, 1.12, 0.87]} bg="#0B1A2E" fg={C.cyan} glow={0.9} />
      {gate && g >= 0 && (
        <group position={[0, 0, 1.25]}>
          <B s={[0.12, 2.0, 0.12]} p={[-1.05, 1.0, 0]} c="#334155" metal={0.7} />
          <B s={[0.12, 2.0, 0.12]} p={[1.05, 1.0, 0]} c="#334155" metal={0.7} />
          <mesh position={[0, 2.0 - drop * 1.0, 0]} scale={[1, Math.max(0.001, drop), 1]}>
            <planeGeometry args={[2.0, 2.0]} />
            <meshBasicMaterial color={laser} transparent opacity={0.28 + 0.12 * Math.sin(frame * 1.3)} depthWrite={false} toneMapped={false} />
          </mesh>
          {[0.3, 0.7, 1.1, 1.5].map((y) => drop > 1 - y / 2 && <B key={y} s={[2.0, 0.025, 0.025]} p={[0, y, 0]} c={laser} e={laser} ei={2.5} />)}
          <Label text={gate} w={1.8} h={0.3} position={[0, 2.22, 0]} bg="#04130D" fg={laser} mono glow={1.2} border={laser} />
          <pointLight color={laser} intensity={10 * drop} distance={4} position={[0, 1, 0.5]} />
        </group>
      )}
    </group>
  );
};

// ------------------------------------------------------------------------------------------------ server rack
export const Rack: React.FC<{ explodeAt?: When }> = ({ explodeAt }) => {
  const { frame, since } = useClock();
  const e = explodeAt ? since(explodeAt, 99) : -1;
  const leds = useMemo(() => { const r = rng(9); return Array.from({ length: 36 }, (_, i) => ({ x: -0.32 + (i % 6) * 0.13, y: 0.35 + Math.floor(i / 6) * 0.3, phase: r() * 10, red: r() < 0.3 })); }, []);
  if (e >= 0) return <group><Burst at={[0, 1.1, 0]} t={Math.min(e, 1.3)} color={C.orange} count={60} seed={11} speed={3.2} /><Burst at={[0, 1.6, 0]} t={Math.min(e, 1.3)} color={C.crimson} count={30} seed={12} speed={2.6} /></group>;
  return (
    <group>
      <Shadow r={0.8} />
      <B s={[1.0, 2.2, 0.8]} p={[0, 1.1, 0]} c="#0F172A" metal={0.5} rough={0.35} />
      {[0, 1, 2, 3, 4, 5].map((i) => <B key={i} s={[0.92, 0.22, 0.02]} p={[0, 0.35 + i * 0.3, 0.41]} c="#1E293B" />)}
      {leds.map((l, i) => {
        const on = Math.sin(frame * 0.7 + l.phase) > 0;
        const color = l.red ? C.crimson : C.emerald;
        return <B key={i} s={[0.05, 0.05, 0.02]} p={[l.x, l.y, 0.425]} c={on ? color : "#111827"} e={on ? color : undefined} ei={2} />;
      })}
      <Label text="API-1" w={0.5} h={0.14} position={[0, 2.08, 0.41]} bg="#0B1020" fg={C.cyan} mono glow={0.9} />
    </group>
  );
};

// ------------------------------------------------------------------------------------------------ vault / ATM with coins and fire
export const Vault: React.FC<{ label?: string; fire?: boolean; coinsAt?: When }> = ({ label = "VAULT", fire, coinsAt }) => {
  const { frame, since } = useClock();
  const c = coinsAt ? since(coinsAt, 99) : -1;
  const coins = useMemo(() => { const r = rng(640); return Array.from({ length: 90 }, (_, i) => ({ t0: i * 0.04, vx: (r() - 0.5) * 3.2, vy: 2.6 + r() * 2.2, vz: 1.6 + r() * 1.8, spin: r() * 12 })); }, []);
  const flames = useMemo(() => { const r = rng(4); return Array.from({ length: 26 }, () => ({ x: (r() - 0.5) * 2.0, z: (r() - 0.5) * 0.7, h: 0.55 + r() * 0.85, ph: r() * 6 })); }, []);
  return (
    <group>
      <Shadow r={1.1} />
      <B s={[1.9, 1.9, 0.8]} p={[0, 0.95, 0]} c="#475569" metal={0.75} rough={0.3} />
      <mesh position={[0, 1.0, 0.41]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.66, 0.66, 0.08, 40]} /><meshStandardMaterial color="#94A3B8" metalness={0.85} roughness={0.2} /></mesh>
      <group position={[0, 1.0, 0.47]} rotation={[0, 0, frame * (c >= 0 ? 0.25 : 0.01)]}>
        {[0, 1, 2].map((i) => <B key={i} s={[0.9, 0.07, 0.05]} r={[0, 0, (i * Math.PI) / 3]} c="#E2E8F0" metal={0.9} rough={0.15} />)}
        <mesh><cylinderGeometry args={[0.1, 0.1, 0.1, 16]} /><meshStandardMaterial color={C.gold} metalness={0.9} roughness={0.2} /></mesh>
      </group>
      <Label text={label} w={1.7} h={0.3} position={[0, 2.12, 0.2]} bg="#0B1020" fg={C.gold} glow={1} border={C.gold} />
      {c >= 0 && coins.map((k, i) => {
        const age = c - k.t0;
        if (age < 0 || age > 1.4) return null;
        return (
          <mesh key={i} position={[k.vx * age, 1.0 + k.vy * age - 4.9 * age * age, 0.5 + k.vz * age]} rotation={[k.spin * age, 0, k.spin * age * 0.5]}>
            <cylinderGeometry args={[0.17, 0.17, 0.04, 18]} />
            <meshStandardMaterial color={C.gold} metalness={0.85} roughness={0.2} emissive={C.gold} emissiveIntensity={0.6} />
          </mesh>
        );
      })}
      {fire && (
        <group position={[0, 1.9, 0]}>
          {flames.map((f, i) => {
            const s = 0.75 + 0.35 * Math.sin(frame * 0.6 + f.ph);
            return (
              <mesh key={i} position={[f.x, (f.h * s) / 2, f.z]} scale={[1, s, 1]}>
                <coneGeometry args={[0.3, f.h, 7]} />
                <meshStandardMaterial color={i % 3 === 0 ? C.amber : i % 3 === 1 ? C.orange : C.crimson} emissive={i % 3 === 0 ? C.amber : i % 3 === 1 ? C.orange : C.crimson} emissiveIntensity={2.2} transparent opacity={0.85} />
              </mesh>
            );
          })}
          <pointLight color={C.orange} intensity={25 + 10 * Math.sin(frame * 0.9)} distance={7} position={[0, 0.6, 0.8]} />
        </group>
      )}
    </group>
  );
};

// ------------------------------------------------------------------------------------------------ crowd of retrying clients
export const Crowd: React.FC<{ count: number; smashAt?: When }> = ({ count, smashAt }) => {
  const { frame, since } = useClock();
  const s = smashAt ? since(smashAt, 99) : -1;
  const people = useMemo(() => { const r = rng(10000); const palette = [C.cyan, C.violet, C.orange, "#22D3EE", "#A3E635", "#F472B6", C.amber]; return Array.from({ length: count }, (_, i) => ({ x: ((i % 6) - 2.5) * 0.62 + (r() - 0.5) * 0.2, z: -Math.floor(i / 6) * 0.7 + (r() - 0.5) * 0.2, color: palette[Math.floor(r() * palette.length)], ph: r() * 6 })); }, [count]);
  const push = s >= 0 ? Math.sin(s * 9) * 0.12 : 0;
  return (
    <group position={[0, 0, push]}>
      {people.map((p, i) => {
        const hop = Math.abs(Math.sin(frame * 0.55 + p.ph)) * 0.18;
        const arm = -2.6 + Math.sin(frame * 0.8 + p.ph) * 0.4;
        return (
          <group key={i} position={[p.x, hop, p.z]} scale={0.62}>
            <B s={[0.6, 0.9, 0.4]} p={[0, 1.0, 0]} c={p.color} rough={0.7} />
            <B s={[0.5, 0.5, 0.5]} p={[0, 1.75, 0]} c={C.skin} />
            <B s={[0.1, 0.1, 0.02]} p={[-0.11, 1.8, 0.26]} r={[0, 0, 0.4]} c="#0B0F19" />
            <B s={[0.1, 0.1, 0.02]} p={[0.11, 1.8, 0.26]} r={[0, 0, -0.4]} c="#0B0F19" />
            <B s={[0.2, 0.55, 0.2]} p={[-0.4, 1.2, 0]} r={[arm, 0, 0.2]} c={p.color} />
            <B s={[0.2, 0.55, 0.2]} p={[0.4, 1.2, 0]} r={[arm + 0.5, 0, -0.2]} c={p.color} />
            <B s={[0.2, 0.55, 0.2]} p={[-0.15, 0.3, 0]} c="#1E293B" />
            <B s={[0.2, 0.55, 0.2]} p={[0.15, 0.3, 0]} c="#1E293B" />
            <Label text="RETRY" w={0.5} h={0.14} position={[0, 1.05, 0.21]} bg={C.ink} fg={C.crimson} mono glow={1} />
          </group>
        );
      })}
    </group>
  );
};

// ------------------------------------------------------------------------------------------------ bus
export const Bus: React.FC<{ label: string; driveFrom: number; driveTo: number; driveAt?: When }> = ({ label, driveFrom, driveTo, driveAt }) => {
  const { frame, since } = useClock();
  const t = since(driveAt, 0);
  const x = t < 0 ? driveFrom : driveFrom + (driveTo - driveFrom) * clamp01(t / 0.85);
  if (t < -0.6 || t > 1.1) return null;
  return (
    <group position={[x, 0, 0]}>
      <B s={[3.2, 1.3, 1.1]} p={[0, 0.95, 0]} c={C.amber} rough={0.5} />
      <B s={[3.0, 0.42, 1.12]} p={[0.05, 1.28, 0]} c="#0F172A" rough={0.1} metal={0.5} />
      <Label text={label} w={2.6} h={0.3} position={[0, 0.72, 0.556]} bg="#1A1200" fg={C.amber} mono glow={1} />
      {[-1.05, 1.05].map((wx) => <mesh key={wx} position={[wx, 0.3, 0.56]} rotation={[Math.PI / 2, frame * 0.8, 0]}><cylinderGeometry args={[0.3, 0.3, 0.2, 18]} /><meshStandardMaterial color="#0B0F19" /></mesh>)}
      <B s={[0.06, 0.2, 0.3]} p={[1.62, 0.7, 0.3]} c="#FFF7D6" e="#FFF7D6" ei={3} />
      {[0, 1, 2, 3, 4].map((i) => <B key={i} s={[0.9, 0.03, 0.03]} p={[-2.2 - i * 0.25, 0.6 + i * 0.18, 0.6]} c="#FFFFFF" e="#FFFFFF" ei={1} opacity={0.5} />)}
    </group>
  );
};

// ------------------------------------------------------------------------------------------------ laser turret
export const Turret: React.FC<{ label: string; fireAt?: When; target?: Vec3; origin: Vec3 }> = ({ label, fireAt, target, origin }) => {
  const { frame, since } = useClock();
  const f = fireAt ? since(fireAt, 99) : -1;
  const head: Vec3 = [0, 1.3, 0];
  const local: Vec3 = target ? [target[0] - origin[0], target[1] - origin[1], target[2] - origin[2]] : [-1, 1, 1];
  const dx = local[0] - head[0], dy = local[1] - head[1], dz = local[2] - head[2];
  const len = Math.hypot(dx, dy, dz);
  const yaw = Math.atan2(dx, dz);
  const pitch = -Math.atan2(dy, Math.hypot(dx, dz));
  const aimWobble = f < 0 ? Math.sin(frame * 0.12) * 0.15 : 0;
  return (
    <group>
      <Shadow r={0.6} />
      <mesh position={[0, 0.4, 0]}><cylinderGeometry args={[0.35, 0.5, 0.8, 20]} /><meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} /></mesh>
      <group position={head} rotation={[0, yaw + aimWobble, 0]}>
        <group rotation={[pitch, 0, 0]}>
          <B s={[0.6, 0.45, 0.6]} c="#475569" metal={0.7} rough={0.25} />
          <mesh position={[0, 0, 0.55]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.07, 0.09, 0.6, 12]} /><meshStandardMaterial color="#1E293B" metalness={0.8} /></mesh>
          <B s={[0.3, 0.08, 0.02]} p={[0, 0.1, 0.31]} c={C.crimson} e={C.crimson} ei={2} />
          {f >= 0 && f < 0.45 && (
            <mesh position={[0, 0, len / 2]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.035, 0.035, len, 8]} />
              <meshBasicMaterial color={C.crimson} toneMapped={false} />
            </mesh>
          )}
        </group>
      </group>
      {f >= 0 && f < 0.45 && <pointLight position={local} color={C.crimson} intensity={30} distance={3} />}
      <group position={[0, 0.45, 0.52]}>
        <Label text={label} w={1.2} h={0.22} bg="#1A0508" fg={C.crimson} mono glow={1} border={C.crimson} />
      </group>
    </group>
  );
};

// ------------------------------------------------------------------------------------------------ bank, keys, card, guard
export const Bank: React.FC<{ label: string }> = ({ label }) => (
  <group>
    <Shadow r={1.6} opacity={0.35} />
    <B s={[2.8, 0.2, 1.5]} p={[0, 0.1, 0]} c="#CBD5E1" />
    <B s={[2.6, 0.16, 1.4]} p={[0, 0.28, 0]} c="#E2E8F0" />
    {[-1.0, -0.35, 0.35, 1.0].map((x) => <mesh key={x} position={[x, 1.05, 0.5]}><cylinderGeometry args={[0.13, 0.15, 1.4, 16]} /><meshStandardMaterial color="#F1F5F9" roughness={0.6} /></mesh>)}
    <B s={[2.4, 1.4, 1.0]} p={[0, 1.05, -0.1]} c="#94A3B8" rough={0.7} />
    <B s={[2.8, 0.22, 1.5]} p={[0, 1.86, 0]} c="#E2E8F0" />
    <mesh position={[0, 2.25, 0]} rotation={[0, Math.PI / 4, 0]} scale={[1.9, 0.55, 0.7]}><coneGeometry args={[1, 1, 4]} /><meshStandardMaterial color="#E2E8F0" /></mesh>
    <Label text={label} w={1.6} h={0.24} position={[0, 1.86, 0.76]} bg="#E2E8F0" fg="#0F172A" glow={0.2} />
  </group>
);

export const Keys: React.FC<{ label: string }> = ({ label }) => {
  const { frame } = useClock();
  return (
    <group rotation={[0, 0, Math.sin(frame * 0.18) * 0.35]}>
      <B s={[0.02, 0.4, 0.02]} p={[0, 0.2, 0]} c="#CBD5E1" />
      <mesh position={[0, -0.05, 0]}><torusGeometry args={[0.12, 0.025, 8, 24]} /><meshStandardMaterial color="#E2E8F0" metalness={0.9} roughness={0.15} /></mesh>
      <B s={[0.24, 0.36, 0.1]} p={[0, -0.36, 0]} c="#0B0F19" rough={0.2} metal={0.3}><B s={[0.08, 0.08, 0.02]} p={[0, 0.06, 0.06]} c={C.crimson} e={C.crimson} ei={1} /></B>
      <B s={[0.06, 0.3, 0.03]} p={[0, -0.68, 0]} c="#CBD5E1" metal={0.9} rough={0.2} />
      <Label text={label} w={0.8} h={0.16} position={[0.55, -0.3, 0]} rotation={[0, 0, 0.2]} bg={C.gold} fg="#1A1200" glow={0.7} />
    </group>
  );
};

export const Card3D: React.FC<{ label: string; color?: Tone; flyAt?: When }> = ({ label, color = "amber", flyAt }) => {
  const { frame, since } = useClock();
  const f = flyAt ? since(flyAt, 99) : -1;
  const k = f >= 0 ? easeOut(f / 0.6) : 0;
  const tint = toneColor(color);
  return (
    <group position={[k * 4.5, Math.sin(frame * 0.1) * 0.05 + k * 1.2, k * -1]} rotation={[0, k * 3, k * 6]}>
      <B s={[1.25, 0.5, 0.03]} c="#111827" e={tint} ei={0.15} />
      <Label text={label} w={1.18} h={0.42} position={[0, 0, 0.02]} bg="#0B1020" fg={tint} mono glow={1} border={tint} />
    </group>
  );
};

export const Guard: React.FC<{ label: string }> = ({ label }) => {
  const { frame } = useClock();
  const nod = Math.sin(frame * 0.07) * 0.12 + 0.15;
  return (
    <group>
      <Shadow r={0.6} />
      <B s={[0.3, 0.8, 0.32]} p={[-0.18, 0.4, 0]} c="#1E293B" />
      <B s={[0.3, 0.8, 0.32]} p={[0.18, 0.4, 0]} c="#1E293B" />
      <B s={[0.9, 0.9, 0.5]} p={[0, 1.25, 0]} c="#1E3A8A" rough={0.7} />
      <Label text={label} w={0.5} h={0.16} position={[0.18, 1.45, 0.255]} bg={C.gold} fg="#1A1200" mono glow={0.6} />
      <group position={[0, 2.0, 0]} rotation={[nod, 0, 0.05]}>
        <B s={[0.66, 0.6, 0.6]} c={C.skin} />
        <B s={[0.74, 0.14, 0.7]} p={[0, 0.34, 0]} c="#1E3A8A" />
        <B s={[0.74, 0.04, 0.3]} p={[0, 0.28, 0.4]} c="#0B0F19" />
        <B s={[0.14, 0.03, 0.02]} p={[-0.14, 0.04, 0.31]} c="#0B0F19" />
        <B s={[0.14, 0.03, 0.02]} p={[0.14, 0.04, 0.31]} c="#0B0F19" />
        <B s={[0.14, 0.05, 0.02]} p={[0, -0.16, 0.31]} c="#3A0A10" />
      </group>
      {[0, 1, 2].map((i) => {
        const k = ((frame / 30 + i * 0.5) % 1.5) / 1.5;
        return <Label key={i} text="Z" w={0.18 + i * 0.05} h={0.18 + i * 0.05} position={[0.45 + k * 0.4, 2.4 + k * 0.9, 0.2]} bg="transparent" fg={C.cyan} glow={1.2 - k} />;
      })}
    </group>
  );
};

export const Confetti: React.FC<{ burstAt?: When }> = ({ burstAt }) => {
  const { since } = useClock();
  const t = since(burstAt, 0);
  const bits = useMemo(() => { const r = rng(499); const colors = [C.amber, C.emerald, C.cyan, C.crimson, C.violet, "#FFFFFF"]; return Array.from({ length: 120 }, () => ({ v: [(r() - 0.5) * 5, r() * 1.4, (r() - 0.1) * 2.2] as Vec3, c: colors[Math.floor(r() * colors.length)], spin: r() * 14 })); }, []);
  if (t < 0) return null;
  return (
    <group>
      {bits.map((b, i) => (
        <mesh key={i} position={[b.v[0] * t, b.v[1] * t - 1.6 * t * t, b.v[2] * t]} rotation={[b.spin * t, b.spin * t * 0.7, b.spin * t * 0.3]}>
          <planeGeometry args={[0.13, 0.07]} />
          <meshStandardMaterial color={b.c} emissive={b.c} emissiveIntensity={0.7} side={2} />
        </mesh>
      ))}
    </group>
  );
};

export const Sirens: React.FC = () => {
  const { frame } = useClock();
  const red = Math.floor(frame / 6) % 2 === 0;
  return (
    <group>
      <pointLight position={[-2.2, 3.2, 1.5]} color={C.crimson} intensity={red ? 45 : 4} distance={8} />
      <pointLight position={[2.2, 3.2, 1.5]} color="#3B82F6" intensity={red ? 4 : 45} distance={8} />
    </group>
  );
};

// ------------------------------------------------------------------------------------------------ ML model (neural net)
export const ModelNet: React.FC<{ label: string; mood?: "ok" | "memorize" | "leak" }> = ({ label, mood = "ok" }) => {
  const { frame } = useClock();
  const tint = mood === "memorize" ? C.amber : mood === "leak" ? C.crimson : C.cyan;
  const layers = [3, 4, 4, 2];
  const nodes = useMemo(() => layers.flatMap((n, li) => Array.from({ length: n }, (_, k) => ({ li, k, p: [(li - 1.5) * 0.62, 1.25 + (k - (n - 1) / 2) * 0.42, 0] as Vec3 }))), []);
  const edges = useMemo(() => {
    const pts: number[] = [];
    for (const a of nodes) for (const b of nodes) if (b.li === a.li + 1) pts.push(...a.p, ...b.p);
    return new Float32Array(pts);
  }, [nodes]);
  return (
    <group rotation={[0, Math.sin(frame * 0.03) * 0.25, 0]}>
      <Shadow r={1.1} opacity={0.3} />
      <mesh position={[0, 0.35, 0]}><cylinderGeometry args={[0.75, 0.9, 0.7, 6]} /><meshStandardMaterial color="#0F172A" metalness={0.6} roughness={0.3} /></mesh>
      <mesh position={[0, 0.71, 0]}><cylinderGeometry args={[0.77, 0.77, 0.04, 6]} /><meshBasicMaterial color={tint} toneMapped={false} /></mesh>
      <lineSegments>
        <bufferGeometry><bufferAttribute attach="attributes-position" args={[edges, 3]} /></bufferGeometry>
        <lineBasicMaterial color={tint} transparent opacity={0.45} toneMapped={false} />
      </lineSegments>
      {nodes.map((n, i) => {
        const pulse = 0.6 + 0.6 * Math.max(0, Math.sin(frame * 0.25 - n.li * 0.9 + n.k));
        return <mesh key={i} position={n.p}><sphereGeometry args={[0.11, 16, 12]} /><meshStandardMaterial color={tint} emissive={tint} emissiveIntensity={pulse} /></mesh>;
      })}
      <Label text={label} w={1.7} h={0.26} position={[0, 2.35, 0]} bg="#0B1020" fg={tint} mono glow={1} border={tint} />
      <pointLight color={tint} intensity={8} distance={4} position={[0, 1.3, 0.8]} />
    </group>
  );
};
