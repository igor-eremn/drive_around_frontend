import type { City } from "../city/types";

export type ServerState = {
  speed: number;
  paused: boolean;
  /** Percent of drivers who know where the jams are. */
  navigation: number;
  /** A trained network runs the lights, not the timer. */
  learned: boolean;
  rain: boolean;
  rush: boolean;
  /** Per hour of city time, except during a comparison. */
  crashes: number;
  cars: number;
  maxCars: number;
  /** What sets the second future apart, or null while there is only one. */
  split: Split | null;
};

export type Split = {
  kind: "close" | "lights" | "training";
  /** A link of the closed street, or 1 for learned lights and 0 for the timer. */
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
  why: "light" | "crossing" | "yield" | "full" | "lane" | "parking" | "crash" | "loop" | "moving";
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

export type Crash = {
  /** The car in front. */
  car: number;
  street: string;
  x: number;
  y: number;
  z: number;
  /** The ambulance or police car on its way, or -1 while none is free. */
  helper: number;
  arrived: boolean;
  seconds: number;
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
  /** By link, seconds all cars together have stood there since the start. */
  stood: number[];
  /** By car, finished trips. */
  finished: number[];
  jam: Jam | null;
  closures: Closure[];
  /** Jams of ten cars or more. */
  bigJams: number;
  crashes: Crash[];
  rush: Rush | null;
};

/** The rush hour: commuters drive downtown, and once they are there, home. */
export type Rush = {
  to: "work" | "home";
  /** Commuters who have arrived, of all. */
  there: number;
  all: number;
  /** Seconds the way before this one took, or 0. */
  took: number;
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
  /** Until it arrives or, if parked, leaves. -1 if it waits for the next rush. */
  seconds: number;
  waited: number;
  route: number[];
  /** By point of the route: percent of the free speed there. */
  flow: number[];
  jam: Jam | null;
  crashed: boolean;
  /** On its way to a crash, or there. */
  siren: boolean;
  /** It makes room for a siren. */
  aside: boolean;
  /** Trips so far. The same number in the other future means the same trip. */
  finished: number;
};

/** What a light sees on the streets that get green together. */
export type Crowd = {
  street: string;
  /** Cars within 80 m. */
  near: number;
  standing: number;
  /** Seconds the longest has stood here. */
  longest: number;
  /** Percent of the room behind the junction that is taken. */
  ahead: number;
};

export type Junction = {
  id: number;
  /** The crowd whose turn it is. */
  phase: 0 | 1;
  /** Or it is just changing to the other one. */
  green: boolean;
  since: number;
  crowds: [Crowd, Crowd];
  /** What it wants now, or while it changes, why it did. */
  decision: {
    switch: boolean;
    why: "new" | "siren" | "limit" | "clock" | "near" | "soon" | "network" | "";
    /** Of staying and of changing, if the network decides. */
    costs: [number, number];
    /** Seconds until the timer changes it. */
    left: number;
  };
};

/** How one method looked for a way through the city. */
export type Run = {
  method: "astar" | "dijkstra" | "bfs" | "dfs";
  /** The link it looked at and the one it came from, or -1, step by step. */
  visits: number[];
  path: number[];
  /** To drive it in the traffic at that moment. */
  seconds: number;
  /** The search really took. */
  micros: number;
};

export type Search = { start: number; goal: number; runs: Run[] };

export type ServerMessage =
  | { type: "city"; data: City }
  | { type: "state"; data: ServerState }
  | { type: "stats"; data: { future: Future; about: Stats } }
  | { type: "car"; data: { future: Future; about: CarDetail } }
  | { type: "junction"; data: { future: Future; about: Junction } }
  | { type: "search"; data: Search }
  | { type: "notice"; data: string };

export type Command = "watch" | "watchLight" | "speed" | "paused" | "navigation" | "cars" | "restart" | "close" | "reopen" | "splitClose" | "splitLights" | "splitTraining" | "lights" | "keep" | "crash" | "crashes" | "rain" | "rush" | "search";

export const Flag = { parked: 1, braking: 2, left: 4, right: 8, waiting: 16, jammed: 32, crashed: 64, siren: 128 } as const;

/** Parked in a garage: a parked car doesn't brake otherwise. */
export const inGarage = (flags: number) => (flags & 3) === 3;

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
  for (let i = 0; i < cars; i++, at += 13) {
    poses[i * 4] = view.getFloat32(at, true);
    poses[i * 4 + 1] = view.getFloat32(at + 4, true);
    poses[i * 4 + 2] = view.getUint16(at + 8, true) / 1000;
    poses[i * 4 + 3] = (view.getUint16(at + 10, true) / 65536) * Math.PI * 2;
    flags[i] = view.getUint8(at + 12);
  }
  return { future: view.getUint8(8) as Future, step: view.getUint32(0, true), lights: new Uint8Array(buffer, HEADER, junctions), poses, flags };
}
