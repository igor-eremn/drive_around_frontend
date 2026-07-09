import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { InstancedMesh, Mesh } from "three";
import { useAppStore } from "../../store/useAppStore";
import { TILE_HEIGHT, gridToWorldPosition } from "./mapGeometry";
import { agentRoutes } from "./agentRoutes";
import { agentVisuals } from "./agentVisuals";

// A Google-Maps-style line tracing the selected car's planned route from its
// current position to its parking destination. The backend only sends a
// route when a trip starts (sparse), so clipping the already-driven prefix
// as the car moves is done here, client-side, every frame — cheap since
// there's ever only one of these (the selected agent).
//
// Built from plain instanced boxes (one per segment) rather than a fat-line
// library: it reuses the same proven instancing pattern as every other
// layer in this app instead of a separate line-rendering dependency.

// Tiles are boxes spanning Y=0..TILE_HEIGHT (top face at TILE_HEIGHT), so
// overlay markings — same convention as MapTiles' LINE_Y — must sit just
// above that, not above world origin.
const ROUTE_Y = TILE_HEIGHT + 0.09;
const SEG_WIDTH = 0.12;
const MAX_SEGMENTS = 600; // generous cap; real trips rarely exceed this

const segGeo = new THREE.BoxGeometry(SEG_WIDTH, 0.03, 1);
const segMat = new THREE.MeshBasicMaterial({
  color: "#4285f4",
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
});
const destGeo = new THREE.SphereGeometry(0.16, 14, 14);
const destMat = new THREE.MeshBasicMaterial({ color: "#ea4335" });

const _mid = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _matrix = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

export default function RouteLineLayer() {
  const grid = useAppStore((state) => state.grid);
  const selectedAgentId = useAppStore((state) => state.selectedAgentId);
  const segRef = useRef<InstancedMesh>(null);
  const destRef = useRef<Mesh>(null);

  useFrame(() => {
    const segs = segRef.current;
    const dest = destRef.current;
    if (!segs || !dest || !grid || !selectedAgentId) {
      if (segs) segs.count = 0;
      if (dest) dest.visible = false;
      return;
    }

    const cells = agentRoutes.get(selectedAgentId);
    const visual = agentVisuals.get(selectedAgentId);
    if (!cells || cells.length === 0 || !visual) {
      segs.count = 0;
      dest.visible = false;
      return;
    }

    // Find the route cell nearest the car's current world position, then
    // draw only from there onward — this is what "clips" the driven prefix
    // without the backend needing to resend the route every tick.
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < cells.length; i += 1) {
      const [wx, , wz] = gridToWorldPosition(grid, cells[i].x, cells[i].y, 1, 0);
      const dx = wx - visual.pos.x;
      const dz = wz - visual.pos.z;
      const d = dx * dx + dz * dz;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }

    const remaining = cells.slice(bestIdx);
    if (remaining.length < 1) {
      segs.count = 0;
      dest.visible = false;
      return;
    }

    // Points: current car position, then every remaining cell center.
    const points: [number, number][] = [[visual.pos.x, visual.pos.z]];
    for (const c of remaining) {
      const [wx, , wz] = gridToWorldPosition(grid, c.x, c.y, 1, 0);
      points.push([wx, wz]);
    }

    const segCount = Math.min(points.length - 1, MAX_SEGMENTS);
    for (let i = 0; i < segCount; i += 1) {
      const [ax, az] = points[i];
      const [bx, bz] = points[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) {
        _matrix.makeScale(0, 0, 0);
        segs.setMatrixAt(i, _matrix);
        continue;
      }
      _mid.set((ax + bx) / 2, ROUTE_Y, (az + bz) / 2);
      const heading = Math.atan2(dx, dz);
      _quat.setFromAxisAngle(UP, heading);
      _scale.set(1, 1, len);
      _matrix.compose(_mid, _quat, _scale);
      segs.setMatrixAt(i, _matrix);
    }
    segs.count = segCount;
    segs.instanceMatrix.needsUpdate = true;

    const [lx, lz] = points[points.length - 1];
    dest.position.set(lx, ROUTE_Y + 0.05, lz);
    dest.visible = true;
  });

  if (!grid) return null;

  return (
    <>
      <instancedMesh ref={segRef} args={[segGeo, segMat, MAX_SEGMENTS]} frustumCulled={false} />
      <mesh ref={destRef} geometry={destGeo} material={destMat} visible={false} />
    </>
  );
}
