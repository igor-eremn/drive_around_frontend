import type { Mode } from "./mixedCity.ts";

export const WIDTH = 128; // junctions along each side of the city
export const BLOCK = 120; // metres between two junctions
export const SIZE = WIDTH * BLOCK;
export const SHARE = 200_000; // the most cars one language can have
export const CARS_EACH = 40_000; // when every language has equally many

export const LANGUAGES = [
  { name: "Go", color: "#45c4ff" },
  { name: "Blood", color: "#ff3a4f" },
  { name: "JavaScript", color: "#ffd02e" },
];

/** The time every language has per step in the test, in ms. */
export const LIMIT = 1;

/** speed: times real time, 0 is paused. budget: ms of thinking per step. */
export type Settings = { mode: Mode; budget: number; speed: number };

/** ms: thinking time per step. decides: seconds between two decisions for the same car. full: it reached its limit in the test. */
export type TeamUpdate = { cars: Float32Array<ArrayBuffer>; count: number; ms: number; decides: number; bumps: number; full: boolean };
export type Update = { teams: TeamUpdate[] } | { error: string };
