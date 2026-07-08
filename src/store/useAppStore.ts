import { create } from "zustand";
import type { Building, Grid, LightState } from "./grid";

export type CameraMode = "free" | "top" | "dynamic";

export type Agent = {
  id: string;
  x: number;
  y: number;
  heading?: number;
};

type AppState = {
  grid: Grid | null;
  agents: Agent[];
  lights: LightState[];
  buildings: Building[];
  selectedAgentId: string | null;
  cameraMode: CameraMode;
  setGrid: (grid: Grid) => void;
  setAgents: (agents: Agent[]) => void;
  applyAgentsUpdate: (agents: Agent[]) => void;
  moveAgent: (id: string, x: number, y: number) => void;
  setLights: (lights: LightState[]) => void;
  setBuildings: (buildings: Building[]) => void;
  setSelectedAgent: (id: string | null) => void;
  setCameraMode: (mode: CameraMode) => void;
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
  lights: [],
  buildings: [],
  selectedAgentId: null,
  cameraMode: "free",
  setGrid: (grid) => set({ grid }),
  setLights: (lights) => set({ lights }),
  setBuildings: (buildings) => set({ buildings }),
  setSelectedAgent: (id) => set({ selectedAgentId: id }),
  setCameraMode: (mode) => set({ cameraMode: mode }),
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
