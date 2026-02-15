import { useMemo } from "react";
import { useAppStore } from "../../store/useAppStore";
import { gridToWorldPosition } from "./mapGeometry";

const AGENT_HEIGHT = 0.6;
const AGENT_WIDTH = 0.45;

export default function AgentLayer() {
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
        <mesh key={agent.id} position={agent.world}>
          <boxGeometry args={[AGENT_WIDTH, AGENT_HEIGHT, AGENT_WIDTH]} />
          <meshStandardMaterial color="#ef4444" />
        </mesh>
      ))}
    </>
  );
}
