export type Sample = { x: number; y: number; z: number; rx: number; ry: number };

export const LANE_WIDTH = 3.4;

/** A path that can be sampled by distance; (rx, ry) points to its right. */
export class Polyline {
  readonly length: number;
  readonly marks: number[] = [0];
  private readonly flat: number[];

  constructor(flat: number[]) {
    this.flat = flat;
    for (let i = 3; i < flat.length; i += 3) {
      const step = Math.hypot(flat[i] - flat[i - 3], flat[i + 1] - flat[i - 2]);
      this.marks.push(this.marks[this.marks.length - 1] + step);
    }
    this.length = this.marks[this.marks.length - 1];
  }

  private right(vertex: number): [number, number] {
    const last = this.marks.length - 1;
    const a = Math.max(0, vertex - 1) * 3;
    const b = Math.min(last, vertex + 1) * 3;
    const dx = this.flat[b] - this.flat[a];
    const dy = this.flat[b + 1] - this.flat[a + 1];
    const n = Math.hypot(dx, dy) || 1;
    return [-dy / n, dx / n];
  }

  at(distance: number): Sample {
    const s = Math.min(this.length, Math.max(0, distance));
    let i = 0;
    while (i < this.marks.length - 2 && this.marks[i + 1] < s) i++;
    const t = (s - this.marks[i]) / (this.marks[i + 1] - this.marks[i] || 1);
    const p = this.flat;
    const k = i * 3;
    const [ax, ay] = this.right(i);
    const [bx, by] = this.right(i + 1);
    return {
      x: p[k] + (p[k + 3] - p[k]) * t,
      y: p[k + 1] + (p[k + 4] - p[k + 1]) * t,
      z: p[k + 2] + (p[k + 5] - p[k + 2]) * t,
      rx: ax + (bx - ax) * t,
      ry: ay + (by - ay) * t,
    };
  }

  /** Samples from one distance to another, including every vertex between. */
  between(from: number, to: number): Sample[] {
    const inner = this.marks.filter((s) => s > from + 0.01 && s < to - 0.01);
    return [from, ...inner, to].map((s) => this.at(s));
  }

  distanceTo(x: number, y: number): number {
    let best = Infinity;
    for (let i = 3; i < this.flat.length; i += 3) {
      const ax = this.flat[i - 3];
      const ay = this.flat[i - 2];
      const dx = this.flat[i] - ax;
      const dy = this.flat[i + 1] - ay;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y));
    }
    return best;
  }
}
