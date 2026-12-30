import * as THREE from "three";
import { Polyline } from "../city/polyline";
import type { City } from "../city/types";
import { model } from "./model";
import { materials } from "./palette";

/** Half the wooden base the model stands on, in metres. */
export const BASE = { x: 1180, y: 960 };
export const BASE_BOTTOM = -26;

const FONT = '700 72px "Sofia Sans Semi Condensed"';
const ROW = 96;
const COLUMNS = 4;

type Label = { text: string; path: number[]; height: number };

/** Lettering bent along paths, drawn from one shared texture. */
async function lettering(labels: Label[], halo: boolean) {
  await document.fonts.load(FONT);
  const names = [...new Set(labels.map((l) => l.text))];
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = Math.ceil(names.length / COLUMNS) * ROW;
  const cell = canvas.width / COLUMNS;
  const ctx = canvas.getContext("2d")!;
  ctx.font = FONT;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 14;
  ctx.strokeStyle = materials.plaster;
  ctx.fillStyle = materials.graphite;
  const boxes = new Map(
    names.map((text, i) => {
      const [x, y] = [(i % COLUMNS) * cell, Math.floor(i / COLUMNS) * ROW];
      const width = Math.min(cell - 20, ctx.measureText(text).width);
      if (halo) ctx.strokeText(text, x + 10, y + ROW / 2, width);
      ctx.fillText(text, x + 10, y + ROW / 2, width);
      return [text, { x, y, width: width + 20 }] as const;
    }),
  );

  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const { text, path, height } of labels) {
    const box = boxes.get(text)!;
    let line = new Polyline(path);
    const middle = line.at(line.length / 2);
    // Read left to right, or bottom to top.
    if (middle.ry < -0.2 || (Math.abs(middle.ry) <= 0.2 && middle.rx < 0)) {
      const points = [];
      for (let i = path.length - 3; i >= 0; i -= 3) points.push(...path.slice(i, i + 3));
      line = new Polyline(points);
    }
    const length = (box.width / ROW) * height;
    if (length > line.length) continue;
    const steps = Math.max(1, Math.ceil(length / 8));
    for (let i = 0; i <= steps; i++) {
      const p = line.at((line.length - length) / 2 + (length * i) / steps);
      const base = position.length / 3;
      for (const side of [-1, 1]) {
        position.push(p.x + (p.rx * side * height) / 2, Math.max(p.z, 0.2) + 0.1, p.y + (p.ry * side * height) / 2);
        uv.push((box.x + (box.width * i) / steps) / canvas.width, 1 - (box.y + (side > 0 ? ROW : 0)) / canvas.height);
      }
      if (i > 0) index.push(base - 2, base - 1, base + 1, base - 2, base + 1, base);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 });
  // Dark letters on light streets, light letters on dark ones.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = model.night;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uNight;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.95, 0.88, 0.74), vec3(0.004, 0.007, 0.02), smoothstep(0.1, 0.7, diffuseColor.g)), uNight);`);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 4; // over the light of the traffic
  return mesh;
}

/** Street names, printed along the streets every few blocks. */
export function streetNames(city: City) {
  const labels: Label[] = [];
  for (const road of city.roads) {
    if (road.class === "ramp") continue;
    const line = new Polyline(road.path);
    const height = road.class === "street" ? 15 : 20;
    const every = 420;
    const count = Math.max(1, Math.round(line.length / every));
    for (let i = 0; i < count; i++) {
      const middle = ((i + 0.5) / count) * line.length;
      const reach = Math.min(130, line.length / 2);
      const path = line.between(Math.max(0, middle - reach), Math.min(line.length, middle + reach)).flatMap((p) => [p.x, p.y, p.z]);
      labels.push({ text: road.name, path, height });
    }
  }
  return lettering(labels, true);
}

/** The title, in the corner of the base. */
export function title() {
  const [x, y] = [-BASE.x + 250, BASE.y - 40];
  return lettering([{ text: "DriveAround", path: [x - 600, y, 0, x + 600, y, 0], height: 60 }], false);
}
