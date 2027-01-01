import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { playbackOf, type Playback } from "../net/playback";
import { Flag, type Future } from "../net/protocol";
import { useApp } from "../store";
import { model } from "./model";

// The shutter stays open: every moving car draws the way it came as a streak
// of light, and every standing one burns red. Good lights make long streaks,
// bad ones make red dots, so the difference is there at a glance.

const POINTS = 30; // remembered per car
const EVERY = 3; // simulation steps between them
const JUMP = 40; // metres between two points that can't be one drive

const streakVertex = /* glsl */ `
attribute float car;
uniform sampler2D uNow, uPast;
uniform float uHead, uPart, uPixel;
varying float vAge, vFast, vShow, vAcross;

vec4 spot(int k) {
  if (k == 0) return texelFetch(uNow, ivec2(int(car), 0), 0);
  int row = (int(uHead) - k + 1 + ${POINTS * 2}) % ${POINTS};
  return texelFetch(uPast, ivec2(int(car), row), 0);
}

void main() {
  int k = int(position.x);
  vec4 here = spot(k);
  vec4 ahead = spot(max(k - 1, 0));
  vec4 behind = spot(min(k + 1, ${POINTS}));
  vec2 along = ahead.xy - behind.xy;
  float far = length(along);
  along = far > 0.05 ? along / far : vec2(1.0, 0.0);
  vec3 at = vec3(here.x, here.z + 0.55, here.y);
  float away = distance(cameraPosition, at);
  float half_ = max(0.42, away * uPixel * 1.25);
  at.xz += vec2(-along.y, along.x) * position.y * half_;
  vAcross = position.y;
  vAge = clamp((float(k) - 1.0 + uPart) / float(${POINTS - 1}), 0.0, 1.0);
  vFast = here.w;
  // No streak where a car stands or was put somewhere else, nor right in front of the eye.
  vShow = smoothstep(0.6, 3.0, here.w) * step(far, ${JUMP.toFixed(1)}) * smoothstep(18.0, 170.0, away);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`;

const streakFragment = /* glsl */ `
uniform float uNight, uShare;
varying float vAge, vFast, vShow, vAcross;
void main() {
  vec3 slow = vec3(1.0, 0.20, 0.04);
  vec3 flowing = vec3(1.0, 0.58, 0.16);
  vec3 free = vec3(0.86, 0.93, 1.0);
  vec3 c = mix(slow, flowing, smoothstep(2.0, 6.5, vFast));
  c = mix(c, free, smoothstep(8.5, 15.0, vFast));
  float a = pow(1.0 - vAge, 1.7) * vShow * uNight * uShare * (1.0 - vAcross * vAcross * 0.75);
  gl_FragColor = vec4(c * a * 1.5, 1.0);
  #include <colorspace_fragment>
}`;

const emberVertex = /* glsl */ `
attribute float car;
attribute float heat; // 0 drives, 1 stands, 2 stands in a big jam, -1 is parked
uniform sampler2D uNow;
uniform float uPixel, uRatio;
varying float vHeat, vShare;
void main() {
  vec4 here = texelFetch(uNow, ivec2(int(car), 0), 0);
  vec3 at = vec3(here.x, here.z + 1.2, here.y);
  float away = distance(cameraPosition, at);
  float metres = heat < 0.5 ? 2.6 : heat < 1.5 ? 5.0 : 7.0;
  vHeat = heat;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  gl_PointSize = heat < 0.0 ? 0.0 : max(metres / (away * uPixel), heat < 0.5 ? 2.2 : 4.2) * uRatio;
  // Close by, the car's own lamps are enough. Seen along the street, queues overlap, so each car gives less.
  vHeat = mix(-1.0, vHeat, step(45.0, away));
  vShare = mix(0.3, 1.0, smoothstep(0.08, 0.45, (cameraPosition.y - at.y) / away));
}`;

const emberFragment = /* glsl */ `
uniform float uNight, uShare;
varying float vHeat, vShare;
void main() {
  if (vHeat < 0.0) discard;
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = max(0.0, 1.0 - d);
  vec3 c = vHeat < 0.5 ? vec3(1.0, 0.86, 0.66) * 0.55 : mix(vec3(1.0, 0.07, 0.03), vec3(1.0, 0.09, 0.04) * 1.15, vHeat - 1.0);
  gl_FragColor = vec4(c * (a * a * 0.9 + smoothstep(0.65, 1.0, a) * 0.8) * uNight * uShare * vShare, 1.0);
  #include <colorspace_fragment>
}`;

class Streaks {
  readonly group = new THREE.Group();
  private readonly now: THREE.DataTexture;
  private readonly past: THREE.DataTexture;
  private readonly heat: THREE.InstancedBufferAttribute | THREE.BufferAttribute;
  private readonly uniforms;
  private readonly playback: Playback;
  private readonly cars: number;
  private lines!: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private dots!: THREE.Points;
  private head = 0;
  private last = -1; // the simulation step of the newest remembered point

  constructor(cars: number, future: Future) {
    this.playback = playbackOf(future);
    this.cars = cars;
    const texture = (rows: number) => new THREE.DataTexture(new Float32Array(cars * rows * 4), cars, rows, THREE.RGBAFormat, THREE.FloatType);
    this.now = texture(1);
    this.past = texture(POINTS);
    this.uniforms = {
      uNow: { value: this.now }, uPast: { value: this.past }, uNight: model.night, uShare: { value: 1 },
      uHead: { value: 0 }, uPart: { value: 0 }, uPixel: { value: 0.001 }, uRatio: { value: 1 },
    };
    const additive = { uniforms: this.uniforms, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };

    const strip: number[] = [];
    const index: number[] = [];
    for (let k = 0; k < POINTS; k++) {
      strip.push(k, -1, 0, k, 1, 0);
      if (k > 0) index.push(k * 2 - 2, k * 2 - 1, k * 2 + 1, k * 2 - 2, k * 2 + 1, k * 2);
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(strip, 3));
    g.setIndex(index);
    const ids = Float32Array.from({ length: cars }, (_, i) => i);
    g.setAttribute("car", new THREE.InstancedBufferAttribute(ids, 1));
    this.lines = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...additive, vertexShader: streakVertex, fragmentShader: streakFragment, side: THREE.DoubleSide }));

    const p = new THREE.BufferGeometry();
    p.setAttribute("position", new THREE.BufferAttribute(new Float32Array(cars * 3), 3));
    p.setAttribute("car", new THREE.BufferAttribute(ids, 1));
    this.heat = new THREE.BufferAttribute(new Float32Array(cars).fill(-1), 1);
    p.setAttribute("heat", this.heat);
    this.dots = new THREE.Points(p, new THREE.ShaderMaterial({ ...additive, vertexShader: emberVertex, fragmentShader: emberFragment }));
    for (const mesh of [this.lines, this.dots]) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);
    }
  }

  update(pixel: number, ratio: number) {
    this.group.visible = model.night.value > 0.01;
    this.uniforms.uShare.value = { gains: 0.06, traffic: 0.3, none: 1 }[useApp.getState().paint ?? "none"]; // painted streets come first
    const { poses, flags, count, time } = this.playback;
    this.lines.geometry.instanceCount = count;
    this.dots.geometry.setDrawRange(0, count);
    this.uniforms.uPixel.value = pixel;
    this.uniforms.uRatio.value = ratio;
    if (count === 0) return;

    const now = this.now.image.data as Float32Array;
    const past = this.past.image.data as Float32Array;
    const steps = Math.floor(time / EVERY) * EVERY;
    const fresh = steps !== this.last;
    // A restart, or the first frames: no past yet.
    if (steps < this.last || this.last < 0) for (let row = 0; row < POINTS; row++) this.remember(past, row, poses, null);
    if (fresh) {
      const before = this.head;
      this.head = (this.head + 1) % POINTS;
      this.remember(past, this.head, poses, past.subarray(before * this.cars * 4));
      this.last = steps;
      this.past.needsUpdate = true;
    }
    for (let id = 0; id < count; id++) {
      const k = id * 4;
      now.set(poses.subarray(k, k + 3), k);
      now[k + 3] = past[this.head * this.cars * 4 + k + 3];
      const f = flags[id];
      this.heat.array[id] = f & Flag.parked ? -1 : f & (Flag.jammed | Flag.crashed) ? 2 : f & Flag.waiting ? 1 : 0;
    }
    this.now.needsUpdate = true;
    this.heat.needsUpdate = true;
    this.uniforms.uHead.value = this.head;
    this.uniforms.uPart.value = (time - steps) / EVERY;
  }

  /** Writes where every car is, and how fast it got here from the row before, in m/s. */
  private remember(past: Float32Array, row: number, poses: Float32Array, before: Float32Array | null) {
    const at = row * this.cars * 4;
    for (let k = 0; k < poses.length; k += 4) {
      past[at + k] = poses[k];
      past[at + k + 1] = poses[k + 1];
      past[at + k + 2] = poses[k + 2];
      past[at + k + 3] = before ? Math.hypot(poses[k] - before[k], poses[k + 1] - before[k + 1]) / (EVERY / 10) : 0;
    }
  }

  dispose() {
    this.now.dispose();
    this.past.dispose();
    for (const mesh of [this.lines, this.dots]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}

export default function Trails({ cars, future }: { cars: number; future: Future }) {
  const streaks = useMemo(() => new Streaks(cars, future), [cars, future]);
  useEffect(() => () => streaks.dispose(), [streaks]);
  useFrame(({ camera, size, gl }) => {
    const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 40;
    streaks.update((2 * Math.tan(THREE.MathUtils.degToRad(fov / 2))) / size.height, gl.getPixelRatio());
  });
  return <primitive object={streaks.group} />;
}

/** Turns day into night and back, softly. */
export function Dusk() {
  useFrame(({ scene }, delta) => {
    const goal = useApp.getState().night ? 1 : 0;
    model.night.value += THREE.MathUtils.clamp(goal - model.night.value, -delta / 1.4, delta / 1.4);
    if (scene.background instanceof THREE.Color) scene.background.lerpColors(DAY, NIGHT, model.night.value).lerp(CLOUDS, model.wet.value * (1 - model.night.value) * 0.8);
  });
  return null;
}
const DAY = new THREE.Color("#c3c6c8");
const NIGHT = new THREE.Color("#0a1024");
const CLOUDS = new THREE.Color("#8d9296");
