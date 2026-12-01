// The AI pair: a floating bevelled orange/violet cube with a visor. Smug → troll grin → shatters red when a
// counterexample test catches its patch. Labelled as a scripted simulation, as the product requires.
import React, { useMemo } from "react";
import * as THREE from "three";
import type { When } from "../types";
import { B, C, Label, easeOut, rng, useClock } from "./kit";

function bevelBox(size: number, bevel: number) {
  const s = size / 2 - bevel;
  const shape = new THREE.Shape();
  shape.moveTo(-s, -s); shape.lineTo(s, -s); shape.lineTo(s, s); shape.lineTo(-s, s); shape.lineTo(-s, -s);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: size - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3 });
  geo.center();
  return geo;
}

export const CopilotBot: React.FC<{ mood?: "smug" | "troll" | "shatter"; shatterAt?: When; medal?: string; label?: string }> = ({ mood = "smug", shatterAt, medal, label }) => {
  const { frame, since } = useClock();
  const geo = useMemo(() => bevelBox(1, 0.12), []);
  const edges = useMemo(() => new THREE.EdgesGeometry(geo, 30), [geo]);
  const shards = useMemo(() => {
    const r = rng(77);
    return Array.from({ length: 27 }, (_, i) => {
      const x = (i % 3) - 1, y = Math.floor(i / 3) % 3 - 1, z = Math.floor(i / 9) - 1;
      return { home: [x * 0.34, y * 0.34, z * 0.34] as const, dir: [x + (r() - 0.5) * 0.8, y + 0.6 + r() * 0.8, z + (r() - 0.5) * 0.8 + 0.6] as const, spin: (r() - 0.5) * 12 };
    });
  }, []);
  const hover = Math.sin(frame * 0.09) * 0.12;
  const sway = Math.sin(frame * 0.05) * 0.25;
  const t = mood === "shatter" ? since(shatterAt, 99) : -1;
  const troll = mood === "troll" || (mood === "shatter" && t < 0);

  if (mood === "shatter" && t >= 0) {
    const k = easeOut(t / 0.9);
    return (
      <group position={[0, hover, 0]}>
        {shards.map((s, i) => (
          <mesh key={i} position={[s.home[0] + s.dir[0] * k * 2.2, s.home[1] + s.dir[1] * k * 1.6 - t * t * 2.2, s.home[2] + s.dir[2] * k * 1.2]} rotation={[s.spin * k, s.spin * 0.7 * k, 0]}>
            <boxGeometry args={[0.3, 0.3, 0.3]} />
            <meshStandardMaterial color={C.crimson} emissive={C.crimson} emissiveIntensity={1.4 * (1 - k * 0.6)} roughness={0.3} />
          </mesh>
        ))}
        <pointLight color={C.crimson} intensity={30 * (1 - k)} distance={6} />
      </group>
    );
  }

  return (
    <group position={[0, hover, 0]} rotation={[0.08, sway, Math.sin(frame * 0.07) * 0.06]}>
      <mesh geometry={geo} castShadow>
        <meshStandardMaterial color={C.orange} emissive="#C2410C" emissiveIntensity={0.35} roughness={0.3} metalness={0.25} />
      </mesh>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={C.violet} toneMapped={false} />
      </lineSegments>
      <mesh scale={1.04}><boxGeometry args={[1, 1, 1]} /><meshBasicMaterial color={C.violet} transparent opacity={0.12} depthWrite={false} /></mesh>
      {/* visor */}
      <B s={[0.8, 0.36, 0.04]} p={[0, 0.08, 0.5]} c="#0B0F19" rough={0.1} metal={0.6} />
      {troll ? (
        <>
          {/* ^ ^ eyes */}
          {[-0.2, 0.2].map((x) => (
            <group key={x} position={[x, 0.1, 0.53]}>
              <B s={[0.14, 0.04, 0.02]} p={[-0.05, 0, 0]} r={[0, 0, 0.6]} c={C.amber} e={C.amber} ei={1.6} />
              <B s={[0.14, 0.04, 0.02]} p={[0.05, 0, 0]} r={[0, 0, -0.6]} c={C.amber} e={C.amber} ei={1.6} />
            </group>
          ))}
          <mesh position={[0, -0.22, 0.52]} rotation={[0, 0, Math.PI]}><torusGeometry args={[0.2, 0.035, 8, 24, Math.PI]} /><meshStandardMaterial color={C.amber} emissive={C.amber} emissiveIntensity={1.6} /></mesh>
        </>
      ) : (
        <>
          {/* half-lidded smug bars */}
          <B s={[0.2, 0.05, 0.02]} p={[-0.2, 0.06, 0.53]} r={[0, 0, -0.12]} c={C.cyan} e={C.cyan} ei={1.8} />
          <B s={[0.2, 0.05, 0.02]} p={[0.2, 0.06, 0.53]} r={[0, 0, 0.12]} c={C.cyan} e={C.cyan} ei={1.8} />
          <B s={[0.22, 0.03, 0.02]} p={[0.02, -0.2, 0.52]} r={[0, 0, 0.15]} c={C.cyan} e={C.cyan} ei={1.2} />
        </>
      )}
      {label && <Label text={label} w={0.95} h={0.12} position={[0, 0.62, 0]} bg="#0B1020" fg={C.amber} glow={0.8} />}
      {medal && (
        <group position={[0, -0.72, 0.3]} rotation={[0, 0, Math.sin(frame * 0.12) * 0.15]}>
          <B s={[0.04, 0.28, 0.02]} p={[-0.06, 0.2, 0]} r={[0, 0, 0.3]} c={C.crimson} />
          <B s={[0.04, 0.28, 0.02]} p={[0.06, 0.2, 0]} r={[0, 0, -0.3]} c={C.crimson} />
          <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.22, 0.22, 0.05, 32]} /><meshStandardMaterial color={C.gold} metalness={0.8} roughness={0.25} emissive={C.gold} emissiveIntensity={0.25} /></mesh>
          <Label text={medal} w={0.36} h={0.14} position={[0, 0, 0.03]} bg={C.gold} fg="#1A1200" glow={0.6} />
        </group>
      )}
      <pointLight color={C.violet} intensity={6} distance={3} position={[0, 0, 0.8]} />
    </group>
  );
};
