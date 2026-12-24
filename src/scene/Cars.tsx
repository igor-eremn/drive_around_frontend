import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { City } from "../city/types";
import { playback } from "../net/playback";
import { Flag } from "../net/protocol";
import { useApp } from "../store";
import { buildCar, carShapes } from "./carGeometry";
import { carPaint } from "./palette";

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const TAIL_OFF = new THREE.Color("#7a1712");
const TAIL_ON = new THREE.Color("#ff2414");

/** Draws every car with one instanced mesh per body, plus lamps and shadows. */
class CarMeshes {
  readonly group = new THREE.Group();
  private readonly bodies: THREE.InstancedMesh[];
  private readonly tails: THREE.InstancedMesh;
  private readonly blinkers: THREE.InstancedMesh;
  private readonly shadows: THREE.InstancedMesh;
  private readonly kinds: number[];
  private readonly slot: number[] = []; // index within its kind's mesh

  private readonly matrix = new THREE.Matrix4();
  private readonly part = new THREE.Matrix4();
  private readonly offset = new THREE.Matrix4();
  private readonly euler = new THREE.Euler(0, 0, 0, "YZX");

  constructor(kinds: number[]) {
    this.kinds = kinds;
    const used = carShapes.map(() => 0);
    for (const kind of kinds) this.slot.push(used[kind]++);

    const paint = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.bodies = carShapes.map((_, kind) => new THREE.InstancedMesh(buildCar(kind), paint, used[kind]));
    const color = new THREE.Color();
    kinds.forEach((kind, id) => this.bodies[kind].setColorAt(this.slot[id], color.set(carPaint[(id * 5 + (id >> 3)) % carPaint.length])));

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
      new THREE.MeshBasicMaterial({ color: "#ffa414", toneMapped: false }),
      kinds.length,
    );

    const shade = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(
      shade,
      new THREE.MeshBasicMaterial({ map: softSquare(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      kinds.length,
    );

    for (const mesh of [...this.bodies, this.shadows, this.tails, this.blinkers]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.receiveShadow = this.bodies.includes(mesh);
      this.group.add(mesh);
    }
    for (let id = 0; id < kinds.length; id++) this.hide(id);
  }

  private hide(id: number) {
    this.bodies[this.kinds[id]].setMatrixAt(this.slot[id], HIDDEN);
    this.tails.setMatrixAt(id, HIDDEN);
    this.blinkers.setMatrixAt(id, HIDDEN);
    this.shadows.setMatrixAt(id, HIDDEN);
  }

  update(time: number) {
    const { poses, flags, count } = playback;
    const blinkOn = time % 0.8 < 0.45;
    for (let id = 0; id < this.kinds.length; id++) {
      if (id >= count) {
        this.hide(id);
        continue;
      }
      const k = id * 4;
      const { length, width } = carShapes[this.kinds[id]];
      this.matrix.makeRotationFromEuler(this.euler.set(0, -poses[k + 3], 0)).setPosition(poses[k], poses[k + 2] + 0.02, poses[k + 1]);
      this.bodies[this.kinds[id]].setMatrixAt(this.slot[id], this.matrix);

      this.offset.makeScale(1, 1, width).setPosition(-length / 2 + 0.02, 0.72, 0);
      this.tails.setMatrixAt(id, this.part.multiplyMatrices(this.matrix, this.offset));
      this.tails.setColorAt(id, flags[id] & Flag.braking ? TAIL_ON : TAIL_OFF);

      const side = flags[id] & Flag.left ? -1 : flags[id] & Flag.right ? 1 : 0;
      if (side !== 0 && blinkOn) {
        this.offset.makeScale(length + 0.06, 1, 1).setPosition(0, 0.66, side * (width / 2 - 0.13));
        this.blinkers.setMatrixAt(id, this.part.multiplyMatrices(this.matrix, this.offset));
      } else {
        this.blinkers.setMatrixAt(id, HIDDEN);
      }

      this.offset.makeScale(length + 1.1, 1, width + 1.1).setPosition(0, 0.03, 0);
      this.shadows.setMatrixAt(id, this.part.multiplyMatrices(this.matrix, this.offset));
    }
    for (const mesh of [...this.bodies, this.tails, this.blinkers, this.shadows]) mesh.instanceMatrix.needsUpdate = true;
    if (this.tails.instanceColor) this.tails.instanceColor.needsUpdate = true;
  }

  dispose() {
    for (const mesh of [...this.bodies, this.tails, this.blinkers, this.shadows]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }
}

function softSquare() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.filter = "blur(6px)";
  ctx.fillStyle = "rgba(20, 26, 40, 0.6)";
  ctx.fillRect(12, 12, 40, 40);
  return new THREE.CanvasTexture(canvas);
}

export default function Cars({ city }: { city: City }) {
  const cars = useMemo(() => new CarMeshes(city.kinds), [city]);
  useEffect(() => () => cars.dispose(), [cars]);
  useFrame(({ clock }, delta) => {
    playback.advance(Math.min(delta, 0.25), useApp.getState().server?.speed ?? 1);
    cars.update(clock.elapsedTime);
  }, -2); // before the camera, which follows a car
  return <primitive object={cars.group} />;
}
