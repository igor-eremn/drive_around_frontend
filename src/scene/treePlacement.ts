import { Polyline } from "../city/polyline";
import type { City } from "../city/types";
import { seeded } from "./palette";

export type Tree = [x: number, y: number, size: number];

function contains(outline: number[], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = outline.length - 3; i < outline.length; j = i, i += 3) {
    const [ax, ay, bx, by] = [outline[i], outline[i + 1], outline[j], outline[j + 1]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** Trees in parks, along the wider streets, and in woods around the city. */
export function placeTrees(city: City): Tree[] {
  const random = seeded(11);
  const trees: Tree[] = [];
  const raised = city.roads
    .filter((r) => r.class === "highway" || r.class === "ramp")
    .map((r) => ({ line: new Polyline(r.path), clear: r.halfWidth + 3 }));
  const river = new Polyline(city.river.path);

  const plant = (x: number, y: number, size: number) => {
    if (raised.some((r) => r.line.distanceTo(x, y) < r.clear)) return;
    if (city.landmarks.some((l) => Math.hypot(l.x - x, l.y - y) < l.radius + 2)) return;
    if (city.stops.some(([sx, sy]) => Math.hypot(sx - x, sy - y) < 19)) return;
    trees.push([x, y, size]);
  };

  for (const area of city.areas) {
    if (area.kind === "pavement") continue;
    const xs = area.outline.filter((_, i) => i % 3 === 0);
    const ys = area.outline.filter((_, i) => i % 3 === 1);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const near = city.buildings.filter(([bx, by]) => bx > x0 && bx < x1 && by > y0 && by < y1);
    const wanted = ((x1 - x0) * (y1 - y0)) / (area.kind === "park" ? 130 : 190);
    for (let i = 0; i < wanted; i++) {
      const [x, y] = [x0 + random() * (x1 - x0), y0 + random() * (y1 - y0)];
      if (!contains(area.outline, x, y)) continue;
      if (near.some(([bx, by, w, d]) => Math.hypot(bx - x, by - y) < Math.hypot(w, d) / 2 + 2)) continue;
      plant(x, y, 0.8 + random() * 0.7);
    }
  }

  for (const road of city.roads) {
    if (road.class !== "avenue" && road.class !== "boulevard") continue;
    const line = new Polyline(road.path);
    for (let s = 9; s < line.length - 9; s += 15) {
      const p = line.at(s);
      if (river.distanceTo(p.x, p.y) < city.river.width / 2 + 6) continue;
      for (const side of road.median >= 3 ? [-1, 0, 1] : [-1, 1]) {
        const o = side * (road.halfWidth + 1.4);
        plant(p.x + p.rx * o, p.y + p.ry * o, 0.6 + random() * 0.2);
      }
    }
  }

  for (let grove = 0; grove < 110; grove++) {
    const angle = random() * Math.PI * 2;
    const reach = 1 + random() * 0.55;
    const [gx, gy] = [Math.cos(angle) * 1290 * reach, Math.sin(angle) * 1020 * reach];
    for (let i = 0; i < 14; i++) {
      const [x, y] = [gx + (random() - 0.5) * 90, gy + (random() - 0.5) * 90];
      if (river.distanceTo(x, y) > city.river.width / 2 + 5 && (Math.abs(x) > 1060 || Math.abs(y) > 815)) {
        plant(x, y, 1 + random() * 0.9);
      }
    }
  }
  return trees;
}
