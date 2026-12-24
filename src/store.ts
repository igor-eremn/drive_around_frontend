import { create } from "zustand";
import type { City } from "./city/types";
import type { CarDetail, ServerState, Stats } from "./net/protocol";

export type CameraMode = "free" | "chase" | "top";

type AppState = {
  connected: boolean;
  city: City | null;
  server: ServerState | null;
  stats: Stats | null;
  detail: CarDetail | null;
  selected: number | null;
  camera: CameraMode;
  showTraffic: boolean;
};

export const useApp = create<AppState>(() => ({
  connected: false,
  city: null,
  server: null,
  stats: null,
  detail: null,
  selected: null,
  camera: "free",
  showTraffic: false,
}));
