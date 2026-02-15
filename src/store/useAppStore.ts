import { create } from "zustand";
import type { Grid } from "./grid";

export type Agent = {
  id: string;
  x: number;
  y: number;
  dir?: "up" | "right" | "down" | "left";
};

type AppState = {
  grid: Grid | null;
  agents: Agent[];
  setGrid: (grid: Grid) => void;
  setAgents: (agents: Agent[]) => void;
  applyAgentsUpdate: (agents: Agent[]) => void;
  moveAgent: (id: string, x: number, y: number) => void;
};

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
        nextAgents.push({
          ...existing,
          x: updated.x,
          y: updated.y,
          dir: updated.dir,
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
