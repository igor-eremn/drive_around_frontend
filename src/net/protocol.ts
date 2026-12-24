import type { City } from "../city/types";

export type ServerState = {
  speed: number;
  paused: boolean;
  trafficAware: boolean;
  cars: number;
  maxCars: number;
};

export type Stats = {
  seconds: number;
  driving: number;
  waiting: number;
  trips: number;
  avgWait: number;
  avgSpeed: number;
  flow: number[];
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
};

export type ServerMessage =
  | { type: "city"; data: City }
  | { type: "state"; data: ServerState }
  | { type: "stats"; data: Stats }
  | { type: "car"; data: CarDetail };

export type Command = "watch" | "speed" | "paused" | "trafficAware" | "cars" | "restart";

export const Flag = { parked: 1, braking: 2, left: 4, right: 8, waiting: 16 } as const;

/** Everything that moves at one simulation step. */
export type Frame = {
  step: number;
  /** By junction: phase << 2 | light, where light is 0 red, 1 yellow, 2 green. */
  lights: Uint8Array;
  /** x, y, z, heading per car. */
  poses: Float32Array;
  flags: Uint8Array;
};

export function decodeFrame(buffer: ArrayBuffer): Frame {
  const view = new DataView(buffer);
  const junctions = view.getUint16(4, true);
  const cars = view.getUint16(6, true);
  const poses = new Float32Array(cars * 4);
  const flags = new Uint8Array(cars);
  let at = 8 + junctions;
  for (let i = 0; i < cars; i++, at += 8) {
    poses[i * 4] = view.getInt16(at, true) / 25;
    poses[i * 4 + 1] = view.getInt16(at + 2, true) / 25;
    poses[i * 4 + 2] = view.getUint8(at + 4) / 20;
    poses[i * 4 + 3] = (view.getUint16(at + 5, true) / 65536) * Math.PI * 2;
    flags[i] = view.getUint8(at + 7);
  }
  return { step: view.getUint32(0, true), lights: new Uint8Array(buffer, 8, junctions), poses, flags };
}
