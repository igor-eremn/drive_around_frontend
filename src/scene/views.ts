import * as THREE from "three";
import type { Future } from "../net/protocol";

/** Where each future is seen from. The camera rig writes them, once per frame. */
export const views = [0, 1].map(() => ({ eye: new THREE.Vector3(), look: new THREE.Vector3() }));

const layers: [Set<THREE.Object3D>, Set<THREE.Object3D>] = [new Set(), new Set()];

/** Shows a group in one future only, until the returned function is called. */
export function showIn(future: Future, group: THREE.Object3D) {
  layers[future].add(group);
  return () => void layers[future].delete(group);
}

/** Moves to one future: its things, and its place to look from. */
export function enter(future: Future, camera: THREE.Camera) {
  layers.forEach((set, i) => set.forEach((group) => (group.visible = i === future)));
  camera.position.copy(views[future].eye);
  camera.lookAt(views[future].look);
  camera.updateMatrixWorld();
}
