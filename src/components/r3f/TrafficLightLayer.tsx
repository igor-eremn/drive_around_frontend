import { useLayoutEffect, useMemo, useRef } from "react";
import { Object3D, type InstancedMesh } from "three";
import * as THREE from "three";
import { useAppStore } from "../../store/useAppStore";
import type { TileDir } from "../../store/grid";
import { gridToWorldPosition } from "./mapGeometry";

// All traffic lights are drawn with four InstancedMeshes (pole, head, red
// lamp, green lamp); lamp on/off state is per-instance color, so a whole
// city of lights costs four draw calls.

const poleGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.7, 8);
poleGeo.translate(0, 0.35, 0);
const headGeo = new THREE.BoxGeometry(0.13, 0.34, 0.13);
headGeo.translate(0, 0.8, 0);
// Lamp radius exceeds the head half-width so the sphere pokes out on all
// sides and reads from any camera angle.
const redLampGeo = new THREE.SphereGeometry(0.085, 10, 10);
redLampGeo.translate(0, 0.89, 0);
const greenLampGeo = new THREE.SphereGeometry(0.085, 10, 10);
greenLampGeo.translate(0, 0.71, 0);

const poleMat = new THREE.MeshLambertMaterial({ color: "#3f3f46" });
const headMat = new THREE.MeshLambertMaterial({ color: "#26262b" });
// Lamp color comes entirely from instanceColor.
const lampMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });

const RED_ON = new THREE.Color("#ff5a52");
const RED_OFF = new THREE.Color("#401512");
const GREEN_ON = new THREE.Color("#3ee87d");
const GREEN_OFF = new THREE.Color("#0d2b18");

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

type PoleSpec = {
  position: [number, number, number];
  axis: "EW" | "NS";
  lightIndex: number; // index into the lights array
};

export default function TrafficLightLayer() {
  const grid = useAppStore((state) => state.grid);
  const lights = useAppStore((state) => state.lights);

  const poleRef = useRef<InstancedMesh>(null);
  const headRef = useRef<InstancedMesh>(null);
  const redRef = useRef<InstancedMesh>(null);
  const greenRef = useRef<InstancedMesh>(null);

  // Pole placement depends only on light geometry (id, box origin, arms),
  // which never changes after init.
  const layoutKey = lights.map((l) => `${l.id}:${l.arms.join("")}`).join("|");
  const poles = useMemo<PoleSpec[]>(() => {
    if (!grid) return [];
    const specs: PoleSpec[] = [];
    lights.forEach((light, lightIndex) => {
      for (const arm of light.arms) {
        const offset = ARM_POLE_OFFSET[arm];
        if (!offset) continue;
        specs.push({
          position: gridToWorldPosition(
            grid,
            light.x + offset[0],
            light.y + offset[1],
            1,
            0,
          ),
          axis: armAxis(arm),
          lightIndex,
        });
      }
    });
    return specs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, layoutKey]);

  // Static matrices, set once per layout.
  useLayoutEffect(() => {
    const temp = new Object3D();
    for (const mesh of [poleRef.current, headRef.current, redRef.current, greenRef.current]) {
      if (!mesh) return;
      for (let i = 0; i < poles.length; i += 1) {
        const [x, y, z] = poles[i].position;
        temp.position.set(x, y, z);
        temp.updateMatrix();
        mesh.setMatrixAt(i, temp.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }, [poles]);

  // Lamp colors track the light phase. Keyed on the compact phase signature
  // so the recolor + GPU re-upload only runs when a phase actually flips
  // (every ~14 ticks), not on every lights.update message.
  const phaseKey = lights.map((l) => l.green).join("");
  useLayoutEffect(() => {
    const red = redRef.current;
    const green = greenRef.current;
    if (!red || !green) return;
    for (let i = 0; i < poles.length; i += 1) {
      const light = useAppStore.getState().lights[poles[i].lightIndex];
      const isGreen = light?.green === poles[i].axis;
      red.setColorAt(i, isGreen ? RED_OFF : RED_ON);
      green.setColorAt(i, isGreen ? GREEN_ON : GREEN_OFF);
    }
    if (red.instanceColor) red.instanceColor.needsUpdate = true;
    if (green.instanceColor) green.instanceColor.needsUpdate = true;
  }, [poles, phaseKey]);

  if (!grid || poles.length === 0) return null;

  const count = poles.length;
  return (
    <group>
      <instancedMesh
        key={`pole-${count}`}
        ref={poleRef}
        args={[poleGeo, poleMat, count]}
        frustumCulled={false}
      />
      <instancedMesh
        key={`head-${count}`}
        ref={headRef}
        args={[headGeo, headMat, count]}
        frustumCulled={false}
      />
      <instancedMesh
        key={`red-${count}`}
        ref={redRef}
        args={[redLampGeo, lampMat, count]}
        frustumCulled={false}
      />
      <instancedMesh
        key={`green-${count}`}
        ref={greenRef}
        args={[greenLampGeo, lampMat, count]}
        frustumCulled={false}
      />
    </group>
  );
}
