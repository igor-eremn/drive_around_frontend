import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Polyline } from "../city/polyline";
import type { City } from "../city/types";
import { useApp } from "../store";
import { MeshBuilder } from "./meshBuilder";
import { modelMaterial } from "./model";
import { materials, seeded } from "./palette";

// Pedestrians, boats and the Ferris wheel. They are scenery: the browser moves
// them, and they never meet the traffic, so the server knows nothing of them.

const PEOPLE = 1400;
const BOATS = 9;
const WALK_LINE = 3.3; // metres in from the curb, clear of trees, lamps and bus bays

type Walker = { loop: number; at: number; pace: number; side: number };

class LifeMeshes {
  readonly group = new THREE.Group();
  private readonly loops: { x: number[]; y: number[]; marks: number[] }[] = [];
  private readonly walkers: Walker[] = [];
  private readonly people: THREE.InstancedMesh;
  private readonly boats: THREE.InstancedMesh;
  private readonly river: Polyline;
  private readonly wheel = new THREE.Group();
  private readonly cabins: THREE.InstancedMesh | null = null;
  private readonly matrix = new THREE.Matrix4();
  private readonly spare = new THREE.Matrix4();
  private time = 0;

  constructor(city: City) {
    const random = seeded(23);
    for (const area of city.areas) if (area.kind === "pavement") this.loops.push(walkingLoop(area.outline));
    // Longer blocks get more people.
    const total = this.loops.reduce((sum, l) => sum + l.marks[l.marks.length - 1], 0);
    this.loops.forEach((l, loop) => {
      const length = l.marks[l.marks.length - 1];
      for (let i = 0; i < Math.round((PEOPLE * length) / total); i++) {
        const way = random() < 0.5 ? -1 : 1;
        this.walkers.push({ loop, at: random() * length, pace: way * (1 + random() * 0.6), side: way * 0.25 });
      }
    });

    const material = modelMaterial({ folds: true, painted: true });
    this.people = new THREE.InstancedMesh(person(), material, this.walkers.length);
    const clothes = [materials.plaster, materials.card, materials.graphite, materials.walnut, materials.felt].map((c) => new THREE.Color(c));
    this.walkers.forEach((_, i) => this.people.setColorAt(i, clothes[Math.floor(random() * clothes.length)]));

    this.river = new Polyline(city.river.path);
    this.boats = new THREE.InstancedMesh(boat(), material, BOATS);
    for (let i = 0; i < BOATS; i++) this.boats.setColorAt(i, new THREE.Color([materials.plaster, materials.limewood, materials.walnut][i % 3]));

    this.people.frustumCulled = this.boats.frustumCulled = false;
    this.group.add(this.people, this.boats);

    const place = city.landmarks.find((l) => l.kind === "wheel");
    if (place) {
      const { rim, stand, cabin } = ferrisWheel();
      const post = new THREE.Mesh(stand, material);
      const cabins = new THREE.InstancedMesh(cabin, material, CABINS);
      const colors = [materials.limewood, materials.plaster, materials.walnut, materials.chalk];
      for (let i = 0; i < CABINS; i++) cabins.setColorAt(i, new THREE.Color(colors[i % 4]));
      cabins.frustumCulled = false;
      this.wheel.add(new THREE.Mesh(rim, material));
      this.wheel.position.y = WHEEL_HEIGHT;
      this.cabins = cabins;
      const all = new THREE.Group();
      all.add(post, this.wheel, cabins);
      all.position.set(place.x, 0, place.y);
      all.rotation.y = -place.angle;
      this.group.add(all);
    }
  }

  update(seconds: number) {
    this.time += seconds;
    this.walkers.forEach((w, i) => {
      const { x, y, marks } = this.loops[w.loop];
      const length = marks[marks.length - 1];
      w.at = (((w.at + w.pace * seconds) % length) + length) % length;
      let k = 0;
      let high = marks.length - 2;
      while (k < high) {
        const mid = (k + high + 1) >> 1;
        if (marks[mid] <= w.at) k = mid;
        else high = mid - 1;
      }
      const span = marks[k + 1] - marks[k] || 1;
      const t = (w.at - marks[k]) / span;
      const [dx, dy] = [(x[k + 1] - x[k]) / span, (y[k + 1] - y[k]) / span];
      const step = Math.abs(Math.sin(w.at * 3.6)) * 0.06;
      this.matrix.makeRotationY(-Math.atan2(dy * w.pace, dx * w.pace));
      this.matrix.setPosition(x[k] + (x[k + 1] - x[k]) * t - dy * w.side, 0.15 + step, y[k] + (y[k + 1] - y[k]) * t + dx * w.side);
      this.people.setMatrixAt(i, this.matrix);
    });
    this.people.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < BOATS; i++) {
      const way = i % 2 ? 1 : -1;
      const s = (((i / BOATS) * this.river.length + way * this.time * (3 + (i % 3))) % this.river.length + this.river.length) % this.river.length;
      const p = this.river.at(s);
      // Keep right, between the bridge piers.
      const o = way * 7.5;
      this.matrix.makeRotationY(-Math.atan2(-p.rx * way, p.ry * way));
      this.matrix.setPosition(p.x + p.rx * o, -3.55 + Math.sin(this.time + i) * 0.06, p.y + p.ry * o);
      this.boats.setMatrixAt(i, this.matrix);
    }
    this.boats.instanceMatrix.needsUpdate = true;

    if (this.cabins) {
      this.wheel.rotation.z = this.time * 0.08;
      for (let i = 0; i < CABINS; i++) {
        const a = this.wheel.rotation.z + (i / CABINS) * Math.PI * 2;
        this.cabins.setMatrixAt(i, this.spare.makeTranslation(Math.cos(a) * WHEEL_RADIUS, WHEEL_HEIGHT + Math.sin(a) * WHEEL_RADIUS, 0));
      }
      this.cabins.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
  }
}

/** The block's outline moved inward onto the sidewalk, closed. */
function walkingLoop(outline: number[]) {
  const n = outline.length / 3;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = ((i + 1) % n) * 3;
    area += outline[i * 3] * outline[j + 1] - outline[j] * outline[i * 3 + 1];
  }
  const inward = Math.sign(area) * WALK_LINE;
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i <= n; i++) {
    const [a, b] = [(((i - 1 + n) % n) % n) * 3, ((i + 1) % n) * 3];
    const [dx, dy] = [outline[b] - outline[a], outline[b + 1] - outline[a + 1]];
    const len = Math.hypot(dx, dy) || 1;
    x.push(outline[(i % n) * 3] - (dy / len) * inward);
    y.push(outline[(i % n) * 3 + 1] + (dx / len) * inward);
  }
  const marks = [0];
  for (let i = 1; i <= n; i++) marks.push(marks[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
  return { x, y, marks };
}

function person() {
  const m = new MeshBuilder();
  for (const side of [-1, 1]) m.box(side * 0.08, side * 0.1, 0.17, 0.16, 0, 0, 0.8, "#39424d");
  m.box(0, 0, 0.26, 0.46, 0, 0.8, 1.42, "#ffffff");
  m.box(0, 0, 0.24, 0.24, 0, 1.46, 1.74, "#d8a583", "#4a3628");
  return m.build();
}

function boat() {
  const m = new MeshBuilder();
  const up = 1.1;
  m.box(-0.8, 0, 8.4, 3, 0, 0, up, "#ffffff", "#b98d62");
  // A pointed bow.
  m.tri([3.4, up, -1.5], [3.4, up, 1.5], [6.2, up, 0], [0, 1, 0], "#b98d62");
  for (const s of [-1, 1]) m.quad([3.4, 0, 1.5 * s], [6.2, 0, 0], [6.2, up, 0], [3.4, up, 1.5 * s], [0.47, 0, 0.88 * s], "#ffffff");
  m.box(-1.4, 0, 4.4, 2.1, 0, up, 1.95, "#33434f", "#f1ede3");
  return m.build();
}

const CABINS = 14;
const WHEEL_RADIUS = 21;
const WHEEL_HEIGHT = 25;

/** The wheel stands in the x-y plane of the scene and turns around z. */
function ferrisWheel() {
  const white = materials.limewood;
  const rim = new MeshBuilder();
  const sides = CABINS * 2;
  for (const z of [-1.3, 1.3]) {
    for (let i = 0; i < sides; i++) {
      const [a, b] = [(i / sides) * Math.PI * 2, ((i + 1) / sides) * Math.PI * 2];
      beam(rim, [Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS, z], [Math.cos(b) * WHEEL_RADIUS, Math.sin(b) * WHEEL_RADIUS, z], 0.36, white);
      if (i % 2 === 0) beam(rim, [0, 0, z], [Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS, z], 0.16, white);
    }
  }
  const stand = new MeshBuilder();
  for (const z of [-2.6, 2.6]) {
    for (const x of [-10, 10]) beam(stand, [x, 0, z * 1.6], [0, WHEEL_HEIGHT, z], 0.8, materials.walnut);
  }
  stand.box(0, 0, 26, 12, 0, 0.1, 0.7, "#d9d4c7");
  const cabin = new MeshBuilder();
  cabin.box(0, 0, 2, 2, 0, -2.4, -1.5, "#ffffff");
  cabin.box(0, 0, 1.8, 1.8, 0, -1.5, -0.6, "#33434f");
  cabin.box(0, 0, 2.1, 2.1, 0, -0.6, -0.3, "#ffffff");
  return { rim: rim.build(), stand: stand.build(), cabin: cabin.build() };
}

/** A square bar between two points that lie side by side along z. */
function beam(m: MeshBuilder, a: [number, number, number], b: [number, number, number], thick: number, color: string) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dy);
  const t = thick / 2;
  const [nx, ny] = [(-dy / len) * t, (dx / len) * t];
  for (const s of [-1, 1]) {
    m.quad([a[0] + nx * s, a[1] + ny * s, a[2] - t], [b[0] + nx * s, b[1] + ny * s, b[2] - t], [b[0] + nx * s, b[1] + ny * s, b[2] + t], [a[0] + nx * s, a[1] + ny * s, a[2] + t], [(nx * s) / t, (ny * s) / t, 0], color);
    m.quad([a[0] - nx, a[1] - ny, a[2] + s * t], [b[0] - nx, b[1] - ny, b[2] + s * t], [b[0] + nx, b[1] + ny, b[2] + s * t], [a[0] + nx, a[1] + ny, a[2] + s * t], [0, 0, s], color);
  }
}

export default function Life({ city }: { city: City }) {
  const life = useMemo(() => new LifeMeshes(city), [city]);
  useEffect(() => () => life.dispose(), [life]);
  useFrame((_, delta) => {
    const server = useApp.getState().server;
    life.update(server?.paused ? 0 : Math.min(delta, 0.25) * (server?.speed ?? 1));
  });
  return <primitive object={life.group} />;
}
