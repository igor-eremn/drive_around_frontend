import { MeshBuilder, type P3 } from "./meshBuilder";
import { materials } from "./palette";

// Bodies point along +x with their center at the origin. White parts take the
// instance's paint colour; darker parts stay dark.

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
/** Height of the flashing lights, by kind. */
export const BEACONS: Record<number, number> = { 10: 2.5, 11: 1.5 };

const PAINT = "#ffffff";
const GLASS = materials.graphite;
const TIRE = materials.graphite;
const TRIM = materials.graphite;
const HUB = materials.board;
const LIGHT = materials.plaster;

type Slab = { x0: number; x1: number; w: number; h: number };

/** A block whose top may be smaller than its bottom. */
function tapered(m: MeshBuilder, a: Slab, b: Slab, side: string, top: string) {
  const at = (s: Slab, x: number, v: number): P3 => [x, s.h, (v * s.w) / 2];
  const rise = b.h - a.h;
  const normal = (x: number, y: number, z: number): P3 => {
    const n = Math.hypot(x, y, z);
    return [x / n, y / n, z / n];
  };
  for (const v of [-1, 1]) {
    m.quad(at(a, a.x0, v), at(a, a.x1, v), at(b, b.x1, v), at(b, b.x0, v), normal(0, (a.w - b.w) / 2, v * rise), side);
  }
  m.quad(at(a, a.x1, -1), at(a, a.x1, 1), at(b, b.x1, 1), at(b, b.x1, -1), normal(rise, a.x1 - b.x1, 0), side);
  m.quad(at(a, a.x0, -1), at(a, a.x0, 1), at(b, b.x0, 1), at(b, b.x0, -1), normal(-rise, b.x0 - a.x0, 0), side);
  m.quad(at(b, b.x0, -1), at(b, b.x1, -1), at(b, b.x1, 1), at(b, b.x0, 1), [0, 1, 0], top);
}

/**
 * A pressed-steel body: rings across the car, narrower at both ends, bellied
 * at the sides and rounded into the hood. `line` gives its height from back (0) to front (1).
 */
function shell(m: MeshBuilder, x0: number, x1: number, w: number, low: number, line: [at: number, height: number][]) {
  const height = (at: number) => {
    const i = Math.max(1, line.findIndex(([s]) => s >= at));
    const [[s0, h0], [s1, h1]] = [line[i - 1], line[i]];
    return h0 + ((h1 - h0) * (at - s0)) / (s1 - s0);
  };
  const rings = [0, 0.015, 0.05, 0.14, 0.3, 0.5, 0.7, 0.86, 0.95, 0.985, 1].map((at) => {
    const end = Math.min(at, 1 - at);
    const half = (w / 2) * (end < 0.14 ? 0.8 + 0.2 * Math.sqrt(end / 0.14) : 1);
    const h = low + (height(at) - low) * (end === 0 ? 0.8 : 1);
    const x = x0 + (x1 - x0) * at;
    const at_ = (y: number, share: number): P3 => [x, low + (h - low) * share, y * half];
    return [at_(-0.9, 0), at_(-1, 0.3), at_(-0.99, 0.62), at_(-0.93, 0.86), at_(-0.76, 0.985), at_(0, 1.03), at_(0.76, 0.985), at_(0.93, 0.86), at_(0.99, 0.62), at_(1, 0.3), at_(0.9, 0)];
  });
  m.loft(rings, PAINT);
  for (const ring of [rings[0], rings[rings.length - 1]]) {
    const middle: P3 = [ring[0][0], (low + ring[5][1]) / 2, 0];
    const out: P3 = [Math.sign(middle[0]), 0, 0];
    for (let i = 0; i < ring.length; i++) m.tri(middle, ring[i], ring[(i + 1) % ring.length], out, PAINT);
  }
}

export function buildCar(kind: number) {
  const m = new MeshBuilder();
  const { length, width: w } = carShapes[kind];
  const [back, front] = [-length / 2, length / 2];

  if (kind === MOTORBIKE) {
    motorbike(m);
    return m.build();
  }

  const wheels = (radius: number, ...at: number[]) => {
    for (const x of at) for (const side of [-1, 1]) {
      arch(m, x, side * (w / 2 + 0.005), radius);
      m.wheel(x, side * (w / 2 - 0.1), radius, 0.24, TIRE, HUB);
    }
  };
  // Lower body with a shoulder line, then a lower hood or deck on top.
  const body = (x0: number, x1: number, low: number, high: number, tail = 0.94, nose = 0.8) =>
    shell(m, x0, x1, w - 0.02, low, [[0, low + (high - low) * tail], [0.12, high], [0.62, high], [1, low + (high - low) * nose]]);
  const cabin = (x0: number, x1: number, rake: number, tail: number, low: number, high: number) => {
    // Glass, then the roof on top of it, rounded off at the edges.
    const eaves = high - 0.09;
    const share = (eaves - low) / (high - low);
    const [r0, r1] = [x0 + tail * share, x1 - rake * share];
    tapered(m, { x0, x1, w: w - 0.2, h: low - 0.03 }, { x0: r0, x1: r1, w: w - 0.46, h: eaves }, GLASS, PAINT);
    tapered(m, { x0: r0 - 0.02, x1: r1 + 0.02, w: w - 0.42, h: eaves }, { x0: r0 + 0.16, x1: r1 - 0.2, w: w - 0.66, h: high }, PAINT, PAINT);
    // The pillar between the doors.
    const mid = (x0 + tail + x1 - rake) / 2;
    tapered(m, { x0: mid - 0.05, x1: mid + 0.05, w: w - 0.18, h: low }, { x0: mid - 0.05, x1: mid + 0.05, w: w - 0.44, h: high - 0.08 }, PAINT, PAINT);
  };
  const face = (h: number, mirrorAt: number, mirrorHeight: number) => {
    for (const side of [-1, 1]) {
      m.marked(2.2, () => m.box(front - 0.06, side * (w / 2 - 0.36), 0.14, 0.34, 0, h, h + 0.15, LIGHT));
      m.box(mirrorAt, side * (w / 2 + 0.06), 0.14, 0.2, 0, mirrorHeight, mirrorHeight + 0.16, TRIM);
    }
    m.box(front - 0.02, 0, 0.1, w - 1.05, 0, h - 0.08, h + 0.1, TRIM); // grille
    m.box(front - 0.03, 0, 0.14, w - 0.14, 0, h - 0.3, h - 0.16, TRIM); // bumpers
    m.box(back + 0.03, 0, 0.14, w - 0.14, 0, h - 0.3, h - 0.16, TRIM);
  };

  switch (carShapes[kind].name) {
    case "Sedan":
    case "Taxi":
    case "Police car":
      wheels(0.33, back + 0.85, front - 0.82);
      body(back, front, 0.24, 0.86);
      cabin(back + 0.55, front - 1.05, 0.75, 0.5, 0.86, 1.42);
      face(0.56, front - 1.45, 0.88);
      if (carShapes[kind].name === "Police car") {
        for (const side of [-1, 1]) m.box(0, side * (w / 2 - 0.03), 2.6, 0.06, 0, 0.5, 0.78, "#1b53d9");
        m.box(front - 0.7, 0, 0.9, w - 0.5, 0, 0.8, 0.87, "#1b53d9");
      }
      if (carShapes[kind].name === "Taxi") {
        m.marked(1.4, () => m.box(-0.2, 0, 0.3, 0.8, 0, 1.42, 1.62, "#fffbe8"));
        for (let i = 0; i < 8; i++) {
          // Checkered band along the doors.
          for (const side of [-1, 1]) m.box(-1.1 + i * 0.3, side * (w / 2 - 0.045), 0.15, 0.05, 0, i % 2 ? 0.62 : 0.72, i % 2 ? 0.72 : 0.82, TRIM);
        }
      }
      break;
    case "SUV":
      wheels(0.38, back + 0.9, front - 0.88);
      body(back, front, 0.32, 1.02);
      cabin(back + 0.12, front - 1.15, 0.6, 0.25, 1.02, 1.7);
      for (const side of [-1, 1]) m.box(-0.5, side * 0.62, 2, 0.06, 0, 1.7, 1.78, TRIM); // roof rails
      face(0.68, front - 1.5, 1.05);
      break;
    case "Hatchback":
      wheels(0.32, back + 0.62, front - 0.72);
      body(back, front, 0.24, 0.88);
      cabin(back + 0.1, front - 0.85, 0.72, 0.3, 0.88, 1.5);
      face(0.56, front - 1.25, 0.9);
      break;
    case "Sports car":
      wheels(0.34, back + 0.8, front - 0.85);
      body(back, front, 0.18, 0.7);
      cabin(back + 0.75, front - 1.35, 0.85, 0.9, 0.7, 1.16);
      m.box(back + 0.16, 0, 0.3, w - 0.2, 0, 0.92, 0.98, TRIM); // spoiler
      for (const side of [-1, 1]) m.box(back + 0.16, side * 0.6, 0.1, 0.06, 0, 0.68, 0.92, TRIM);
      face(0.42, front - 1.75, 0.72);
      break;
    case "Pickup":
      wheels(0.4, back + 1.05, front - 0.98);
      body(back, front, 0.36, 0.94);
      cabin(-0.55, front - 1.3, 0.55, 0.08, 0.94, 1.72);
      m.box(back + 0.98, 0, 1.75, w - 0.5, 0, 0.9, 0.96, TRIM); // open bed
      for (const side of [-1, 1]) m.box(back + 1, side * (w / 2 - 0.15), 1.95, 0.12, 0, 0.9, 1.16, PAINT);
      m.box(back + 0.1, 0, 0.1, w - 0.2, 0, 0.9, 1.16, PAINT);
      face(0.68, front - 1.65, 1);
      break;
    case "Van":
      wheels(0.36, back + 0.95, front - 0.85);
      body(back, front, 0.28, 1.1);
      cabin(front - 2.2, front - 0.5, 0.75, 0, 1.1, 1.95);
      tapered(m, { x0: back + 0.02, x1: front - 1.8, w: w - 0.1, h: 1.05 }, { x0: back + 0.1, x1: front - 1.85, w: w - 0.24, h: 2.12 }, PAINT, PAINT);
      face(0.62, front - 1, 1.15);
      break;
    case "Ambulance":
      wheels(0.38, back + 1.1, front - 0.95);
      body(back, front, 0.3, 1.1);
      cabin(front - 2, front - 0.45, 0.7, 0, 1.1, 1.95);
      m.box(back + 1.95, 0, 3.8, w, 0, 0.95, 2.5, PAINT);
      for (const side of [-1, 1]) {
        m.box(back + 1.95, side * (w / 2 + 0.01), 3.8, 0.04, 0, 1.15, 1.42, "#f26a1b"); // stripe
        m.box(back + 1.9, side * (w / 2 + 0.02), 0.22, 0.05, 0, 1.55, 2.25, "#1b53d9"); // cross
        m.box(back + 1.9, side * (w / 2 + 0.02), 0.7, 0.05, 0, 1.79, 2.01, "#1b53d9");
      }
      face(0.62, front - 0.95, 1.15);
      break;
    case "Truck":
      wheels(0.46, back + 1.3, front - 1.05);
      body(front - 1.9, front, 0.4, 1.3);
      cabin(front - 1.85, front - 0.15, 0.4, 0.05, 1.3, 2.2);
      m.box(-0.95, 0, length - 2, w - 0.02, 0, 0.8, 2.85, PAINT);
      m.box(-0.95, 0, length - 1.98, w, 0, 1.5, 1.85, materials.plaster); // livery band
      m.box(-0.95, 0, length - 2.2, w - 0.9, 0, 0.5, 0.8, TRIM);
      face(0.72, front - 0.5, 1.5);
      break;
    default: // bus
      wheels(0.5, back + 2.6, front - 2.4);
      m.box(0, 0, length, w, 0, 0.36, 1.2, PAINT);
      m.marked(4, () => m.box(0, 0, length - 0.06, w - 0.06, 0, 1.2, 2.35, GLASS)); // lit inside
      m.box(0, 0, length, w, 0, 2.35, 2.85, PAINT);
      for (let x = back + 1.4; x < front - 1; x += 1.5) m.box(x, 0, 0.12, w - 0.02, 0, 1.2, 2.35, PAINT);
      m.box(0, 0, length + 0.02, w + 0.02, 0, 0.92, 1.06, "#ece8de"); // stripe
      m.marked(1.5, () => m.box(front, 0, 0.06, 1.5, 0, 2.42, 2.72, "#ffb81c")); // destination sign
      for (const x of [front - 1.05, 0.4]) m.box(x, w / 2, 0.95, 0.05, 0, 0.45, 2.3, "#54646f"); // doors on the curb side
      m.box(-2, 0, 2.4, 1.5, 0, 2.85, 3.08, "#d8d4ca");
      face(0.66, front - 0.05, 1.9);
  }
  return m.build();
}

/** The dark hollow a wheel sits in. */
function arch(m: MeshBuilder, x: number, y: number, radius: number) {
  const r = radius + 0.075;
  const out: P3 = [0, 0, Math.sign(y)];
  for (let i = 0; i < 10; i++) {
    const [a, b] = [(i / 10) * Math.PI, ((i + 1) / 10) * Math.PI];
    m.tri([x, radius * 0.8, y], [x + r * Math.cos(a), radius + r * Math.sin(a), y], [x + r * Math.cos(b), radius + r * Math.sin(b), y], out, TRIM);
  }
}

function motorbike(m: MeshBuilder) {
  for (const x of [-0.72, 0.74]) {
    m.wheel(x, 0.05, 0.31, 0.12, TIRE, HUB);
    m.wheel(x, -0.05, 0.31, 0.12, TIRE, HUB);
  }
  m.box(0, 0, 0.75, 0.3, 0, 0.3, 0.62, TRIM);
  tapered(m, { x0: -0.1, x1: 0.62, w: 0.34, h: 0.6 }, { x0: 0, x1: 0.45, w: 0.24, h: 0.88 }, PAINT, PAINT);
  m.box(-0.45, 0, 0.75, 0.28, 0, 0.66, 0.78, TRIM);
  m.box(0.55, 0, 0.08, 0.7, 0, 0.98, 1.05, TRIM); // handlebar
  m.box(0.78, 0, 0.1, 0.2, 0, 0.72, 0.9, LIGHT);
  // Rider, leaning forward a little.
  tapered(m, { x0: -0.42, x1: -0.08, w: 0.42, h: 0.78 }, { x0: -0.18, x1: 0.12, w: 0.46, h: 1.36 }, "#3b4a5c", "#3b4a5c");
  for (const side of [-1, 1]) {
    m.box(0.02, side * 0.2, 0.5, 0.14, 0, 0.62, 0.8, "#2c3440");
    m.box(0.3, side * 0.27, 0.5, 0.1, 0, 1.02, 1.14, "#3b4a5c");
  }
  m.prism(0.04, 0, 0.16, 0.13, 1.38, 1.66, 8, PAINT);
}
