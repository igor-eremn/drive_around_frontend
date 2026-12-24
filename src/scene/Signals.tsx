import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Polyline } from "../city/polyline";
import type { City } from "../city/types";
import { playbackOf } from "../net/playback";
import type { Future } from "../net/protocol";
import { MeshBuilder } from "./meshBuilder";
import { lightColors, palette } from "./palette";
import { inFuture, paperMaterial } from "./paper";

const OFF = new THREE.Color("#23282c");
const ON = lightColors.map((c) => new THREE.Color(c));
const LAMP_HEIGHTS = [4.75, 4.25, 3.75]; // red, yellow, green

/** Traffic lights: a post per approach, and a stop line in the light's colour. */
class SignalMeshes {
  readonly group = new THREE.Group();
  private readonly lamps: THREE.InstancedMesh;
  private readonly bars: THREE.InstancedMesh;
  private readonly heads: { node: number; phase: number }[] = [];
  private readonly shown: number[] = [];

  private readonly future: Future;

  constructor(city: City, future: Future) {
    this.future = future;
    const posts = new MeshBuilder();
    const lampAt: THREE.Matrix4[] = [];
    const barAt: THREE.Matrix4[] = [];

    for (const link of city.links) {
      if (!city.junctions[link.node].signal) continue;
      const line = new Polyline(link.path);
      const p = line.at(line.length);
      const heading = Math.atan2(-p.rx, p.ry);
      const road = city.roads[link.road];
      const reach = road.back === 0 ? road.halfWidth : road.halfWidth - road.median / 2 - link.width / 2;
      const [x, y] = [p.x + p.rx * (reach + 0.8), p.y + p.ry * (reach + 0.8)];

      posts.box(x, y, 0.18, 0.18, heading, 0, 5, palette.metal);
      posts.box(x, y, 0.5, 0.62, heading, 3.4, 5.1, palette.metal);
      const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
      for (const h of LAMP_HEIGHTS) {
        lampAt.push(new THREE.Matrix4().makeRotationY(-heading).setPosition(x - cos * 0.28, h, y - sin * 0.28));
      }
      const back = line.at(line.length - 0.5);
      barAt.push(new THREE.Matrix4().makeRotationY(-heading).scale(new THREE.Vector3(1, 1, link.width - 0.3)).setPosition(back.x, Math.max(back.z, 0) + 0.05, back.y));
      this.heads.push({ node: link.node, phase: link.phase });
      this.shown.push(-1);
    }

    const post = new THREE.Mesh(posts.build(), paperMaterial({ folds: true }));
    post.castShadow = true;
    this.lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.36, 0.36), inFuture(new THREE.MeshBasicMaterial({ toneMapped: false }), future), lampAt.length);
    this.bars = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.7, 0.02, 1),
      inFuture(new THREE.MeshBasicMaterial({ toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), future),
      barAt.length,
    );
    lampAt.forEach((m, i) => this.lamps.setMatrixAt(i, m));
    barAt.forEach((m, i) => this.bars.setMatrixAt(i, m));
    post.visible = future === 0; // both futures share the posts
    this.group.add(post, this.lamps, this.bars);
  }

  update() {
    const { lights } = playbackOf(this.future);
    let changed = false;
    this.heads.forEach(({ node, phase }, i) => {
      const state = lights[node] ?? 0;
      const light = state >> 2 === phase ? state & 3 : 0;
      if (this.shown[i] === light) return;
      this.shown[i] = light;
      changed = true;
      this.bars.setColorAt(i, ON[light]);
      for (let lamp = 0; lamp < 3; lamp++) this.lamps.setColorAt(i * 3 + lamp, lamp === light ? ON[light] : OFF);
    });
    if (!changed) return;
    this.lamps.instanceColor!.needsUpdate = true;
    this.bars.instanceColor!.needsUpdate = true;
  }

  dispose() {
    for (const mesh of this.group.children as THREE.Mesh[]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.lamps.dispose();
    this.bars.dispose();
  }
}

export default function Signals({ city, future }: { city: City; future: Future }) {
  const signals = useMemo(() => new SignalMeshes(city, future), [city, future]);
  useEffect(() => () => signals.dispose(), [signals]);
  useFrame(() => signals.update());
  return <primitive object={signals.group} />;
}
