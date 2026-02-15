import { create } from "zustand";
import type { Grid } from "./grid";

export type Agent = {
  id: string;
  x: number;
  y: number;
};

type AppState = {
  grid: Grid | null;
  agents: Agent[];
  setGrid: (grid: Grid) => void;
  setAgents: (agents: Agent[]) => void;
  moveAgent: (id: string, x: number, y: number) => void;
};

export const useAppStore = create<AppState>((set) => ({
  grid: null,
  agents: [{ id: "agent-1", x: 1, y: 1 }],
  setGrid: (grid) => set({ grid }),
  setAgents: (agents) => set({ agents }),
  moveAgent: (id, x, y) =>
    set((state) => ({
      agents: state.agents.map((agent) =>
        agent.id === id ? { ...agent, x, y } : agent,
      ),
    })),
}));
