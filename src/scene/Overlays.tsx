import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Polyline } from "../city/polyline";
import type { City, Link } from "../city/types";
import { send } from "../net/connection";
import { playbackOf } from "../net/playback";
import type { Closure, Future } from "../net/protocol";
import { useApp } from "../store";
import { gains } from "../ui/compare";
import { MeshBuilder, type P3 } from "./meshBuilder";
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

const SEES = 80; // metres, as in the simulation

/** The stretches of road the selected light watches, the same in both futures. */
export function SelectedLight({ city }: { city: City }) {
  const light = useApp((s) => s.light);
  const geometry = useMemo(() => {
    if (light === null) return null;
    const m = new MeshBuilder();
    for (const link of city.links) {
      if (link.node !== light) continue;
      const line = new Polyline(link.path);
      m.strip(line, Math.max(0, line.length - SEES), line.length, -link.width / 2, link.width / 2, palette.route, 0.13);
    }
    return m.build();
  }, [city, light]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return (
    geometry && (
      <mesh geometry={geometry}>
        <meshBasicMaterial color={palette.route} {...overlay} opacity={0.4} />
      </mesh>
    )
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

/** The links of one block both ways, or of every block of its street. */
function streetLinks(city: City, id: number, whole: boolean) {
  const { road } = city.links[id];
  return city.links.filter((l) => l.road === road || (whole && city.roads[l.road].name === city.roads[road].name));
}

function highlight(links: Link[]) {
  const m = new MeshBuilder();
  for (const link of links) {
    const line = new Polyline(link.path);
    m.strip(line, 0, line.length, -link.width / 2 - 0.3, link.width / 2 + 0.3, "#ffffff", 0.14);
  }
  return m.build();
}

/** Diagonal stripes over the road, with barriers and no-entry signs once it is shut. */
function markings(links: Link[], state: Closure["state"]) {
  const m = new MeshBuilder();
  const red = palette.thread;
  const up: P3 = [0, 1, 0];
  const planned = state === "planned";
  for (const link of links) {
    const line = new Polyline(link.path);
    const half = link.width / 2;
    const at = (s: number, side: number): P3 => {
      const p = line.at(s);
      return [p.x + p.rx * side, p.z + 0.16, p.y + p.ry * side];
    };
    const [stripe, every] = planned ? [1, 14] : [3.2, 6.4];
    for (let s = 1; s + stripe + link.width < line.length; s += every) {
      m.quad(at(s, -half), at(s + stripe, -half), at(s + stripe + link.width, half), at(s + link.width, half), up, red);
    }
    if (planned) continue;
    // The way in is barred at once, the way out when the last car has left.
    for (const s of state === "closed" ? [2.5, line.length - 2.5] : [2.5]) {
      const p = line.at(s);
      const heading = Math.atan2(-p.rx, p.ry);
      const pieces = Math.max(3, Math.round(link.width / 1.1));
      const wide = link.width / pieces;
      for (let i = 0; i < pieces; i++) {
        const side = -half + (i + 0.5) * wide;
        const [x, y] = [p.x + p.rx * side, p.y + p.ry * side];
        for (const [h, odd] of [[0.5, 0], [1.2, 1]]) m.box(x, y, 0.2, wide, heading, p.z + h, p.z + h + 0.5, (i + odd) % 2 ? "#ffffff" : red);
      }
      m.box(p.x, p.y, 0.2, 0.2, heading, p.z, p.z + 4.2, palette.metal);
      noEntry(m, p.x, p.y, p.z + 5.2, heading);
    }
  }
  return m.build();
}

/** A round sign facing both ways along the street. */
function noEntry(m: MeshBuilder, x: number, y: number, height: number, heading: number) {
  const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
  const sides = 16;
  for (const face of [-1, 1]) {
    const at = (u: number, v: number, out: number): P3 => [x + cos * face * out - sin * u, height + v, y + sin * face * out + cos * u];
    const n: P3 = [cos * face, 0, sin * face];
    for (let i = 0; i < sides; i++) {
      const [a, b] = [(i / sides) * Math.PI * 2, ((i + 1) / sides) * Math.PI * 2];
      m.tri(at(0, 0, 0.1), at(Math.cos(a) * 1.4, Math.sin(a) * 1.4, 0.1), at(Math.cos(b) * 1.4, Math.sin(b) * 1.4, 0.1), n, palette.thread);
    }
    m.quad(at(-0.95, -0.24, 0.14), at(0.95, -0.24, 0.14), at(0.95, 0.24, 0.14), at(-0.95, 0.24, 0.14), n, "#ffffff");
  }
}

/** Every closed or soon to be closed street of one future. */
export function ClosedStreets({ city, future }: { city: City; future: Future }) {
  const closures = useApp((s) => s.stats[future]?.closures);
  return closures?.map((c) => <ClosedStreet key={`${c.id} ${c.links.length} ${c.state}`} city={city} closure={c} future={future} />);
}

function ClosedStreet({ city, closure, future }: { city: City; closure: Closure; future: Future }) {
  // The key changes with anything that matters here, so one build is enough.
  const [geometry] = useState(() => markings(closure.links.map((l) => city.links[l]), closure.state));
  const [material] = useState(() => inFuture(new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), future));
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return <mesh geometry={geometry} material={material} />;
}

/** While choosing a street to close: lights up the one under the pointer. */
export function StreetPicker({ city }: { city: City }) {
  const canvas = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const real = useApp((s) => s.closing === "real");
  const whole = useApp((s) => s.closing === "real" && s.plan.whole);
  const [hovered, setHovered] = useState<number | null>(null);
  const lines = useMemo(
    () => city.links.map((l) => (["highway", "ramp"].includes(city.roads[l.road].class) ? null : new Polyline(l.path))),
    [city],
  );
  const geometry = useMemo(() => (hovered === null ? null : highlight(streetLinks(city, hovered, whole))), [city, hovered, whole]);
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
      if (real) {
        send("close", link, useApp.getState().plan);
        useApp.setState({ closing: null, notice: null });
        return;
      }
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
  }, [canvas, camera, lines, real]);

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

/** Lays a colour over every road. */
function RoadPaint({ city, material, colorOf }: { city: City; material: THREE.Material; colorOf: (link: number, c: THREE.Color) => void }) {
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
    const colors = built.geometry.getAttribute("color");
    const c = new THREE.Color();
    built.linkOfVertex.forEach((link, i) => {
      colorOf(link, c);
      colors.setXYZ(i, c.r, c.g, c.b);
    });
    colors.needsUpdate = true;
  }, [colorOf, built]);

  return <mesh geometry={built.geometry} material={material} />;
}

const paintMaterial = () => new THREE.MeshBasicMaterial({ vertexColors: true, ...overlay, opacity: 0.65 });

/** Colours every road by how close traffic is to its free speed. */
export function TrafficOverlay({ city, future }: { city: City; future: Future }) {
  const flow = useApp((s) => s.stats[future]?.flow);
  const material = useMemo(() => inFuture(paintMaterial(), future), [future]);
  const colorOf = useCallback((link: number, c: THREE.Color) => {
    const f = (flow?.[link] ?? 100) / 100;
    if (f < 0) c.set(palette.street);
    else if (f < 0.5) c.lerpColors(SLOW, BUSY, Math.max(0, (f - 0.2) / 0.3));
    else c.lerpColors(BUSY, CLEAR, Math.min(1, (f - 0.5) / 0.4));
  }, [flow]);
  return <RoadPaint city={city} material={material} colorOf={colorOf} />;
}

const SAME = new THREE.Color(palette.street);

/** Colours whole streets by whether the compared change helped them, on both sides of the line. */
export function GainsOverlay({ city }: { city: City }) {
  const split = useApp((s) => s.server?.split);
  const [left, right] = useApp((s) => s.stats);
  const material = useMemo(() => paintMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);
  const colorOf = useMemo(() => {
    const byStreet = new Map(split && left && right ? gains(split, city, [left, right]).map((g) => [g.street, g]) : []);
    return (link: number, c: THREE.Color) => {
      const gain = byStreet.get(city.roads[city.links[link].road].name);
      if (!gain?.clear) c.copy(SAME);
      else c.lerpColors(SAME, gain.cars < 0 ? CLEAR : SLOW, Math.min(1, 0.4 + Math.abs(gain.cars) / 25));
    };
  }, [city, split, left, right]);
  return <RoadPaint city={city} material={material} colorOf={colorOf} />;
}
