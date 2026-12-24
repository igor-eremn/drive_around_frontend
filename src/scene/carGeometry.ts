import { MeshBuilder, type P3 } from "./meshBuilder";

// Car bodies point along +x with their center at the origin. White parts take
// the instance's paint colour; darker parts stay dark.

export type CarShape = { length: number; width: number };

/** Must match the lengths in the backend's sim/car.go. */
export const carShapes: CarShape[] = [
  { length: 4.4, width: 1.85 },
  { length: 4.7, width: 1.95 },
  { length: 5.2, width: 2.0 },
  { length: 6.8, width: 2.3 },
];

const PAINT = "#ffffff";
const GLASS = "#26333d";
const TIRE = "#1c1f22";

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

export function buildCar(kind: number) {
  const m = new MeshBuilder();
  const { length, width: w } = carShapes[kind];
  const [back, front] = [-length / 2, length / 2];

  for (const x of [back + length * 0.2, front - length * 0.19]) {
    for (const side of [-1, 1]) m.box(x, side * (w / 2 - 0.12), 0.66, 0.26, 0, 0.02, 0.66, TIRE);
  }
  const body = (x0: number, x1: number, low: number, high: number, color = PAINT) =>
    tapered(m, { x0, x1, w: w - 0.06, h: low }, { x0: x0 + 0.06, x1: x1 - 0.1, w: w - 0.14, h: high }, color, color);
  const cabin = (x0: number, x1: number, lean: number, low: number, high: number) => {
    tapered(m, { x0, x1, w: w - 0.2, h: low }, { x0: x0 + lean * 0.6, x1: x1 - lean, w: w - 0.5, h: high }, GLASS, PAINT);
  };

  switch (kind) {
    case 0: // sedan
      body(back, front, 0.28, 0.86);
      cabin(back + 0.55, front - 1.05, 0.75, 0.86, 1.42);
      break;
    case 1: // SUV
      body(back, front, 0.34, 1.02);
      cabin(back + 0.12, front - 1.15, 0.6, 1.02, 1.74);
      break;
    case 2: // van
      body(back, front, 0.3, 1.1);
      cabin(front - 2.2, front - 0.5, 0.7, 1.1, 1.95);
      body(back + 0.02, front - 1.75, 1.05, 2.1);
      break;
    default: // truck: painted cab, pale box
      body(front - 1.9, front, 0.35, 1.3);
      cabin(front - 1.85, front - 0.15, 0.45, 1.3, 2.2);
      m.box(-0.95, 0, length - 2, w - 0.02, 0, 0.6, 2.75, "#e9e6dd");
      m.box(-0.95, 0, length - 2, w - 0.6, 0, 0.3, 0.6, TIRE);
  }
  // Headlights
  for (const side of [-1, 1]) m.box(front - 0.05, side * (w / 2 - 0.35), 0.08, 0.32, 0, 0.55, 0.72, "#fff6d8");
  return m.build();
}
