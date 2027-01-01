import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MapControls } from "@react-three/drei";
import type { MapControls as MapControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { playbackOf } from "../net/playback";
import type { City } from "../city/types";
import { selectCar, selectLight } from "../net/connection";
import { inGarage, type Future } from "../net/protocol";
import { useApp } from "../store";
import { enter, views } from "./views";

// Free: drag to pan, scroll to zoom, right-drag to orbit, plus the keyboard.
// The other cameras follow the selected car: drag to look around it, scroll to zoom.

const MIN_DISTANCE = 14;
const MAX_DISTANCE = 2600; // the whole city from above
const HALF_WIDTH = 1080; // how far the camera's focus may leave the center
const HALF_HEIGHT = 850;
const PICK_RADIUS = 26; // pixels

const PAN: Record<string, [right: number, forward: number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1],
  KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

const UP = new THREE.Vector3(0, 1, 0);
const BOTH: Future[] = [0, 1];

export default function CameraRig() {
  const controls = useRef<MapControlsImpl>(null);
  const keys = useRef(new Set<string>());
  const look = useRef(new THREE.Vector3());
  const goal = useRef(new THREE.Vector3());
  const eye = useRef(new THREE.Vector3());
  const orbit = useRef({ zoom: 1, turn: 0, tilt: 0 });
  const car = useRef(new THREE.Vector3());
  /** By future: camera and target seen from the car, and the way it faces, turning softly. */
  const near = useRef(BOTH.map(() => ({ eye: new THREE.Vector3(), look: new THREE.Vector3(), facing: 0, settled: false })));
  const mode = useApp((s) => s.camera);
  const selected = useApp((s) => s.selected);
  const future = useApp((s) => s.future);
  const following = mode !== "free" && selected !== null;

  useKeyboard(keys);
  usePicking(useApp((s) => s.city));
  useOrbit(orbit, following);

  useEffect(() => {
    near.current.forEach((f) => (f.settled = false));
    orbit.current = { zoom: 1, turn: 0, tilt: 0 };
    // Leaving a follow camera: carry on looking at the same place.
    if (!following && look.current.lengthSq() > 0) controls.current?.target.copy(look.current);
  }, [following]);

  // The map button tilts the camera; after that the pointer may tilt it back.
  const tilt = useRef<number | null>(null);
  const flyingOut = useRef(false);
  useEffect(
    () =>
      useApp.subscribe((s, before) => {
        if (s.flat !== before.flat && !s.tilting) tilt.current = s.flat ? 0.01 : 0.9;
        if (s.paint !== before.paint) flyingOut.current = s.paint === "gains"; // it is about the whole city
      }),
    [],
  );

  useFrame(({ camera }, delta) => {
    const split = Boolean(useApp.getState().server?.split);
    const dt = Math.min(delta, 0.1);
    const held = keys.current;
    const zooming = (held.has("KeyF") ? 1 : 0) - (held.has("KeyR") ? 1 : 0);

    if (following) {
      if (selected * 4 >= playbackOf(future).poses.length) return;
      const o = orbit.current;
      o.zoom = THREE.MathUtils.clamp(o.zoom * (1 + zooming * 1.4 * dt), 0.4, 6);
      // The same car may be somewhere else in the other future: follow it there too.
      for (const side of split ? BOTH : [future]) {
        const [x = 0, y = 0, h = 0, heading = 0] = playbackOf(side).poses.subarray(selected * 4, selected * 4 + 4);
        const f = near.current[side];
        const at = car.current.set(x, h, y);
        if (!f.settled) {
          // Fly there from wherever the camera is.
          f.settled = true;
          f.facing = heading;
          f.eye.copy(camera.position).sub(at);
          f.look.copy(controls.current?.target ?? look.current).sub(at);
        }
        const off = Math.atan2(Math.sin(heading - f.facing), Math.cos(heading - f.facing));
        f.facing += off * (1 - Math.exp(-(mode === "driver" ? 9 : 3.5) * dt));
        const angle = f.facing + o.turn;
        const [fx, fz] = [Math.cos(angle), Math.sin(angle)];
        // Both relative to the car, so that it never moves on screen by itself.
        if (mode === "driver") {
          eye.current.set(fx * 0.4, 1.5, fz * 0.4);
          goal.current.set(fx * 20, 1.1 - o.tilt * 15, fz * 20);
        } else if (mode === "chase") {
          const back = Math.cos(0.42 + o.tilt) * 17 * o.zoom;
          eye.current.set(-fx * back, 1 + Math.sin(0.42 + o.tilt) * 17 * o.zoom, -fz * back);
          goal.current.set(fx * 5, 1, fz * 5);
        } else {
          eye.current.set(0, 75 * o.zoom, 0.5);
          goal.current.set(0, 0, 0);
        }
        f.eye.lerp(eye.current, 1 - Math.exp(-5 * dt));
        f.look.lerp(goal.current, 1 - Math.exp(-6 * dt));
        views[side].eye.copy(at).add(f.eye);
        views[side].look.copy(at).add(f.look);
      }
      camera.position.copy(views[future].eye);
      look.current.copy(views[future].look);
      camera.lookAt(look.current);
    } else if (controls.current) {
      steer(camera, controls.current.target, held, zooming, dt);
      if (flyingOut.current) flyingOut.current = flyOut(camera, controls.current.target, dt);
      tilt.current = lean(camera, controls.current.target, tilt.current, dt);
      look.current.copy(controls.current.target);
      for (const view of views) {
        view.eye.copy(camera.position);
        view.look.copy(look.current);
      }
    }
    fitDepth(camera, mode === "driver" && following ? 5 : camera.position.distanceTo(look.current));
  }, -1);

  if (following) return null;
  return (
    <MapControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.1}
      minDistance={MIN_DISTANCE}
      maxDistance={MAX_DISTANCE}
      maxPolarAngle={Math.PI / 2 - 0.08}
    />
  );
}

function steer(camera: THREE.Camera, target: THREE.Vector3, held: Set<string>, zooming: number, dt: number) {
  const offset = camera.position.clone().sub(target);
  let distance = offset.length();

  const forward = new THREE.Vector3(-offset.x, 0, -offset.z).normalize();
  const right = new THREE.Vector3(-forward.z, 0, forward.x);
  for (const code of held) {
    const pan = PAN[code];
    if (pan) target.addScaledVector(right, pan[0] * distance * 0.8 * dt).addScaledVector(forward, pan[1] * distance * 0.8 * dt);
  }
  target.x = THREE.MathUtils.clamp(target.x, -HALF_WIDTH, HALF_WIDTH);
  target.z = THREE.MathUtils.clamp(target.z, -HALF_HEIGHT, HALF_HEIGHT);

  const turn = (held.has("KeyQ") ? 1 : 0) - (held.has("KeyE") ? 1 : 0);
  if (turn !== 0) offset.applyAxisAngle(UP, turn * 1.5 * dt);
  if (zooming !== 0) {
    distance = THREE.MathUtils.clamp(distance * (1 + zooming * 1.4 * dt), MIN_DISTANCE, MAX_DISTANCE);
    offset.setLength(distance);
  }
  camera.position.copy(target).add(offset);
}

/** Moves the camera toward a view of the whole city, north up; says whether it still has to go on. */
function flyOut(camera: THREE.Camera, target: THREE.Vector3, dt: number): boolean {
  if (!(camera instanceof THREE.PerspectiveCamera)) return false;
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const goal = Math.min(MAX_DISTANCE, Math.max(HALF_HEIGHT, HALF_WIDTH / camera.aspect) / half);
  const ease = 1 - Math.exp(-4 * dt);
  const at = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target));
  target.multiplyScalar(1 - ease);
  at.radius += (goal - at.radius) * ease;
  at.theta *= 1 - ease;
  camera.position.setFromSpherical(at).add(target);
  camera.lookAt(target);
  return Math.abs(goal - at.radius) > 5 || target.length() > 2 || Math.abs(at.theta) > 0.005;
}

/** Turns the camera toward an angle from straight down; returns null once there. */
function lean(camera: THREE.Camera, target: THREE.Vector3, goal: number | null, dt: number): number | null {
  const at = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target));
  if (goal === null) {
    const flat = at.phi < 0.13;
    if (flat !== useApp.getState().flat) {
      useApp.setState({ flat, tilting: true });
      useApp.setState({ tilting: false });
    }
    return null;
  }
  at.phi += (goal - at.phi) * (1 - Math.exp(-5 * dt));
  camera.position.setFromSpherical(at).add(target);
  camera.lookAt(target);
  return Math.abs(goal - at.phi) < 0.01 ? null : goal;
}

/** Keeps depth precise at every zoom, so road markings never flicker. */
function fitDepth(camera: THREE.Camera, distance: number) {
  if (!(camera instanceof THREE.PerspectiveCamera)) return;
  const near = Math.max(0.5, distance * 0.04);
  if (Math.abs(camera.near - near) / near < 0.1) return;
  camera.near = near;
  camera.updateProjectionMatrix();
}

function useKeyboard(keys: React.RefObject<Set<string>>) {
  useEffect(() => {
    const held = keys.current;
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "Escape") {
        selectCar(null);
        useApp.setState({ closing: null });
      }
      held.add(e.code);
    };
    const up = (e: KeyboardEvent) => held.delete(e.code);
    const clear = () => held.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, [keys]);
}

/** Dragging turns the camera around the followed car, the wheel moves it closer. */
function useOrbit(orbit: React.RefObject<{ zoom: number; turn: number; tilt: number }>, on: boolean) {
  const canvas = useThree((s) => s.gl.domElement);
  useEffect(() => {
    if (!on) return;
    const move = (e: PointerEvent) => {
      if (e.buttons === 0) return;
      const o = orbit.current;
      o.turn += e.movementX * 0.006;
      o.tilt = THREE.MathUtils.clamp(o.tilt + e.movementY * 0.005, -0.3, 1);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      orbit.current.zoom = THREE.MathUtils.clamp(orbit.current.zoom * Math.exp(e.deltaY * 0.001), 0.4, 6);
    };
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => {
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("wheel", wheel);
    };
  }, [canvas, on, orbit]);
}

/** The junctions with lights: their middle, and how far their asphalt reaches. */
function signalled(city: City | null) {
  return (city?.junctions ?? []).filter((j) => j.signal).map(({ id, outline }) => {
    const box = new THREE.Box3().setFromArray(outline);
    const middle = box.getCenter(new THREE.Vector3());
    return { id, at: new THREE.Vector3(middle.x, middle.z, middle.y), reach: Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / 2 };
  });
}

/** Clicking selects the car or light nearest the pointer, so far-away ones are easy to hit. */
function usePicking(city: City | null) {
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const junctions = useMemo(() => signalled(city), [city]);
  useEffect(() => {
    let start: [number, number] = [0, 0];
    const down = (e: PointerEvent) => (start = [e.clientX, e.clientY]);
    const click = (e: MouseEvent) => {
      if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 5) return; // a drag
      const whole = canvas.getBoundingClientRect();
      const { closing, server } = useApp.getState();
      if (closing) return;
      const future: Future = server?.split && e.clientX > whole.left + whole.width / 2 ? 1 : 0;
      const width = server?.split ? whole.width / 2 : whole.width;
      const box = new DOMRect(whole.left + future * width, whole.top, width, whole.height);
      enter(future, camera);
      const playback = playbackOf(future);
      const p = new THREE.Vector3();
      const away = () => (p.z > 1 ? Infinity : Math.hypot(box.left + ((p.x + 1) / 2) * box.width - e.clientX, box.top + ((1 - p.y) / 2) * box.height - e.clientY));
      let best = -1;
      let bestDistance = PICK_RADIUS;
      for (let id = 0; id < playback.count; id++) {
        if (inGarage(playback.flags[id])) continue;
        const k = id * 4;
        p.set(playback.poses[k], playback.poses[k + 2] + 0.8, playback.poses[k + 1]).project(camera);
        const d = away();
        if (d < bestDistance) [best, bestDistance] = [id, d];
      }
      // Close by, anywhere on the asphalt means the light, unless a car is there.
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
      const ground = ray.ray.intersectPlane(new THREE.Plane(UP, 0), new THREE.Vector3());
      let light = -1;
      for (const { id, at, reach } of junctions) {
        p.copy(at).project(camera);
        const d = away();
        if (d < bestDistance) [light, bestDistance] = [id, d];
        else if (best < 0 && light < 0 && ground && ground.distanceTo(at) < reach + 3) light = id;
      }
      if (light >= 0) selectLight(light, future);
      else if (best >= 0) selectCar(best, future);
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("click", click);
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("click", click);
    };
  }, [camera, canvas, junctions]);
}
