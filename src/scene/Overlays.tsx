import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Polyline } from "../city/polyline";
import type { City } from "../city/types";
import { send } from "../net/connection";
import { playbackOf } from "../net/playback";
import type { Future } from "../net/protocol";
import { useApp } from "../store";
import { MeshBuilder } from "./meshBuilder";
import { palette } from "./palette";
import { inFuture } from "./model";

const overlay = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 };

/** The way the selected car still has to go, and a marker around the car. */
export function SelectedRoute() {
  const future = useApp((s) => s.future);
  const route = useApp((s) => s.details[s.future]?.route);
  const jammed = useApp((s) => Boolean(s.details[s.future]?.jam));
  const selected = useApp((s) => s.selected);
  const camera = useApp((s) => s.camera);
  const ring = useRef<THREE.Mesh>(null);

  const geometry = useMemo(() => {
    if (!route || route.length < 6) return null;
    const m = new MeshBuilder();
    const line = new Polyline(route);
    // Dashed, like a walk drawn on a map.
    for (let s = 0; s < line.length; s += 11) m.strip(line, s, Math.min(s + 7, line.length), -0.6, 0.6, palette.route, 0.3);
    return m.build();
  }, [route]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  // From above, show the whole way, even behind buildings. In a jam it would cover the cars.
  const paint = useMemo(() => inFuture(new THREE.MeshBasicMaterial({ color: palette.route, depthTest: camera === "chase" || jammed, ...overlay }), future), [camera, future, jammed]);
  useEffect(() => () => paint.dispose(), [paint]);

  useFrame(({ camera }) => {
    if (!ring.current || selected === null) return;
    const { poses } = playbackOf(future);
    const k = selected * 4;
    ring.current.position.set(poses[k] ?? 0, (poses[k + 2] ?? 0) + 0.35, poses[k + 1] ?? 0);
    ring.current.scale.setScalar(Math.max(1, camera.position.distanceTo(ring.current.position) / 150));
  });

  const end = route && route.length >= 6 ? route.slice(-3) : null;
  return (
    <>
      {geometry && <mesh geometry={geometry} material={paint} />}
      {end && (
        <mesh position={[end[0], 9, end[1]]} rotation={[Math.PI, 0, 0]} material={paint}>
          <coneGeometry args={[2.4, 7, 5]} />
        </mesh>
      )}
      {selected !== null && camera !== "chase" && (
        <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} material={paint}>
          <ringGeometry args={[3.6, 4.4, 40]} />
        </mesh>
      )}
    </>
  );
}

const LONGEST = 200;
const FROM = new THREE.Vector3();
const TO = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);

/** A red thread from the selected car through everyone it waits for, pinned where the jam starts. */
export function JamThread() {
  const future = useApp((s) => s.future);
  const chain = useApp((s) => s.details[s.future]?.jam?.chain);
  const thread = useRef<THREE.InstancedMesh>(null);
  const pin = useRef<THREE.Group>(null);
  const red = useMemo(() => inFuture(new THREE.MeshBasicMaterial({ color: palette.thread, depthTest: false, transparent: true }), future), [future]);
  useEffect(() => () => red.dispose(), [red]);

  useFrame(({ camera }) => {
    if (!thread.current || !pin.current) return;
    const { poses } = playbackOf(future);
    const cars = (chain ?? []).slice(0, LONGEST);
    const place = (id: number, out: THREE.Vector3) => out.set(poses[id * 4] ?? 0, (poses[id * 4 + 2] ?? 0) + 2.6, poses[id * 4 + 1] ?? 0);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 1; i < cars.length; i++) {
      place(cars[i - 1], FROM);
      place(cars[i], TO);
      const thick = Math.max(0.12, camera.position.distanceTo(FROM) / 420);
      const span = TO.clone().sub(FROM);
      const length = span.length();
      m.compose(FROM.lerp(TO, 0.5), q.setFromUnitVectors(X, span.normalize()), new THREE.Vector3(length + thick, thick, thick));
      thread.current.setMatrixAt(i - 1, m);
    }
    thread.current.count = Math.max(0, cars.length - 1);
    thread.current.instanceMatrix.needsUpdate = true;
    pin.current.visible = cars.length > 0;
    if (cars.length > 0) {
      place(cars[cars.length - 1], pin.current.position);
      pin.current.scale.setScalar(Math.max(0.15, camera.position.distanceTo(pin.current.position) / 200));
    }
  });

  return (
    <>
      <instancedMesh ref={thread} args={[undefined, undefined, LONGEST]} material={red} frustumCulled={false} renderOrder={5}>
        <boxGeometry />
      </instancedMesh>
      <group ref={pin}>
        <mesh material={red} position={[0, 3, 0]} renderOrder={5}>
          <cylinderGeometry args={[0.15, 0.05, 6, 6]} />
        </mesh>
        <mesh material={red} position={[0, 7, 0]} renderOrder={5}>
          <sphereGeometry args={[2, 16, 12]} />
        </mesh>
      </group>
    </>
  );
}

/** A link and the one going back along the same stretch. */
function bothWays(city: City, id: number) {
  const link = city.links[id];
  const far = (a: number, b: number, c: number, d: number) => Math.hypot(a - c, b - d);
  return city.links.filter((l) => {
    if (l.road !== link.road) return false;
    if (l === link) return true;
    const [p, q] = [l.path, link.path];
    const n = p.length;
    return far(p[0], p[1], q[q.length - 3], q[q.length - 2]) < 30 && far(p[n - 3], p[n - 2], q[0], q[1]) < 30;
  });
}

function stretch(city: City, id: number, barriers: boolean) {
  const m = new MeshBuilder();
  for (const link of bothWays(city, id)) {
    const line = new Polyline(link.path);
    m.strip(line, 0, line.length, -link.width / 2 - 0.3, link.width / 2 + 0.3, "#ffffff", 0.14);
    if (!barriers) continue;
    for (const s of [3, line.length - 3]) {
      const p = line.at(s);
      const angle = Math.atan2(-p.rx, p.ry);
      for (const h of [0.6, 1.5]) m.box(p.x, p.y, 0.25, link.width, angle, p.z + h, p.z + h + 0.5, "#ffffff");
    }
  }
  return m.build();
}

/** The closed street, in the future where it is closed. */
export function ClosedStreet({ city }: { city: City }) {
  const split = useApp((s) => s.server?.split);
  const link = split?.kind === "close" ? split.value : null;
  const geometry = useMemo(() => (link === null ? null : stretch(city, link, true)), [city, link]);
  const material = useMemo(() => inFuture(new THREE.MeshBasicMaterial({ color: palette.thread, ...overlay, opacity: 0.75, depthWrite: true }), 1), []);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return geometry && <mesh geometry={geometry} material={material} />;
}

/** While choosing a street to close: lights up the one under the pointer. */
export function StreetPicker({ city }: { city: City }) {
  const canvas = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const [hovered, setHovered] = useState<number | null>(null);
  const lines = useMemo(
    () => city.links.map((l) => (["highway", "ramp"].includes(city.roads[l.road].class) ? null : new Polyline(l.path))),
    [city],
  );
  const geometry = useMemo(() => (hovered === null ? null : stretch(city, hovered, false)), [city, hovered]);
  useEffect(() => () => geometry?.dispose(), [geometry]);

  useEffect(() => {
    const under = (e: MouseEvent) => {
      const box = canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
      const spot = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
      if (!spot) return null;
      let best: number | null = null;
      let distance = 25;
      lines.forEach((line, id) => {
        const d = line?.distanceTo(spot.x, spot.z) ?? Infinity;
        if (d < distance) [best, distance] = [id, d];
      });
      return best;
    };
    let start: [number, number] = [0, 0];
    const down = (e: PointerEvent) => (start = [e.clientX, e.clientY]);
    const move = (e: PointerEvent) => setHovered(under(e));
    const click = (e: MouseEvent) => {
      if (Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 5) return; // a drag
      const link = under(e);
      if (link === null) return;
      // The line goes left of the closed street, so the closure shows.
      useApp.setState({ splitAt: Math.min(0.75, Math.max(0.2, e.clientX / window.innerWidth - 0.12)) });
      send("splitClose", link);
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("click", click);
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("click", click);
    };
  }, [canvas, camera, lines]);

  return (
    geometry && (
      <mesh geometry={geometry}>
        <meshBasicMaterial color={palette.thread} {...overlay} opacity={0.7} depthTest={false} />
      </mesh>
    )
  );
}

const SLOW = new THREE.Color("#f0203c");
const BUSY = new THREE.Color("#ffb400");
const CLEAR = new THREE.Color("#12b76a");

/** Colours every road by how close traffic is to its free speed. */
export function TrafficOverlay({ city, future }: { city: City; future: Future }) {
  const flow = useApp((s) => s.stats[future]?.flow);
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
  const material = useMemo(() => inFuture(new THREE.MeshBasicMaterial({ vertexColors: true, ...overlay, opacity: 0.65 }), future), [future]);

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
    <mesh geometry={built.geometry} material={material} />
  );
}
