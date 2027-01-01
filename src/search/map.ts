import type { City } from "../city/types";
import type { Run } from "../net/protocol";

const LAND = "#0f1730";
const PARK = "#13243a";
const WATER = "#0a2447";
const ROAD = "#2b3762";
const LOOKED = "#4a86ff";
const NEW = "#e4f0ff";
const ROUTE = "#ffb454";
const INK = "#f6ecd9";
const FRESH = 24; // steps a block stays brighter than the rest

export type Flat = { base: [path: Path2D, color: string, width: number][]; links: Path2D[]; joins: (from: number, to: number) => Path2D; ends: [number, number][]; box: { x: number; y: number; w: number; h: number } };

function trace(points: number[], close = false) {
  const path = new Path2D();
  for (let i = 0; i < points.length; i += 3) path.lineTo(points[i], points[i + 1]);
  if (close) path.closePath();
  return path;
}

/** The city as flat shapes, in metres. A width of 0 means filled. */
export function flatten(city: City): Flat {
  const xs = city.links.flatMap((l) => l.path.filter((_, i) => i % 3 === 0));
  const ys = city.links.flatMap((l) => l.path.filter((_, i) => i % 3 === 1));
  const [x, y] = [Math.min(...xs) - 50, Math.min(...ys) - 50];
  return {
    base: [
      ...city.areas.filter((a) => a.kind === "park").map((a): Flat["base"][number] => [trace(a.outline, true), PARK, 0]),
      [trace(city.river.path), WATER, city.river.width],
      ...city.roads.map((r): Flat["base"][number] => [trace(r.path), ROAD, r.halfWidth * 2]),
    ],
    links: city.links.map((l) => trace(l.path)),
    // Across the junction between two links.
    joins: (from, to) => trace([...city.links[from].path.slice(-3), ...city.links[to].path.slice(0, 3)]),
    ends: city.links.map((l) => middle(l.path)),
    box: { x, y, w: Math.max(...xs) + 50 - x, h: Math.max(...ys) + 50 - y },
  };
}

function middle(path: number[]): [number, number] {
  const at = Math.floor(path.length / 6) * 3;
  const before = Math.max(0, at - 3);
  return path.length === 6 ? [(path[0] + path[3]) / 2, (path[1] + path[4]) / 2] : [(path[at] + path[before]) / 2, (path[at + 1] + path[before + 1]) / 2];
}

/** Pixels per metre, and where the city starts, to fit it in the middle. */
export function fit({ box }: Flat, width: number, height: number) {
  const scale = Math.min(width / box.w, height / box.h);
  return { scale, left: (width - box.w * scale) / 2 - box.x * scale, top: (height - box.h * scale) / 2 - box.y * scale };
}

export function drawCity(ctx: CanvasRenderingContext2D, flat: Flat, width: number, height: number) {
  const { scale, left, top } = fit(flat, width, height);
  const sharp = ctx.canvas.width / width;
  ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
  ctx.fillStyle = LAND;
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(sharp * scale, 0, 0, sharp * scale, sharp * left, sharp * top);
  ctx.lineCap = ctx.lineJoin = "round";
  for (const [path, color, across] of flat.base) {
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = across;
    if (across) ctx.stroke(path);
    else ctx.fill(path);
  }
}

/** What a search has seen after that many steps, and once it has arrived, its way. */
export function drawSearch(ctx: CanvasRenderingContext2D, flat: Flat, width: number, height: number, start: number | null, goal: number | null, run: Run | null, step: number) {
  const { scale, left, top } = fit(flat, width, height);
  const sharp = ctx.canvas.width / width;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(sharp * scale, 0, 0, sharp * scale, sharp * left, sharp * top);
  ctx.lineCap = ctx.lineJoin = "round";
  if (run) {
    const count = run.visits.length / 2;
    const seen = Math.min(count, Math.floor(step));
    const arrived = step >= count;
    ctx.lineWidth = Math.max(9, 2.4 / scale);
    ctx.strokeStyle = LOOKED;
    ctx.globalAlpha = arrived ? 0.5 : 0.85;
    const look = (i: number) => {
      const [link, from] = [run.visits[i * 2], run.visits[i * 2 + 1]];
      const line = new Path2D(flat.links[link]);
      if (from >= 0) line.addPath(flat.joins(from, link));
      ctx.stroke(line);
    };
    for (let i = 0; i < seen; i++) look(i);
    ctx.strokeStyle = NEW;
    for (let i = Math.max(0, Math.ceil(step - FRESH)); i < seen; i++) {
      ctx.globalAlpha = 1 - (step - i) / FRESH;
      look(i);
    }
    ctx.globalAlpha = 1;
    if (arrived) {
      ctx.strokeStyle = ROUTE;
      ctx.lineWidth = Math.max(18, 5 / scale);
      run.path.slice(0, Math.ceil(step - count)).forEach((link, i) => {
        ctx.stroke(flat.links[link]);
        if (i > 0) ctx.stroke(flat.joins(run.path[i - 1], link));
      });
    }
  }
  ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
  if (start !== null) mark(ctx, flat.ends[start], "Start", false);
  if (goal !== null) mark(ctx, flat.ends[goal], "Destination", true);

  function mark(ctx: CanvasRenderingContext2D, [x, y]: [number, number], text: string, filled: boolean) {
    const [px, py] = [x * scale + left, y * scale + top];
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.fillStyle = filled ? ROUTE : LAND;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.font = '700 15px "Sofia Sans Semi Condensed", "Arial Narrow", sans-serif';
    const wide = ctx.measureText(text).width;
    const tx = px + 13 + wide > width - 4 ? px - 13 - wide : px + 13;
    ctx.lineWidth = 5;
    ctx.strokeStyle = LAND;
    ctx.strokeText(text, tx, py + 5);
    ctx.fillStyle = INK;
    ctx.fillText(text, tx, py + 5);
  }
}
