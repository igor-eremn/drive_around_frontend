import { MeshBuilder, type P3 } from "./meshBuilder";

// Sheet metal: skins stretched over cross-sections along the car, which points along +x.

export type Curve = [x: number, y: number][];

export type BodySpec = {
  back: number;
  front: number;
  width: number;
  /** Underside. */
  low: number;
  /** Height of hood, shoulder and deck along the car. */
  top: Curve;
  /** How far the corners are rounded, seen from above, and how much narrower the ends are. */
  round?: number;
  tip?: number;
  axles: number[];
  radius: number;
};

export type CabinSpec = {
  /** Foot of the rear window, both ends of the roof, foot of the windscreen. */
  at: [rear: number, roof0: number, roof1: number, front: number];
  height: number;
  /** Half widths at the foot and at the roof. */
  foot: number;
  roof: number;
  /** Side windows: bottom from and to, top from and to. */
  windows: [number, number, number, number][];
  /** No rear window. */
  closed?: boolean;
};

export const PAINT = "#ffffff"; // takes the paint of the instance
export const BLACK = "#15171b";
const SEAM = "#0b0c0f";
export const GLASS = "#10161f";
const [SHINE, MIRROR] = [0.55, 1];

/** A smooth line through points that never overshoots them. */
function along(curve: Curve, x: number) {
  if (x <= curve[0][0]) return curve[0][1];
  const i = curve.findIndex(([at]) => at >= x);
  if (i < 0) return curve[curve.length - 1][1];
  const slope = (k: number) => (curve[k + 1][1] - curve[k][1]) / (curve[k + 1][0] - curve[k][0]);
  const tangent = (k: number) => {
    if (k === 0) return slope(0);
    if (k === curve.length - 1) return slope(k - 1);
    const [a, b] = [slope(k - 1), slope(k)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const [[x0, y0], [x1, y1]] = [curve[i - 1], curve[i]];
  const w = x1 - x0;
  const t = (x - x0) / w;
  return y0 * (1 + 2 * t) * (1 - t) ** 2 + w * tangent(i - 1) * t * (1 - t) ** 2 + y1 * t * t * (3 - 2 * t) + w * tangent(i) * t * t * (t - 1);
}

// The side of a body, from the sill (0) to the shoulder (1): how far out it is.
const SIDE: [share: number, out: number][] = [[0, 0.92], [0.12, 0.975], [0.45, 1], [0.72, 0.985], [0.9, 0.95], [1, 0.87]];

export class CarBody {
  private readonly stations: number[] = [];
  private readonly m: MeshBuilder;
  private readonly spec: BodySpec;
  private readonly fine: boolean;

  constructor(m: MeshBuilder, spec: BodySpec, fine: boolean) {
    [this.m, this.spec, this.fine] = [m, spec, fine];
    const { back, front, axles } = spec;
    const round = spec.round ?? 0.5;
    const ends = fine ? [0, 0.03, 0.1, 0.22, 0.42, 0.7, 1] : [0, 0.12, 0.5, 1];
    for (const e of ends) this.stations.push(back + e * round, front - e * round);
    if (fine) {
      const r = this.arch;
      for (const x of axles) for (let i = 0; i <= 12; i++) this.stations.push(x - r * Math.cos((i / 12) * Math.PI));
      for (let x = back + round + 0.3; x < front - round; x += 0.3) this.stations.push(x);
    } else for (const [x] of spec.top) this.stations.push(x);
    this.stations.sort((a, b) => a - b);
    this.stations = this.stations.filter((x, i, all) => x >= back && x <= front && (i === 0 || x - all[i - 1] > 0.004));
    this.skin();
    // What you see through the wheel arches.
    if (fine) this.liners();
    if (fine) m.box((back + front) / 2, 0, front - back - 0.5, spec.width - 0.56, 0, spec.low + 0.02, Math.min(along(spec.top, back + 0.4), along(spec.top, front - 0.4)) - 0.08, SEAM);
  }

  private get arch() {
    return this.spec.radius + 0.07;
  }

  private narrow(x: number) {
    const { back, front, round = 0.5, tip = 0.2 } = this.spec;
    const d = Math.min(1, Math.max(0, Math.min(x - back, front - x) / round));
    return 1 - tip * (1 - Math.sqrt(1 - (1 - d) ** 2));
  }

  top(x: number) {
    return along(this.spec.top, x);
  }

  /** How far out the side is at a height. */
  side(x: number, y: number) {
    const { low, width } = this.spec;
    const share = Math.min(1, Math.max(0, (y - low) / (this.top(x) - low)));
    const i = Math.max(1, SIDE.findIndex(([s]) => s >= share));
    const [[s0, o0], [s1, o1]] = [SIDE[i - 1], SIDE[i]];
    return (width / 2) * this.narrow(x) * (o0 + ((o1 - o0) * (share - s0)) / (s1 - s0));
  }

  private bottom(x: number) {
    if (!this.fine) return this.spec.low;
    const r = this.arch;
    const near = this.spec.axles.find((at) => Math.abs(at - x) < r - 1e-4);
    return near === undefined ? this.spec.low : Math.max(this.spec.low, this.spec.radius + Math.sqrt(r * r - (x - near) ** 2));
  }

  private section(x: number): P3[] {
    const { low } = this.spec;
    const [top, bottom] = [this.top(x), this.bottom(x)];
    const points = SIDE.map(([share]): P3 => {
      const y = Math.max(bottom, low + share * (top - low));
      return [x, y, this.side(x, y)];
    });
    const edge = points[points.length - 1][2];
    return [...points, [x, top + 0.022, edge * 0.86], [x, top + 0.04, edge * 0.5], [x, top + 0.045, 0]];
  }

  private skin() {
    const { m } = this;
    const sections = this.stations.map((x) => this.section(x));
    m.glossy(SHINE, () => {
      for (let s = 1; s < sections.length; s++) for (let i = 1; i < sections[s].length; i++) {
        const [a, b] = [sections[s - 1], sections[s]];
        both(m, a[i - 1], b[i - 1], b[i], a[i], i === 1 ? BLACK : PAINT);
      }
      for (const [ring, way] of [[sections[0], -1], [sections[sections.length - 1], 1]] as const) {
        for (let i = 1; i < ring.length; i++) {
          const [[x, y0, z0], [, y1, z1]] = [ring[i - 1], ring[i]];
          m.quad([x, y0, -z0], [x, y0, z0], [x, y1, z1], [x, y1, -z1], [way, 0, 0], i === 1 ? BLACK : PAINT);
        }
      }
    });
  }

  /** Something flat on both sides, wrapped around the body: lamps, stripes, trim. */
  patch(x0: number, x1: number, y0: number, y1: number, color: string, lift = 0.01) {
    // Bend where the skin below bends, or it would show through.
    const xs = [x0, ...this.stations.filter((x) => x > x0 + 1e-3 && x < x1 - 1e-3), x1];
    for (let i = 1; i < xs.length; i++) {
      const [a, b] = [xs[i - 1], xs[i]];
      const open = Math.max(this.bottom(a), this.bottom(b)); // not across a wheel
      if (open > y1) continue;
      const bends = SIDE.map(([share]) => this.spec.low + share * (this.top((a + b) / 2) - this.spec.low));
      const from = Math.max(open, y0);
      const ys = [from, ...bends.filter((y) => y > from + 1e-3 && y < y1 - 1e-3), y1];
      const at = (x: number, y: number): P3 => [x, y, this.side(x, y) + lift];
      for (let k = 1; k < ys.length; k++) both(this.m, at(a, ys[k - 1]), at(b, ys[k - 1]), at(b, ys[k]), at(a, ys[k]), color);
    }
  }

  /** The inside of the wheel arches. */
  private liners() {
    const r = this.arch;
    const inner = this.spec.width / 2 - 0.3;
    for (const x of this.spec.axles) for (const v of [-1, 1]) for (let i = 0; i < 12; i++) {
      const [a, b] = [(i / 12) * Math.PI, ((i + 1) / 12) * Math.PI];
      const at = (angle: number, deep: boolean): P3 => {
        const [px, py] = [x + r * Math.cos(angle), Math.max(this.spec.low, this.spec.radius + r * Math.sin(angle))];
        return [px, py, v * (deep ? inner : this.side(px, py))];
      };
      const mid = (a + b) / 2;
      this.m.quad(at(a, false), at(b, false), at(b, true), at(a, true), [-Math.cos(mid), -Math.sin(mid), 0], SEAM);
      const [[xa, ya, z], [xb, yb]] = [at(a, true), at(b, true)]; // and the wall behind the wheel, or you could look through the car
      this.m.quad([xa, this.spec.low, z], [xb, this.spec.low, z], [xb, yb, z], [xa, ya, z], [0, 0, v], SEAM);
    }
  }

  /** The gap between two panels, along points on the side. */
  seam(...points: [x: number, y: number][]) {
    if (!this.fine) return;
    const half = 0.008;
    for (let i = 1; i < points.length; i++) {
      const [[xa, ya], [xb, yb]] = [points[i - 1], points[i]];
      const long = Math.hypot(xb - xa, yb - ya);
      const [dx, dy] = [(-(yb - ya) / long) * half, ((xb - xa) / long) * half];
      const steps = Math.ceil(long / 0.12);
      const at = (t: number, way: number): P3 => {
        const [x, y] = [xa + (xb - xa) * t + dx * way, ya + (yb - ya) * t + dy * way];
        return [x, y, this.side(x, y) + 0.004];
      };
      for (let s = 0; s < steps; s++) if (this.bottom(at((s + 0.5) / steps, 0)[0]) < at((s + 0.5) / steps, 0)[1]) both(this.m, at(s / steps, -1), at((s + 1) / steps, -1), at((s + 1) / steps, 1), at(s / steps, 1), SEAM);
    }
  }

  /** A door: its gaps and a handle at the back edge. */
  door(x0: number, x1: number, handle = true) {
    const bottom = this.spec.low + 0.13;
    const top = Math.min(this.top(x0), this.top(x1)) - 0.015;
    this.seam([x0, top], [x0, bottom + 0.06], [x0 + 0.06, bottom], [x1 - 0.06, bottom], [x1, bottom + 0.06], [x1, top]);
    if (!handle || !this.fine) return;
    const y = top - 0.13;
    for (const v of [-1, 1]) this.m.box(x0 + 0.17, v * (this.side(x0 + 0.17, y) + 0.012), 0.19, 0.03, 0, y - 0.018, y + 0.018, PAINT);
  }

  /** A flat piece on the front or back face, mirrored to both sides unless it starts at 0. */
  face(end: "front" | "back", z0: number, z1: number, y0: number, y1: number, color: string, lift = 0.008) {
    const way = end === "front" ? 1 : -1;
    const x = this.spec[end] + way * lift;
    for (const v of z0 === 0 ? [1] : [-1, 1]) {
      const inner = z0 === 0 ? -z1 : z0 * v;
      this.m.quad([x, y0, inner], [x, y0, z1 * v], [x, y1, z1 * v], [x, y1, inner], [way, 0, 0], color);
    }
  }

  /** Half the width of the front and back faces. */
  get tip() {
    return (this.spec.width / 2) * (1 - (this.spec.tip ?? 0.2)) * 0.95;
  }

  /** The shader shows what is behind its windows: seats halfway along the front ones. */
  cabin(spec: CabinSpec) {
    const [from, to] = spec.windows[spec.windows.length - 1] ?? [0, 0];
    this.m.partOf([(from + to) / 2 - 0.3, spec.height, spec.closed ? 4 : 3], () => this.shell(spec));
    if (this.fine && spec.windows.length) this.wipers(spec);
  }

  private wipers({ at: [, , roof1, front], height }: CabinSpec) {
    const foot = this.top(front) + 0.05;
    const on = (t: number, z: number): P3 => [front + (roof1 - front) * t, foot + (height + 0.02 - foot) * t + 0.035, z];
    for (const z of [-0.5, 0.06]) tube(this.m, on(0.03, z), on(0.2, z + 0.44), 0.012, 0.008, BLACK, 4);
  }

  /** The gaps around hood or trunk lid, between two places along the car. */
  lid(x0: number, x1: number) {
    if (!this.fine) return;
    const up = 0.006;
    const at = (x: number, share: number): P3 => {
      const edge = this.side(x, this.top(x));
      return [x, this.top(x) + 0.022 + ((0.86 - share) / 0.36) * 0.018 + up, edge * share];
    };
    const xs = [x0, ...this.stations.filter((x) => x > x0 + 1e-3 && x < x1 - 1e-3), x1];
    for (let i = 1; i < xs.length; i++) both(this.m, at(xs[i - 1], 0.845), at(xs[i], 0.845), at(xs[i], 0.83), at(xs[i - 1], 0.83), SEAM);
  }

  private shell({ at: [rear, roof0, roof1, front], height, foot, roof, windows, closed }: CabinSpec) {
    const { m, fine } = this;
    const flat = fine ? [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1] : [0, 1];
    const xs = [rear, ...flat.map((t) => roof0 + (roof1 - roof0) * t), front];
    const roofAt = (x: number) => {
      const t = Math.min(1, Math.max(0, (x - roof0) / (roof1 - roof0)));
      return height - 0.045 * (2 * t - 1) ** 2;
    };
    const out = (x: number, y: number) => {
      const base = this.top(x);
      return Math.min(1, this.narrow(x) / 0.95) * (foot + (roof - foot) * Math.min(1, Math.max(0, (y - base) / (height - base))));
    };
    const sections = xs.map((x, i): P3[] => {
      const base = this.top(x) - 0.02;
      const top = i === 0 || i === xs.length - 1 ? base + 0.05 : roofAt(x);
      const eaves = Math.max(base, top - 0.07);
      const z = out(x, eaves);
      return [[x, base, out(x, base)], [x, eaves, z], [x, top - 0.02, z - 0.035], [x, top + 0.005, z - 0.1], [x, top + 0.03, z * 0.45], [x, top + 0.035, 0]];
    });
    for (let s = 1; s < sections.length; s++) for (let i = 1; i < 6; i++) {
      const [a, b] = [sections[s - 1], sections[s]];
      const screen = (s === sections.length - 1 || (s === 1 && !closed)) && i > 2;
      m.glossy(screen ? MIRROR : SHINE, () => both(m, a[i - 1], b[i - 1], b[i], a[i], screen ? GLASS : PAINT));
    }
    for (const [b0, b1, t0, t1] of windows) {
      const y0 = Math.max(this.top(b0), this.top(b1)) + 0.03;
      const y1 = Math.min(roofAt(t0), roofAt(t1)) - 0.1;
      const pane = (grow: number, lift: number, color: string) => {
        const p = (x: number, y: number): P3 => [x, y, out(x, y) + lift];
        both(m, p(b0 - grow, y0 - grow), p(b1 + grow, y0 - grow), p(t1 + grow, y1 + grow), p(t0 - grow, y1 + grow), color);
      };
      if (fine) pane(0.022, 0.004, BLACK); // rubber
      m.glossy(MIRROR, () => pane(0, 0.009, GLASS));
    }
  }

  mirrors(x: number, y: number, far = 0) {
    for (const v of [-1, 1]) {
      const z = this.side(x, this.top(x) - 0.05) + 0.07 + far;
      if (this.fine) this.m.box(x + 0.01, v * (z - 0.1 - far / 2), 0.06, 0.2 + far, 0, y - 0.065, y - 0.02, BLACK);
      this.m.glossy(SHINE, () => slab(this.m, { x0: x - 0.05, x1: x + 0.1, w: 0.2, h: y - 0.07 }, { x0: x - 0.05, x1: x + 0.05, w: 0.17, h: y + 0.08 }, PAINT, PAINT, v * z));
    }
  }

  wheels(rim = "#b9bec6") {
    const { axles, radius, width } = this.spec;
    for (const x of axles) for (const v of [-1, 1]) {
      if (this.fine) wheel(this.m, x, v * (width / 2 - 0.02), radius, 0.23, rim);
      else {
        this.m.wheel(x, v * (width / 2 - 0.1), radius, 0.22, BLACK, rim);
        hollow(this.m, x, v * (width / 2 + 0.003), radius);
      }
    }
  }
}

/** A quad and its mirror image on the other side of the car, both facing outward. */
export function both(m: MeshBuilder, a: P3, b: P3, c: P3, d: P3, color: string) {
  let [nx, ny, nz] = cross(sub(c, a), sub(d, b));
  const long = Math.hypot(nx, ny, nz);
  if (long < 1e-7) return;
  const way = nz * 1 + ny * 0.2 < 0 ? -1 : 1; // out and up
  [nx, ny, nz] = [(nx / long) * way, (ny / long) * way, (nz / long) * way];
  m.quad(a, b, c, d, [nx, ny, nz], color);
  const flip = ([x, y, z]: P3): P3 => [x, y, -z];
  m.quad(flip(a), flip(b), flip(c), flip(d), [nx, ny, -nz], color);
}

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

type Slab = { x0: number; x1: number; w: number; h: number };

/** A block whose top may be smaller than its bottom. */
export function slab(m: MeshBuilder, a: Slab, b: Slab, side: string, top: string, z = 0) {
  const at = (s: Slab, x: number, v: number): P3 => [x, s.h, z + (v * s.w) / 2];
  const rise = b.h - a.h;
  const unit = (x: number, y: number, w: number): P3 => {
    const n = Math.hypot(x, y, w);
    return [x / n, y / n, w / n];
  };
  for (const v of [-1, 1]) m.quad(at(a, a.x0, v), at(a, a.x1, v), at(b, b.x1, v), at(b, b.x0, v), unit(0, (a.w - b.w) / 2, v * rise), side);
  m.quad(at(a, a.x1, -1), at(a, a.x1, 1), at(b, b.x1, 1), at(b, b.x1, -1), unit(rise, a.x1 - b.x1, 0), side);
  m.quad(at(a, a.x0, -1), at(a, a.x0, 1), at(b, b.x0, 1), at(b, b.x0, -1), unit(-rise, b.x0 - a.x0, 0), side);
  m.quad(at(b, b.x0, -1), at(b, b.x1, -1), at(b, b.x1, 1), at(b, b.x0, 1), [0, 1, 0], top);
}

/** A round bar between two points, thinner at the end if you like. */
export function tube(m: MeshBuilder, a: P3, b: P3, r0: number, r1: number, color: string, sides = 7) {
  const way = sub(b, a);
  const long = Math.hypot(...way);
  const unit: P3 = [way[0] / long, way[1] / long, way[2] / long];
  const helper: P3 = Math.abs(unit[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const raw = cross(unit, helper);
  const size = Math.hypot(...raw);
  const u: P3 = [raw[0] / size, raw[1] / size, raw[2] / size];
  const v = cross(unit, u);
  const out = (i: number): P3 => {
    const [cos, sin] = [Math.cos((i / sides) * Math.PI * 2), Math.sin((i / sides) * Math.PI * 2)];
    return [u[0] * cos + v[0] * sin, u[1] * cos + v[1] * sin, u[2] * cos + v[2] * sin];
  };
  const at = (p: P3, r: number, i: number): P3 => {
    const o = out(i);
    return [p[0] + o[0] * r, p[1] + o[1] * r, p[2] + o[2] * r];
  };
  for (let i = 0; i < sides; i++) {
    m.quad(at(a, r0, i), at(a, r0, i + 1), at(b, r1, i + 1), at(b, r1, i), out(i + 0.5), color);
    m.tri(b, at(b, r1, i), at(b, r1, i + 1), unit, color);
    m.tri(a, at(a, r0, i), at(a, r0, i + 1), [-unit[0], -unit[1], -unit[2]], color);
  }
}

/** Tyre and alloy rim. `face` is where its outer side is. */
export function wheel(m: MeshBuilder, x: number, face: number, radius: number, thick: number, rim: string) {
  m.partOf([x, radius, x > 0 ? 2 : 1], () => stillWheel(m, x, face, radius, thick, rim));
}

function stillWheel(m: MeshBuilder, x: number, face: number, radius: number, thick: number, rim: string) {
  const out = Math.sign(face);
  const sides = 22;
  const at = (a: number, r: number, depth: number): P3 => [x + r * Math.cos(a), radius + r * Math.sin(a), face - out * depth];
  const ring = (r0: number, d0: number, r1: number, d1: number, color: string) => {
    for (let i = 0; i < sides; i++) {
      const [a, b] = [(i / sides) * Math.PI * 2, ((i + 1) / sides) * Math.PI * 2];
      const mid = (a + b) / 2;
      const [along, up] = [r0 - r1, d1 - d0]; // the normal in the (depth, radius) plane
      const long = Math.hypot(along, up) || 1;
      m.quad(at(a, r0, d0), at(b, r0, d0), at(b, r1, d1), at(a, r1, d1), [(Math.cos(mid) * up) / long, (Math.sin(mid) * up) / long, (out * Math.abs(along)) / long], color);
    }
  };
  const inner = radius * 0.68;
  ring(radius, 0.035, radius, thick, BLACK); // tread
  ring(radius * 0.94, 0.004, radius, 0.035, BLACK); // shoulder
  ring(radius * 0.94, 0.004, inner, 0.012, BLACK); // wall
  m.glossy(0.8, () => ring(inner, 0.008, inner * 0.9, 0.03, rim));
  for (let i = 0; i < sides; i++) { // brake and shadow behind the spokes
    m.tri([x, radius, face - out * 0.07], at((i / sides) * Math.PI * 2, inner * 0.92, 0.07), at(((i + 1) / sides) * Math.PI * 2, inner * 0.92, 0.07), [0, 0, out], SEAM);
  }
  m.glossy(0.8, () => {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      m.quad(at(a - 0.5, inner * 0.2, 0.018), at(a + 0.5, inner * 0.2, 0.018), at(a + 0.15, inner * 0.93, 0.024), at(a - 0.15, inner * 0.93, 0.024), [0, 0, out], rim);
    }
    for (let i = 0; i < 10; i++) m.tri([x, radius, face - out * 0.008], at((i / 10) * Math.PI * 2, inner * 0.24, 0.016), at(((i + 1) / 10) * Math.PI * 2, inner * 0.24, 0.016), [0, 0, out], rim);
  });
}

/** From afar: the dark hollow a wheel sits in. */
function hollow(m: MeshBuilder, x: number, z: number, radius: number) {
  const r = radius + 0.075;
  for (let i = 0; i < 6; i++) {
    const [a, b] = [(i / 6) * Math.PI, ((i + 1) / 6) * Math.PI];
    m.tri([x, radius * 0.8, z], [x + r * Math.cos(a), radius + r * Math.sin(a), z], [x + r * Math.cos(b), radius + r * Math.sin(b), z], [0, 0, Math.sign(z)], BLACK);
  }
}
