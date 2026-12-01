// "On-call Ravi": shiny bald voxel staff engineer. Jaw flaps on real speech energy, the anger vein pulses, and a black
// CENSORED bar snaps over the mouth for the exact span of every beeped word.
import React from "react";
import { B, C, Label, Shadow, easeOut, useClock, useMouth } from "./kit";

export type RaviAction = "rant" | "point" | "slam" | "shake" | "slap" | "cross";

export const BaldStaffEng: React.FC<{ mood?: "rage" | "calm"; action?: RaviAction; mug?: boolean; paddle?: string }> = ({ mood = "rage", action = "rant", mug, paddle }) => {
  const { frame, local } = useClock();
  const { open, censored } = useMouth("ravi");
  const rage = mood === "rage";
  const jaw = Math.min(0.2, open * 0.2);
  const bob = Math.sin(frame * 0.35) * 0.015 + open * 0.03;
  const headShake = rage ? Math.sin(frame * 1.7) * 0.05 * (0.4 + open) : Math.sin(frame * 0.08) * 0.03;
  const lean = rage ? 0.06 + open * 0.05 : 0;

  // Arm poses: [shoulderX rotation, shoulderZ rotation] for left (viewer right) and right (viewer left).
  let rightArm: [number, number] = [0.1, -0.12];
  let leftArm: [number, number] = [0.1, 0.12];
  if (action === "rant") { rightArm = [-0.6 - Math.sin(frame * 0.5) * 0.35 * (0.3 + open), -0.35]; leftArm = [-0.3 + Math.sin(frame * 0.45 + 1) * 0.3, 0.3]; }
  if (action === "point") { rightArm = [-1.45, -0.1 + Math.sin(frame * 0.6) * 0.05]; leftArm = [0.15, 0.15]; }
  if (action === "slam") { const k = (local * 1.6) % 1; const down = k < 0.25 ? easeOut(k / 0.25) : 1 - easeOut((k - 0.25) / 0.75); rightArm = [-2.4 + down * 1.9, 0.2]; leftArm = [-2.4 + down * 1.9, -0.2]; }
  if (action === "shake") { const s = Math.sin(frame * 1.4) * 0.35; rightArm = [-1.25 + s, 0.3]; leftArm = [-1.25 - s, -0.3]; }
  if (action === "slap") { const k = Math.min(1, Math.max(0, (local - 0.6) / 0.25)); rightArm = [-1.3, 0.9 - k * 1.6]; leftArm = [0.15, 0.15]; }
  if (action === "cross") { rightArm = [-1.15, 0.65]; leftArm = [-1.15, -0.65]; }

  const veinPulse = 1 + Math.max(0, Math.sin(frame * 0.55)) * 0.45;
  const brow = rage ? 0.38 : 0.12;

  return (
    <group>
      <Shadow r={0.75} />
      <group position={[0, bob, 0]} rotation={[lean, 0, 0]}>
        {/* legs */}
        <B s={[0.34, 0.82, 0.36]} p={[-0.22, 0.41, 0]} c="#111827" />
        <B s={[0.34, 0.82, 0.36]} p={[0.22, 0.41, 0]} c="#111827" />
        <B s={[0.38, 0.12, 0.46]} p={[-0.22, 0.06, 0.05]} c="#0B0F19" />
        <B s={[0.38, 0.12, 0.46]} p={[0.22, 0.06, 0.05]} c="#0B0F19" />
        {/* torso: dark hoodie with emerald trim and an on-call badge */}
        <B s={[1.08, 0.98, 0.62]} p={[0, 1.31, 0]} c={C.slate} rough={0.8} />
        <B s={[1.1, 0.08, 0.64]} p={[0, 0.86, 0]} c={C.emerald} e={C.emerald} ei={0.4} />
        <Label text="ON-CALL" w={0.42} h={0.17} position={[0.25, 1.52, 0.316]} bg={C.crimson} fg="#fff" glow={0.7} />
        <B s={[0.5, 0.06, 0.02]} p={[-0.22, 1.66, 0.316]} c="#0F172A" />
        {/* arms pivot at the shoulders */}
        <group position={[-0.66, 1.72, 0]} rotation={[rightArm[0], 0, rightArm[1]]}>
          <B s={[0.28, 0.86, 0.32]} p={[0, -0.4, 0]} c={C.slate} rough={0.8} />
          <B s={[0.26, 0.2, 0.28]} p={[0, -0.9, 0]} c={C.skin} rough={0.35} />
          {paddle && (
            <group position={[0, -1.15, 0.05]} rotation={[0, 0, 0]}>
              <B s={[0.06, 0.4, 0.06]} p={[0, 0.05, 0]} c="#7C4A1E" />
              <mesh position={[0, -0.38, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.36, 0.36, 0.05, 32]} /><meshStandardMaterial color={C.emerald} emissive={C.emerald} emissiveIntensity={0.5} /></mesh>
              <Label text={paddle} w={0.62} h={0.2} position={[0, -0.38, 0.03]} bg={C.emerald} fg="#04130D" glow={0.8} />
            </group>
          )}
        </group>
        <group position={[0.66, 1.72, 0]} rotation={[leftArm[0], 0, leftArm[1]]}>
          <B s={[0.28, 0.86, 0.32]} p={[0, -0.4, 0]} c={C.slate} rough={0.8} />
          <B s={[0.26, 0.2, 0.28]} p={[0, -0.9, 0]} c={C.skin} rough={0.35} />
          {mug && (
            <group position={[0, -1.02, 0.12]}>
              <mesh><cylinderGeometry args={[0.14, 0.12, 0.26, 20]} /><meshStandardMaterial color="#F1F5F9" roughness={0.3} /></mesh>
              <mesh position={[0.15, 0, 0]} rotation={[0, 0, Math.PI / 2]}><torusGeometry args={[0.07, 0.025, 8, 16]} /><meshStandardMaterial color="#F1F5F9" /></mesh>
              <mesh position={[0, 0.125, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.12, 20]} /><meshStandardMaterial color="#3B2414" /></mesh>
              <B s={[0.2, 0.08, 0.01]} p={[0, 0.01, 0.142]} c={C.crimson} />
            </group>
          )}
        </group>
        {/* neck + head */}
        <B s={[0.36, 0.16, 0.36]} p={[0, 1.86, 0]} c={C.skin} rough={0.4} />
        <group position={[0, 2.3, 0]} rotation={[0, 0, headShake]}>
          {/* cranium: shiny, low roughness, a white specular cap sells the polish */}
          <B s={[0.92, 0.66, 0.86]} p={[0, 0.08, 0]} c={C.skin} rough={0.3} metal={0.05} />
          <B s={[0.46, 0.04, 0.3]} p={[-0.12, 0.415, 0.1]} c="#F3C9A3" e="#FFF3E6" ei={0.18} rough={0.15} />
          <B s={[0.1, 0.22, 0.18]} p={[-0.51, 0.02, 0]} c={C.skin} rough={0.3} />
          <B s={[0.1, 0.22, 0.18]} p={[0.51, 0.02, 0]} c={C.skin} rough={0.3} />
          {/* eyes */}
          <B s={[0.2, 0.13, 0.02]} p={[-0.2, 0.1, 0.435]} c="#FFFFFF" />
          <B s={[0.2, 0.13, 0.02]} p={[0.2, 0.1, 0.435]} c="#FFFFFF" />
          <B s={[0.08, rage ? 0.08 : 0.1, 0.02]} p={[-0.17, 0.09, 0.448]} c="#0B0F19" />
          <B s={[0.08, rage ? 0.08 : 0.1, 0.02]} p={[0.17, 0.09, 0.448]} c="#0B0F19" />
          {/* thick angry eyebrows: inner ends low */}
          <B s={[0.32, 0.1, 0.07]} p={[-0.2, 0.26 - (rage ? 0.02 : 0), 0.44]} r={[0, 0, -brow - (rage ? open * 0.12 : 0)]} c="#141414" />
          <B s={[0.32, 0.1, 0.07]} p={[0.2, 0.26 - (rage ? 0.02 : 0), 0.44]} r={[0, 0, brow + (rage ? open * 0.12 : 0)]} c="#141414" />
          {/* anger vein */}
          {rage && (
            <group position={[0.24, 0.36, 0.44]} scale={[veinPulse, veinPulse, 1]}>
              <B s={[0.05, 0.12, 0.03]} p={[0, 0, 0]} r={[0, 0, 0.6]} c={C.crimson} e={C.crimson} ei={0.6} />
              <B s={[0.05, 0.12, 0.03]} p={[0.05, -0.02, 0]} r={[0, 0, -0.6]} c={C.crimson} e={C.crimson} ei={0.6} />
              <B s={[0.05, 0.12, 0.03]} p={[-0.05, -0.02, 0]} r={[0, 0, -0.6]} c={C.crimson} e={C.crimson} ei={0.6} />
            </group>
          )}
          {/* nose */}
          <B s={[0.12, 0.14, 0.1]} p={[0, -0.03, 0.47]} c="#B57A4E" rough={0.3} />
          {/* mouth cavity + teeth + jaw that drops with speech energy */}
          <B s={[0.46, 0.04 + jaw, 0.04]} p={[0, -0.2 - jaw / 2, 0.42]} c="#3A0A10" />
          <B s={[0.4, 0.04, 0.02]} p={[0, -0.2, 0.44]} c="#F8FAFC" />
          <B s={[0.88, 0.2, 0.82]} p={[0, -0.32 - jaw, 0]} c={C.skin} rough={0.25} />
          {/* stubble shadow */}
          <B s={[0.7, 0.08, 0.02]} p={[0, -0.39 - jaw, 0.412]} c="#8A5A38" />
          {censored && (
            <group position={[Math.sin(frame * 3.1) * 0.012, -0.22 - jaw / 2, 0.5]}>
              <B s={[0.86, 0.28, 0.04]} c="#000000" />
              <Label text="CENSORED" w={0.8} h={0.22} position={[0, 0, 0.025]} bg="#000000" fg="#FFFFFF" glow={1} />
            </group>
          )}
        </group>
      </group>
    </group>
  );
};
