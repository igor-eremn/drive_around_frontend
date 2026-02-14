import { create } from "zustand";
import type { Grid } from "./grid";

type AppState = {
  grid: Grid | null;
  setGrid: (grid: Grid) => void;
};

export const useAppStore = create<AppState>((set) => ({
  grid: null,
  setGrid: (grid) => set({ grid }),
}));
