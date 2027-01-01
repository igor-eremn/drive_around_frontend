import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Future } from "../net/protocol";
import { useApp } from "../store";
import { Finish } from "./finish";
import { model } from "./model";
import { enter, showIn } from "./views";

/** Holds what belongs to one future only. Everything outside is seen in both. */
export function Side({ future, children }: { future: Future; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useEffect(() => showIn(future, group.current!), [future]);
  return <group ref={group}>{children}</group>;
}

/** Draws one future on the whole screen, or two next to each other. A rich picture gets its last touch here. */
export function Views({ rich }: { rich: boolean }) {
  const finish = useMemo(() => new Finish(), []);
  useEffect(() => () => finish.dispose(), [finish]);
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
    gl.setScissorTest(false);
    gl.setViewport(0, 0, size.width, size.height);
    const power = rich ? model.night.value * model.rise.value : 0;
    if (power > 0.01) finish.apply(gl, power);
    // Clicks and the next frame start from the side that was chosen.
    enter(futures.includes(chosen) ? chosen : 0, camera);
  }, 1);
  return null;
}
