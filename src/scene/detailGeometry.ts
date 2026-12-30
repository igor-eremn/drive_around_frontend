import { LANE_WIDTH, Polyline } from "../city/polyline";
import type { City, Landmark, Place } from "../city/types";
import { gable } from "./buildingGeometry";
import { MeshBuilder, type P3 } from "./meshBuilder";
import { materials, palette } from "./palette";

const GROUND = 0.19; // top of parks and plazas

type Local = (u: number, v: number) => [x: number, y: number];

/** Local coordinates: u along the heading, v to its right. */
const frame = (x: number, y: number, heading: number): Local => {
  const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
  return (u, v) => [x + u * cos - v * sin, y + u * sin + v * cos];
};

/** Things that stand on the sidewalks and squares. They cast shadows. */
export function buildDetails(city: City, lamps: Lamp[]) {
  const m = new MeshBuilder();
  for (const stop of city.stops) shelter(m, stop);
  streetLamps(m, lamps);
  for (const l of city.landmarks) {
    if (l.kind === "stadium") stadium(m, l);
    else if (l.kind === "church") church(m, l);
    else if (l.kind === "pond") pond(m, l);
    else if (l.kind === "fountain") fountain(m, l);
    // The wheel turns, so FerrisWheel.tsx draws it.
  }
  return m.build();
}

/** Bus bays and lane arrows: paint, drawn with the road markings. */
export function addRoadDetails(m: MeshBuilder, city: City, lift: number) {
  for (const [x, y, heading] of city.stops) {
    const at = frame(x, y, heading);
    const p = (u: number, v: number, h = 0.2): P3 => {
      const [px, py] = at(u, v);
      return [px, h, py];
    };
    const up: P3 = [0, 1, 0];
    m.quad(p(-13, -1.4), p(13, -1.4), p(7.5, 1.4), p(-7.5, 1.4), up, palette.avenue);
    m.quad(p(-7, 1.05, 0.21), p(7, 1.05, 0.21), p(7, 1.25, 0.21), p(-7, 1.25, 0.21), up, palette.centerPaint);
  }

  for (const link of city.links) {
    if (link.turns.length < 2 || !city.junctions[link.node].signal) continue;
    const line = new Polyline(link.path);
    if (line.length < 45) continue;
    link.turns.forEach((turns, i) => {
      const p = line.at(line.length - 11);
      const side = (i - (link.turns.length - 1) / 2) * LANE_WIDTH;
      arrow(m, p.x + p.rx * side, p.y + p.ry * side, Math.atan2(-p.rx, p.ry), turns, Math.max(p.z, city.roads[link.road].class === "highway" ? 0.22 : 0) + lift);
    });
  }
}

/** turns: 1 left, 2 straight, 4 right. */
function arrow(m: MeshBuilder, x: number, y: number, heading: number, turns: number, h: number) {
  const at = frame(x, y, heading);
  const p = (u: number, v: number): P3 => {
    const [px, py] = at(u, v);
    return [px, h, py];
  };
  const up: P3 = [0, 1, 0];
  const c = palette.paint;
  const tip = turns & 2 ? 1.2 : 0.1;
  m.quad(p(-2.4, -0.09), p(-2.4, 0.09), p(tip, 0.09), p(tip, -0.09), up, c);
  if (turns & 2) m.tri(p(1.2, -0.38), p(1.2, 0.38), p(2.5, 0), up, c);
  for (const [bit, side] of [[1, -1], [4, 1]]) {
    if (!(turns & bit)) continue;
    m.quad(p(-0.1, 0), p(0.1, 0), p(0.1, side * 0.65), p(-0.1, side * 0.65), up, c);
    m.tri(p(-0.55, side * 0.65), p(0.55, side * 0.65), p(0, side * 1.25), up, c);
  }
}

function shelter(m: MeshBuilder, [x, y, heading]: Place) {
  // Just past the bay, where the sidewalk is full width again.
  const at = frame(x, y, heading);
  const box = (u: number, v: number, w: number, d: number, bottom: number, top: number, color: string) => {
    const [px, py] = at(u, v);
    m.box(px, py, w, d, heading, bottom, top, color);
  };
  box(16, 0.2, 4.2, 1.7, 2.45, 2.58, palette.metal);
  box(16, 0.95, 4, 0.06, 0.4, 2.45, "#a9c6cf");
  for (const u of [14.1, 17.9]) box(u, 0.95, 0.1, 0.1, 0.15, 2.45, palette.metal);
  for (const u of [14.1, 17.9]) box(u, -0.5, 0.1, 0.1, 0.15, 2.45, palette.metal);
  box(16, 0.6, 2.6, 0.45, 0.5, 0.6, "#a8784f");
  box(13, -0.5, 0.1, 0.1, 0.15, 3, palette.metal);
  box(13, -0.5, 0.12, 0.7, 2.4, 3, "#c8322b");
}

/** A street lamp: where its light falls, how far and how bright, and where it stands. */
export type Lamp = { x: number; y: number; reach: number; power: number; foot: [number, number]; angle: number; height: number };

const LAMPS: Record<string, { every: number; reach: number; power: number; height: number; both: boolean }> = {
  boulevard: { every: 30, reach: 21, power: 0.62, height: 7, both: true },
  avenue: { every: 30, reach: 18, power: 0.55, height: 7, both: true },
  ring: { every: 30, reach: 18, power: 0.55, height: 7, both: true },
  street: { every: 34, reach: 15, power: 0.5, height: 5, both: false },
};

export function placeLamps(city: City): Lamp[] {
  const lamps: Lamp[] = [];
  const raised = city.roads.filter((r) => r.class === "highway" || r.class === "ramp").map((r) => ({ line: new Polyline(r.path), clear: r.halfWidth + 1.5 }));
  for (const road of city.roads) {
    const spec = LAMPS[road.class];
    if (!spec) continue;
    const line = new Polyline(road.path);
    let side = 1;
    // Halfway between the street trees.
    for (let s = 16.5; s < line.length - 12; s += spec.every) {
      const p = line.at(s);
      side = -side;
      for (const v of spec.both ? [-1, 1] : [side]) {
        const o = v * (road.halfWidth + 0.7);
        const [x, y] = [p.x + p.rx * o, p.y + p.ry * o];
        if (city.stops.some(([sx, sy]) => Math.hypot(sx - x, sy - y) < 19) || raised.some((r) => r.line.distanceTo(x, y) < r.clear)) continue;
        lamps.push({ x: x - p.rx * v * 2.1, y: y - p.ry * v * 2.1, reach: spec.reach, power: spec.power, foot: [x, y], angle: Math.atan2(-p.rx, p.ry), height: spec.height });
      }
    }
  }
  return lamps;
}

function streetLamps(m: MeshBuilder, lamps: Lamp[]) {
  for (const { x, y, foot: [fx, fy], angle, height } of lamps) {
    m.box(fx, fy, 0.16, 0.16, angle, 0, height, palette.metal);
    m.box((x + fx) / 2, (y + fy) / 2, 0.12, 2.3, angle, height - 0.1, height + 0.02, palette.metal);
    m.marked(2.2, () => m.box(x, y, 0.36, 0.9, angle, height - 0.24, height - 0.1, materials.plaster));
  }
}

function stadium(m: MeshBuilder, { x, y, angle }: Landmark) {
  const at = frame(x, y, angle);
  const sides = 44;
  const ring = (i: number, a: number, b: number, h: number): P3 => {
    const t = (i / sides) * Math.PI * 2;
    // A squarer oval than an ellipse, like real stands.
    const soft = (n: number) => Math.sign(n) * Math.abs(n) ** 0.7;
    const [px, py] = at(a * soft(Math.cos(t)), b * soft(Math.sin(t)));
    return [px, h, py];
  };
  const flat = (points: [number, number][], h: number, color: string) => {
    const [a, b, c, d] = points.map(([u, v]): P3 => {
      const [px, py] = at(u, v);
      return [px, h, py];
    });
    m.quad(a, b, c, d, [0, 1, 0], color);
  };
  const rect = (u: number, v: number, w: number, d: number, h: number, color: string) =>
    flat([[u - w / 2, v - d / 2], [u + w / 2, v - d / 2], [u + w / 2, v + d / 2], [u - w / 2, v + d / 2]], h, color);

  rect(0, 0, 66, 44, GROUND + 0.03, materials.card); // running track
  for (let i = 0; i < 8; i++) rect(-24.5 + i * 7, 0, 7, 34, GROUND + 0.06, i % 2 ? materials.moss : palette.lawn);
  rect(0, 0, 0.3, 34, GROUND + 0.09, palette.paint);
  for (const s of [-1, 1]) {
    rect(s * 27.8, 0, 0.3, 34, GROUND + 0.09, palette.paint);
    rect(0, s * 16.8, 56, 0.3, GROUND + 0.09, palette.paint);
    rect(s * 19.5, 0, 0.3, 18, GROUND + 0.09, palette.paint);
    m.box(...at(s * 28, 0), 0.2, 6, angle, GROUND, 2.4, "#ffffff");
  }

  const tiers: [number, number, number, string][] = [
    [33, 22, 1.2, "#e9e4d8"],
    [39, 28, 5, materials.limewood],
    [46, 35, 10, "#e9e4d8"],
    [52, 41, 15, materials.limewood],
  ];
  for (let i = 0; i < sides; i++) {
    const mid = ((i + 0.5) / sides) * Math.PI * 2 + angle;
    const [nx, ny] = [Math.cos(mid), Math.sin(mid)];
    for (let t = 1; t < tiers.length; t++) {
      const [a0, b0, h0] = tiers[t - 1];
      const [a1, b1, h1, color] = tiers[t];
      m.quad(ring(i, a0, b0, h0), ring(i + 1, a0, b0, h0), ring(i + 1, a1, b1, h1), ring(i, a1, b1, h1), [-nx * 0.6, 0.8, -ny * 0.6], color);
    }
    m.quad(ring(i, 33, 22, GROUND), ring(i + 1, 33, 22, GROUND), ring(i + 1, 33, 22, 1.2), ring(i, 33, 22, 1.2), [-nx, 0, -ny], palette.concrete);
    m.quad(ring(i, 54, 43, GROUND), ring(i + 1, 54, 43, GROUND), ring(i + 1, 54, 43, 19), ring(i, 54, 43, 19), [nx, 0, ny], i % 2 ? materials.limewood : materials.walnut);
    m.quad(ring(i, 54, 43, 19), ring(i + 1, 54, 43, 19), ring(i + 1, 42, 31, 21), ring(i, 42, 31, 21), [0, 1, 0], "#f6f3ec");
    m.quad(ring(i, 54, 43, 18.6), ring(i + 1, 54, 43, 18.6), ring(i + 1, 42, 31, 20.6), ring(i, 42, 31, 20.6), [0, -1, 0], "#c9c4b8");
  }
}

function church(m: MeshBuilder, { x, y, angle }: Landmark) {
  const at = frame(x, y, angle);
  const [stone, slate] = [materials.limewood, materials.walnut];
  m.box(x, y, 26, 11, angle, GROUND, 10, stone, stone);
  gable(m, x, y, 26, 11, angle, 10, slate, stone);
  const [cx, cy] = at(4, 0);
  m.box(cx, cy, 8, 20, angle, GROUND, 9.5, stone, slate);
  for (let i = 0; i < 5; i++) {
    for (const v of [-5.55, 5.55]) m.box(...at(-10 + i * 3, v), 1, 0.12, angle, 3, 7.4, materials.walnut);
  }
  const [tx, ty] = at(-15, 0);
  m.box(tx, ty, 6.5, 6.5, angle, GROUND, 21, stone, stone);
  for (const [u, v, w, d] of [[-18.3, 0, 0.12, 1.8], [-11.7, 0, 0.12, 1.8], [-15, -3.3, 1.8, 0.12], [-15, 3.3, 1.8, 0.12]]) {
    m.box(...at(u, v), w, d, angle, 15.5, 19, materials.walnut);
  }
  m.prism(tx, ty, 4.6, 0, 21, 36, 8, slate);
  m.box(tx, ty, 0.2, 0.2, angle, 35.5, 38.5, materials.walnut);
  m.box(tx, ty, 0.2, 1.4, angle, 37.2, 37.4, materials.walnut);
}

function pond(m: MeshBuilder, { x, y, angle }: Landmark) {
  const at = frame(x, y, angle);
  const shore = (scale: number) => {
    const outline: number[] = [];
    for (let i = 0; i < 40; i++) {
      const t = (i / 40) * Math.PI * 2;
      const wobble = 1 + 0.12 * Math.sin(2 * t + 1) + 0.07 * Math.sin(3 * t);
      outline.push(...at(Math.cos(t) * 38 * scale * wobble, Math.sin(t) * 24 * scale * wobble), 0);
    }
    return outline;
  };
  m.polygon(shore(1.07), GROUND + 0.02, "#e0d0a8");
  m.marked("water", () => m.polygon(shore(1), GROUND + 0.05, palette.water));
  m.box(...at(0, 22), 2, 10, angle, 0.4, 0.6, "#a8784f");
  for (const [u, v, c] of [[8, 4, materials.walnut], [-12, -5, materials.limewood], [-3, 9, materials.plaster]] as [number, number, string][]) {
    m.box(...at(u, v), 3, 1.2, angle + u, 0.2, 0.7, c, "#8a6446");
  }
}

function fountain(m: MeshBuilder, { x, y }: Landmark) {
  m.prism(x, y, 6, 6, GROUND, 0.75, 18, "#e6dfd0");
  m.prism(x, y, 5.4, 5.4, 0.6, 0.8, 18, palette.water);
  m.prism(x, y, 0.7, 0.5, 0.75, 2.1, 10, "#e6dfd0");
  m.prism(x, y, 0.5, 2.1, 2, 2.6, 14, "#e6dfd0", palette.water);
  m.prism(x, y, 0.35, 0.1, 2.5, 4.6, 8, "#d9f0f6");
}
