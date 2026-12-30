import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { City } from "../city/types";
import { playbackOf, type Playback } from "../net/playback";
import { Flag } from "../net/protocol";
import { model, modelMaterial } from "./model";
import { useApp } from "../store";
import type { Future } from "../net/protocol";
import { BEACONS, buildCar, carShapes, MOTORBIKE } from "./carGeometry";

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const TAIL_OFF = new THREE.Color("#7a1712");
const GROUND = new THREE.Color("#1e2024");
const JAM = new THREE.Color("#ff1f3d");
const TAIL_ON = new THREE.Color("#ff2414");
const HOT = new THREE.Color("#ff1a0a");
const SKEW = 0.3; // radians a wreck stands across its lane

/** Draws every car with one instanced mesh per body, plus lamps and shadows. */
class CarMeshes {
  readonly group = new THREE.Group();
  private readonly bodies: THREE.InstancedMesh[];
  private readonly tails: THREE.InstancedMesh;
  private readonly blinkers: THREE.InstancedMesh;
  private readonly shadows: THREE.InstancedMesh;
  private readonly beams: THREE.InstancedMesh; // headlights on the road, at night
  private readonly embers: THREE.InstancedMesh; // red light around cars that brake or stand, at night
  private readonly beacons: THREE.InstancedMesh; // two per ambulance and police car
  private readonly rescuers: number[];
  private readonly kinds: number[];
  private readonly slot: number[] = []; // index within its kind's mesh
  private readonly glow: Float32Array; // by car: 0 is a shadow, 1 the red of a jam
  private readonly shade = new THREE.Color();
  private drawn = -1;
  readonly playback: Playback;

  private readonly matrix = new THREE.Matrix4();
  private readonly part = new THREE.Matrix4();
  private readonly offset = new THREE.Matrix4();
  private readonly euler = new THREE.Euler(0, 0, 0, "YZX");

  constructor(kinds: number[], future: Future) {
    this.playback = playbackOf(future);
    this.kinds = kinds;
    this.glow = new Float32Array(kinds.length);
    const used = carShapes.map(() => 0);
    for (const kind of kinds) this.slot.push(used[kind]++);

    const paint = modelMaterial({ painted: true, vivid: true });
    this.bodies = carShapes.map((_, kind) => new THREE.InstancedMesh(buildCar(kind), paint, used[kind]));
    const color = new THREE.Color();
    kinds.forEach((kind, id) => this.bodies[kind].setColorAt(this.slot[id], color.set(paintFor(kind, this.slot[id]))));

    // Unit-width pair of lamps, stretched to each car.
    const lamps = new THREE.BufferGeometry();
    const pair = [-1, 1].map((side) => new THREE.BoxGeometry(0.06, 0.16, 0.26).translate(0, 0, side * 0.36).toNonIndexed());
    for (const name of ["position", "normal"]) {
      const joined = pair.flatMap((g) => Array.from(g.getAttribute(name).array));
      lamps.setAttribute(name, new THREE.Float32BufferAttribute(joined, 3));
    }
    this.tails = new THREE.InstancedMesh(lamps, new THREE.MeshBasicMaterial({ toneMapped: false }), kinds.length);
    kinds.forEach((_, id) => this.tails.setColorAt(id, TAIL_OFF));
    this.blinkers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.2, 0.24),
      new THREE.MeshBasicMaterial({ color: "#ff9d00", toneMapped: false }),
      kinds.length,
    );

    this.rescuers = kinds.flatMap((kind, id) => (BEACONS[kind] ? [id] : []));
    this.beacons = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.34, 0.22, 0.62),
      new THREE.MeshBasicMaterial({ color: "#2f6bff", toneMapped: false }),
      this.rescuers.length * 2,
    );

    const shade = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(
      shade,
      new THREE.MeshBasicMaterial({ alphaMap: softSquare(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      kinds.length,
    );
    kinds.forEach((_, id) => this.shadows.setColorAt(id, GROUND));

    const light = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 };
    this.beams = new THREE.InstancedMesh(shade, new THREE.MeshBasicMaterial({ map: beam(), color: "#ffe2b0", ...light }), kinds.length);
    this.embers = new THREE.InstancedMesh(shade, new THREE.MeshBasicMaterial({ map: halo(), ...light }), kinds.length);
    kinds.forEach((_, id) => this.embers.setColorAt(id, HOT));

    for (const mesh of [...this.bodies, ...this.others()]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.receiveShadow = this.bodies.includes(mesh);
      this.group.add(mesh);
    }
  }

  private others() {
    return [this.shadows, this.embers, this.beams, this.tails, this.blinkers, this.beacons];
  }

  /** Draws only the first cars. Slots are handed out in car order, so this is a count per mesh. */
  private show(count: number) {
    this.drawn = count;
    this.bodies.forEach((mesh, kind) => (mesh.count = this.kinds.slice(0, count).filter((k) => k === kind).length));
    for (const mesh of [this.tails, this.blinkers, this.shadows, this.beams, this.embers]) mesh.count = count;
  }

  update(time: number, delta: number) {
    const { poses, flags, count } = this.playback;
    const blinkOn = time % 0.8 < 0.45;
    const night = model.night.value;
    this.beams.visible = this.embers.visible = night > 0.01;
    (this.beams.material as THREE.MeshBasicMaterial).opacity = night * 0.5;
    if (count !== this.drawn) this.show(count);
    for (let id = 0; id < count; id++) {
      const k = id * 4;
      const { length, width } = carShapes[this.kinds[id]];
      const wreck = flags[id] & Flag.crashed;
      const skew = wreck ? (id % 2 ? SKEW : -SKEW) : 0;
      this.matrix.makeRotationFromEuler(this.euler.set(0, -poses[k + 3] + skew, 0)).setPosition(poses[k], poses[k + 2] + 0.02, poses[k + 1]);
      this.bodies[this.kinds[id]].setMatrixAt(this.slot[id], this.matrix);

      const bike = this.kinds[id] === MOTORBIKE; // one tail light, and indicators on stalks
      this.offset.makeScale(1, 1, bike ? 0.22 : width * 0.84).setPosition(-length / 2 + 0.02, 0.72, 0);
      this.tails.setMatrixAt(id, this.part.multiplyMatrices(this.matrix, this.offset));
      this.tails.setColorAt(id, flags[id] & Flag.braking ? TAIL_ON : TAIL_OFF);

      const side = flags[id] & Flag.left ? -1 : flags[id] & Flag.right ? 1 : 0;
      if (side !== 0 && blinkOn) {
        if (bike) this.offset.makeScale(0.12, 0.6, 0.5).setPosition(-0.85, 0.75, side * 0.2);
        else this.offset.makeScale(length + 0.06, 1, 1).setPosition(0, 0.66, side * (width / 2 - 0.13));
        this.blinkers.setMatrixAt(id, this.part.multiplyMatrices(this.matrix, this.offset));
      } else if (wreck && blinkOn) {
        this.offset.makeScale(length + 0.06, 1, width * 4).setPosition(0, 0.66, 0); // hazard lights
        this.blinkers.setMatrixAt(id, this.part.multiplyMatrices(this.matrix, this.offset));
      } else {
        this.blinkers.setMatrixAt(id, HIDDEN);
      }

      // Queues glow, and fade slowly, so stop-and-go traffic doesn't flicker.
      const jammed = flags[id] & (Flag.jammed | Flag.crashed) ? 1 : 0;
      this.glow[id] += (jammed - this.glow[id]) * Math.min(1, delta * (jammed ? 3 : 0.8));
      const glow = this.glow[id];
      this.shadows.setColorAt(id, this.shade.lerpColors(GROUND, JAM, Math.min(1, glow * 1.5) * (1 - night)));
      this.offset.makeScale(length + 1.1 + glow * 4, 1, width + 1.1 + glow * 3).setPosition(0, 0.03, 0);
      this.shadows.setMatrixAt(id, this.part.multiplyMatrices(this.matrix, this.offset));
      if (night > 0.01) {
        const parked = flags[id] & Flag.parked;
        this.offset.makeScale(bike ? 9 : 15, 1, bike ? 3.4 : 6.4).setPosition(length / 2 + (bike ? 4.4 : 7), 0.05, 0);
        this.beams.setMatrixAt(id, parked || wreck ? HIDDEN : this.part.multiplyMatrices(this.matrix, this.offset));
        const red = parked ? 0 : flags[id] & Flag.waiting ? 0.34 + glow * 0.5 : flags[id] & Flag.braking ? 0.2 : 0.07;
        this.offset.makeScale(7 + glow * 5, 1, width + 4 + glow * 4).setPosition(-length / 2 - 0.6, 0.05, 0);
        this.embers.setMatrixAt(id, red ? this.part.multiplyMatrices(this.matrix, this.offset) : HIDDEN);
        this.embers.setColorAt(id, this.shade.copy(HOT).multiplyScalar(red * night));
      }
    }
    this.rescuers.forEach((id, i) => {
      const k = id * 4;
      const on = id < count && flags[id] & Flag.siren;
      if (on) this.matrix.makeRotationY(-poses[k + 3]).setPosition(poses[k], poses[k + 2] + BEACONS[this.kinds[id]], poses[k + 1]);
      for (const side of [0, 1]) {
        const lit = on && Math.floor(time * 6) % 2 === side;
        this.offset.makeTranslation(0.4, 0.1, side ? 0.4 : -0.4);
        this.beacons.setMatrixAt(i * 2 + side, lit ? this.part.multiplyMatrices(this.matrix, this.offset) : HIDDEN);
      }
    });
    for (const mesh of [...this.bodies, ...this.others()]) mesh.instanceMatrix.needsUpdate = true;
    for (const mesh of [this.tails, this.shadows, this.embers]) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    for (const mesh of [...this.bodies, ...this.others()]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }
}

function paintFor(kind: number, nth: number) {
  const { paint } = carShapes[kind];
  return paint[(nth * 5 + (nth >> 3)) % paint.length];
}

/** Light painted on a small canvas, brightest where it is white. */
function painted(draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 128, 128);
  draw(ctx);
  return new THREE.CanvasTexture(canvas);
}

/** Two headlights on the asphalt, from left to right. */
const beam = () =>
  painted((ctx) => {
    ctx.globalCompositeOperation = "lighter";
    ctx.filter = "blur(5px)";
    for (const [y, lean] of [[52, -13], [76, 13]]) {
      const fade = ctx.createLinearGradient(4, 0, 124, 0);
      for (const [at, v] of [[0, 190], [0.15, 120], [0.5, 40], [1, 0]]) fade.addColorStop(at, `rgb(${v},${v},${v})`);
      ctx.fillStyle = fade;
      ctx.beginPath();
      ctx.moveTo(6, y - 5);
      ctx.lineTo(6, y + 5);
      ctx.lineTo(118, y + lean + 24);
      ctx.lineTo(118, y + lean - 24);
      ctx.fill();
    }
  });

const halo = () =>
  painted((ctx) => {
    const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 62);
    for (const [at, v] of [[0, 255], [0.3, 130], [0.65, 32], [1, 0]]) fade.addColorStop(at, `rgb(${v},${v},${v})`);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 128);
  });

function softSquare() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.filter = "blur(6px)";
  // An alpha map: brighter is more solid.
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = "rgb(140, 140, 140)";
  ctx.fillRect(12, 12, 40, 40);
  return new THREE.CanvasTexture(canvas);
}

export default function Cars({ city, future }: { city: City; future: Future }) {
  const cars = useMemo(() => new CarMeshes(city.kinds, future), [city, future]);
  useEffect(() => () => cars.dispose(), [cars]);
  useFrame(({ clock }, delta) => {
    cars.playback.advance(Math.min(delta, 0.25), useApp.getState().server?.speed ?? 1);
    cars.update(clock.elapsedTime, delta);
  }, -2); // before the camera, which follows a car
  return <primitive object={cars.group} />;
}
