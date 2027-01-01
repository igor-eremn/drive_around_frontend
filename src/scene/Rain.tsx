import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useApp } from "../store";
import { model } from "./model";

const DROPS = 7000;
const SOAKING = 3; // seconds until the streets shine
const DRYING = 7;

// Every drop falls through a box around the eye, and enters it again at the
// other side. The box grows with the near plane, so rain looks the same from a
// roof and from above the city.
const vertex = /* glsl */ `
attribute vec3 seed;
uniform float uTime, uSize, uPixel;
varying float vShow, vAlong;
void main() {
  vec3 fall = vec3(0.10, -1.0, 0.05);
  float speed = 0.9 + seed.x * 0.5;
  vec3 spot = (fract(seed + fall * speed * uTime - cameraPosition / uSize) - 0.5) * uSize + cameraPosition;
  vec4 top = viewMatrix * vec4(spot - fall * uSize * 0.028, 1.0);
  vec4 bottom = viewMatrix * vec4(spot, 1.0);
  vec4 here = mix(bottom, top, position.y);
  vec2 along = normalize(top.xy / -top.z - bottom.xy / -bottom.z + 1e-6);
  here.xy += vec2(-along.y, along.x) * position.x * -here.z * uPixel * 0.75;
  float away = length(spot - cameraPosition) / uSize;
  vShow = (1.0 - smoothstep(0.32, 0.5, away)) * (0.5 + 0.5 * seed.z) * step(0.0, -here.z);
  vAlong = position.y;
  gl_Position = projectionMatrix * here;
}`;

const fragment = /* glsl */ `
uniform float uRain, uNight;
varying float vShow, vAlong;
void main() {
  gl_FragColor = vec4(mix(vec3(0.93, 0.95, 0.97), vec3(0.50, 0.58, 0.75), uNight), vShow * uRain * mix(0.6, 0.5, uNight) * (1.0 - vAlong * 0.8));
  #include <colorspace_fragment>
}`;

class Drops {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly uniforms = { uTime: model.time, uNight: model.night, uRain: { value: 0 }, uSize: { value: 60 }, uPixel: { value: 0.001 } };

  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("seed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: DROPS * 3 }, Math.random), 3));
    g.instanceCount = DROPS;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  update(delta: number, camera: THREE.Camera, height: number) {
    const { uRain, uSize, uPixel } = this.uniforms;
    const { server } = useApp.getState();
    const toward = (now: number, goal: number, seconds: number) => now + THREE.MathUtils.clamp(goal - now, -delta / seconds, delta / seconds);
    const goal = server?.rain ? 1 : 0;
    uRain.value = toward(uRain.value, goal, 1);
    model.wet.value = toward(model.wet.value, goal, goal ? SOAKING : DRYING);
    if (!server?.paused) model.time.value += delta;
    this.mesh.visible = uRain.value > 0;
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    uSize.value = Math.max(36, camera.near * 7);
    uPixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / height;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** Falling drops, and streets that turn wet and dry again. */
export default function Rain() {
  const drops = useMemo(() => new Drops(), []);
  useEffect(() => () => drops.dispose(), [drops]);
  useFrame(({ camera, size }, delta) => drops.update(delta, camera, size.height));
  return <primitive object={drops.mesh} />;
}
