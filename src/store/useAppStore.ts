import { create } from "zustand";
import type { Building, Grid, LightState } from "./grid";

export type CameraMode = "free" | "top" | "dynamic";

export type Agent = {
  id: string;
  x: number;
  y: number;
  state?: "driving" | "parking";
  // 0..1 while state === "parking"; absent while driving.
  parkProgress?: number;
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
  // Headings are derived in AgentLayer from the movement path; the parsed
  // payload can be stored as-is (runs every tick — keep it allocation-free).
  applyAgentsUpdate: (incoming) => set({ agents: incoming }),
  moveAgent: (id, x, y) =>
    set((state) => ({
      agents: state.agents.map((agent) =>
        agent.id === id ? { ...agent, x, y } : agent,
      ),
    })),
}));
