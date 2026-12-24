import type { City } from "../city/types";
import { MeshBuilder, type P3 } from "./meshBuilder";
import { facades, materials, palette, seeded } from "./palette";

export const FLOOR_HEIGHT = 3.2;
const BASE = 0.15;

export function buildBuildings(city: City) {
  const m = new MeshBuilder();
  const random = seeded(3);

  for (const [x, y, w, d, angle, floors, style] of city.buildings) {
    // A few are carved from wood, like the landmarks.
    const wooden = random() < 0.03;
    const { wall, roof } = wooden ? { wall: materials.limewood, roof: materials.limewood } : facades[style];
    const height = BASE + floors * FLOOR_HEIGHT;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    // The street side is at v = -d / 2.
    const local = (u: number, v: number): [number, number] => [x + u * cos - v * sin, y + u * sin + v * cos];

    if (floors < 12 && random() < 0.45) {
      m.box(...local(0, -d / 2 - 0.65), w * 0.8, 1.3, angle, 2.95, 3.12, materials.card);
    }

    if (floors <= 4 && random() < 0.6) {
      m.box(x, y, w, d, angle, BASE, height, wall, wall, true);
      gable(m, x, y, w, d, angle, height, roof, wall);
      m.box(...local(w * 0.25, d * 0.15), 1, 1, angle, height, height + d * 0.32 + 0.8, roof);
      if (w > 14) {
        // Dormers looking onto the street.
        for (const u of [-w * 0.22, w * 0.08]) {
          m.box(...local(u, -d * 0.3), 2, d * 0.22, angle, height, height + d * 0.24, wall, roof);
          m.box(...local(u, -d * 0.41 - 0.02), 1.2, 0.1, angle, height + 0.7, height + d * 0.24 - 0.4, materials.board);
        }
      }
      continue;
    }

    if (floors >= 12) {
      // Towers step back on a wider base. Some are frosted acrylic.
      const glass = random() < 0.45;
      const skin = glass ? materials.frosted : wall;
      const cap = glass ? materials.frosted : roof;
      const base = BASE + FLOOR_HEIGHT * 4;
      const upper = BASE + FLOOR_HEIGHT * Math.round(floors * 0.75);
      m.box(x, y, w, d, angle, BASE, base, wall, roof, true);
      m.box(x, y, w * 0.84, d * 0.84, angle, base, upper, skin, cap, true);
      m.box(x, y, w * 0.62, d * 0.62, angle, upper, height, skin, cap, true);
      m.box(x, y, 3.4, 3.4, angle, height, height + 3, cap);
      if (random() < 0.5) m.prism(x, y, 0.22, 0.05, height + 3, height + 12 + random() * 6, 5, materials.board);
      continue;
    }

    m.box(x, y, w, d, angle, BASE, height, wall, random() < 0.12 ? palette.lawn : roof, true);
    parapet(m, x, y, w, d, angle, height, wall);
    if (floors >= 4 && random() < 0.4) {
      for (let floor = 1; floor < floors; floor++) {
        const h = BASE + floor * FLOOR_HEIGHT;
        for (const u of [-w * 0.26, w * 0.26]) {
          m.box(...local(u, -d / 2 - 0.5), 2.6, 1, angle, h, h + 0.95, materials.chalk);
        }
      }
    }
    rooftop(m, local, w, d, angle, height, random);
  }
  return m.build();
}

/** Air conditioning, water tanks or solar panels. */
function rooftop(m: MeshBuilder, local: (u: number, v: number) => [number, number], w: number, d: number, angle: number, h: number, random: () => number) {
  const kind = random();
  if (kind < 0.15) {
    const [x, y] = local(w * 0.2, d * 0.12);
    m.prism(x, y, 1.5, 1.5, h + 1.4, h + 4, 10, materials.chalk);
    m.prism(x, y, 1.7, 0, h + 4, h + 5, 10, materials.chalk);
    m.box(x, y, 1.8, 1.8, angle, h, h + 1.4, materials.board);
  } else if (kind < 0.35) {
    for (let u = -w / 2 + 2.4; u < w / 2 - 2; u += 2.6) {
      m.box(...local(u, 0), 2.1, d * 0.45, angle, h + 0.5, h + 0.62, materials.board);
    }
  } else {
    m.box(...local((random() - 0.5) * w * 0.5, (random() - 0.5) * d * 0.4), 2 + random() * 2, 2 + random(), angle, h, h + 1.2 + random(), materials.chalk);
    m.box(...local(-w * 0.3, d * 0.2), 1.3, 1.3, angle, h, h + 0.9, materials.card);
  }
}

function parapet(m: MeshBuilder, x: number, y: number, w: number, d: number, angle: number, h: number, color: string) {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const t = 0.35;
  for (const [u, v, bw, bd] of [
    [0, -d / 2 + t / 2, w, t],
    [0, d / 2 - t / 2, w, t],
    [-w / 2 + t / 2, 0, t, d - 2 * t],
    [w / 2 - t / 2, 0, t, d - 2 * t],
  ]) {
    m.box(x + u * cos - v * sin, y + u * sin + v * cos, bw, bd, angle, h, h + 0.7, color);
  }
}

export function gable(m: MeshBuilder, x: number, y: number, w: number, d: number, angle: number, h: number, roof: string, wall: string) {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const at = (u: number, v: number, z: number): P3 => [x + u * cos - v * sin, z, y + u * sin + v * cos];
  const [hw, hd, rise, eave] = [w / 2, d / 2, d * 0.32, 0.5];
  const drop = (eave * rise) / hd;
  const slope = Math.hypot(hd, rise);
  for (const side of [-1, 1]) {
    const v = side * (hd + eave);
    m.quad(at(-hw, v, h - drop), at(hw, v, h - drop), at(hw, 0, h + rise), at(-hw, 0, h + rise),
      [(-side * sin * rise) / slope, hd / slope, (side * cos * rise) / slope], roof);
    m.tri(at(side * hw, -hd, h), at(side * hw, hd, h), at(side * hw, 0, h + rise), [side * cos, 0, side * sin], wall);
  }
}
