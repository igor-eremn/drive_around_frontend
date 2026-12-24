import * as THREE from "three";
import type { City } from "../city/types";
import { MeshBuilder, type P3 } from "./meshBuilder";
import { facades, seeded } from "./palette";

export const FLOOR_HEIGHT = 3.2;
const BASE = 0.15;
const SHADE = 0.72; // walls darken toward the ground, like soft contact shadow

export function buildBuildings(city: City) {
  const m = new MeshBuilder();
  const random = seeded(3);

  for (const [x, y, w, d, angle, floors, style] of city.buildings) {
    const { wall, roof } = facades[style];
    const height = BASE + floors * FLOOR_HEIGHT;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const local = (u: number, v: number): [number, number] => [x + u * cos - v * sin, y + u * sin + v * cos];

    if (floors <= 4 && random() < 0.6) {
      m.box(x, y, w, d, angle, BASE, height, wall, wall, true, SHADE);
      gable(m, x, y, w, d, angle, height, roof, wall);
      const [cx, cy] = local(w * 0.25, d * 0.15);
      m.box(cx, cy, 1, 1, angle, height, height + d * 0.32 + 0.8, roof);
      continue;
    }

    if (floors >= 12) {
      // Towers step back on a wider base.
      const base = BASE + FLOOR_HEIGHT * 4;
      const upper = BASE + FLOOR_HEIGHT * Math.round(floors * 0.75);
      m.box(x, y, w, d, angle, BASE, base, wall, roof, true, SHADE);
      m.box(x, y, w * 0.84, d * 0.84, angle, base, upper, wall, roof, true);
      m.box(x, y, w * 0.62, d * 0.62, angle, upper, height, wall, roof, true);
      m.box(x, y, 3.4, 3.4, angle, height, height + 3, roof);
      continue;
    }

    m.box(x, y, w, d, angle, BASE, height, wall, roof, true, SHADE);
    parapet(m, x, y, w, d, angle, height, wall);
    const [ux, uy] = local((random() - 0.5) * w * 0.5, (random() - 0.5) * d * 0.4);
    m.box(ux, uy, 2 + random() * 2, 2 + random(), angle, height, height + 1.2 + random(), "#b9bdbd");
  }
  return m.build();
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

function gable(m: MeshBuilder, x: number, y: number, w: number, d: number, angle: number, h: number, roof: string, wall: string) {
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
          vec2 cell = vec2(2.7, ${FLOOR_HEIGHT.toFixed(1)});
          vec2 grid = (vFacade - vec2(0.0, ${BASE})) / cell;
          vec2 blur = max(fwidth(grid), vec2(0.001));
          vec2 f = fract(grid);
          bool shop = grid.y < 1.0;
          vec2 lo = shop ? vec2(0.08, 0.05) : vec2(0.26, 0.28);
          vec2 hi = shop ? vec2(0.92, 0.72) : vec2(0.74, 0.82);
          vec2 inside = smoothstep(lo - blur, lo + blur, f) * (1.0 - smoothstep(hi - blur, hi + blur, f));
          // Too far away to resolve: use the average instead of flickering.
          float far = smoothstep(0.35, 0.9, max(blur.x, blur.y));
          float glass = mix(inside.x * inside.y, (hi.x - lo.x) * (hi.y - lo.y), far);
          float pane = mix(fract(sin(dot(floor(grid), vec2(12.99, 78.23))) * 43758.5), 0.5, far);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.07, 0.14, 0.2), vec3(0.22, 0.36, 0.46), pane), glass * 0.85);
        }`,
      );
  };
  return material;
}
