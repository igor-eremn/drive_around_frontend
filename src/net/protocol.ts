import type { City } from "../city/types";

export type ServerState = {
  speed: number;
  paused: boolean;
  /** Percent of drivers who know where the jams are. */
  navigation: number;
  /** A trained network runs the lights, not the timer. */
  learned: boolean;
  cars: number;
  maxCars: number;
  /** What sets the second future apart, or null while there is only one. */
  split: Split | null;
};

export type Split = {
  kind: "close" | "navigation" | "lights";
  /** A link of the closed street, the percentage of drivers with navigation, or 1 for learned lights and 0 for the timer. */
  value: number;
  step: number;
  /** Trips finished before the split. */
  trips: number;
  /** Seconds waited on those trips. */
  waited: number;
};

/** 0 is the city as it is, 1 the changed one. */
export type Future = 0 | 1;

export type Jam = {
  /** Car ids, from the selected car to the one the queue starts with. */
  chain: number[];
  why: "light" | "crossing" | "yield" | "full" | "lane" | "parking" | "loop" | "moving";
  street: string;
  /** Cars standing still because of the first one. */
  held: number;
};

export type Closure = {
  id: number;
  links: number[];
  street: string;
  /** How many of the street's blocks are closed. */
  blocks: number;
  of: number;
  state: "planned" | "clearing" | "closed";
  /** Seconds from now, in city time. `ends` is -1 if it stays closed. */
  starts: number;
  ends: number;
  /** Cars that still have to leave. */
  inside: number;
};

/** What the next closure will be like. */
export type ClosurePlan = { whole: boolean; after: number; lasting: number };

export type Stats = {
  seconds: number;
  driving: number;
  waiting: number;
  trips: number;
  avgWait: number;
  /** Seconds waited on all finished trips together. */
  waited: number;
  avgSpeed: number;
  /** By link, percent of free-flow speed, or -1 if closed. */
  flow: number[];
  jam: Jam | null;
  closures: Closure[];
  /** Jams of ten cars or more. */
  bigJams: number;
};

export type CarDetail = {
  id: number;
  kind: number;
  /** Bus line, or 0. */
  line: number;
  parked: boolean;
  street: string;
  target: string;
  speed: number;
  distance: number;
  seconds: number;
  waited: number;
  route: number[];
  jam: Jam | null;
};

export type ServerMessage =
  | { type: "city"; data: City }
  | { type: "state"; data: ServerState }
  | { type: "stats"; data: { future: Future; about: Stats } }
  | { type: "car"; data: { future: Future; about: CarDetail } }
  | { type: "notice"; data: string };

export type Command = "watch" | "speed" | "paused" | "navigation" | "cars" | "restart" | "close" | "reopen" | "splitClose" | "splitNavigation" | "splitLights" | "keep";

export const Flag = { parked: 1, braking: 2, left: 4, right: 8, waiting: 16, jammed: 32 } as const;

/** Everything that moves at one simulation step. */
export type Frame = {
  future: Future;
  step: number;
  /** By junction: phase << 2 | light, where light is 0 red, 1 yellow, 2 green. */
  lights: Uint8Array;
  /** x, y, z, heading per car. */
  poses: Float32Array;
  flags: Uint8Array;
};

const HEADER = 9;

export function decodeFrame(buffer: ArrayBuffer): Frame {
  const view = new DataView(buffer);
  const junctions = view.getUint16(4, true);
  const cars = view.getUint16(6, true);
  const poses = new Float32Array(cars * 4);
  const flags = new Uint8Array(cars);
  let at = HEADER + junctions;
  for (let i = 0; i < cars; i++, at += 8) {
    poses[i * 4] = view.getInt16(at, true) / 25;
    poses[i * 4 + 1] = view.getInt16(at + 2, true) / 25;
    poses[i * 4 + 2] = view.getUint8(at + 4) / 20;
    poses[i * 4 + 3] = (view.getUint16(at + 5, true) / 65536) * Math.PI * 2;
    flags[i] = view.getUint8(at + 7);
  }
  return { future: view.getUint8(8) as Future, step: view.getUint32(0, true), lights: new Uint8Array(buffer, HEADER, junctions), poses, flags };
}
