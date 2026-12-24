// The static city as the backend sends it. Points are flat [x, y, z, ...]
// lists in metres: x east, y south, z up.

export type RoadClass = "street" | "avenue" | "boulevard" | "ring" | "highway" | "ramp";

export type Road = {
  name: string;
  class: RoadClass;
  path: number[];
  halfWidth: number;
  median: number;
  fwd: number;
  back: number;
  parking: boolean;
};

export type Link = { road: number; node: number; phase: number; path: number[]; width: number; turns: number[] };
export type Junction = { id: number; outline: number[]; signal: boolean };
export type Area = { kind: "pavement" | "park" | "plaza"; outline: number[] };
export type Building = [x: number, y: number, w: number, d: number, angle: number, floors: number, style: number];

export type Landmark = {
  kind: "stadium" | "church" | "pond" | "wheel" | "fountain";
  x: number;
  y: number;
  angle: number;
  radius: number;
};
export type Place = [x: number, y: number, heading: number];

export type City = {
  river: { path: number[]; width: number };
  junctions: Junction[];
  roads: Road[];
  links: Link[];
  areas: Area[];
  buildings: Building[];
  landmarks: Landmark[];
  spots: Place[];
  stops: Place[];
  kinds: number[];
};
