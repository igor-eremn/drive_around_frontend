import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { City } from "../city/types";
import { playbackOf, type Playback } from "../net/playback";
import { Flag, inGarage } from "../net/protocol";
import { BEAM_FAR, beamCones } from "./lightCones";
import { model, modelMaterial } from "./model";
import { useApp } from "../store";
import type { Future } from "../net/protocol";
import { BEACONS, buildCar, carShapes, MOTORBIKE, tailLights } from "./carGeometry";

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const TAIL_OFF = new THREE.Color("#7a1712");
const GROUND = new THREE.Color("#1e2024");
const JAM = new THREE.Color("#ff1f3d");
const TAIL_ON = new THREE.Color("#ff2414");
const HOT = new THREE.Color("#ff1a0a");
const HEADLIGHT = new THREE.Color("#ffdca8");
const CLOSE = 100; // metres from the camera within which cars have every detail
const MOST_CLOSE = 64; // of each kind
const MOST_CONES = 300;
const LIFT = 1.6; // seconds a car takes down into a garage
const DEEP = 3.6; // metres
const SKEW = 0.3; // radians a wreck stands across its lane

/** Draws every car with one instanced mesh per body, plus lamps and shadows. */
class CarMeshes {
  readonly group = new THREE.Group();
  private readonly bodies: THREE.InstancedMesh[];
  private readonly close: THREE.InstancedMesh[]; // the same bodies in full detail, for cars near the camera
  private readonly paints: THREE.Color[]; // by car
  private readonly tails: THREE.InstancedMesh;
  private readonly blinkers: THREE.InstancedMesh;
  private readonly shadows: THREE.InstancedMesh;
  private readonly beams: THREE.InstancedMesh; // headlights on the road, at night
  private readonly cones: THREE.InstancedMesh; // headlights in the air, near the eye
  private readonly embers: THREE.InstancedMesh; // red light around cars that brake or stand, at night
  private readonly mirrors: THREE.InstancedMesh; // tail lights, then headlights, on a wet street
  private readonly beacons: THREE.InstancedMesh; // two per ambulance and police car
  private readonly flashes: THREE.InstancedMesh; // their light on the street
  private readonly rescuers: number[];
  private readonly kinds: number[];
  private readonly slot: number[] = []; // index within its kind's mesh
  private readonly sunk: Float32Array; // by car: 1 is out of sight, taken down into a garage
  private readonly ride: Float32Array; // by car: metres rolled, two smoothed speeds, smoothed turning, last x, y and heading
  private readonly glow: Float32Array; // by car: 0 is a shadow, 1 the red of a jam
  private readonly shade = new THREE.Color();
  private drawn = -1;
  readonly playback: Playback;

  private readonly matrix = new THREE.Matrix4();
  private readonly tilted = new THREE.Matrix4(); // the body, leaning on its springs
  private readonly part = new THREE.Matrix4();
  private readonly offset = new THREE.Matrix4();
  private readonly euler = new THREE.Euler(0, 0, 0, "YZX");

  constructor(kinds: number[], future: Future) {
    this.playback = playbackOf(future);
    this.kinds = kinds;
    this.glow = new Float32Array(kinds.length);
    this.ride = new Float32Array(kinds.length * 7);
    this.sunk = new Float32Array(kinds.length);
    const used = carShapes.map(() => 0);
    for (const kind of kinds) this.slot.push(used[kind]++);

    const paint = modelMaterial({ painted: true, vivid: true });
    this.bodies = carShapes.map((_, kind) => new THREE.InstancedMesh(buildCar(kind, false), paint, used[kind]));
    this.close = carShapes.map((_, kind) => {
      const most = Math.min(MOST_CLOSE, used[kind]);
      const body = buildCar(kind, true);
      body.setAttribute("motion", new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage));
      return new THREE.InstancedMesh(body, modelMaterial({ painted: true, vivid: true, rolls: true }), most);
    });
    this.paints = kinds.map((kind, id) => new THREE.Color(paintFor(kind, this.slot[id])));
    kinds.forEach((kind, id) => this.bodies[kind].setColorAt(this.slot[id], this.paints[id]));
    this.close.forEach((mesh) => mesh.count && mesh.setColorAt(0, GROUND)); // makes room for colours

    // Unit-width pair of lamps, stretched to each car.
    const lamps = joined([-1, 1].map((side) => new THREE.BoxGeometry(0.06, 0.13, 0.26).translate(0, 0, side)));
    this.tails = new THREE.InstancedMesh(lamps, new THREE.MeshBasicMaterial({ toneMapped: false }), kinds.length);
    kinds.forEach((_, id) => this.tails.setColorAt(id, TAIL_OFF));
    this.blinkers = new THREE.InstancedMesh(
      joined([-1, 1].map((end) => new THREE.BoxGeometry(0.02, 0.2, 0.24).translate(end * 0.49, 0, 0))), // front and back, stretched to the car's length
      new THREE.MeshBasicMaterial({ color: "#ff9d00", toneMapped: false }),
      kinds.length * 2,
    );

    this.rescuers = kinds.flatMap((kind, id) => (BEACONS[kind] ? [id] : []));
    this.beacons = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.24, 0.14, 0.44),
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
    this.mirrors = new THREE.InstancedMesh(shade, new THREE.MeshBasicMaterial({ map: smear(), ...light }), kinds.length * 2);
    this.mirrors.setColorAt(0, HOT); // makes room for colours
    this.flashes = new THREE.InstancedMesh(shade, new THREE.MeshBasicMaterial({ map: halo(), color: "#17357f", ...light }), this.rescuers.length);

    this.cones = beamCones(MOST_CONES);

    for (const mesh of this.all()) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.receiveShadow = this.bodies.includes(mesh) || this.close.includes(mesh);
      this.group.add(mesh);
    }
  }

  private others() {
    return [this.shadows, this.embers, this.beams, this.cones, this.mirrors, this.flashes, this.tails, this.blinkers, this.beacons];
  }

  private all() {
    return [...this.bodies, ...this.close, ...this.others()];
  }

  /** Draws only the first cars. Slots are handed out in car order, so this is a count per mesh. */
  private show(count: number) {
    this.drawn = count;
    this.bodies.forEach((mesh, kind) => (mesh.count = this.kinds.slice(0, count).filter((k) => k === kind).length));
    for (const mesh of [this.tails, this.shadows, this.beams, this.embers]) mesh.count = count;
    this.blinkers.count = this.mirrors.count = count * 2;
  }

  update(time: number, delta: number, eye: THREE.Vector3) {
    const { poses, flags, count } = this.playback;
    const blinkOn = time % 0.8 < 0.45;
    const night = model.night.value;
    const wet = model.wet.value * (0.2 + 0.8 * night);
    this.mirrors.visible = wet > 0.01;
    this.beams.visible = this.cones.visible = this.embers.visible = night > 0.01;
    (this.beams.material as THREE.MeshBasicMaterial).opacity = night * 0.5;
    if (count !== this.drawn) this.show(count);
    for (const mesh of [...this.close, this.cones]) mesh.count = 0;
    for (let id = 0; id < count; id++) {
      const k = id * 4;
      const { length, width } = carShapes[this.kinds[id]];
      const wreck = flags[id] & Flag.crashed;
      const skew = wreck ? (id % 2 ? SKEW : -SKEW) : 0;
      const away = inGarage(flags[id]) ? 1 : 0;
      this.sunk[id] += THREE.MathUtils.clamp(away - this.sunk[id], -delta * 4, delta / LIFT);
      const sunk = this.sunk[id];
      this.matrix.makeRotationFromEuler(this.euler.set(0, -poses[k + 3] + skew, 0)).setPosition(poses[k], poses[k + 2] + 0.02 - sunk * DEEP, poses[k + 1]);
      const [pitch, roll] = this.drive(id, poses, delta);
      this.tilted.copy(this.matrix).multiply(this.part.makeRotationFromEuler(this.euler.set(roll, 0, pitch)));
      const kind = this.kinds[id];
      const close = this.close[kind];
      const far = Math.hypot(poses[k] - eye.x, poses[k + 2] - eye.y, poses[k + 1] - eye.z);
      const near = far < CLOSE && close.count < close.instanceMatrix.count;
      this.bodies[kind].setMatrixAt(this.slot[id], near ? HIDDEN : this.tilted);
      if (near) {
        close.setMatrixAt(close.count, this.tilted);
        const r = id * 7;
        const speed = this.ride[r + 1];
        const steer = speed > 0.3 ? THREE.MathUtils.clamp(Math.atan((length * 0.6 * this.ride[r + 3]) / speed), -0.6, 0.6) : 0;
        close.geometry.getAttribute("motion").setXYZ(close.count, this.ride[r], steer, flags[id] & Flag.parked ? 0 : 1);
        close.setColorAt(close.count++, this.paints[id]);
      }

      const bike = kind === MOTORBIKE; // one tail light, and indicators on stalks
      this.offset.makeScale(1, 1, bike ? 0.1 : tailLights[kind].out).setPosition(bike ? -1 : -length / 2 + 0.01, tailLights[kind].height, 0);
      this.tails.setMatrixAt(id, this.part.multiplyMatrices(this.tilted, this.offset));
      this.tails.setColorAt(id, flags[id] & Flag.braking ? TAIL_ON : TAIL_OFF);

      for (const side of [-1, 1]) {
        const lit = blinkOn && (wreck || flags[id] & (side < 0 ? Flag.left : Flag.right)); // a wreck uses both as hazard lights
        if (bike) this.offset.makeScale(0.12, 0.6, 0.5).setPosition(-0.85, 0.75, side * 0.2);
        else this.offset.makeScale(length + 0.06, 1, 1).setPosition(0, 0.66, side * (tailLights[kind].out + 0.05));
        this.blinkers.setMatrixAt(id * 2 + (side + 1) / 2, lit ? this.part.multiplyMatrices(this.tilted, this.offset) : HIDDEN);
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
        if (!parked && !wreck && far < BEAM_FAR && glow < 0.95 && this.cones.count < MOST_CONES) {
          // In a queue the car ahead is in the way.
          this.offset.makeScale(1 - glow, 1, bike ? 0.1 : 1).setPosition(length / 2, 0, 0);
          this.cones.setMatrixAt(this.cones.count++, this.part.multiplyMatrices(this.matrix, this.offset));
        }
        const red = parked ? 0 : flags[id] & Flag.waiting ? 0.34 + glow * 0.5 : flags[id] & Flag.braking ? 0.2 : 0.07;
        this.offset.makeScale(7 + glow * 5, 1, width + 4 + glow * 4).setPosition(-length / 2 - 0.6, 0.05, 0);
        this.embers.setMatrixAt(id, red ? this.part.multiplyMatrices(this.matrix, this.offset) : HIDDEN);
        this.embers.setColorAt(id, this.shade.copy(HOT).multiplyScalar(red * night * (1 - 0.65 * model.wet.value)));
      }
      if (wet > 0.01) {
        const off = flags[id] & Flag.parked || wreck;
        const red = flags[id] & (Flag.waiting | Flag.braking) ? 0.6 : 0.25;
        this.reflect(id * 2, poses, k, -length / 2, width, eye, off ? 0 : red * wet, HOT);
        this.reflect(id * 2 + 1, poses, k, length / 2, width, eye, off ? 0 : 0.6 * wet, HEADLIGHT);
      }
    }
    this.rescuers.forEach((id, i) => {
      const k = id * 4;
      const on = id < count && flags[id] & Flag.siren;
      const { x, height, apart } = BEACONS[this.kinds[id]];
      if (on) this.matrix.makeRotationY(-poses[k + 3]).setPosition(poses[k], poses[k + 2], poses[k + 1]);
      const left = Math.floor(time * 6) % 2 === 0;
      this.offset.makeScale(26, 1, 26).setPosition(x, 0.07, left ? -3 : 3);
      this.flashes.setMatrixAt(i, on && night > 0.01 ? this.part.multiplyMatrices(this.matrix, this.offset) : HIDDEN);
      for (const side of [0, 1]) {
        const lit = on && left === (side === 0);
        this.offset.makeTranslation(x, height, side ? apart : -apart);
        this.beacons.setMatrixAt(i * 2 + side, lit ? this.part.multiplyMatrices(this.matrix, this.offset) : HIDDEN);
      }
    });
    for (const mesh of this.all()) mesh.instanceMatrix.needsUpdate = true;
    for (const mesh of this.close) mesh.geometry.getAttribute("motion").needsUpdate = true;
    for (const mesh of [...this.close, this.tails, this.shadows, this.embers, this.mirrors]) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  /** Rolls a car's wheels on, and says how its body leans: nose down when braking, outward in a turn. */
  private drive(id: number, poses: Float32Array, delta: number): [pitch: number, roll: number] {
    const { ride } = this;
    const [r, k] = [id * 7, id * 4];
    const way = Math.hypot(poses[k] - ride[r + 4], poses[k + 1] - ride[r + 5]);
    const turn = poses[k + 3] - ride[r + 6];
    ride.set([poses[k], poses[k + 1], poses[k + 3]], r + 4);
    if (way > 15 || delta <= 0) return [0, 0]; // it started a new trip somewhere else
    const speed = way / delta;
    ride[r] = (ride[r] + way) % 1000;
    ride[r + 1] += (speed - ride[r + 1]) * Math.min(1, delta * 8);
    ride[r + 2] += (speed - ride[r + 2]) * Math.min(1, delta * 2);
    ride[r + 3] += (Math.atan2(Math.sin(turn), Math.cos(turn)) / delta - ride[r + 3]) * Math.min(1, delta * 5);
    return [THREE.MathUtils.clamp((ride[r + 1] - ride[r + 2]) * 0.016, -0.026, 0.02), THREE.MathUtils.clamp(-ride[r + 1] * ride[r + 3] * 0.007, -0.03, 0.03)];
  }

  /** Smears a pair of lamps over the wet street toward the eye, if they shine that way. */
  private reflect(at: number, poses: Float32Array, k: number, along: number, width: number, eye: THREE.Vector3, power: number, color: THREE.Color) {
    const [cos, sin] = [Math.cos(poses[k + 3]), Math.sin(poses[k + 3])];
    const [x, z] = [poses[k] + cos * along, poses[k + 1] + sin * along];
    const far = Math.hypot(eye.x - x, eye.z - z) || 1;
    const facing = ((eye.x - x) * cos + (eye.z - z) * sin) / far * Math.sign(along);
    const shine = power * THREE.MathUtils.smoothstep(facing, 0.05, 0.6);
    if (shine < 0.01) return this.mirrors.setMatrixAt(at, HIDDEN);
    // The lower the eye, the longer the smear.
    const long = Math.min(4 + (14 * far) / (far + 2.5 * Math.max(eye.y - poses[k + 2], 1)), far);
    const turn = Math.atan2(-(eye.z - z), eye.x - x);
    this.part.makeRotationY(turn).setPosition(x + ((eye.x - x) / far) * long * 0.5, poses[k + 2] + 0.06, z + ((eye.z - z) / far) * long * 0.5);
    this.mirrors.setMatrixAt(at, this.part.multiply(this.offset.makeScale(long, 1, width * (0.45 + 0.75 * facing))));
    this.mirrors.setColorAt(at, this.shade.copy(color).multiplyScalar(shine));
  }

  dispose() {
    for (const mesh of this.all()) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }
}

/** Several shapes as one. */
function joined(parts: THREE.BufferGeometry[]) {
  const whole = new THREE.BufferGeometry();
  const loose = parts.map((g) => g.toNonIndexed());
  for (const name of ["position", "normal"]) whole.setAttribute(name, new THREE.Float32BufferAttribute(loose.flatMap((g) => Array.from(g.getAttribute(name).array)), 3));
  return whole;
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

/** Two lamps smeared along a wet street, from left to right. */
const smear = () =>
  painted((ctx) => {
    ctx.globalCompositeOperation = "lighter";
    ctx.filter = "blur(6px)";
    for (const y of [38, 90]) {
      const fade = ctx.createLinearGradient(0, 0, 124, 0);
      for (const [at, v] of [[0, 0], [0.1, 235], [0.35, 120], [0.7, 35], [1, 0]]) fade.addColorStop(at, `rgb(${v},${v},${v})`);
      ctx.fillStyle = fade;
      ctx.fillRect(4, y - 11, 118, 22);
    }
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
  useFrame(({ clock, camera }, delta) => {
    cars.playback.advance(Math.min(delta, 0.25), useApp.getState().server?.speed ?? 1);
    cars.update(clock.elapsedTime, delta, camera.position);
  }, -2); // before the camera, which follows a car
  return <primitive object={cars.group} />;
}
