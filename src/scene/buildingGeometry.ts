import * as THREE from "three";
import type { City } from "../city/types";
import { GLASS_WALL, MeshBuilder, type P3 } from "./meshBuilder";
import { facades, glassTowers, seeded } from "./palette";

export const FLOOR_HEIGHT = 3.2;
const BASE = 0.15;
const SHADE = 0.72; // walls darken toward the ground, like soft contact shadow

const AWNINGS = ["#c8493a", "#2f7f79", "#e0a93b", "#4a6c9b", "#f1ece0"];

export function buildBuildings(city: City) {
  const m = new MeshBuilder();
  const random = seeded(3);
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)];

  for (const [x, y, w, d, angle, floors, style] of city.buildings) {
    const { wall, roof } = facades[style];
    const height = BASE + floors * FLOOR_HEIGHT;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    // The street side is at v = -d / 2.
    const local = (u: number, v: number): [number, number] => [x + u * cos - v * sin, y + u * sin + v * cos];

    if (floors < 12 && random() < 0.45) {
      m.box(...local(0, -d / 2 - 0.65), w * 0.8, 1.3, angle, 2.95, 3.12, pick(AWNINGS));
    }

    if (floors <= 4 && random() < 0.6) {
      m.box(x, y, w, d, angle, BASE, height, wall, wall, "grid", SHADE);
      gable(m, x, y, w, d, angle, height, roof, wall);
      m.box(...local(w * 0.25, d * 0.15), 1, 1, angle, height, height + d * 0.32 + 0.8, roof);
      if (w > 14) {
        // Dormers looking onto the street.
        for (const u of [-w * 0.22, w * 0.08]) {
          m.box(...local(u, -d * 0.3), 2, d * 0.22, angle, height, height + d * 0.24, wall, roof);
          m.box(...local(u, -d * 0.41 - 0.02), 1.2, 0.1, angle, height + 0.7, height + d * 0.24 - 0.4, "#3a4f5e");
        }
      }
      continue;
    }

    if (floors >= 12) {
      // Towers step back on a wider base. Some are all glass.
      const glass = random() < 0.45;
      const skin = glass ? pick(glassTowers) : wall;
      const cap = glass ? "#7f909b" : roof;
      const windows = glass ? "glass" : "grid";
      const base = BASE + FLOOR_HEIGHT * 4;
      const upper = BASE + FLOOR_HEIGHT * Math.round(floors * 0.75);
      m.box(x, y, w, d, angle, BASE, base, wall, roof, "grid", SHADE);
      m.box(x, y, w * 0.84, d * 0.84, angle, base, upper, skin, cap, windows);
      m.box(x, y, w * 0.62, d * 0.62, angle, upper, height, skin, cap, windows);
      m.box(x, y, 3.4, 3.4, angle, height, height + 3, cap);
      if (random() < 0.5) m.prism(x, y, 0.22, 0.05, height + 3, height + 12 + random() * 6, 5, "#c9ced3");
      continue;
    }

    m.box(x, y, w, d, angle, BASE, height, wall, random() < 0.15 ? "#8fb072" : roof, "grid", SHADE);
    parapet(m, x, y, w, d, angle, height, wall);
    if (floors >= 4 && random() < 0.4) {
      for (let floor = 1; floor < floors; floor++) {
        const h = BASE + floor * FLOOR_HEIGHT;
        for (const u of [-w * 0.26, w * 0.26]) {
          m.box(...local(u, -d / 2 - 0.5), 2.6, 1, angle, h, h + 0.95, "#e9e4d8");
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
    m.prism(x, y, 1.5, 1.5, h + 1.4, h + 4, 10, "#a57b58");
    m.prism(x, y, 1.7, 0, h + 4, h + 5, 10, "#6f5a48");
    m.box(x, y, 1.8, 1.8, angle, h, h + 1.4, "#5d666c");
  } else if (kind < 0.35) {
    for (let u = -w / 2 + 2.4; u < w / 2 - 2; u += 2.6) {
      m.box(...local(u, 0), 2.1, d * 0.45, angle, h + 0.5, h + 0.62, "#33506e");
    }
  } else {
    m.box(...local((random() - 0.5) * w * 0.5, (random() - 0.5) * d * 0.4), 2 + random() * 2, 2 + random(), angle, h, h + 1.2 + random(), "#b9bdbd");
    m.box(...local(-w * 0.3, d * 0.2), 1.3, 1.3, angle, h, h + 0.9, "#cfd2d0");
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

/** Vertex-coloured walls with windows drawn in the shader: no extra geometry. */
export function buildingMaterial() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 facade;\nvarying vec2 vFacade;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFacade = facade;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vFacade;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        if (vFacade.x >= 0.0) {
          bool curtain = vFacade.x >= ${GLASS_WALL.toFixed(1)};
          vec2 wall = vec2(curtain ? vFacade.x - ${GLASS_WALL.toFixed(1)} : vFacade.x, vFacade.y);
          vec2 cell = vec2(curtain ? 1.8 : 2.7, ${FLOOR_HEIGHT.toFixed(1)});
          vec2 grid = (wall - vec2(0.0, ${BASE})) / cell;
          vec2 blur = max(fwidth(grid), vec2(0.001));
          vec2 f = fract(grid);
          bool shop = grid.y < 1.0;
          vec2 lo = shop ? vec2(0.08, 0.05) : vec2(0.26, 0.28);
          vec2 hi = shop ? vec2(0.92, 0.72) : vec2(0.74, 0.82);
          if (curtain) { lo = vec2(0.05, 0.14); hi = vec2(0.95, 0.98); }
          vec2 inside = smoothstep(lo - blur, lo + blur, f) * (1.0 - smoothstep(hi - blur, hi + blur, f));
          // Too far away to resolve: use the average instead of flickering.
          float far = smoothstep(0.35, 0.9, max(blur.x, blur.y));
          float glass = mix(inside.x * inside.y, (hi.x - lo.x) * (hi.y - lo.y), far);
          float pane = mix(fract(sin(dot(floor(grid), vec2(12.99, 78.23))) * 43758.5), 0.5, far);
          diffuseColor.rgb = mix(diffuseColor.rgb, curtain ? mix(vec3(0.13, 0.27, 0.34), vec3(0.3, 0.5, 0.58), pane) : mix(vec3(0.07, 0.14, 0.2), vec3(0.22, 0.36, 0.46), pane), glass * 0.85);
        }`,
      );
  };
  return material;
}
