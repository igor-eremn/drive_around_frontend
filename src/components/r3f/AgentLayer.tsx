import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Group } from "three";
import { useAppStore } from "../../store/useAppStore";
import type { TileDir } from "../../store/grid";
import { TILE_SIZE, gridToWorldPosition } from "./mapGeometry";

// ─── Tuning ──────────────────────────────────────────────────────────────────

// A single backend step moves 1 tile; anything farther is a teleport (restart).
const MAX_SMOOTH_STEP_TILES = 1.25;

// How wide the rounded corner is. Must stay <= TILE_SIZE / 2 so the blend
// zones of two consecutive waypoints never overlap.
const CORNER_RADIUS = TILE_SIZE * 0.45;

// Speed adapts to how much path is queued: slows when starved, hurries when
// the queue backs up, so motion stays continuous across tick jitter.
const MIN_SPEED_FACTOR = 0.5;
const MAX_SPEED_FACTOR = 2.5;

// Hard cap on queued waypoints before giving up and teleporting to the end.
const MAX_QUEUED_POINTS = 10;

// ─── Heading helpers ─────────────────────────────────────────────────────────

// Angle convention: rotation.y = 0 faces North (-Z).
//   N=0, NE=-π/4, E=-π/2, SE=-3π/4, S=±π, SW=+3π/4, W=+π/2, NW=+π/4
const DIR_CLOCKWISE: TileDir[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const STEP_ANGLE = -Math.PI / 4;

/** Absolute heading for a freshly spawned / teleported agent. */
function dirToInitialAngle(dir: TileDir): number {
  const index = DIR_CLOCKWISE.indexOf(dir);
  if (index < 0) return 0;
  return index * STEP_ANGLE;
}

/** Heading (rotation.y) that makes -Z-forward geometry face along `tangent`. */
function headingFromTangent(tangent: THREE.Vector3): number {
  return Math.atan2(-tangent.x, -tangent.z);
}

// ─── Path sampling ───────────────────────────────────────────────────────────
//
// The car travels along the polyline of queued tile centres. Around each
// interior waypoint the two straight segments are blended with a quadratic
// bézier (control point = the waypoint), which turns an L-shaped corner into
// a smooth arc. Heading is the tangent of that curve, so the car rotates
// continuously through the whole turn instead of snapping in 45° steps.

const _segDir = new THREE.Vector3();
const _otherDir = new THREE.Vector3();
const _bezA = new THREE.Vector3();
const _bezB = new THREE.Vector3();
const _bezTmp = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _tan = new THREE.Vector3();

function quadBezier(
  a: THREE.Vector3,
  ctrl: THREE.Vector3,
  b: THREE.Vector3,
  t: number,
  outPos: THREE.Vector3,
  outTan: THREE.Vector3,
) {
  const it = 1 - t;
  outPos
    .set(0, 0, 0)
    .addScaledVector(a, it * it)
    .addScaledVector(ctrl, 2 * it * t)
    .addScaledVector(b, t * t);
  outTan.subVectors(ctrl, a).multiplyScalar(2 * it);
  _bezTmp.subVectors(b, ctrl).multiplyScalar(2 * t);
  outTan.add(_bezTmp).normalize();
}

/** Position + tangent at arc distance `s` along the waypoint polyline. */
function samplePath(
  pts: THREE.Vector3[],
  s: number,
  outPos: THREE.Vector3,
  outTan: THREE.Vector3,
) {
  const lastSeg = pts.length - 2;
  let i = 0;
  let u = s;
  while (i < lastSeg) {
    const segLen = pts[i].distanceTo(pts[i + 1]);
    if (u <= segLen) break;
    u -= segLen;
    i += 1;
  }

  const a = pts[i];
  const b = pts[i + 1];
  const len = a.distanceTo(b);
  if (len < 1e-6) {
    outPos.copy(b);
    outTan.set(0, 0, 0);
    return;
  }
  if (u > len) u = len;
  _segDir.subVectors(b, a).divideScalar(len);

  // Entering the corner at pts[i+1]
  if (i < lastSeg) {
    const nextLen = b.distanceTo(pts[i + 2]);
    const r = Math.min(CORNER_RADIUS, len / 2, nextLen / 2);
    if (r > 1e-6 && u > len - r) {
      const t = (u - (len - r)) / (2 * r);
      _otherDir.subVectors(pts[i + 2], b).divideScalar(nextLen);
      _bezA.copy(b).addScaledVector(_segDir, -r);
      _bezB.copy(b).addScaledVector(_otherDir, r);
      quadBezier(_bezA, b, _bezB, t, outPos, outTan);
      return;
    }
  }

  // Exiting the corner at pts[i]
  if (i > 0) {
    const prevLen = pts[i - 1].distanceTo(a);
    const r = Math.min(CORNER_RADIUS, prevLen / 2, len / 2);
    if (r > 1e-6 && u < r) {
      const t = (r + u) / (2 * r);
      _otherDir.subVectors(a, pts[i - 1]).divideScalar(prevLen);
      _bezA.copy(a).addScaledVector(_otherDir, -r);
      _bezB.copy(a).addScaledVector(_segDir, r);
      quadBezier(_bezA, a, _bezB, t, outPos, outTan);
      return;
    }
  }

  outPos.copy(a).addScaledVector(_segDir, u);
  outTan.copy(_segDir);
}

function pathLength(pts: THREE.Vector3[]): number {
  let total = 0;
  for (let i = 0; i < pts.length - 1; i += 1) {
    total += pts[i].distanceTo(pts[i + 1]);
  }
  return total;
}

// ─── Car model ───────────────────────────────────────────────────────────────
//
// Low-poly car built from shared geometries/materials. Forward is -Z so that
// rotation.y = 0 faces North, matching the heading convention above.

const CAR_COLORS = [
  "#e11d48", // red
  "#2563eb", // blue
  "#f59e0b", // amber
  "#059669", // green
  "#7c3aed", // violet
  "#0891b2", // cyan
  "#db2777", // pink
  "#e2e8f0", // white
];

function colorForId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return CAR_COLORS[hash % CAR_COLORS.length];
}

const bodyGeo = new THREE.BoxGeometry(0.34, 0.11, 0.64);
const cabinGeo = new THREE.BoxGeometry(0.28, 0.1, 0.3);
const wheelGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.055, 10);
wheelGeo.rotateZ(Math.PI / 2);
const lightGeo = new THREE.BoxGeometry(0.065, 0.03, 0.02);

const wheelMat = new THREE.MeshStandardMaterial({ color: "#1c1c1f", roughness: 0.9 });
const glassMat = new THREE.MeshStandardMaterial({
  color: "#26364a",
  roughness: 0.25,
  metalness: 0.4,
});
const headlightMat = new THREE.MeshStandardMaterial({
  color: "#fff7cc",
  emissive: "#f5d76e",
  emissiveIntensity: 0.7,
});
const taillightMat = new THREE.MeshStandardMaterial({
  color: "#7f1d1d",
  emissive: "#dc2626",
  emissiveIntensity: 0.5,
});

const bodyMats = new Map<string, THREE.MeshStandardMaterial>();
function bodyMatFor(color: string): THREE.MeshStandardMaterial {
  let mat = bodyMats.get(color);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15 });
    bodyMats.set(color, mat);
  }
  return mat;
}

function CarModel({ color }: { color: string }) {
  const bodyMat = bodyMatFor(color);
  return (
    <group>
      <mesh geometry={bodyGeo} material={bodyMat} position={[0, 0.115, 0]} />
      <mesh geometry={cabinGeo} material={glassMat} position={[0, 0.21, 0.05]} />
      <mesh geometry={wheelGeo} material={wheelMat} position={[-0.17, 0.065, -0.19]} />
      <mesh geometry={wheelGeo} material={wheelMat} position={[0.17, 0.065, -0.19]} />
      <mesh geometry={wheelGeo} material={wheelMat} position={[-0.17, 0.065, 0.19]} />
      <mesh geometry={wheelGeo} material={wheelMat} position={[0.17, 0.065, 0.19]} />
      <mesh geometry={lightGeo} material={headlightMat} position={[-0.1, 0.12, -0.325]} />
      <mesh geometry={lightGeo} material={headlightMat} position={[0.1, 0.12, -0.325]} />
      <mesh geometry={lightGeo} material={taillightMat} position={[-0.1, 0.12, 0.325]} />
      <mesh geometry={lightGeo} material={taillightMat} position={[0.1, 0.12, 0.325]} />
    </group>
  );
}

// ─── AgentMesh ───────────────────────────────────────────────────────────────

type PathState = {
  pts: THREE.Vector3[];
  s: number; // distance travelled along the polyline from pts[0]
  heading: number;
  initialized: boolean;
};

type AgentMeshProps = {
  id: string;
  target: [number, number, number];
  tickRateHz: number;
  spawnAngle: number;
};

function AgentMesh({ id, target, tickRateHz, spawnAngle }: AgentMeshProps) {
  const groupRef = useRef<Group>(null);
  const spawnAngleRef = useRef(spawnAngle);

  useEffect(() => {
    spawnAngleRef.current = spawnAngle;
  }, [spawnAngle]);

  const pathRef = useRef<PathState>({
    pts: [],
    s: 0,
    heading: spawnAngle,
    initialized: false,
  });

  useEffect(() => {
    const state = pathRef.current;
    const group = groupRef.current;
    const next = new THREE.Vector3(target[0], target[1], target[2]);

    const resetTo = (point: THREE.Vector3) => {
      state.pts = [point];
      state.s = 0;
      state.heading = spawnAngleRef.current;
      state.initialized = true;
      if (group) {
        group.position.copy(point);
        group.rotation.y = state.heading;
      }
    };

    if (!state.initialized || state.pts.length === 0) {
      resetTo(next);
      return;
    }

    const last = state.pts[state.pts.length - 1];
    const dist = last.distanceTo(next);
    if (dist < 1e-4) return;

    // Restart / teleport, or a hopelessly backed-up queue: snap.
    if (dist > TILE_SIZE * MAX_SMOOTH_STEP_TILES || state.pts.length >= MAX_QUEUED_POINTS) {
      resetTo(next);
      return;
    }

    state.pts.push(next);
  }, [target]);

  useFrame((_, delta) => {
    const group = groupRef.current;
    const state = pathRef.current;
    if (!group || !state.initialized || state.pts.length < 2) return;

    const total = pathLength(state.pts);
    const remaining = total - state.s;

    if (remaining > 1e-4) {
      const safeRate = tickRateHz > 0 ? tickRateHz : 1;
      const factor = Math.min(
        MAX_SPEED_FACTOR,
        Math.max(MIN_SPEED_FACTOR, remaining / TILE_SIZE),
      );
      state.s = Math.min(total, state.s + TILE_SIZE * safeRate * factor * delta);
    }

    samplePath(state.pts, state.s, _pos, _tan);
    group.position.copy(_pos);
    if (_tan.lengthSq() > 1e-6) {
      state.heading = headingFromTangent(_tan);
    }
    group.rotation.y = state.heading;

    // Drop waypoints we are safely past (keeping the corner blend intact).
    while (state.pts.length > 2) {
      const firstSeg = state.pts[0].distanceTo(state.pts[1]);
      if (state.s <= firstSeg + CORNER_RADIUS) break;
      state.pts.shift();
      state.s -= firstSeg;
    }
  });

  return (
    <group ref={groupRef} name={id} rotation={[0, spawnAngle, 0]}>
      <CarModel color={colorForId(id)} />
    </group>
  );
}

// ─── AgentLayer ──────────────────────────────────────────────────────────────

type AgentLayerProps = {
  tickRateHz: number;
};

export default function AgentLayer({ tickRateHz }: AgentLayerProps) {
  const grid = useAppStore((state) => state.grid);
  const agents = useAppStore((state) => state.agents);

  const worldAgents = useMemo(() => {
    if (!grid) return [];

    return agents
      .filter(
        (agent) =>
          agent.x >= 0 &&
          agent.x < grid.width &&
          agent.y >= 0 &&
          agent.y < grid.height,
      )
      .map((agent) => {
        const tileDir = grid.tiles[agent.y][agent.x]?.dir;
        return {
          id: agent.id,
          world: gridToWorldPosition(grid, agent.x, agent.y, 1, 0),
          spawnAngle: tileDir ? dirToInitialAngle(tileDir) : 0,
        };
      });
  }, [agents, grid]);

  if (!grid) return null;

  return (
    <>
      {worldAgents.map((agent) => (
        <AgentMesh
          key={agent.id}
          id={agent.id}
          target={agent.world}
          tickRateHz={tickRateHz}
          spawnAngle={agent.spawnAngle}
        />
      ))}
    </>
  );
}
