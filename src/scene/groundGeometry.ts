import { LANE_WIDTH, Polyline } from "../city/polyline";
import type { City, Road } from "../city/types";
import { addRoadDetails } from "./detailGeometry";
import { MeshBuilder, type P3 } from "./meshBuilder";
import { SHEET, SHEET_BOTTOM } from "./mapSheet";
import { palette } from "./palette";

const WATER_LEVEL = -3.5;
const PAVEMENT = 0.15;
// Ramps and expressway ends cross the pavement, so they sit just above it.
const OVER_PAVEMENT = 0.22;

const roadInk = (road: Road) =>
  road.class === "highway" || road.class === "ramp" ? palette.highway : road.class === "boulevard" ? palette.boulevard : road.class === "avenue" || road.class === "ring" ? palette.avenue : palette.street;
const RANK = ["street", "ring", "avenue", "boulevard"];

const elevated = (road: Road) => road.class === "highway" || road.class === "ramp";

/** Land, river, blocks, and road surfaces. */
export function buildGround(city: City) {
  const m = new MeshBuilder();
  const river = new Polyline(city.river.path);
  const bank = city.river.width / 2;

  // The sheet is cut along the river, which leaves it at both short edges.
  const samples = river.between(0, river.length).filter((s) => Math.abs(s.x) < SHEET.x + 12);
  for (const s of [samples[0], samples[samples.length - 1]]) s.x = Math.sign(s.x) * SHEET.x;
  for (let i = 1; i < samples.length; i++) {
    const [a, b] = [samples[i - 1], samples[i]];
    for (const side of [-1, 1]) {
      const [ax, ay] = [a.x + a.rx * bank * side, a.y + a.ry * bank * side];
      const [bx, by] = [b.x + b.rx * bank * side, b.y + b.ry * bank * side];
      const land = -0.05;
      m.quad([ax, land, ay], [bx, land, by], [bx, land, side * SHEET.y], [ax, land, side * SHEET.y], [0, 1, 0], palette.grass, undefined, "none");
      m.quad([ax, SHEET_BOTTOM, side * SHEET.y], [bx, SHEET_BOTTOM, side * SHEET.y], [bx, land, side * SHEET.y], [ax, land, side * SHEET.y], [0, 0, side], palette.grass, undefined, "ends");
      m.quad([ax, WATER_LEVEL, ay], [bx, WATER_LEVEL, by], [bx, land, by], [ax, land, ay], [-a.rx * side, 0, -a.ry * side], palette.bank, undefined, "ends");
    }
  }

  for (let i = 1; i < samples.length; i++) {
    const at = (s: (typeof samples)[number], side: number): P3 => [s.x + s.rx * bank * side, WATER_LEVEL, s.y + s.ry * bank * side];
    m.quad(at(samples[i - 1], -1), at(samples[i], -1), at(samples[i], 1), at(samples[i - 1], 1), [0, 1, 0], palette.water, undefined, "none");
  }
  // The short edges of the sheet.
  for (const s of [samples[0], samples[samples.length - 1]]) {
    const side = Math.sign(s.x);
    for (const [from, to, top] of [[-SHEET.y, s.y - bank, -0.05], [s.y - bank, s.y + bank, WATER_LEVEL], [s.y + bank, SHEET.y, -0.05]]) {
      m.quad([s.x, SHEET_BOTTOM, from], [s.x, SHEET_BOTTOM, to], [s.x, top, to], [s.x, top, from], [side, 0, 0], palette.grass);
    }
  }

  for (const area of city.areas) {
    if (area.kind === "pavement") {
      m.polygon(area.outline, PAVEMENT, palette.pavement);
      m.skirt(area.outline, -0.05, PAVEMENT, palette.curb);
    } else {
      m.polygon(area.outline, PAVEMENT + 0.04, area.kind === "park" ? palette.lawn : palette.plaza);
    }
  }

  const rampEnds = city.roads.filter(elevated).flatMap((r) => [r.path.slice(0, 3), r.path.slice(-3)]);
  // A junction takes the colour of its most important street.
  const rank = city.junctions.map(() => 0);
  for (const link of city.links) rank[link.node] = Math.max(rank[link.node], RANK.indexOf(city.roads[link.road].class));
  for (const j of city.junctions) {
    const [x, y, z] = j.outline;
    const meetsRamp = rampEnds.some((p) => Math.hypot(p[0] - x, p[1] - y) < 40);
    m.polygon(j.outline, z > 1 ? z : meetsRamp ? OVER_PAVEMENT : 0, z > 1 ? palette.highway : [palette.street, palette.avenue, palette.avenue, palette.boulevard][rank[city.junctions.indexOf(j)]]);
  }

  for (const road of city.roads) {
    const line = new Polyline(road.path);
    const w = road.halfWidth;
    // A slab under each end hides the hairline where road and junction meet.
    for (const s of [0, line.length]) {
      const p = line.at(s);
      const top = (elevated(road) ? Math.max(p.z, OVER_PAVEMENT) : 0) - 0.01;
      m.box(p.x, p.y, 1, w * 2, Math.atan2(-p.rx, p.ry), top - 0.01, top, roadInk(road));
    }
    if (elevated(road)) {
      m.strip(line, 0, line.length, -w, w, palette.highway, 0, OVER_PAVEMENT);
      continue;
    }
    // Tuck the edge under the pavement so no gap shows on curves.
    m.strip(line, 0, line.length, -w - 0.5, w + 0.5, roadInk(road));
    if (road.median >= 3) {
      m.rail(line, 3, line.length - 3, 0, road.median - 0.6, 0, 0.25, palette.lawn);
    } else if (road.median > 0) {
      m.rail(line, 2, line.length - 2, 0, road.median - 1.2, 0, 0.3, palette.concrete);
    }
  }
  return m.build();
}

/** Lines painted on the roads. Drawn separately with a depth offset. */
export function buildMarkings(city: City) {
  const m = new MeshBuilder();
  const lift = 0.02;

  for (const road of city.roads) {
    const line = new Polyline(road.path);
    const floor = elevated(road) ? OVER_PAVEMENT : 0;
    const solid = (offset: number, color: string, width = 0.16) =>
      m.strip(line, 0, line.length, offset - width / 2, offset + width / 2, color, lift, floor);
    const dashed = (offset: number, on = 3, off = 6) => {
      for (let s = 2; s + on < line.length; s += on + off) {
        m.strip(line, s, s + on, offset - 0.08, offset + 0.08, palette.paint, lift, floor);
      }
    };

    if (road.back === 0) {
      const edge = (road.fwd * LANE_WIDTH) / 2;
      solid(-edge, palette.paint);
      solid(edge, palette.paint);
      continue;
    }
    if (road.median === 0) {
      if (road.fwd > 1) {
        solid(-0.18, palette.centerPaint);
        solid(0.18, palette.centerPaint);
      } else {
        dashed(0, 4, 4);
      }
    }
    for (const [side, lanes] of [[1, road.fwd], [-1, road.back]]) {
      const start = road.median / 2;
      for (let i = 1; i < lanes; i++) dashed(side * (start + i * LANE_WIDTH));
      if (road.class === "highway") {
        solid(side * (start + lanes * LANE_WIDTH), palette.paint);
        if (start > 0) solid(side * (start + 0.1), palette.paint);
      }
    }
  }

  for (const [x, y, heading] of city.spots) {
    // The bay's rear line; the next bay draws its front.
    const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
    m.box(x - cos * 3.7, y - sin * 3.7, 0.12, 2.3, heading, lift - 0.01, lift, palette.paint);
  }

  addRoadDetails(m, city, lift);

  for (const link of city.links) {
    if (!city.junctions[link.node].signal) continue;
    const line = new Polyline(link.path);
    // Zebra crossing in the junction mouth.
    const end = line.at(line.length);
    const [dx, dy] = [end.ry, -end.rx];
    const angle = Math.atan2(dy, dx);
    const road = city.roads[link.road];
    if (elevated(road)) continue;
    const half = road.halfWidth - 0.6;
    const center = road.median / 2 + link.width / 2;
    for (let u = -half; u <= half; u += 1.2) {
      const [px, py] = [end.x + end.rx * (u - center) + dx * 2.6, end.y + end.ry * (u - center) + dy * 2.6];
      m.box(px, py, 2.6, 0.6, angle, lift - 0.01, lift, palette.paint);
    }
  }
  return m.build();
}

/** Bridge decks, the raised expressway's sides and its pillars. */
export function buildStructures(city: City) {
  const m = new MeshBuilder();
  const river = new Polyline(city.river.path);
  const streets = city.roads.filter((r) => !elevated(r)).map((r) => ({ road: r, line: new Polyline(r.path) }));

  for (const { road, line } of streets) {
    let from = -1;
    let to = -1;
    for (let s = 0; s <= line.length; s += 2) {
      const p = line.at(s);
      if (river.distanceTo(p.x, p.y) < city.river.width / 2 + 4) {
        if (from < 0) from = s;
        to = s;
      }
    }
    if (from < 0) continue;
    const w = road.halfWidth;
    for (const side of [-1, 1]) {
      m.strip(line, from, to, side * (w - 0.1), side * (w + 2.4), palette.pavement, PAVEMENT);
      m.rail(line, from, to, side * (w + 2.5), 0.4, -1.4, 1.1, palette.concrete);
    }
    for (const t of [0.25, 0.5, 0.75]) {
      const p = line.at(from + (to - from) * t);
      m.box(p.x, p.y, 3, w * 2 + 3, Math.atan2(-p.rx, p.ry), WATER_LEVEL - 1, -0.3, palette.bank);
    }
  }

  for (const road of city.roads.filter(elevated)) {
    const line = new Polyline(road.path);
    for (const side of [-1, 1]) {
      m.rail(line, 0, line.length, side * (road.halfWidth - 0.1), 0.35, -1.1, 0.85, palette.concrete);
    }
    if (road.median > 0) m.rail(line, 0, line.length, 0, 0.5, 0, 0.8, palette.concrete);
    for (let s = 12; s < line.length - 6; s += 26) {
      const p = line.at(s);
      const clear = streets.every(({ road: r, line: l }) => l.distanceTo(p.x, p.y) > r.halfWidth + 1.5);
      if (p.z < 2.5 || !clear) continue;
      const angle = Math.atan2(-p.rx, p.ry);
      m.box(p.x, p.y, 1.6, Math.max(1.6, road.halfWidth * 0.7), angle, 0, p.z - 1.6, palette.concrete, palette.concrete);
      m.box(p.x, p.y, 2, road.halfWidth * 1.8, angle, p.z - 1.8, p.z - 0.6, palette.concrete);
    }
  }
  return m.build();
}
