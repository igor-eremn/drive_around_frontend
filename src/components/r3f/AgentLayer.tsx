import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Mesh } from "three";
import { useAppStore } from "../../store/useAppStore";
import { TILE_SIZE, gridToWorldPosition } from "./mapGeometry";

const AGENT_HEIGHT = 0.6;
const AGENT_WIDTH = 0.45;
const MAX_SMOOTH_STEP_TILES = 1.25;

type AgentMeshProps = {
  id: string;
  target: [number, number, number];
  tickRateHz: number;
};

function AgentMesh({ id, target, tickRateHz }: AgentMeshProps) {
  const meshRef = useRef<Mesh>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (!meshRef.current) return;
    if (initializedRef.current) return;

    meshRef.current.position.set(target[0], target[1], target[2]);
    initializedRef.current = true;
  }, [target]);

  useFrame((_, delta) => {
    if (!meshRef.current) return;

    const pos = meshRef.current.position;
    const dx = target[0] - pos.x;
    const dy = target[1] - pos.y;
    const dz = target[2] - pos.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    // If target jumped far (e.g. reconnect/restart), snap immediately.
    if (dist > TILE_SIZE * MAX_SMOOTH_STEP_TILES) {
      pos.set(target[0], target[1], target[2]);
      return;
    }

    if (dist < 0.0001) {
      pos.set(target[0], target[1], target[2]);
      return;
    }

    const safeRate = tickRateHz > 0 ? tickRateHz : 1;
    const smoothTime = 1 / safeRate;
    const step = (TILE_SIZE / smoothTime) * delta;

    if (step >= dist) {
      pos.set(target[0], target[1], target[2]);
      return;
    }

    const scale = step / dist;
    pos.set(pos.x + dx * scale, pos.y + dy * scale, pos.z + dz * scale);
  });

  return (
    <mesh ref={meshRef} name={id}>
      <boxGeometry args={[AGENT_WIDTH, AGENT_HEIGHT, AGENT_WIDTH]} />
      <meshStandardMaterial color="#ef4444" />
    </mesh>
  );
}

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
      .map((agent) => ({
        ...agent,
        world: gridToWorldPosition(grid, agent.x, agent.y, 1, AGENT_HEIGHT),
      }));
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
        />
      ))}
    </>
  );
}
