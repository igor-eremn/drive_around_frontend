import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { MapControls } from "@react-three/drei";
import type { MapControls as MapControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { useAppStore } from "../../store/useAppStore";

// City-builder style camera:
//   trackpad: one-finger drag pans the map, two-finger scroll / pinch zooms,
//   two-finger (right-button) drag orbits
//   keyboard: WASD / arrows pan, Q/E rotate, R/F zoom
// The view is clamped to the map and can't dip below the horizon.

const MIN_DIST = 5;
const MAX_DIST = 85;
const KEY_PAN_SPEED = 0.9; // fraction of camera distance per second
const KEY_ROTATE_SPEED = 1.6; // radians per second
const KEY_ZOOM_SPEED = 1.2; // distance factor per second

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
const UP = new THREE.Vector3(0, 1, 0);

export default function CameraRig() {
  const controlsRef = useRef<MapControlsImpl>(null);
  const grid = useAppStore((state) => state.grid);
  const keysRef = useRef<Set<string>>(new Set());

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

  useFrame((state, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    const cam = state.camera;
    const target = controls.target;
    const keys = keysRef.current;
    const dist = cam.position.distanceTo(target);

    // ── Keyboard pan (view-relative, along the ground plane) ──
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

    // ── Q/E rotate around the focus point ──
    let rot = 0;
    if (keys.has("KeyQ")) rot += 1;
    if (keys.has("KeyE")) rot -= 1;
    if (rot !== 0) {
      _offset.copy(cam.position).sub(target);
      _offset.applyAxisAngle(UP, rot * KEY_ROTATE_SPEED * delta);
      cam.position.copy(target).add(_offset);
    }

    // ── R/F zoom ──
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

    // ── Keep the focus point over the map ──
    const half = grid ? Math.max(grid.width, grid.height) / 2 + 6 : 36;
    const clampedX = THREE.MathUtils.clamp(target.x, -half, half);
    const clampedZ = THREE.MathUtils.clamp(target.z, -half, half);
    if (clampedX !== target.x || clampedZ !== target.z) {
      cam.position.x += clampedX - target.x;
      cam.position.z += clampedZ - target.z;
      target.x = clampedX;
      target.z = clampedZ;
    }
  });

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
      target={[0, 1, 0]}
    />
  );
}
