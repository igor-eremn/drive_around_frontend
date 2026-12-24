import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Polyline } from "../city/polyline";
import type { City } from "../city/types";
import { playback } from "../net/playback";
import { useApp } from "../store";
import { MeshBuilder } from "./meshBuilder";
import { palette } from "./palette";

const overlay = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 };

/** The way the selected car still has to go, and a marker around the car. */
export function SelectedRoute() {
  const route = useApp((s) => s.detail?.route);
  const selected = useApp((s) => s.selected);
  const camera = useApp((s) => s.camera);
  const ring = useRef<THREE.Mesh>(null);

  const geometry = useMemo(() => {
    if (!route || route.length < 6) return null;
    const m = new MeshBuilder();
    const line = new Polyline(route);
    m.strip(line, 0, line.length, -0.9, 0.9, palette.route, 0.3);
    return m.build();
  }, [route]);
  useEffect(() => () => geometry?.dispose(), [geometry]);

  useFrame(({ camera }) => {
    if (!ring.current || selected === null) return;
    const k = selected * 4;
    ring.current.position.set(playback.poses[k] ?? 0, (playback.poses[k + 2] ?? 0) + 0.35, playback.poses[k + 1] ?? 0);
    ring.current.scale.setScalar(Math.max(1, camera.position.distanceTo(ring.current.position) / 150));
  });

  const end = route && route.length >= 6 ? route.slice(-3) : null;
  return (
    <>
      {geometry && (
        <mesh geometry={geometry}>
          {/* From above, show the whole way, even behind buildings. */}
          <meshBasicMaterial color={palette.route} opacity={0.75} depthTest={camera === "chase"} {...overlay} />
        </mesh>
      )}
      {end && (
        <mesh position={[end[0], 9, end[1]]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[2.4, 7, 5]} />
          <meshLambertMaterial color={palette.route} flatShading />
        </mesh>
      )}
      {selected !== null && camera !== "chase" && (
        <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[3.6, 4.4, 40]} />
          <meshBasicMaterial color={palette.route} {...overlay} />
        </mesh>
      )}
    </>
  );
}

const SLOW = new THREE.Color("#d92b1f");
const BUSY = new THREE.Color("#f5a623");
const CLEAR = new THREE.Color("#2fae66");

/** Colours every road by how close traffic is to its free speed. */
export function TrafficOverlay({ city }: { city: City }) {
  const flow = useApp((s) => s.stats?.flow);
  const built = useMemo(() => {
    const m = new MeshBuilder();
    const linkOfVertex: number[] = [];
    city.links.forEach((link, id) => {
      const line = new Polyline(link.path);
      m.strip(line, 0, line.length, -link.width / 2 + 0.4, link.width / 2 - 0.4, "#ffffff", 0.12, 0.2);
      for (let i = 0; i < line.marks.length * 2; i++) linkOfVertex.push(id);
    });
    return { geometry: m.build(), linkOfVertex };
  }, [city]);
  useEffect(() => () => built.geometry.dispose(), [built]);

  useEffect(() => {
    if (!flow) return;
    const colors = built.geometry.getAttribute("color");
    const c = new THREE.Color();
    built.linkOfVertex.forEach((link, i) => {
      const f = flow[link] / 100;
      if (f < 0.5) c.lerpColors(SLOW, BUSY, Math.max(0, (f - 0.2) / 0.3));
      else c.lerpColors(BUSY, CLEAR, Math.min(1, (f - 0.5) / 0.4));
      colors.setXYZ(i, c.r, c.g, c.b);
    });
    colors.needsUpdate = true;
  }, [flow, built]);

  return (
    <mesh geometry={built.geometry}>
      <meshBasicMaterial vertexColors opacity={0.72} {...overlay} />
    </mesh>
  );
}
