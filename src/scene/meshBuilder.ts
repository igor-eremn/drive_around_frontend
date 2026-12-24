import * as THREE from "three";
import type { Polyline } from "../city/polyline";
import { toInk } from "./palette";

export type P3 = [x: number, height: number, y: number];
export type Windows = "none" | "grid" | "glass";

/** Added to a wall's u coordinate to ask the shader for a glass curtain wall. */
export const GLASS_WALL = 1000;

/**
 * Collects flat-shaded, vertex-coloured faces into one geometry, so the whole
 * city draws in a handful of calls. City (x, y, z-up) maps to three (x, z, y).
 */
export class MeshBuilder {
  private position: number[] = [];
  private normal: number[] = [];
  private color: number[] = [];
  private facade: number[] = [];
  private edge: number[] = [];
  private index: number[] = [];
  private rgb = new Map<string, THREE.Color>();

  private vertex(p: P3, n: P3, color: string, u: number, v: number, eu = 0.5, ev = 0.5) {
    let c = this.rgb.get(color);
    if (!c) this.rgb.set(color, (c = new THREE.Color(toInk(color))));
    this.position.push(...p);
    this.normal.push(...n);
    this.color.push(c.r, c.g, c.b);
    this.facade.push(u, v);
    this.edge.push(eu, ev); // 0 and 1 are outlined
  }

  private triangle(a: number, b: number, c: number, n: P3) {
    const p = this.position;
    const [ax, ay, az] = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2]];
    const [ux, uy, uz] = [p[b * 3] - ax, p[b * 3 + 1] - ay, p[b * 3 + 2] - az];
    const [vx, vy, vz] = [p[c * 3] - ax, p[c * 3 + 1] - ay, p[c * 3 + 2] - az];
    const facing = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    if (facing >= 0) this.index.push(a, b, c);
    else this.index.push(a, c, b);
  }

  /**
   * A face with corners in order and an outward normal. `size` gives walls
   * their window grid, in metres; `outline` says which edges get an ink line.
   */
  quad(a: P3, b: P3, c: P3, d: P3, n: P3, color: string, size?: [width: number, bottom: number, top: number, start?: number], outline: "all" | "ends" | "none" = "all") {
    const e = { all: [0, 1, 0, 1], ends: [0.5, 0.5, 0, 1], none: [0.5, 0.5, 0.5, 0.5] }[outline];
    const i = this.position.length / 3;
    const [w, v0, v1, u0 = 0] = size ?? [0, -1, -1, -1];
    this.vertex(a, n, color, u0, v0, e[0], e[2]);
    this.vertex(b, n, color, u0 + w, v0, e[1], e[2]);
    this.vertex(c, n, color, u0 + w, v1, e[1], e[3]);
    this.vertex(d, n, color, u0, v1, e[0], e[3]);
    this.triangle(i, i + 1, i + 2, n);
    this.triangle(i, i + 2, i + 3, n);
  }

  tri(a: P3, b: P3, c: P3, n: P3, color: string) {
    const i = this.position.length / 3;
    for (const p of [a, b, c]) this.vertex(p, n, color, -1, -1);
    this.triangle(i, i + 1, i + 2, n);
  }

  /** A band along a path between two sideways offsets. */
  strip(line: Polyline, from: number, to: number, left: number, right: number, color: string, lift = 0, minHeight = -Infinity) {
    const up: P3 = [0, 1, 0];
    let previous = -1;
    for (const s of line.between(from, to)) {
      const h = Math.max(s.z, minHeight) + lift;
      const i = this.position.length / 3;
      this.vertex([s.x + s.rx * left, h, s.y + s.ry * left], up, color, -1, -1);
      this.vertex([s.x + s.rx * right, h, s.y + s.ry * right], up, color, -1, -1);
      if (previous >= 0) {
        this.triangle(previous, previous + 1, i + 1, up);
        this.triangle(previous, i + 1, i, up);
      }
      previous = i;
    }
  }

  /** A low wall along a path, `thick` wide, between two heights above it. */
  rail(line: Polyline, from: number, to: number, offset: number, thick: number, bottom: number, top: number, color: string) {
    this.strip(line, from, to, offset - thick / 2, offset + thick / 2, color, top);
    const samples = line.between(from, to);
    for (let i = 1; i < samples.length; i++) {
      const [a, b] = [samples[i - 1], samples[i]];
      for (const side of [-1, 1]) {
        const o = offset + (side * thick) / 2;
        const at = (s: typeof a, h: number): P3 => [s.x + s.rx * o, s.z + h, s.y + s.ry * o];
        this.quad(at(a, bottom), at(b, bottom), at(b, top), at(a, top), [a.rx * side, 0, a.ry * side], color, undefined, "ends");
      }
    }
  }

  polygon(outline: number[], height: number, color: string) {
    const contour: THREE.Vector2[] = [];
    for (let i = 0; i < outline.length; i += 3) contour.push(new THREE.Vector2(outline[i], outline[i + 1]));
    const base = this.position.length / 3;
    for (const p of contour) this.vertex([p.x, height, p.y], [0, 1, 0], color, -1, -1);
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      this.triangle(base + a, base + b, base + c, [0, 1, 0]);
    }
  }

  /** The vertical sides of a raised polygon. */
  skirt(outline: number[], bottom: number, top: number, color: string) {
    const n = outline.length;
    let area = 0;
    for (let i = 0; i < n; i += 3) {
      const j = (i + 3) % n;
      area += outline[i] * outline[j + 1] - outline[j] * outline[i + 1];
    }
    const sign = Math.sign(area);
    for (let i = 0; i < n; i += 3) {
      const j = (i + 3) % n;
      const [ax, ay, bx, by] = [outline[i], outline[i + 1], outline[j], outline[j + 1]];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      this.quad([ax, bottom, ay], [bx, bottom, by], [bx, top, by], [ax, top, ay], [(sign * (by - ay)) / len, 0, (-sign * (bx - ax)) / len], color, undefined, "ends");
    }
  }

  /** An upright box. `windows` puts a window grid on its walls. */
  box(x: number, y: number, w: number, d: number, angle: number, bottom: number, top: number, wall: string, roof = wall, windows: Windows = "none") {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const at = (u: number, v: number, h: number): P3 => [x + u * cos - v * sin, h, y + u * sin + v * cos];
    const [hw, hd] = [w / 2, d / 2];
    const sides: [number, number, number, number, number, number, number][] = [
      [-hw, -hd, hw, -hd, 0, -1, w],
      [hw, hd, -hw, hd, 0, 1, w],
      [hw, -hd, hw, hd, 1, 0, d],
      [-hw, hd, -hw, -hd, -1, 0, d],
    ];
    for (const [u0, v0, u1, v1, nu, nv, width] of sides) {
      this.quad(at(u0, v0, bottom), at(u1, v1, bottom), at(u1, v1, top), at(u0, v0, top),
        [nu * cos - nv * sin, 0, nu * sin + nv * cos], wall, windows === "none" ? undefined : [width, bottom, top, windows === "glass" ? GLASS_WALL : 0]);
    }
    this.quad(at(-hw, -hd, top), at(hw, -hd, top), at(hw, hd, top), at(-hw, hd, top), [0, 1, 0], roof);
  }

  /** A flat round face, outlined at its rim. */
  disc(center: P3, rim: (angle: number) => P3, n: P3, color: string, sides = 14) {
    const at = (i: number): P3 => {
      const [x, h, y] = rim((i / sides) * Math.PI * 2);
      return [center[0] + x, center[1] + h, center[2] + y];
    };
    for (let i = 0; i < sides; i++) {
      const base = this.position.length / 3;
      this.vertex(center, n, color, -1, -1, 0.5, 0.5);
      this.vertex(at(i), n, color, -1, -1, 0.5, 0);
      this.vertex(at(i + 1), n, color, -1, -1, 0.5, 0);
      this.triangle(base, base + 1, base + 2, n);
    }
  }

  /** An upright round shape; different radii make cones and bowls. */
  prism(x: number, y: number, r0: number, r1: number, bottom: number, top: number, sides: number, color: string, cap = color) {
    const ring = (i: number, r: number, h: number): P3 => [x + r * Math.cos((i / sides) * Math.PI * 2), h, y + r * Math.sin((i / sides) * Math.PI * 2)];
    const lean = Math.hypot(top - bottom, r0 - r1);
    for (let i = 0; i < sides; i++) {
      const mid = ((i + 0.5) / sides) * Math.PI * 2;
      const n: P3 = [(Math.cos(mid) * (top - bottom)) / lean, (r0 - r1) / lean, (Math.sin(mid) * (top - bottom)) / lean];
      this.quad(ring(i, r0, bottom), ring(i + 1, r0, bottom), ring(i + 1, r1, top), ring(i, r1, top), n, color, undefined, "ends");
      if (r1 > 0) this.tri([x, top, y], ring(i, r1, top), ring(i + 1, r1, top), [0, 1, 0], cap);
    }
  }

  /** A wheel standing on the ground, with a lighter hub on its outer side. */
  wheel(x: number, y: number, radius: number, thick: number, tire: string, hub: string) {
    const sides = 9;
    const outer = Math.sign(y) || 1;
    const at = (i: number, r: number, v: number): P3 => {
      const a = (i / sides) * Math.PI * 2;
      return [x + r * Math.cos(a), radius + r * Math.sin(a), v];
    };
    const [inside, outside] = [y - (outer * thick) / 2, y + (outer * thick) / 2];
    for (let i = 0; i < sides; i++) {
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      this.quad(at(i, radius, inside), at(i + 1, radius, inside), at(i + 1, radius, outside), at(i, radius, outside), [Math.cos(a), Math.sin(a), 0], tire, undefined, "none");
      this.tri([x, radius, outside], at(i, radius, outside), at(i + 1, radius, outside), [0, 0, outer], tire);
      this.tri([x, radius, outside + outer * 0.01], at(i, radius * 0.55, outside + outer * 0.01), at(i + 1, radius * 0.55, outside + outer * 0.01), [0, 0, outer], hub);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.color, 3));
    g.setAttribute("facade", new THREE.Float32BufferAttribute(this.facade, 2));
    g.setAttribute("edge", new THREE.Float32BufferAttribute(this.edge, 2));
    g.setIndex(this.index);
    return g;
  }
}
