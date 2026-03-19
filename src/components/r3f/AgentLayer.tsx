import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Mesh } from "three";
import { useAppStore } from "../../store/useAppStore";
import type { TileDir } from "../../store/grid";
import { TILE_SIZE, gridToWorldPosition } from "./mapGeometry";

const AGENT_HEIGHT = 0.18;
const AGENT_WIDTH = 0.38;
const AGENT_LENGTH = 0.68;
const MAX_SMOOTH_STEP_TILES = 1.25;

// How fast agents rotate toward their target angle (exponential smooth).
// Higher = snappier, lower = more sluggish.
const ROTATION_SMOOTH = 10;

const DIR_CLOCKWISE: TileDir[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const STEP_ANGLE = -Math.PI / 4;
const RESET_ANGLE_STEP_TILES = 1;

/** Absolute angle for the very first sighting of an agent. */
function dirToInitialAngle(dir: TileDir): number {
  const index = DIR_CLOCKWISE.indexOf(dir);
  if (index < 0) return 0;
  return index * STEP_ANGLE;
}

/** Shortest delta (radians) from prev → next walking the 8-dir ring. */
function dirDeltaAngle(prev: TileDir, next: TileDir): number {
  const prevIndex = DIR_CLOCKWISE.indexOf(prev);
  const nextIndex = DIR_CLOCKWISE.indexOf(next);
  if (prevIndex < 0 || nextIndex < 0) return 0;

  let diff = nextIndex - prevIndex;
  if (diff > 4) diff -= 8;
  if (diff < -4) diff += 8;

  return diff * STEP_ANGLE;
}

function normalizeAngle(angle: number): number {
  let normalized = angle % (Math.PI * 2);
  if (normalized <= -Math.PI) normalized += Math.PI * 2;
  if (normalized > Math.PI) normalized -= Math.PI * 2;
  return normalized;
}

// ─── Car Geometry ─────────────────────────────────────────────────────────────

/**
 * Top-down car silhouette extruded vertically.
 *
 * Shape is drawn in XY with Y+ = forward (hood).
 * After rotateX(+π/2) the tip ends up at +Z (toward camera).
 * After rotateY(π) the tip flips to -Z so that rotation.y=0 → facing North (-Z).
 *
 * Angle convention (same as before):
 *   N=0, NE=-π/4, E=-π/2, SE=-3π/4, S=±π, SW=+3π/4, W=+π/2, NW=+π/4
 */
function useCarGeometry(): THREE.BufferGeometry {
  return useMemo(() => {
    const hw = AGENT_WIDTH / 2;
    const hl = AGENT_LENGTH / 2;

    const shape = new THREE.Shape();
    shape.moveTo(0, hl);                    // front hood tip
    shape.lineTo(-hw * 0.55, hl * 0.65);   // windshield left
    shape.lineTo(-hw, hl * 0.2);           // widest front-left
    shape.lineTo(-hw, -hl * 0.42);         // body left
    shape.lineTo(-hw * 0.75, -hl);         // rear left corner
    shape.lineTo(hw * 0.75, -hl);          // rear right corner
    shape.lineTo(hw, -hl * 0.42);          // body right
    shape.lineTo(hw, hl * 0.2);            // widest front-right
    shape.lineTo(hw * 0.55, hl * 0.65);    // windshield right
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: AGENT_HEIGHT,
      bevelEnabled: false,
    });

    // Centre the extrusion so it sits at y=0
    geo.translate(0, 0, -AGENT_HEIGHT / 2);

    // rotateX(+π/2): shape Y → +Z (tip ends up at +Z, toward camera)
    geo.rotateX(Math.PI / 2);

    // rotateY(π): flip so tip is at -Z → rotation.y=0 now means "facing North"
    geo.rotateY(Math.PI);

    geo.computeVertexNormals();
    return geo;
  }, []);
}

// ─── AgentMesh ───────────────────────────────────────────────────────────────

type AgentMeshProps = {
  id: string;
  target: [number, number, number];
  tickRateHz: number;
  angle: number;
};

function AgentMesh({ id, target, tickRateHz, angle }: AgentMeshProps) {
  const meshRef = useRef<Mesh>(null);
  const initializedRef = useRef(false);
  const carGeo = useCarGeometry();

  useEffect(() => {
    if (!meshRef.current) return;
    if (initializedRef.current) return;

    meshRef.current.position.set(target[0], target[1], target[2]);
    meshRef.current.rotation.y = angle;
    initializedRef.current = true;
  }, [target, angle]);

  useFrame((_, delta) => {
    if (!meshRef.current) return;

    const mesh = meshRef.current;
    const pos = mesh.position;

    // ── Position interpolation ───────────────────────────────────────────
    const dx = target[0] - pos.x;
    const dy = target[1] - pos.y;
    const dz = target[2] - pos.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (dist > TILE_SIZE * MAX_SMOOTH_STEP_TILES) {
      pos.set(target[0], target[1], target[2]);
    } else if (dist < 0.0001) {
      pos.set(target[0], target[1], target[2]);
    } else {
      const safeRate = tickRateHz > 0 ? tickRateHz : 1;
      const smoothTime = 1 / safeRate;
      const step = (TILE_SIZE / smoothTime) * delta;

      if (step >= dist) {
        pos.set(target[0], target[1], target[2]);
      } else {
        const scale = step / dist;
        pos.set(pos.x + dx * scale, pos.y + dy * scale, pos.z + dz * scale);
      }
    }

    // ── Rotation interpolation (exponential smooth) ───────────────────────
    const current = normalizeAngle(mesh.rotation.y);
    const targetAngle = normalizeAngle(angle);

    // Shortest angular difference
    const diff = Math.atan2(
      Math.sin(targetAngle - current),
      Math.cos(targetAngle - current),
    );

    const smoothFactor = 1 - Math.exp(-ROTATION_SMOOTH * delta);
    mesh.rotation.y = normalizeAngle(current + diff * smoothFactor);
  });

  return (
    <mesh ref={meshRef} name={id} geometry={carGeo} rotation={[0, angle, 0]}>
      <meshStandardMaterial color="#ef4444" />
    </mesh>
  );
}

// ─── AgentLayer ──────────────────────────────────────────────────────────────

type TrackedAgent = {
  dir: TileDir;
  angle: number;
  x: number;
  y: number;
};

type WorldAgent = {
  id: string;
  world: [number, number, number];
  angle: number;
};

type AgentLayerProps = {
  tickRateHz: number;
};

export default function AgentLayer({ tickRateHz }: AgentLayerProps) {
  const grid = useAppStore((state) => state.grid);
  const agents = useAppStore((state) => state.agents);

  const trackingRef = useRef<Map<string, TrackedAgent>>(new Map());
  const [worldAgents, setWorldAgents] = useState<WorldAgent[]>([]);

  useEffect(() => {
    if (!grid) {
      return;
    }

    const tracking = trackingRef.current;

    const result = agents
      .filter(
        (agent) =>
          agent.x >= 0 &&
          agent.x < grid.width &&
          agent.y >= 0 &&
          agent.y < grid.height,
      )
      .map((agent) => {
        const tileDir = grid.tiles[agent.y][agent.x]?.dir;
        const prev = tracking.get(agent.id);

        let angle = prev?.angle ?? 0;

        if (tileDir) {
          const jumpedFar =
            !!prev &&
            (Math.abs(agent.x - prev.x) > RESET_ANGLE_STEP_TILES ||
              Math.abs(agent.y - prev.y) > RESET_ANGLE_STEP_TILES);

          if (!prev || jumpedFar) {
            // ── First sighting / restart jump: seed from tile direction ──
            angle = dirToInitialAngle(tileDir);
          } else if (prev.dir !== tileDir) {
            // ── Subsequent: accumulate delta ─────────────────────────
            const delta = dirDeltaAngle(prev.dir, tileDir);
            angle = normalizeAngle(prev.angle + delta);
          }

          tracking.set(agent.id, { dir: tileDir, angle, x: agent.x, y: agent.y });
        } else if (prev) {
          tracking.set(agent.id, { ...prev, x: agent.x, y: agent.y });
        }

        return {
          id: agent.id,
          world: gridToWorldPosition(grid, agent.x, agent.y, 1, AGENT_HEIGHT),
          angle,
        };
      });

    // Clean up stale entries
    const currentIds = new Set(agents.map((a) => a.id));
    for (const key of tracking.keys()) {
      if (!currentIds.has(key)) {
        tracking.delete(key);
      }
    }

    setWorldAgents(result);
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
          angle={agent.angle}
        />
      ))}
    </>
  );
}
