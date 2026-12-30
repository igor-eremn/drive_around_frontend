import { useEffect, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Future } from "../net/protocol";
import { useApp } from "../store";
import { enter, showIn } from "./views";

/** Holds what belongs to one future only. Everything outside is seen in both. */
export function Side({ future, children }: { future: Future; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useEffect(() => showIn(future, group.current!), [future]);
  return <group ref={group}>{children}</group>;
}

/** Draws one future on the whole screen, or two next to each other. */
export function Views() {
  useFrame(({ gl, scene, camera, size }) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const { server, future: chosen } = useApp.getState();
    const futures: Future[] = server?.split ? [0, 1] : [0];
    const width = size.width / futures.length;
    if (Math.abs(camera.aspect - width / size.height) > 0.001) {
      camera.aspect = width / size.height;
      camera.updateProjectionMatrix();
    }
    gl.setScissorTest(futures.length > 1);
    for (const future of futures) {
      enter(future, camera);
      gl.setViewport(width * future, 0, width, size.height);
      gl.setScissor(width * future, 0, width, size.height);
      gl.render(scene, camera);
    }
    // Clicks and the next frame start from the side that was chosen.
    enter(futures.includes(chosen) ? chosen : 0, camera);
  }, 1);
  return null;
}
