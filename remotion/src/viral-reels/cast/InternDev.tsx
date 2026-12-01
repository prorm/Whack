// The junior dev: wide eyes, oversized headphones, sweat drops and frantic typing.
import React from "react";
import { B, C, Label, Shadow, useClock, useMouth } from "./kit";

export const InternDev: React.FC<{ mood?: "typing" | "panic" | "happy"; blindfold?: boolean; laptop?: boolean }> = ({ mood = "typing", blindfold, laptop }) => {
  const { frame } = useClock();
  const { open } = useMouth("intern");
  const panic = mood === "panic";
  const happy = mood === "happy";
  const jitter = panic ? Math.sin(frame * 2.3) * 0.025 : 0;
  const bounce = happy ? Math.abs(Math.sin(frame * 0.3)) * 0.12 : 0;
  const typeL = mood === "typing" ? Math.sin(frame * 1.9) * 0.18 : 0;
  const typeR = mood === "typing" ? Math.sin(frame * 1.9 + 2) * 0.18 : 0;
  const armX = mood === "typing" ? -1.2 : panic ? -2.6 + Math.sin(frame * 0.9) * 0.25 : happy ? -2.9 : 0;
  const pupil = panic ? 0.05 : 0.07;
  const look = panic ? Math.sin(frame * 0.7) * 0.04 : 0;
  return (
    <group position={[jitter, bounce, 0]}>
      <Shadow r={0.6} />
      <B s={[0.28, 0.66, 0.3]} p={[-0.17, 0.33, 0]} c="#1F2937" />
      <B s={[0.28, 0.66, 0.3]} p={[0.17, 0.33, 0]} c="#1F2937" />
      <B s={[0.3, 0.1, 0.38]} p={[-0.17, 0.05, 0.04]} c="#F8FAFC" />
      <B s={[0.3, 0.1, 0.38]} p={[0.17, 0.05, 0.04]} c="#F8FAFC" />
      {/* hoodie */}
      <B s={[0.86, 0.8, 0.5]} p={[0, 1.05, 0]} c="#5B21B6" rough={0.85} />
      <B s={[0.5, 0.18, 0.02]} p={[0, 1.0, 0.255]} c="#4C1D95" />
      <Label text="INTERN" w={0.38} h={0.12} position={[0, 1.24, 0.256]} bg="#F8FAFC" fg="#4C1D95" glow={0.5} />
      {/* arms */}
      <group position={[-0.53, 1.36, 0]} rotation={[armX + typeL, 0, happy ? -0.3 : -0.08]}>
        <B s={[0.22, 0.7, 0.24]} p={[0, -0.32, 0]} c="#5B21B6" rough={0.85} />
        <B s={[0.2, 0.16, 0.22]} p={[0, -0.72, 0]} c={C.skinLight} />
      </group>
      <group position={[0.53, 1.36, 0]} rotation={[armX + typeR, 0, happy ? 0.3 : 0.08]}>
        <B s={[0.22, 0.7, 0.24]} p={[0, -0.32, 0]} c="#5B21B6" rough={0.85} />
        <B s={[0.2, 0.16, 0.22]} p={[0, -0.72, 0]} c={C.skinLight} />
      </group>
      {/* head */}
      <group position={[0, 1.82, 0]}>
        <B s={[0.8, 0.74, 0.74]} c={C.skinLight} rough={0.5} />
        {/* messy hair */}
        <B s={[0.84, 0.18, 0.78]} p={[0, 0.42, -0.02]} c="#1C1917" />
        <B s={[0.24, 0.16, 0.2]} p={[-0.22, 0.54, 0.12]} r={[0, 0, 0.4]} c="#1C1917" />
        <B s={[0.2, 0.14, 0.2]} p={[0.18, 0.56, -0.05]} r={[0, 0, -0.5]} c="#1C1917" />
        <B s={[0.84, 0.2, 0.12]} p={[0, 0.3, 0.33]} c="#1C1917" />
        {/* big eyes */}
        {!blindfold ? (
          <>
            <mesh position={[-0.17, 0.04, 0.37]}><sphereGeometry args={[0.13, 20, 16]} /><meshStandardMaterial color="#FFFFFF" roughness={0.2} /></mesh>
            <mesh position={[0.17, 0.04, 0.37]}><sphereGeometry args={[0.13, 20, 16]} /><meshStandardMaterial color="#FFFFFF" roughness={0.2} /></mesh>
            <mesh position={[-0.17 + look, 0.04, 0.48]}><sphereGeometry args={[pupil, 14, 12]} /><meshStandardMaterial color="#0B0F19" /></mesh>
            <mesh position={[0.17 + look, 0.04, 0.48]}><sphereGeometry args={[pupil, 14, 12]} /><meshStandardMaterial color="#0B0F19" /></mesh>
          </>
        ) : (
          <B s={[0.86, 0.2, 0.08]} p={[0, 0.05, 0.37]} c="#0A0A0A">
            <Label text="BLINDFOLD" w={0.7} h={0.14} position={[0, 0, 0.045]} bg="#0A0A0A" fg={C.crimson} glow={0.8} />
          </B>
        )}
        {/* mouth */}
        <B s={[happy ? 0.3 : 0.18, 0.04 + (panic ? 0.12 : 0) + open * 0.12, 0.02]} p={[0, -0.2, 0.375]} c="#3A0A10" />
        {/* oversized headphones */}
        <mesh position={[0, 0.2, 0]} rotation={[0, 0, 0]}><torusGeometry args={[0.5, 0.05, 10, 32, Math.PI]} /><meshStandardMaterial color="#0F172A" roughness={0.3} /></mesh>
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 0.47, 0, 0]} rotation={[0, 0, (side * Math.PI) / 2]}>
            <mesh><cylinderGeometry args={[0.22, 0.22, 0.16, 24]} /><meshStandardMaterial color="#0F172A" roughness={0.3} /></mesh>
            <mesh position={[0, side * -0.085, 0]}><torusGeometry args={[0.19, 0.025, 8, 24]} /><meshStandardMaterial color={C.cyan} emissive={C.cyan} emissiveIntensity={1.2} /></mesh>
          </group>
        ))}
        {/* sweat drops */}
        {(panic || mood === "typing") && [0, 1, 2].map((i) => {
          const k = ((frame + i * 9) % 26) / 26;
          return (
            <mesh key={i} position={[0.32 - i * 0.3, 0.3 - k * 0.7, 0.4]} scale={[1, 1.4, 1]}>
              <sphereGeometry args={[0.045, 10, 8]} />
              <meshStandardMaterial color={C.cyan} emissive={C.cyan} emissiveIntensity={0.6} transparent opacity={1 - k} />
            </mesh>
          );
        })}
      </group>
      {laptop && (
        <group position={[0, 0.98, 0.62]}>
          <B s={[0.9, 0.05, 0.5]} c="#334155" metal={0.4} rough={0.3} />
          <group position={[0, 0.02, -0.25]} rotation={[0.35, 0, 0]}>
            <B s={[0.9, 0.58, 0.04]} p={[0, 0.29, 0]} c="#1E293B" metal={0.4} rough={0.3} />
            <Label text="git push --force" w={0.82} h={0.5} position={[0, 0.29, -0.025]} rotation={[0, Math.PI, 0]} bg="#0B1020" fg={C.emerald} mono glow={0.9} />
          </group>
        </group>
      )}
    </group>
  );
};
