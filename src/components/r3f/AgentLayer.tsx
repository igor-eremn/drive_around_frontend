import { useEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import type { InstancedMesh, Mesh } from "three";
import { useAppStore } from "../../store/useAppStore";
import type { TileDir } from "../../store/grid";
import { TILE_SIZE, gridToWorldPosition } from "./mapGeometry";
import { agentVisuals } from "./agentVisuals";

// ─── Tuning ──────────────────────────────────────────────────────────────────

// Fast cars can move 2 tiles per tick on the highway, and a step plus a
// diagonal lane change spans ~2.41 tiles; anything farther is a teleport
// (restart).
const MAX_SMOOTH_STEP_TILES = 2.6;

// How wide the rounded corner is. Must stay <= TILE_SIZE / 2 so the blend
// zones of two consecutive waypoints never overlap.
const CORNER_RADIUS = TILE_SIZE * 0.45;

// Cars render this many ticks behind the newest waypoint (standard entity
// interpolation): waypoints get evenly spaced timestamps and the car moves
// through them at constant speed, so motion stays perfectly smooth no matter
// how tick messages jitter. Ticks only change the speed, never the smoothness.
const INTERP_DELAY_TICKS = 1.35;

// Hard cap on queued waypoints before giving up and teleporting to the end.
const MAX_QUEUED_POINTS = 10;

function nowSeconds(): number {
  return performance.now() / 1000;
}

// ─── Heading helpers ─────────────────────────────────────────────────────────

// Angle convention: rotation.y = 0 faces North (-Z).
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

// ─── Vehicle kinds (instanced) ───────────────────────────────────────────────
//
// Four vehicle shapes: sedan, SUV, pickup and semi truck. Each kind is a list
// of parts; every part is one InstancedMesh sized to that kind's population.
// Forward is -Z so rotation.y = 0 faces North, matching the heading
// convention above.

const CAR_COLORS = [
  "#e11d48",
  "#2563eb",
  "#f59e0b",
  "#059669",
  "#7c3aed",
  "#0891b2",
  "#db2777",
  "#e2e8f0",
].map((c) => new THREE.Color(c));

function idHash(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function colorForId(id: string): THREE.Color {
  return CAR_COLORS[idHash(id) % CAR_COLORS.length];
}

/** Vehicle kind mix: 40% sedans, 30% SUVs, 20% pickups, 10% semi trucks. */
function kindForId(id: string): number {
  const r = (idHash(id) >>> 3) % 10;
  if (r < 4) return 0;
  if (r < 7) return 1;
  if (r < 9) return 2;
  return 3;
}

// Tinted parts take the per-agent color via instanceColor (material white).
const bodyMat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
const wheelMat = new THREE.MeshLambertMaterial({ color: "#1c1c1f" });
const glassMat = new THREE.MeshLambertMaterial({ color: "#26364a" });
const cargoMat = new THREE.MeshLambertMaterial({ color: "#8b9096" });
const trailerMat = new THREE.MeshLambertMaterial({ color: "#dadde2" });
const headlightMat = new THREE.MeshBasicMaterial({ color: "#ffedb0" });
const taillightMat = new THREE.MeshBasicMaterial({ color: "#e33030" });

const carWheelGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.055, 10);
carWheelGeo.rotateZ(Math.PI / 2);
const suvWheelGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.06, 10);
suvWheelGeo.rotateZ(Math.PI / 2);
const truckWheelGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.06, 10);
truckWheelGeo.rotateZ(Math.PI / 2);
const lightGeo = new THREE.BoxGeometry(0.065, 0.03, 0.02);

type PartSpec = {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  local: THREE.Matrix4;
  tinted?: boolean;
};

function part(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  tinted = false,
): PartSpec {
  return { geo, mat, local: new THREE.Matrix4().makeTranslation(x, y, z), tinted };
}

function box(w: number, h: number, d: number): THREE.BoxGeometry {
  return new THREE.BoxGeometry(w, h, d);
}

function wheels(geo: THREE.BufferGeometry, xs: number, y: number, zs: number[]): PartSpec[] {
  return zs.flatMap((z) => [part(geo, wheelMat, -xs, y, z), part(geo, wheelMat, xs, y, z)]);
}

function lightsAt(y: number, zFront: number, zRear: number): PartSpec[] {
  return [
    part(lightGeo, headlightMat, -0.1, y, zFront),
    part(lightGeo, headlightMat, 0.1, y, zFront),
    part(lightGeo, taillightMat, -0.1, y, zRear),
    part(lightGeo, taillightMat, 0.1, y, zRear),
  ];
}

const sedanParts: PartSpec[] = [
  part(box(0.34, 0.11, 0.64), bodyMat, 0, 0.115, 0, true),
  part(box(0.28, 0.1, 0.3), glassMat, 0, 0.21, 0.05),
  ...wheels(carWheelGeo, 0.17, 0.065, [-0.19, 0.19]),
  ...lightsAt(0.12, -0.325, 0.325),
];

const suvParts: PartSpec[] = [
  part(box(0.36, 0.15, 0.6), bodyMat, 0, 0.145, 0, true),
  part(box(0.32, 0.11, 0.36), glassMat, 0, 0.28, 0.02),
  ...wheels(suvWheelGeo, 0.185, 0.075, [-0.19, 0.19]),
  ...lightsAt(0.16, -0.305, 0.305),
];

const pickupParts: PartSpec[] = [
  part(box(0.34, 0.1, 0.62), bodyMat, 0, 0.11, 0, true), // chassis
  part(box(0.3, 0.13, 0.24), bodyMat, 0, 0.22, -0.14, true), // cab
  part(box(0.26, 0.07, 0.05), glassMat, 0, 0.24, -0.01), // rear window
  part(box(0.32, 0.09, 0.3), cargoMat, 0, 0.2, 0.15), // bed
  ...wheels(carWheelGeo, 0.175, 0.065, [-0.2, 0.2]),
  ...lightsAt(0.13, -0.315, 0.315),
];

const truckParts: PartSpec[] = [
  part(box(0.36, 0.2, 0.24), bodyMat, 0, 0.21, -0.34, true), // cab
  part(box(0.3, 0.08, 0.05), glassMat, 0, 0.29, -0.24), // windshield
  part(box(0.38, 0.26, 0.56), trailerMat, 0, 0.26, 0.09), // trailer
  ...wheels(truckWheelGeo, 0.19, 0.07, [-0.34, 0.02, 0.3]),
  ...lightsAt(0.14, -0.465, 0.375),
];

const KIND_PARTS: PartSpec[][] = [sedanParts, suvParts, pickupParts, truckParts];
const KIND_COUNT = KIND_PARTS.length;

function markInstancesDirty(meshGrid: (InstancedMesh | null)[][]) {
  for (const meshes of meshGrid) {
    for (const mesh of meshes) {
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

const selectionRingGeo = new THREE.RingGeometry(0.45, 0.58, 32);
selectionRingGeo.rotateX(-Math.PI / 2);
const selectionRingMat = new THREE.MeshBasicMaterial({
  color: "#facc15",
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
});

// ─── AgentLayer ──────────────────────────────────────────────────────────────

type PathState = {
  pts: THREE.Vector3[];
  times: number[]; // arrival timestamp per waypoint (seconds, evenly spaced)
  heading: number;
};

const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const _quat = new THREE.Quaternion();
const _base = new THREE.Matrix4();
const _part = new THREE.Matrix4();

type AgentLayerProps = {
  tickRateHz: number;
};

export default function AgentLayer({ tickRateHz }: AgentLayerProps) {
  const grid = useAppStore((state) => state.grid);
  const agents = useAppStore((state) => state.agents);
  const selectedAgentId = useAppStore((state) => state.selectedAgentId);
  const setSelectedAgent = useAppStore((state) => state.setSelectedAgent);

  // meshRefs[kind][partIndex] -> InstancedMesh
  const meshRefs = useRef<(InstancedMesh | null)[][]>(
    KIND_PARTS.map((parts) => parts.map(() => null)),
  );
  const ringRef = useRef<Mesh>(null);

  const statesRef = useRef<Map<string, PathState>>(new Map());
  const orderRef = useRef<string[]>([]);
  // Per-agent slot within its kind's instanced meshes.
  const slotRef = useRef<Map<string, { kind: number; slot: number }>>(new Map());
  const kindIdsRef = useRef<string[][]>(KIND_PARTS.map(() => []));

  const tickRateRef = useRef(tickRateHz);
  useEffect(() => {
    tickRateRef.current = tickRateHz;
  }, [tickRateHz]);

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

  // ── Feed backend targets into per-agent waypoint queues ──
  // Every new waypoint gets a timestamp exactly one tick after the previous
  // one (or "now" when catching up), so playback speed is uniform even when
  // the WebSocket delivery jitters.
  const prevIdsKeyRef = useRef("");
  useEffect(() => {
    const states = statesRef.current;
    const ids: string[] = [];
    const now = nowSeconds();
    const rate = tickRateRef.current > 0 ? tickRateRef.current : 1;
    const interval = 1 / rate;

    for (const agent of worldAgents) {
      ids.push(agent.id);
      const next = new THREE.Vector3(agent.world[0], agent.world[1], agent.world[2]);
      const state = states.get(agent.id);

      if (!state) {
        states.set(agent.id, { pts: [next], times: [now], heading: agent.spawnAngle });
        continue;
      }

      const last = state.pts[state.pts.length - 1];
      const dist = last.distanceTo(next);
      if (dist < 1e-4) continue;

      if (dist > TILE_SIZE * MAX_SMOOTH_STEP_TILES || state.pts.length >= MAX_QUEUED_POINTS) {
        // Restart / teleport, or a hopelessly backed-up queue: snap.
        state.pts = [next];
        state.times = [now];
        state.heading = agent.spawnAngle;
        continue;
      }

      // If the car has been parked (red light, yield, jam), its last
      // timestamp is stale — without this bump the new segment would span
      // the whole idle time and the render position would jump most of a
      // tile the moment the car resumes (the visible "lag" at
      // intersections). Restart the clock at the current render time so
      // the pull-away plays out smoothly instead.
      const lastIdx = state.times.length - 1;
      const renderNow = now - INTERP_DELAY_TICKS * interval;
      if (state.times[lastIdx] < renderNow) {
        state.times[lastIdx] = renderNow;
      }

      state.pts.push(next);
      state.times.push(Math.max(now, state.times[lastIdx] + interval));
    }

    orderRef.current = ids;

    // Drop state for despawned agents.
    const alive = new Set(ids);
    for (const key of states.keys()) {
      if (!alive.has(key)) {
        states.delete(key);
        agentVisuals.delete(key);
      }
    }

    // Kind partition + tinted-part colors (re-applied whenever the id set
    // changes; also covers instanced meshes remounting on count changes).
    const idsKey = ids.join("|");
    if (idsKey !== prevIdsKeyRef.current) {
      prevIdsKeyRef.current = idsKey;

      const kindIds: string[][] = KIND_PARTS.map(() => []);
      const slots = slotRef.current;
      slots.clear();
      for (const id of ids) {
        const kind = kindForId(id);
        slots.set(id, { kind, slot: kindIds[kind].length });
        kindIds[kind].push(id);
      }
      kindIdsRef.current = kindIds;

      for (let kind = 0; kind < KIND_COUNT; kind += 1) {
        KIND_PARTS[kind].forEach((spec, partIdx) => {
          if (!spec.tinted) return;
          const mesh = meshRefs.current[kind][partIdx];
          if (!mesh) return;
          const list = kindIds[kind];
          for (let slot = 0; slot < list.length; slot += 1) {
            mesh.setColorAt(slot, colorForId(list[slot]));
          }
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        });
      }
    }
  }, [worldAgents]);

  const count = worldAgents.length;

  // ── Frame loop: sample timed paths, write instance matrices ──
  useFrame(() => {
    const states = statesRef.current;
    const order = orderRef.current;
    const slots = slotRef.current;
    const rate = tickRateRef.current > 0 ? tickRateRef.current : 1;
    const renderTime = nowSeconds() - INTERP_DELAY_TICKS / rate;
    // How long the corner blend needs the previous waypoint to stick around.
    const cornerMargin = CORNER_RADIUS / (TILE_SIZE * rate);

    for (let i = 0; i < order.length; i += 1) {
      const state = states.get(order[i]);
      if (!state) continue;

      const pts = state.pts;
      const times = state.times;

      if (pts.length >= 2) {
        // Arc distance at renderTime: linear in time within each segment.
        let s: number;
        if (renderTime <= times[0]) {
          s = 0;
        } else if (renderTime >= times[times.length - 1]) {
          s = pathLength(pts);
        } else {
          let k = 0;
          while (k < times.length - 2 && renderTime >= times[k + 1]) k += 1;
          s = 0;
          for (let j = 0; j < k; j += 1) {
            s += pts[j].distanceTo(pts[j + 1]);
          }
          const span = times[k + 1] - times[k];
          const frac = span > 1e-6 ? (renderTime - times[k]) / span : 1;
          s += pts[k].distanceTo(pts[k + 1]) * frac;
        }

        samplePath(pts, s, _pos, _tan);
        if (_tan.lengthSq() > 1e-6) {
          state.heading = headingFromTangent(_tan);
        }

        // Drop waypoints we are safely past (keeping the corner blend intact).
        while (pts.length > 2 && renderTime - times[1] > cornerMargin) {
          pts.shift();
          times.shift();
        }
      } else {
        _pos.copy(pts[0]);
      }

      // Publish for the follow camera.
      let visual = agentVisuals.get(order[i]);
      if (!visual) {
        visual = { pos: new THREE.Vector3(), heading: 0 };
        agentVisuals.set(order[i], visual);
      }
      visual.pos.copy(_pos);
      visual.heading = state.heading;

      const placement = slots.get(order[i]);
      if (!placement) continue;

      _quat.setFromAxisAngle(UP, state.heading);
      _base.compose(_pos, _quat, ONE);

      const parts = KIND_PARTS[placement.kind];
      const meshes = meshRefs.current[placement.kind];
      for (let p = 0; p < parts.length; p += 1) {
        const mesh = meshes[p];
        if (!mesh) continue;
        _part.multiplyMatrices(_base, parts[p].local);
        mesh.setMatrixAt(placement.slot, _part);
      }
    }

    markInstancesDirty(meshRefs.current);

    // Selection ring follows the selected car.
    const ring = ringRef.current;
    if (ring) {
      const selected = useAppStore.getState().selectedAgentId;
      const visual = selected ? agentVisuals.get(selected) : undefined;
      ring.visible = !!visual;
      if (visual) {
        ring.position.set(visual.pos.x, visual.pos.y + 0.02, visual.pos.z);
      }
    }
  });

  const handleClick = (kind: number) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (event.instanceId === undefined) return;
    const id = kindIdsRef.current[kind]?.[event.instanceId];
    if (id) {
      setSelectedAgent(id);
      // Selecting a car locks the camera above it right away.
      useAppStore.getState().setCameraMode("top");
    }
  };

  // Instance counts per kind (derived from ids, so remounts happen only when
  // the population actually changes).
  const kindCounts = useMemo(() => {
    const counts = KIND_PARTS.map(() => 0);
    for (const agent of worldAgents) counts[kindForId(agent.id)] += 1;
    return counts;
  }, [worldAgents]);

  if (!grid || count === 0) return null;

  return (
    <group>
      {KIND_PARTS.map((parts, kind) =>
        kindCounts[kind] === 0
          ? null
          : parts.map((spec, partIdx) => (
              <instancedMesh
                key={`${kind}-${partIdx}-${kindCounts[kind]}`}
                ref={(mesh: InstancedMesh | null) => {
                  meshRefs.current[kind][partIdx] = mesh;
                }}
                args={[spec.geo, spec.mat, kindCounts[kind]]}
                frustumCulled={false}
                onClick={partIdx === 0 ? handleClick(kind) : undefined}
                onPointerOver={
                  partIdx === 0
                    ? () => (document.body.style.cursor = "pointer")
                    : undefined
                }
                onPointerOut={
                  partIdx === 0
                    ? () => (document.body.style.cursor = "auto")
                    : undefined
                }
              />
            )),
      )}
      <mesh
        ref={ringRef}
        geometry={selectionRingGeo}
        material={selectionRingMat}
        visible={!!selectedAgentId}
      />
    </group>
  );
}
