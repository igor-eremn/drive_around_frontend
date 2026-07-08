import * as THREE from "three";

// Per-frame visual state of every rendered car (interpolated position and
// heading). Written by AgentLayer's frame loop, read by CameraRig for the
// follow-camera modes. Kept outside React/zustand on purpose: it changes
// every frame and must not trigger re-renders.
export type AgentVisual = {
  pos: THREE.Vector3;
  heading: number;
};

export const agentVisuals = new Map<string, AgentVisual>();
