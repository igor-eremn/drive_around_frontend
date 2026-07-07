import { useMemo } from "react";
import * as THREE from "three";
import { useAppStore } from "../../store/useAppStore";
import type { LightGreen, TileDir } from "../../store/grid";
import { gridToWorldPosition } from "./mapGeometry";

// ─── Shared geometry / materials ─────────────────────────────────────────────

const poleGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.7, 8);
const headGeo = new THREE.BoxGeometry(0.13, 0.34, 0.13);
// Lamp radius exceeds the head half-width so the sphere pokes out on all
// sides and reads from any camera angle.
const lampGeo = new THREE.SphereGeometry(0.085, 12, 12);

const poleMat = new THREE.MeshStandardMaterial({ color: "#3f3f46", roughness: 0.8 });
const headMat = new THREE.MeshStandardMaterial({ color: "#26262b", roughness: 0.8 });
const redOnMat = new THREE.MeshStandardMaterial({
  color: "#f87171",
  emissive: "#dc2626",
  emissiveIntensity: 1.3,
});
const redOffMat = new THREE.MeshStandardMaterial({ color: "#3f1515", roughness: 0.6 });
const greenOnMat = new THREE.MeshStandardMaterial({
  color: "#4ade80",
  emissive: "#16a34a",
  emissiveIntensity: 1.3,
});
const greenOffMat = new THREE.MeshStandardMaterial({ color: "#0e2d1a", roughness: 0.6 });

// Pole position per arm, in fractional tile offsets from the box origin —
// each pole stands on the corner to its approaching driver's right.
const ARM_POLE_OFFSET: Partial<Record<TileDir, [number, number]>> = {
  W: [-0.65, 1.65], // approach heading E (coming from the W arm) → SW corner
  E: [1.65, -0.65], // approach heading W → NE corner
  S: [1.65, 1.65], // approach heading N → SE corner
  N: [-0.65, -0.65], // approach heading S → NW corner
};

function armAxis(arm: TileDir): "EW" | "NS" {
  return arm === "E" || arm === "W" ? "EW" : "NS";
}

// ─── Components ──────────────────────────────────────────────────────────────

function LightPole({
  position,
  isGreen,
}: {
  position: [number, number, number];
  isGreen: boolean;
}) {
  return (
    <group position={position}>
      <mesh geometry={poleGeo} material={poleMat} position={[0, 0.35, 0]} />
      <mesh geometry={headGeo} material={headMat} position={[0, 0.8, 0]} />
      <mesh
        geometry={lampGeo}
        material={isGreen ? redOffMat : redOnMat}
        position={[0, 0.89, 0]}
      />
      <mesh
        geometry={lampGeo}
        material={isGreen ? greenOnMat : greenOffMat}
        position={[0, 0.71, 0]}
      />
    </group>
  );
}

type PoleSpec = {
  key: string;
  position: [number, number, number];
  axis: "EW" | "NS";
  lightId: number;
};

export default function TrafficLightLayer() {
  const grid = useAppStore((state) => state.grid);
  const lights = useAppStore((state) => state.lights);

  // Pole placement only depends on the grid and light geometry (x, y, arms),
  // which never change after init — keyed on ids so state updates don't
  // recompute positions.
  const lightIdsKey = lights.map((l) => `${l.id}:${l.arms.join("")}`).join("|");
  const poles = useMemo<PoleSpec[]>(() => {
    if (!grid) return [];
    const specs: PoleSpec[] = [];
    for (const light of lights) {
      for (const arm of light.arms) {
        const offset = ARM_POLE_OFFSET[arm];
        if (!offset) continue;
        specs.push({
          key: `${light.id}-${arm}`,
          position: gridToWorldPosition(
            grid,
            light.x + offset[0],
            light.y + offset[1],
            1,
            0,
          ),
          axis: armAxis(arm),
          lightId: light.id,
        });
      }
    }
    return specs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, lightIdsKey]);

  if (!grid || poles.length === 0) return null;

  const greenById = new Map<number, LightGreen>(
    lights.map((l) => [l.id, l.green]),
  );

  return (
    <>
      {poles.map((pole) => (
        <LightPole
          key={pole.key}
          position={pole.position}
          isGreen={greenById.get(pole.lightId) === pole.axis}
        />
      ))}
    </>
  );
}
