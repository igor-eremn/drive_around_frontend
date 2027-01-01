import type * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BLACK, both, CarBody, GLASS, PAINT, slab, tube, wheel, type BodySpec, type CabinSpec } from "./carBody";
import { MeshBuilder } from "./meshBuilder";

// Bodies point along +x with their center at the origin. White parts take the
// instance's paint colour; other parts keep theirs.

export type CarShape = { name: string; length: number; width: number; paint: string[] };

// Strong paint: in a white model, the cars are what you should see. No car is
// the red of a jam.
const paint = { orange: "#f26a1b", blue: "#1b53d9", black: "#24262b", teal: "#0a9a8c", yellow: "#ffbe0b", violet: "#7b3fc4", sky: "#2fa4e7" };
const everyday = [paint.orange, paint.blue, paint.black, paint.teal, paint.sky, paint.violet, paint.black];

/** In the backend's order, with the lengths from its sim/car.go. */
export const carShapes: CarShape[] = [
  { name: "Sedan", length: 4.4, width: 1.85, paint: everyday },
  { name: "SUV", length: 4.7, width: 1.95, paint: everyday },
  { name: "Van", length: 5.2, width: 2.0, paint: [paint.blue, paint.black, paint.sky, paint.orange] },
  { name: "Truck", length: 6.8, width: 2.3, paint: [paint.orange, paint.blue, paint.black, paint.teal] },
  { name: "Hatchback", length: 3.9, width: 1.78, paint: [paint.sky, paint.orange, paint.teal, paint.black, paint.violet] },
  { name: "Pickup", length: 5.4, width: 2.0, paint: [paint.black, paint.teal, paint.orange] },
  { name: "Sports car", length: 4.3, width: 1.9, paint: [paint.orange, paint.blue, paint.black, paint.teal] },
  { name: "Taxi", length: 4.5, width: 1.85, paint: [paint.yellow] },
  { name: "Motorbike", length: 2.2, width: 0.75, paint: [paint.orange, paint.blue, paint.black, paint.teal] },
  { name: "Bus", length: 11, width: 2.55, paint: [paint.orange] },
  { name: "Ambulance", length: 5.8, width: 2.1, paint: ["#f7f6f2"] },
  { name: "Police car", length: 4.6, width: 1.88, paint: ["#f7f6f2"] },
];
export const MOTORBIKE = 8;
/** Where the flashing lights are, by kind. */
export const BEACONS: Record<number, { x: number; height: number; apart: number }> = { 10: { x: 0.6, height: 2.62, apart: 0.55 }, 11: { x: -0.2, height: 1.58, apart: 0.27 } };


const LAMP = "#fff3da";
const CHROME = "#9aa0a8";
const PLATE = "#e9e6da";
const RED = "#8f1512"; // the lamp behind the light
const BLUE = "#1b53d9";
const ORANGE = "#f26a1b";

type Look = { body: Omit<BodySpec, "back" | "front" | "width">; cabin: CabinSpec; doors: [number, number][]; lamp: [y0: number, y1: number]; tail: [y0: number, y1: number]; mirror: number };

const sedan: Look = {
  body: { low: 0.2, radius: 0.33, axles: [-1.33, 1.36], top: [[-2.2, 0.84], [-1.95, 0.94], [-1.2, 0.95], [0, 0.93], [1, 0.9], [1.75, 0.79], [2.2, 0.62]] },
  cabin: { at: [-1.75, -0.8, 0.32, 1.16], height: 1.42, foot: 0.79, roof: 0.6, windows: [[-1.22, -0.2, -0.82, -0.2], [-0.11, 0.86, -0.11, 0.25]] },
  doors: [[-1.02, -0.16], [-0.16, 0.92]],
  lamp: [0.55, 0.67],
  tail: [0.62, 0.8],
  mirror: 0.72,
};

/** The cars that are one body with a cabin on top. */
const looks: Record<string, Look> = {
  Sedan: sedan,
  Taxi: sedan,
  "Police car": sedan,
  Hatchback: {
    body: { low: 0.2, radius: 0.32, axles: [-1.23, 1.2], round: 0.45, top: [[-1.95, 0.88], [-1.7, 0.96], [0, 0.94], [0.85, 0.91], [1.5, 0.81], [1.95, 0.64]] },
    cabin: { at: [-1.9, -1.45, 0.2, 1], height: 1.5, foot: 0.77, roof: 0.6, windows: [[-1.45, -0.36, -1.3, -0.36], [-0.27, 0.72, -0.27, 0.13]] },
    doors: [[-0.32, 0.78]],
    lamp: [0.56, 0.7],
    tail: [0.68, 0.88],
    mirror: 0.58,
  },
  SUV: {
    body: { low: 0.3, radius: 0.39, axles: [-1.43, 1.44], top: [[-2.35, 0.98], [-2.1, 1.08], [0, 1.07], [1.05, 1.04], [1.95, 0.97], [2.35, 0.8]] },
    cabin: { at: [-2.26, -1.95, 0.3, 1.1], height: 1.72, foot: 0.84, roof: 0.69, windows: [[-1.98, -1.18, -1.86, -1.18], [-1.09, -0.24, -1.09, -0.24], [-0.15, 0.82, -0.15, 0.24]] },
    doors: [[-1.13, -0.2], [-0.2, 0.86]],
    lamp: [0.72, 0.84],
    tail: [0.78, 1],
    mirror: 0.66,
  },
  "Sports car": {
    body: { low: 0.14, radius: 0.35, axles: [-1.3, 1.32], round: 0.7, tip: 0.26, top: [[-2.15, 0.76], [-1.75, 0.86], [-1.2, 0.86], [-0.3, 0.76], [0.8, 0.77], [1.32, 0.81], [1.72, 0.7], [2.15, 0.46]] },
    cabin: { at: [-1.62, -0.5, 0.02, 0.98], height: 1.17, foot: 0.76, roof: 0.52, windows: [[-0.72, 0.62, -0.46, -0.02]] },
    doors: [[-0.55, 0.68]],
    lamp: [0.47, 0.55],
    tail: [0.62, 0.7],
    mirror: 0.5,
  },
  Pickup: {
    body: { low: 0.38, radius: 0.42, axles: [-1.65, 1.72], round: 0.4, tip: 0.13, top: [[-2.7, 1.04], [-2.5, 1.08], [1.35, 1.08], [2.3, 1.02], [2.7, 0.86]] },
    cabin: { at: [-0.86, -0.74, 0.7, 1.4], height: 1.8, foot: 0.87, roof: 0.72, windows: [[-0.7, 0, -0.62, 0], [0.09, 1.12, 0.09, 0.64]] },
    doors: [[-0.76, 0.045], [0.045, 1.16]],
    lamp: [0.76, 0.92],
    tail: [0.72, 1],
    mirror: 0.94,
  },
  Van: {
    body: { low: 0.26, radius: 0.36, axles: [-1.6, 1.7], round: 0.4, tip: 0.14, top: [[-2.6, 1.08], [-2.4, 1.1], [1.6, 1.1], [2.2, 0.98], [2.6, 0.74]] },
    cabin: { at: [-2.585, -2.52, 1.05, 2.02], height: 2.08, foot: 0.9, roof: 0.78, windows: [[0.42, 1.66, 0.42, 1]], closed: true },
    doors: [[0.36, 1.72]],
    lamp: [0.64, 0.84],
    tail: [0.76, 1.06],
    mirror: 1.5,
  },
};

/** How high the tail lights are, and how far out: by kind, for the lamps that light up. */
export const tailLights = carShapes.map(({ name, width }) => {
  const look = looks[name];
  if (look) return { height: (look.tail[0] + look.tail[1]) / 2, out: width * (0.5 - (look.body.tip ?? 0.2) / 2) - 0.21 };
  return { height: { Truck: 0.68, Bus: 0.95, Ambulance: 0.75 }[name] ?? 0.72, out: width / 2 - 0.24 };
});

/** One car. `fine` is for close up; the other one is much lighter and looks the same from afar. */
export function buildCar(kind: number, fine: boolean): THREE.BufferGeometry {
  const m = new MeshBuilder(true);
  const { name, length, width } = carShapes[kind];
  const ends = { back: -length / 2, front: length / 2, width };
  const look = looks[name];
  if (look) {
    const body = new CarBody(m, { ...look.body, ...ends }, fine);
    body.cabin(look.cabin);
    body.wheels(name === "Taxi" || name === "Police car" ? "#6f757d" : undefined);
    for (const [x0, x1] of look.doors) body.door(x0, x1);
    body.lid(look.cabin.at[3] + 0.06, ends.front - 0.06);
    if (!look.cabin.closed && name !== "Pickup" && look.cabin.at[0] - ends.back > 0.3) body.lid(ends.back + 0.06, look.cabin.at[0] - 0.05);
    dress(m, body, look, ends, fine);
    extras(m, name, body, ends, fine);
  } else if (kind === MOTORBIKE) motorbike(m, fine);
  else if (name === "Truck") truck(m, ends, fine);
  else if (name === "Ambulance") ambulance(m, ends, fine);
  else bus(m, ends, fine);
  return toCreasedNormals(m.build(), 0.62);
}

type Ends = { back: number; front: number; width: number };

/** Lamps, grille, bumpers, mirrors and plates. */
function dress(m: MeshBuilder, body: CarBody, { body: { low }, lamp, tail, mirror }: Look, { back, front }: Ends, fine: boolean) {
  const { tip } = body;
  m.marked(2.4, () => {
    body.patch(front - 0.3, front, lamp[0], lamp[1], LAMP, 0.03);
    body.face("front", tip - 0.24, tip, lamp[0], lamp[1], LAMP);
  });
  m.marked(0.35, () => {
    body.patch(back, back + 0.24, tail[0], tail[1], RED);
    body.face("back", tip - 0.3, tip, tail[0], tail[1], RED);
  });
  body.face("front", 0, tip - 0.28, lamp[0] - 0.04, lamp[1] - 0.01, BLACK); // grille
  body.face("front", 0, tip - 0.12, low + 0.06, low + 0.19, BLACK); // intake
  body.face("back", 0, tip - 0.08, low + 0.02, low + 0.16, BLACK);
  body.mirrors(mirror, body.top(mirror) + 0.1);
  if (!fine) return;
  m.glossy(0.9, () => {
    body.face("front", 0, tip - 0.3, (lamp[0] + lamp[1]) / 2 - 0.03, (lamp[0] + lamp[1]) / 2 - 0.012, CHROME, 0.014);
    body.face("front", 0, 0.05, (lamp[0] + lamp[1]) / 2 - 0.06, (lamp[0] + lamp[1]) / 2 + 0.03, CHROME, 0.018);
    for (const v of [-1, 1]) tube(m, [back + 0.1, low + 0.03, v * (tip - 0.22)], [back - 0.03, low + 0.03, v * (tip - 0.22)], 0.035, 0.035, CHROME, 8);
  });
  // A bright strip under each lamp, two lenses in it, and a red one across the back.
  m.marked(3.4, () => {
    body.patch(front - 0.34, front, lamp[0] - 0.035, lamp[0] - 0.012, LAMP, 0.02);
    body.face("front", tip - 0.3, tip, lamp[0] - 0.035, lamp[0] - 0.012, LAMP, 0.02);
  });
  for (const z of [0.07, 0.17]) body.face("front", tip - z - 0.045, tip - z + 0.005, (lamp[0] + lamp[1]) / 2 - 0.028, (lamp[0] + lamp[1]) / 2 + 0.028, "#8d949e", 0.012);
  m.marked(0.9, () => body.face("back", 0, tip - 0.3, tail[1] - 0.045, tail[1] - 0.02, "#b3201b", 0.01));
  body.face("front", 0, 0.24, low + 0.2, low + 0.3, PLATE, 0.012);
  body.face("back", 0, 0.24, tail[0] - 0.16, tail[0] - 0.06, PLATE, 0.012);
}

function extras(m: MeshBuilder, name: string, body: CarBody, { back, width }: Ends, fine: boolean) {
  switch (name) {
    case "Police car":
      body.patch(-1, 0.95, 0.5, 0.74, BLUE);
      m.box(-0.2, 0, 0.26, 1.02, 0, 1.44, 1.52, BLACK); // the bar under the flashing lights
      break;
    case "Taxi":
      m.box(-0.2, 0, 0.2, 0.62, 0, 1.44, 1.48, BLACK);
      m.marked(1.4, () => slab(m, { x0: -0.31, x1: -0.09, w: 0.6, h: 1.48 }, { x0: -0.25, x1: -0.15, w: 0.52, h: 1.64 }, "#fffbe8", "#fffbe8"));
      if (fine) for (let i = 0; i < 24; i++) body.patch(-1 + i * 0.08, -1 + (i + 1) * 0.08, i % 2 ? 0.66 : 0.72, i % 2 ? 0.72 : 0.78, BLACK); // checkers
      else body.patch(-1, 0.92, 0.69, 0.75, BLACK);
      break;
    case "SUV":
      for (const v of [-1, 1]) tube(m, [-1.7, 1.79, v * 0.6], [0.15, 1.79, v * 0.6], 0.022, 0.022, CHROME, fine ? 6 : 3);
      body.patch(-0.95, 0.95, 0.36, 0.46, BLACK, 0.012); // cladding
      break;
    case "Sports car":
      for (const v of [-1, 1]) m.box(back + 0.3, v * 0.58, 0.16, 0.04, 0, 0.84, 1, BLACK);
      slab(m, { x0: back + 0.08, x1: back + 0.42, w: width - 0.2, h: 1 }, { x0: back + 0.08, x1: back + 0.4, w: width - 0.22, h: 1.035 }, BLACK, BLACK);
      break;
    case "Pickup": {
      const [x0, x1] = [back + 0.14, -0.95];
      m.box((x0 + x1) / 2, 0, x1 - x0, width - 0.42, 0, 1.1, 1.135, "#23262b"); // the bed, in its own shadow
      for (const v of [-1, 1]) m.glossy(0.5, () => m.box((x0 + x1) / 2, v * (width / 2 - 0.16), x1 - x0 + 0.1, 0.1, 0, 1.06, 1.3, PAINT));
      m.glossy(0.5, () => m.box(back + 0.12, 0, 0.08, width - 0.3, 0, 1.04, 1.3, PAINT));
      if (fine) for (const v of [-1, 1]) tube(m, [-1.02, 1.1, v * 0.7], [-1.02, 1.72, v * 0.6], 0.03, 0.03, BLACK);
      break;
    }
    case "Van":
      body.seam([-1.05, 1.07], [-1.05, 0.42], [0.28, 0.42], [0.28, 1.07]); // sliding door
      body.face("back", 0, 0.008, 0.45, 1.1, BLACK, 0.012);
  }
}

/** A box body with bevelled edges. */
function cargo(m: MeshBuilder, x0: number, x1: number, width: number, bottom: number, top: number) {
  const half = width / 2;
  const ring = (x: number, less: number): [number, number, number][] => [
    [x, bottom + less, half - less - 0.02], [x, bottom + 0.05 + less, half - less], [x, top - 0.09 - less, half - less], [x, top - 0.02 - less, half - 0.07 - less], [x, top - less, 0],
  ];
  const rings = [ring(x0, 0.05), ring(x0 + 0.05, 0), ring(x1 - 0.05, 0), ring(x1, 0.05)];
  m.glossy(0.35, () => {
    for (let r = 1; r < 4; r++) for (let i = 1; i < 5; i++) both(m, rings[r - 1][i - 1], rings[r][i - 1], rings[r][i], rings[r - 1][i], PAINT);
    m.box((x0 + x1) / 2, 0, x1 - x0 - 0.002, width - 0.12, 0, bottom + 0.05, top - 0.08, PAINT);
  });
}

function ambulance(m: MeshBuilder, ends: Ends, fine: boolean) {
  const { back, front, width } = ends;
  const look: Look = {
    body: { low: 0.3, radius: 0.38, axles: [-1.75, 1.95], round: 0.4, tip: 0.14, top: [[-2.9, 1.02], [1.8, 1.12], [2.45, 1], [2.9, 0.78]] },
    cabin: { at: [0.75, 0.8, 1.35, 2.25], height: 2.05, foot: 0.94, roof: 0.8, windows: [[0.98, 1.92, 0.98, 1.3]], closed: true },
    doors: [[0.94, 1.98]],
    lamp: [0.66, 0.86],
    tail: [0.68, 0.82],
    mirror: 1.8,
  };
  const body = new CarBody(m, { ...look.body, ...ends }, fine);
  body.cabin(look.cabin);
  body.wheels("#6f757d");
  body.door(...look.doors[0]);
  dress(m, body, look, ends, fine);
  cargo(m, back + 0.02, 0.86, width + 0.04, 0.88, 2.5);
  const half = width / 2 + 0.028;
  const flat = (x0: number, x1: number, y0: number, y1: number, color: string, lift = 0) => both(m, [x0, y0, half + lift], [x1, y0, half + lift], [x1, y1, half + lift], [x0, y1, half + lift], color);
  // Bands of blue and orange squares, as many ambulances have.
  for (let i = 0; i < 8; i++) {
    const x = back + 0.12 + i * 0.44;
    flat(x, x + 0.44, 1.08, 1.27, i % 2 ? ORANGE : BLUE);
    flat(x, x + 0.44, 1.27, 1.46, i % 2 ? BLUE : ORANGE);
  }
  body.patch(0.9, 2.5, 0.88, 0.98, ORANGE);
  for (const turn of [0, 1, 2]) { // six-pointed star
    const a = (turn * Math.PI) / 3;
    const [ux, uy] = [Math.cos(a) * 0.28, Math.sin(a) * 0.28];
    const [vx, vy] = [-Math.sin(a) * 0.065, Math.cos(a) * 0.065];
    const p = (s: number, t: number): [number, number, number] => [-1 + ux * s + vx * t, 1.88 + uy * s + vy * t, half + 0.002 * turn];
    both(m, p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), BLUE);
  }
  m.glossy(1, () => flat(-0.35, 0.45, 1.65, 2.1, GLASS));
  const x = back - 0.004;
  if (fine) for (const [y0, y1, z0, z1, color] of [[0.95, 2.4, -0.012, 0.012, BLACK], [1.6, 2.1, 0.12, 0.72, GLASS], [1.6, 2.1, -0.72, -0.12, GLASS], [1.1, 1.3, 0.1, 0.9, ORANGE], [1.1, 1.3, -0.9, -0.1, ORANGE]] as const) {
    m.glossy(color === GLASS ? 1 : 0.2, () => m.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], [-1, 0, 0], color));
  }
  m.box(0.6, 0, 0.36, width - 0.5, 0, 2.48, 2.56, BLACK); // under the flashing lights
  m.box(front - 0.02, 0, 0.1, width - 0.5, 0, 0.36, 0.46, BLACK);
}

function truck(m: MeshBuilder, ends: Ends, fine: boolean) {
  const { back, front, width } = ends;
  const cab = new CarBody(m, { back: 1.55, front, width: width - 0.04, low: 0.42, radius: 0.46, axles: [2.42], round: 0.28, tip: 0.1, top: [[1.55, 1.42], [2.9, 1.42], [front, 1.3]] }, fine);
  cab.cabin({ at: [1.57, 1.62, 2.86, 3.3], height: 2.42, foot: 1.04, roof: 0.96, windows: [[1.95, 3, 1.95, 2.78]], closed: true });
  cab.door(1.86, 3.06);
  cab.mirrors(3.12, 1.75, 0.06);
  m.marked(2.4, () => {
    cab.patch(front - 0.2, front, 0.72, 0.9, LAMP);
    cab.face("front", 0.68, 0.98, 0.72, 0.9, LAMP);
  });
  cab.face("front", 0, 0.6, 0.72, 1.2, BLACK);
  cab.face("front", 0, 0.98, 0.46, 0.64, BLACK);
  if (fine) {
    for (const y of [0.84, 0.96, 1.08]) m.glossy(0.9, () => cab.face("front", 0, 0.56, y, y + 0.025, CHROME, 0.014));
    cab.face("front", 0, 0.25, 0.5, 0.6, PLATE, 0.014);
    for (const v of [-1, 1]) m.box(1.75, v * (width / 2 - 0.12), 0.3, 0.16, 0, 0.42, 0.62, BLACK); // steps
  }
  cab.wheels("#8d939b");
  for (const v of [-1, 1]) {
    if (fine) wheel(m, -2, v * (width / 2 - 0.03), 0.46, 0.46, "#8d939b");
    else m.wheel(-2, v * (width / 2 - 0.2), 0.46, 0.4, BLACK, "#8d939b");
    m.box(-0.3, v * (width / 2 - 0.08), 2, 0.05, 0, 0.42, 0.78, "#30343a"); // guard between the axles
    m.box(back + 0.28, v * (width / 2 - 0.16), 0.1, 0.24, 0, 0.42, 0.78, BLACK);
  }
  m.box(-0.8, 0, 4.9, 0.9, 0, 0.5, 0.8, BLACK); // frame
  m.box(back + 0.08, 0, 0.12, width - 0.2, 0, 0.44, 0.58, BLACK);
  m.marked(0.35, () => {
    for (const v of [-1, 1]) m.box(back + 0.05, v * (width / 2 - 0.24), 0.08, 0.34, 0, 0.6, 0.76, RED);
  });
  cargo(m, back, 1.44, width, 0.8, 2.9);
  const half = width / 2 + 0.004;
  both(m, [back + 0.3, 1.55, half], [1.2, 1.55, half], [1.2, 1.95, half], [back + 0.3, 1.95, half], "#f4f2ec"); // livery
  both(m, [back + 0.3, 1.47, half], [1.2, 1.47, half], [1.2, 1.51, half], [back + 0.3, 1.51, half], "#f4f2ec");
  if (!fine) return;
  for (let x = back + 0.5; x < 1.3; x += 0.62) both(m, [x, 0.92, half], [x + 0.018, 0.92, half], [x + 0.018, 1.44, half], [x, 1.44, half], BLACK); // ribs
  const x = back - 0.004;
  m.quad([x, 0.9, -0.01], [x, 0.9, 0.01], [x, 2.78, 0.01], [x, 2.78, -0.01], [-1, 0, 0], BLACK);
  m.glossy(0.9, () => {
    for (const z of [-0.4, -0.14, 0.14, 0.4]) tube(m, [back - 0.02, 0.92, z], [back - 0.02, 2.76, z], 0.014, 0.014, CHROME, 5);
  });
}

function bus(m: MeshBuilder, ends: Ends, fine: boolean) {
  const { back, front, width } = ends;
  const body = new CarBody(m, { ...ends, low: 0.3, radius: 0.5, axles: [-2.9, 3.1], round: 0.3, tip: 0.07, top: [[back, 1.18], [front, 1.18]] }, fine);
  const panes: [number, number, number, number][] = [];
  for (let x = back + 0.35; x < front - 1.6; x += 1.32) panes.push([x, x + 1.24, x, x + 1.24]);
  body.cabin({ at: [back + 0.02, back + 0.08, front - 0.24, front - 0.03], height: 2.95, foot: 1.12, roof: 1.08, windows: [], closed: true });
  const side = (y: number) => 1.12 - (0.04 * (y - 1.18)) / 1.77 + 0.012;
  const pane = (x0: number, x1: number, y0: number, y1: number, color: string, lift = 0) => both(m, [x0, y0, side(y0) + lift], [x1, y0, side(y0) + lift], [x1, y1, side(y1) + lift], [x0, y1, side(y1) + lift], color);
  pane(back + 0.3, front - 0.35, 1.25, 2.4, BLACK);
  // Lit inside, with heads against the light.
  m.marked(5, () => {
    for (const [x0, x1] of panes) pane(x0, x1, 1.32, 2.34, "#4a3d2a", 0.005);
  });
  if (fine) panes.forEach(([x0], i) => {
    if (i % 3 === 2) return;
    pane(x0 + 0.3, x0 + 0.52, 1.5, 1.75, BLACK, 0.01);
    pane(x0 + 0.2, x0 + 0.62, 1.32, 1.52, BLACK, 0.01);
  });
  // Doors, on the curb side.
  for (const x of [front - 1.45, 0.2]) {
    const z = width / 2 + 0.008;
    const flat = (x0: number, x1: number, y0: number, y1: number, color: string, lift: number) => m.quad([x0, y0, z + lift], [x1, y0, z + lift], [x1, y1, z + lift], [x0, y1, z + lift], [0, 0, 1], color);
    flat(x, x + 1.1, 0.4, 1.2, BLACK, 0);
    m.marked(3, () => {
      flat(x + 0.06, x + 0.52, 0.48, 1.2, "#4a3d2a", 0.004);
      flat(x + 0.58, x + 1.04, 0.48, 1.2, "#4a3d2a", 0.004);
    });
  }
  body.patch(back, front, 0.62, 0.7, "#ece8de");
  body.wheels("#8d939b");
  body.mirrors(front - 0.2, 2.1, 0.02);
  m.marked(2.4, () => {
    body.patch(front - 0.14, front, 0.66, 0.84, LAMP);
    body.face("front", 0.78, 1.08, 0.66, 0.84, LAMP);
  });
  m.marked(0.35, () => body.face("back", 0.85, 1.08, 0.82, 1.08, RED));
  body.face("front", 0, 1.02, 0.36, 0.52, BLACK);
  body.face("back", 0, 0.7, 0.5, 0.95, BLACK);
  m.marked(1.8, () => m.box(front - 0.16, 0, 0.12, 1.5, 0, 2.6, 2.84, "#ffb81c")); // destination
  m.glossy(1, () => m.quad([back - 0.002, 1.5, -0.85], [back - 0.002, 1.5, 0.85], [back + 0.05, 2.4, 0.82], [back + 0.05, 2.4, -0.82], [-1, 0, 0], GLASS));
  for (const [x, long] of [[-2.6, 2.2], [1.8, 1.6]]) slab(m, { x0: x, x1: x + long, w: 1.5, h: 2.96 }, { x0: x + 0.12, x1: x + long - 0.12, w: 1.3, h: 3.14 }, "#d8d4ca", "#d8d4ca"); // air conditioning
}

function motorbike(m: MeshBuilder, fine: boolean) {
  const n = fine ? 10 : 5;
  const jacket = "#2b3340";
  for (const x of [-0.72, 0.74]) {
    if (fine) for (const face of [-0.065, 0.065]) wheel(m, x, face, 0.32, 0.065, CHROME);
    else for (const z of [-0.04, 0.04]) m.wheel(x, z, 0.32, 0.08, BLACK, CHROME);
  }
  for (const v of [-1, 1]) {
    tube(m, [0.74, 0.32, v * 0.1], [0.47, 0.95, v * 0.1], 0.025, 0.03, CHROME, n); // fork
    tube(m, [-0.72, 0.32, v * 0.1], [-0.15, 0.42, v * 0.1], 0.03, 0.03, BLACK, n);
    tube(m, [0.44, 0.98, 0], [0.36, 1.04, v * 0.36], 0.018, 0.02, BLACK, n); // handlebar
    // The rider's legs and arms.
    tube(m, [-0.32, 0.86, v * 0.11], [0.12, 0.7, v * 0.24], 0.1, 0.08, "#1f2530", n);
    tube(m, [0.12, 0.7, v * 0.24], [-0.1, 0.36, v * 0.2], 0.075, 0.055, "#1f2530", n);
    tube(m, [-0.02, 1.3, v * 0.2], [0.14, 1.08, v * 0.31], 0.07, 0.055, jacket, n);
    tube(m, [0.14, 1.08, v * 0.31], [0.36, 1.06, v * 0.33], 0.055, 0.045, jacket, n);
  }
  m.glossy(0.8, () => tube(m, [0.05, 0.34, 0.15], [-0.85, 0.42, 0.17], 0.045, 0.06, CHROME, n)); // exhaust
  m.box(0, 0, 0.5, 0.26, 0, 0.3, 0.62, "#2c3036"); // engine
  m.glossy(0.6, () => {
    tube(m, [-0.18, 0.72, 0], [0.4, 0.82, 0], 0.13, 0.15, PAINT, n + 2); // tank
    slab(m, { x0: -0.95, x1: -0.5, w: 0.16, h: 0.72 }, { x0: -0.98, x1: -0.5, w: 0.12, h: 0.84 }, PAINT, PAINT);
    slab(m, { x0: 0.42, x1: 0.62, w: 0.26, h: 0.78 }, { x0: 0.36, x1: 0.44, w: 0.2, h: 1.12 }, PAINT, PAINT);
    m.ball(0.1, 1.58, 0, 0.145, PAINT, fine ? 14 : 7, fine ? 9 : 5); // helmet
  });
  m.glossy(1, () => m.ball(0.145, 1.57, 0, 0.118, GLASS, fine ? 12 : 6, fine ? 8 : 4)); // visor
  slab(m, { x0: -0.7, x1: -0.12, w: 0.24, h: 0.72 }, { x0: -0.66, x1: -0.16, w: 0.2, h: 0.82 }, BLACK, BLACK); // seat
  tube(m, [-0.34, 0.84, 0], [-0.02, 1.36, 0], 0.17, 0.2, jacket, n + 2); // body
  m.marked(2.4, () => m.box(0.6, 0, 0.05, 0.16, 0, 0.8, 0.93, LAMP));
}
