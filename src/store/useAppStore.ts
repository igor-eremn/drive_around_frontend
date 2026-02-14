import { create } from "zustand";
import { createInitialGrid, type Grid } from "./grid";

type AppState = {
  grid: Grid;
};

export const useAppStore = create<AppState>(() => ({
  grid: createInitialGrid(),
}));
