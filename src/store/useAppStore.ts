import { create } from "zustand";
import type { Grid } from "./grid";

export type Agent = {
  id: string;
  x: number;
  y: number;
  heading?: number;
};

type AppState = {
  grid: Grid | null;
  agents: Agent[];
  setGrid: (grid: Grid) => void;
  setAgents: (agents: Agent[]) => void;
  applyAgentsUpdate: (agents: Agent[]) => void;
  moveAgent: (id: string, x: number, y: number) => void;
};

function headingFromDelta(
  dx: number,
  dy: number,
  fallbackHeading: number | undefined,
): number | undefined {
  if (dx === 0 && dy === 0) return fallbackHeading;
  return Math.atan2(-dx, dy);
}

export const useAppStore = create<AppState>((set) => ({
  grid: null,
  agents: [],
  setGrid: (grid) => set({ grid }),
  setAgents: (agents) => set({ agents }),
  applyAgentsUpdate: (incoming) =>
    set((state) => {
      const incomingById = new Map(incoming.map((agent) => [agent.id, agent]));
      const nextAgents: Agent[] = [];

      for (const existing of state.agents) {
        const updated = incomingById.get(existing.id);
        if (!updated) continue;

        const nextHeading = headingFromDelta(
          updated.x - existing.x,
          updated.y - existing.y,
          existing.heading,
        );

        nextAgents.push({
          ...existing,
          x: updated.x,
          y: updated.y,
          heading: nextHeading,
        });
        incomingById.delete(existing.id);
      }

      for (const created of incomingById.values()) {
        nextAgents.push(created);
      }

      return { agents: nextAgents };
    }),
  moveAgent: (id, x, y) =>
    set((state) => ({
      agents: state.agents.map((agent) =>
        agent.id === id ? { ...agent, x, y } : agent,
      ),
    })),
}));
