import * as THREE from "three";
import { Polyline } from "../city/polyline";
import type { City } from "../city/types";
import { inks } from "./palette";

/** Half the printed sheet, in metres. It has six folds across and four down. */
export const SHEET = { x: 1180, y: 960 };
export const SHEET_BOTTOM = -6;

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
  ctx.strokeStyle = inks.white;
  ctx.fillStyle = inks.ink;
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
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }),
  );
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

/** The printed margin: grid references and the title. */
export function marginNotes() {
  const labels: Label[] = [];
  const across = (text: string, x: number, y: number, height: number) =>
    labels.push({ text, path: [x - 600, y, 0, x + 600, y, 0], height });
  for (let i = 0; i < 6; i++) {
    const x = -SHEET.x + ((i + 0.5) * SHEET.x) / 3;
    for (const y of [-SHEET.y + 40, SHEET.y - 40]) if (y < 0 || i > 1) across("ABCDEF"[i], x, y, 44);
  }
  for (let i = 0; i < 4; i++) {
    const y = -SHEET.y + ((i + 0.5) * SHEET.y) / 2;
    for (const x of [-SHEET.x + 36, SHEET.x - 36]) across(String(i + 1), x, y, 44);
  }
  across("DriveAround city map", -SHEET.x + 350, SHEET.y - 48, 72);
  return lettering(labels, false);
}
