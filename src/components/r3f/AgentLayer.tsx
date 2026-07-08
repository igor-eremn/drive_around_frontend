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

// ─── Car parts (instanced) ───────────────────────────────────────────────────
//
// All cars are drawn with one InstancedMesh per part. Forward is -Z so that
// rotation.y = 0 faces North, matching the heading convention above.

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

function colorForId(id: string): THREE.Color {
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

// Body color comes from instanceColor; the material color stays white.
const bodyMat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
const wheelMat = new THREE.MeshLambertMaterial({ color: "#1c1c1f" });
const glassMat = new THREE.MeshLambertMaterial({ color: "#26364a" });
const headlightMat = new THREE.MeshBasicMaterial({ color: "#ffedb0" });
const taillightMat = new THREE.MeshBasicMaterial({ color: "#e33030" });

function offsetMatrix(x: number, y: number, z: number): THREE.Matrix4 {
  return new THREE.Matrix4().makeTranslation(x, y, z);
}

const BODY_LOCAL = offsetMatrix(0, 0.115, 0);
const CABIN_LOCAL = offsetMatrix(0, 0.21, 0.05);
const WHEEL_LOCALS = [
  offsetMatrix(-0.17, 0.065, -0.19),
  offsetMatrix(0.17, 0.065, -0.19),
  offsetMatrix(-0.17, 0.065, 0.19),
  offsetMatrix(0.17, 0.065, 0.19),
];
const HEADLIGHT_LOCALS = [offsetMatrix(-0.1, 0.12, -0.325), offsetMatrix(0.1, 0.12, -0.325)];
const TAILLIGHT_LOCALS = [offsetMatrix(-0.1, 0.12, 0.325), offsetMatrix(0.1, 0.12, 0.325)];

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

  const bodyRef = useRef<InstancedMesh>(null);
  const cabinRef = useRef<InstancedMesh>(null);
  const wheelsRef = useRef<InstancedMesh>(null);
  const headRef = useRef<InstancedMesh>(null);
  const tailRef = useRef<InstancedMesh>(null);
  const ringRef = useRef<Mesh>(null);

  const statesRef = useRef<Map<string, PathState>>(new Map());
  const orderRef = useRef<string[]>([]);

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

      state.pts.push(next);
      state.times.push(Math.max(now, state.times[state.times.length - 1] + interval));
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

    // Per-agent body colors (re-applied whenever the id set changes; also
    // covers the instanced mesh remounting on count changes).
    const idsKey = ids.join("|");
    const body = bodyRef.current;
    if (body && idsKey !== prevIdsKeyRef.current) {
      prevIdsKeyRef.current = idsKey;
      for (let i = 0; i < ids.length; i += 1) {
        body.setColorAt(i, colorForId(ids[i]));
      }
      if (body.instanceColor) body.instanceColor.needsUpdate = true;
    }
  }, [worldAgents]);

  const count = worldAgents.length;

  // ── Frame loop: sample timed paths, write instance matrices ──
  useFrame(() => {
    const body = bodyRef.current;
    const cabin = cabinRef.current;
    const wheels = wheelsRef.current;
    const head = headRef.current;
    const tail = tailRef.current;
    if (!body || !cabin || !wheels || !head || !tail) return;

    const states = statesRef.current;
    const order = orderRef.current;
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

      _quat.setFromAxisAngle(UP, state.heading);
      _base.compose(_pos, _quat, ONE);

      _part.multiplyMatrices(_base, BODY_LOCAL);
      body.setMatrixAt(i, _part);
      _part.multiplyMatrices(_base, CABIN_LOCAL);
      cabin.setMatrixAt(i, _part);
      for (let w = 0; w < 4; w += 1) {
        _part.multiplyMatrices(_base, WHEEL_LOCALS[w]);
        wheels.setMatrixAt(i * 4 + w, _part);
      }
      for (let l = 0; l < 2; l += 1) {
        _part.multiplyMatrices(_base, HEADLIGHT_LOCALS[l]);
        head.setMatrixAt(i * 2 + l, _part);
        _part.multiplyMatrices(_base, TAILLIGHT_LOCALS[l]);
        tail.setMatrixAt(i * 2 + l, _part);
      }
    }

    body.instanceMatrix.needsUpdate = true;
    cabin.instanceMatrix.needsUpdate = true;
    wheels.instanceMatrix.needsUpdate = true;
    head.instanceMatrix.needsUpdate = true;
    tail.instanceMatrix.needsUpdate = true;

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

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (event.instanceId === undefined) return;
    const id = orderRef.current[event.instanceId];
    if (id) {
      setSelectedAgent(id);
      // Selecting a car locks the camera above it right away.
      useAppStore.getState().setCameraMode("top");
    }
  };

  if (!grid || count === 0) return null;

  return (
    <group>
      <instancedMesh
        key={`body-${count}`}
        ref={bodyRef}
        args={[bodyGeo, bodyMat, count]}
        frustumCulled={false}
        onClick={handleClick}
        onPointerOver={() => (document.body.style.cursor = "pointer")}
        onPointerOut={() => (document.body.style.cursor = "auto")}
      />
      <instancedMesh
        key={`cabin-${count}`}
        ref={cabinRef}
        args={[cabinGeo, glassMat, count]}
        frustumCulled={false}
      />
      <instancedMesh
        key={`wheels-${count}`}
        ref={wheelsRef}
        args={[wheelGeo, wheelMat, count * 4]}
        frustumCulled={false}
      />
      <instancedMesh
        key={`head-${count}`}
        ref={headRef}
        args={[lightGeo, headlightMat, count * 2]}
        frustumCulled={false}
      />
      <instancedMesh
        key={`tail-${count}`}
        ref={tailRef}
        args={[lightGeo, taillightMat, count * 2]}
        frustumCulled={false}
      />
      <mesh
        ref={ringRef}
        geometry={selectionRingGeo}
        material={selectionRingMat}
        visible={!!selectedAgentId}
      />
    </group>
  );
}
