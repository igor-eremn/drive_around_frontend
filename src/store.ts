import { create } from "zustand";
import type { City } from "./city/types";
import type { Moment } from "./ui/history";
import type { CarDetail, ClosurePlan, Future, Junction, Search, ServerState, Stats } from "./net/protocol";

export type CameraMode = "free" | "chase" | "driver" | "top";

type AppState = {
  connected: boolean;
  city: City | null;
  server: ServerState | null;
  /** By future. The second is null while there is only one. */
  stats: [Stats | null, Stats | null];
  /** One entry per second, oldest first. */
  history: Moment[];
  details: [CarDetail | null, CarDetail | null];
  selected: number | null;
  /** The junction of the selected traffic light. Never set together with `selected`. */
  light: number | null;
  junctions: [Junction | null, Junction | null];
  /** The future the selected car or light was picked in. */
  future: Future;
  /** The city at night, drawn in light, or the plaster model by day. */
  night: boolean;
  /** Waiting for a click on the street to close, for real or in a second future. */
  closing: "real" | "what-if" | null;
  plan: ClosurePlan;
  /** The street control panel is open. */
  streetsOpen: boolean;
  /** Watching how routes are found, instead of the city. */
  searching: boolean;
  search: Search | null;
  notice: string | null;
  /** Looking straight down on the folded map. */
  flat: boolean;
  /** The camera, not a button, is changing `flat`. */
  tilting: boolean;
  camera: CameraMode;
  /** What the roads are coloured by: how fast they flow, or whether the compared change helped them. */
  paint: "traffic" | "gains" | null;
};

export const useApp = create<AppState>(() => ({
  connected: false,
  city: null,
  server: null,
  stats: [null, null],
  history: [],
  details: [null, null],
  selected: null,
  light: null,
  junctions: [null, null],
  future: 0,
  night: true,
  closing: null,
  plan: { whole: false, after: 0, lasting: 0 },
  streetsOpen: false,
  searching: false,
  search: null,
  notice: null,
  flat: false,
  tilting: false,
  camera: "free",
  paint: null,
}));
