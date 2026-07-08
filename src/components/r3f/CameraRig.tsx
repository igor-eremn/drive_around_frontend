import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { MapControls } from "@react-three/drei";
import type { MapControls as MapControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { useAppStore } from "../../store/useAppStore";
import { agentVisuals } from "./agentVisuals";

// Camera system.
//
// Free mode (city-builder style):
//   trackpad: one-finger drag pans the map, two-finger scroll / pinch zooms,
//   two-finger (right-button) drag orbits
//   keyboard: WASD / arrows pan, Q/E rotate, R/F zoom
//
// Follow modes (active when a car is selected in the agent panel):
//   top     — locked straight above the car, looking down
//   dynamic — third-person chase cam glued to the car's tail
//   R/F adjusts the follow distance. Switching back to free keeps the view
//   centered on the car.

const MIN_DIST = 5;
const MAX_DIST = 240;
const KEY_PAN_SPEED = 0.9; // fraction of camera distance per second
const KEY_ROTATE_SPEED = 1.6; // radians per second
const KEY_ZOOM_SPEED = 1.2; // distance factor per second

const TOP_HEIGHT = 12;
const CHASE_BACK = 4.2;
const CHASE_UP = 2.1;
const CHASE_LOOK_AHEAD = 2.4;
const FOLLOW_SMOOTH = 4.5; // exponential smoothing rate

const PAN_KEYS: Record<string, [number, number]> = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export default function CameraRig() {
  const controlsRef = useRef<MapControlsImpl>(null);
  const grid = useAppStore((state) => state.grid);
  const cameraMode = useAppStore((state) => state.cameraMode);
  const selectedAgentId = useAppStore((state) => state.selectedAgentId);
  const keysRef = useRef<Set<string>>(new Set());

  // Where the free camera should focus when returning from a follow mode.
  const freeTargetRef = useRef<[number, number, number]>([0, 1, 0]);
  // Smoothed look-at point used by the follow modes.
  const lookRef = useRef(new THREE.Vector3());
  const followInitRef = useRef(false);
  const followScaleRef = useRef(1);

  const following = cameraMode !== "free" && selectedAgentId !== null;

  useEffect(() => {
    const isTyping = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      return (
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      );
    };
    const down = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      keysRef.current.add(e.code);
    };
    const up = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };
    const clear = () => keysRef.current.clear();

    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, []);

  useEffect(() => {
    if (following) {
      followInitRef.current = false;
      return;
    }
    // Back in free mode (or first mount): center the controls on where the
    // follow camera left off, so the transition is seamless.
    const controls = controlsRef.current;
    if (controls) {
      const [x, y, z] = freeTargetRef.current;
      controls.target.set(x, y, z);
      controls.update();
    }
  }, [following, cameraMode, selectedAgentId]);

  useFrame((state, delta) => {
    const cam = state.camera;
    const keys = keysRef.current;

    // ── Follow modes ──
    if (following) {
      const visual = selectedAgentId ? agentVisuals.get(selectedAgentId) : undefined;
      if (visual) {
        // R/F tunes how far the follow camera sits.
        if (keys.has("KeyR")) {
          followScaleRef.current = Math.max(0.5, followScaleRef.current - KEY_ZOOM_SPEED * delta);
        }
        if (keys.has("KeyF")) {
          followScaleRef.current = Math.min(2.5, followScaleRef.current + KEY_ZOOM_SPEED * delta);
        }
        const scale = followScaleRef.current;

        if (cameraMode === "top") {
          // Tiny Z offset keeps lookAt stable when looking straight down.
          _desired.set(visual.pos.x, visual.pos.y + TOP_HEIGHT * scale, visual.pos.z + 0.01);
          _lookGoal.copy(visual.pos);
        } else {
          // Chase cam behind the car's tail.
          const sin = Math.sin(visual.heading);
          const cos = Math.cos(visual.heading);
          // Forward for rotation.y = heading is (-sin, 0, -cos).
          _desired.set(
            visual.pos.x + sin * CHASE_BACK * scale,
            visual.pos.y + CHASE_UP * scale,
            visual.pos.z + cos * CHASE_BACK * scale,
          );
          _lookGoal.set(
            visual.pos.x - sin * CHASE_LOOK_AHEAD,
            visual.pos.y + 0.5,
            visual.pos.z - cos * CHASE_LOOK_AHEAD,
          );
        }

        if (!followInitRef.current) {
          followInitRef.current = true;
          lookRef.current.copy(_lookGoal);
        }

        const alpha = 1 - Math.exp(-FOLLOW_SMOOTH * delta);
        cam.position.lerp(_desired, alpha);
        lookRef.current.lerp(_lookGoal, alpha);
        cam.lookAt(lookRef.current);

        // Keep the free camera anchored where the car is, for a seamless exit.
        freeTargetRef.current = [visual.pos.x, visual.pos.y, visual.pos.z];
      }
      return;
    }

    // ── Free mode ──
    const controls = controlsRef.current;
    if (!controls) return;
    const target = controls.target;
    const dist = cam.position.distanceTo(target);

    // Keyboard pan (view-relative, along the ground plane)
    let px = 0;
    let pz = 0;
    for (const code of keys) {
      const vec = PAN_KEYS[code];
      if (vec) {
        px += vec[0];
        pz += vec[1];
      }
    }
    if (px !== 0 || pz !== 0) {
      cam.getWorldDirection(_forward);
      _forward.y = 0;
      if (_forward.lengthSq() < 1e-6) _forward.set(0, 0, -1);
      _forward.normalize();
      _right.set(-_forward.z, 0, _forward.x);

      const speed = dist * KEY_PAN_SPEED * delta;
      _move
        .set(0, 0, 0)
        .addScaledVector(_right, px * speed)
        .addScaledVector(_forward, -pz * speed);
      target.add(_move);
      cam.position.add(_move);
    }

    // Q/E rotate around the focus point
    let rot = 0;
    if (keys.has("KeyQ")) rot += 1;
    if (keys.has("KeyE")) rot -= 1;
    if (rot !== 0) {
      _offset.copy(cam.position).sub(target);
      _offset.applyAxisAngle(UP, rot * KEY_ROTATE_SPEED * delta);
      cam.position.copy(target).add(_offset);
    }

    // R/F zoom
    let zoom = 0;
    if (keys.has("KeyR")) zoom -= 1;
    if (keys.has("KeyF")) zoom += 1;
    if (zoom !== 0) {
      _offset.copy(cam.position).sub(target);
      const nextLen = THREE.MathUtils.clamp(
        _offset.length() * (1 + zoom * KEY_ZOOM_SPEED * delta),
        MIN_DIST,
        MAX_DIST,
      );
      _offset.setLength(nextLen);
      cam.position.copy(target).add(_offset);
    }

    // Keep the focus point over the map
    const half = grid ? Math.max(grid.width, grid.height) / 2 + 6 : 106;
    const clampedX = THREE.MathUtils.clamp(target.x, -half, half);
    const clampedZ = THREE.MathUtils.clamp(target.z, -half, half);
    if (clampedX !== target.x || clampedZ !== target.z) {
      cam.position.x += clampedX - target.x;
      cam.position.z += clampedZ - target.z;
      target.x = clampedX;
      target.z = clampedZ;
    }

    freeTargetRef.current = [target.x, target.y, target.z];
  });

  // MapControls is unmounted while following so OrbitControls.update()
  // doesn't fight the follow camera. On return it re-centers on the car.
  if (following) return null;

  return (
    <MapControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      minDistance={MIN_DIST}
      maxDistance={MAX_DIST}
      maxPolarAngle={Math.PI / 2 - 0.12}
      zoomSpeed={1.1}
      panSpeed={1.1}
    />
  );
}
