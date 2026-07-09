import { useMemo } from "react";
import * as THREE from "three";
import { useAppStore } from "../../store/useAppStore";
import { TILE_HEIGHT, gridToWorldPosition } from "./mapGeometry";

// A small radial "filling up" ring hovering over every currently-parking
// car — no percentage text, just a progress fill (like a charge indicator).
// Only a small, dynamic subset of agents are ever parking at once (most are
// mid-trip), so plain per-agent meshes are cheap; no need to instance these.

// Tiles are boxes spanning Y=0..TILE_HEIGHT (top face at TILE_HEIGHT), so
// this must float above that, not above world origin — floats comfortably
// over the car's roof (~TILE_HEIGHT + 0.3).
const RING_Y = TILE_HEIGHT + 0.55;
const OUTER_R = 0.24;
const INNER_R = 0.16;
const SEGMENTS = 24;
// Round progress to a coarse step so the arc geometry isn't rebuilt for
// every tiny per-tick change — still plenty smooth to the eye.
const PROGRESS_STEPS = 32;

const trackGeo = new THREE.RingGeometry(INNER_R, OUTER_R, SEGMENTS);
trackGeo.rotateX(-Math.PI / 2);
const trackMat = new THREE.MeshBasicMaterial({
  color: "#1f2937",
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
});
const fillMat = new THREE.MeshBasicMaterial({
  color: "#38bdf8",
  transparent: true,
  opacity: 0.95,
  depthWrite: false,
});

const fillGeoCache = new Map<number, THREE.RingGeometry>();
function fillGeometry(progress: number): THREE.RingGeometry {
  const step = Math.max(1, Math.round(progress * PROGRESS_STEPS));
  let geo = fillGeoCache.get(step);
  if (!geo) {
    const arc = (step / PROGRESS_STEPS) * Math.PI * 2;
    geo = new THREE.RingGeometry(INNER_R, OUTER_R, SEGMENTS, 1, -Math.PI / 2, arc);
    geo.rotateX(-Math.PI / 2);
    fillGeoCache.set(step, geo);
  }
  return geo;
}

export default function ParkingProgressLayer() {
  const grid = useAppStore((state) => state.grid);
  const agents = useAppStore((state) => state.agents);

  const parking = useMemo(
    () => (grid ? agents.filter((a) => a.state === "parking") : []),
    [agents, grid],
  );

  if (!grid || parking.length === 0) return null;

  return (
    <>
      {parking.map((agent) => {
        const [x, , z] = gridToWorldPosition(grid, agent.x, agent.y, 1, 0);
        const progress = Math.min(1, Math.max(0, agent.parkProgress ?? 0));
        return (
          <group key={agent.id} position={[x, RING_Y, z]}>
            <mesh geometry={trackGeo} material={trackMat} />
            <mesh geometry={fillGeometry(progress)} material={fillMat} />
          </group>
        );
      })}
    </>
  );
}
