import * as THREE from "three";
import type { Lamp } from "./detailGeometry";
import { model } from "./model";

// Light you can see in the air. Each cone shows its far wall, brighter where
// the eye looks through more of it, so it has soft edges and works from inside.
const vertex = /* glsl */ `
attribute float along;
uniform float uRise, uFar;
varying vec3 vFacing, vEye;
varying float vAlong, vNear;
void main() {
  vec4 at = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vFacing = mat3(instanceMatrix) * normal;
  vEye = cameraPosition - at.xyz;
  vAlong = along;
  vNear = (1.0 - smoothstep(uFar * 0.5, uFar, length(vEye))) * smoothstep(0.6, 1.0, uRise);
  gl_Position = vNear > 0.0 ? projectionMatrix * viewMatrix * at : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const fragment = /* glsl */ `
uniform vec3 uColor;
uniform float uNight, uWet;
varying vec3 vFacing, vEye;
varying float vAlong, vNear;
void main() {
  float through = abs(dot(normalize(vFacing), normalize(vEye)));
  through *= smoothstep(3.0, 14.0, length(vEye)); // or standing in one would fog the whole view
  float fade = (1.0 - vAlong) * (1.0 - vAlong) / (1.0 + vAlong);
  gl_FragColor = vec4(uColor * through * sqrt(through) * fade * vNear * uNight * mix(0.3, 1.0, uWet), 1.0);
}`;

/** The air under a lamp, seen from up to that many metres away. */
function coneMaterial(color: string, power: number, far: number) {
  return new THREE.ShaderMaterial({
    uniforms: { uRise: model.rise, uNight: model.night, uWet: model.wet, uFar: { value: far }, uColor: { value: new THREE.Color().setStyle(color, THREE.LinearSRGBColorSpace).multiplyScalar(power) } },
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });
}

/** An open cone from the origin down to y = -length. */
function cone(narrow: number, wide: number, length: number) {
  const g = new THREE.CylinderGeometry(narrow, wide, length, 20, 1, true).translate(0, -length / 2, 0);
  const at = g.getAttribute("position");
  g.setAttribute("along", new THREE.Float32BufferAttribute(Array.from({ length: at.count }, (_, i) => -at.getY(i) / length), 1));
  return g;
}

/** One under every street lamp. They never move. */
export function lampCones(lamps: Lamp[]) {
  const mesh = new THREE.InstancedMesh(cone(0.03, 0.62, 1), coneMaterial("#ffa04e", 1.1, 420), lamps.length);
  const place = new THREE.Matrix4();
  lamps.forEach(({ x, y, height }, i) => mesh.setMatrixAt(i, place.makeScale(height, height, height).setPosition(x, height, y)));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

export const BEAM_FAR = 180;

/** The headlights of cars near the eye: two cones forward along x, one metre apart and half a metre up. */
export function beamCones(most: number) {
  const pair = [-1, 1].map((side) => cone(0.1, 1.9, 15).rotateZ(Math.PI / 2 - 0.02).scale(1, 0.42, 1).translate(0, 0.62, side * 0.62));
  const both = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "along"]) {
    const size = pair[0].getAttribute(name).itemSize;
    both.setAttribute(name, new THREE.Float32BufferAttribute(pair.flatMap((g) => Array.from(g.toNonIndexed().getAttribute(name).array)), size));
  }
  const mesh = new THREE.InstancedMesh(both, coneMaterial("#ffe2b8", 0.16, BEAM_FAR), most);
  mesh.renderOrder = 4;
  return mesh;
}
