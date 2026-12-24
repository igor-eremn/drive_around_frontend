import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { City } from "../city/types";
import { useApp } from "../store";
import { buildBuildings, WINDOWS } from "./buildingGeometry";
import { buildDetails } from "./detailGeometry";
import { buildGround, buildMarkings, buildStructures } from "./groundGeometry";
import { marginNotes, SHEET_BOTTOM, streetNames } from "./mapSheet";
import { MeshBuilder } from "./meshBuilder";
import { inks, palette, seeded } from "./palette";
import { paper, paperMaterial } from "./paper";
import { placeTrees } from "./treePlacement";

/** Everything that stands still. Its shadows are rendered once and kept. */
export default function CityMesh({ city }: { city: City }) {
  const get = useThree((s) => s.get);
  const built = useMemo(() => {
    const popUp = paperMaterial({ folds: true });
    const parts = [
      new THREE.Mesh(buildGround(city), paperMaterial({ creased: true })),
      new THREE.Mesh(buildMarkings(city), paperMaterial({}, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
      new THREE.Mesh(buildStructures(city), paperMaterial()),
      new THREE.Mesh(buildDetails(city), popUp),
      new THREE.Mesh(buildBuildings(city), paperMaterial({ folds: true, windows: WINDOWS })),
      buildTrees(city),
      cuttingMat(),
    ];
    parts.forEach((mesh, i) => {
      mesh.receiveShadow = true;
      mesh.castShadow = i >= 2 && i <= 5;
      mesh.frustumCulled = false;
    });
    return parts;
  }, [city]);

  useEffect(() => {
    get().gl.shadowMap.needsUpdate = true;
    return () =>
      built.forEach((mesh) => {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      });
  }, [get, built]);

  useUnfolding();
  return (
    <group>
      {built.map((mesh) => (
        <primitive key={mesh.id} object={mesh} />
      ))}
      <Lettering city={city} />
    </group>
  );
}

/** Pops the city up, and folds it flat when seen from straight above. */
function useUnfolding() {
  useFrame(({ camera, gl }, delta) => {
    paper.pixelRatio.value = gl.getPixelRatio();
    const { camera: mode, selected } = useApp.getState();
    const down = -camera.getWorldDirection(DIRECTION).y;
    const flat = mode === "top" && selected !== null ? 1 : THREE.MathUtils.smoothstep(down, 0.965, 0.992);
    // Unfold around whatever the camera looks at.
    if (paper.rise.value < 0.02) paper.focus.value.set(camera.position.x + (DIRECTION.x * camera.position.y) / Math.max(down, 0.2), camera.position.z + (DIRECTION.z * camera.position.y) / Math.max(down, 0.2));
    const goal = 1 - flat;
    const step = Math.min(delta, 0.05) / 1.6;
    paper.rise.value += THREE.MathUtils.clamp(goal - paper.rise.value, -step, step);
  });
}
const DIRECTION = new THREE.Vector3();

/** Printed text. Street names only show while the map is flat. */
function Lettering({ city }: { city: City }) {
  const [meshes, setMeshes] = useState<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]>([]);
  const names = useRef<(typeof meshes)[number]>(null);
  useEffect(() => {
    let dropped = false;
    const dispose = (list: typeof meshes) =>
      list.forEach((mesh) => {
        mesh.geometry.dispose();
        mesh.material.map?.dispose();
        mesh.material.dispose();
      });
    let made: typeof meshes = [];
    void Promise.all([marginNotes(), streetNames(city)]).then((list) => {
      if (dropped) dispose(list);
      else setMeshes((made = list));
    });
    return () => {
      dropped = true;
      dispose(made);
    };
  }, [city]);
  useFrame(() => {
    if (!names.current) return;
    names.current.material.opacity = 1 - THREE.MathUtils.smoothstep(paper.rise.value, 0.1, 0.5);
    names.current.visible = names.current.material.opacity > 0.01;
  });
  return meshes.map((mesh, i) => <primitive key={mesh.id} ref={i === 1 ? names : undefined} object={mesh} />);
}

/** The desk the map lies on. */
function cuttingMat() {
  const material = new THREE.MeshBasicMaterial({ color: palette.mat });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vMat;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvMat = position.xy;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vMat;").replace(
      "#include <color_fragment>",
      `vec2 px = fwidth(vMat);
      vec2 fine = abs(fract(vMat / 100.0 + 0.5) - 0.5) * 100.0 / px;
      vec2 bold = abs(fract(vMat / 500.0 + 0.5) - 0.5) * 500.0 / px;
      float line = max((1.0 - smoothstep(0.5, 1.5, min(fine.x, fine.y))) * 0.25, (1.0 - smoothstep(1.0, 2.0, min(bold.x, bold.y))) * 0.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.8, 0.7), line * (1.0 - smoothstep(10.0, 40.0, max(px.x, px.y))));`,
    );
  };
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), material);
  mat.rotation.x = -Math.PI / 2;
  mat.position.y = SHEET_BOTTOM;
  return mat;
}

/** Paper trees: discs slotted into each other. */
function buildTrees(city: City): THREE.InstancedMesh {
  const m = new MeshBuilder();
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    m.quad([-0.3 * dx, 0, -0.3 * dy], [0.3 * dx, 0, 0.3 * dy], [0.2 * dx, 3, 0.2 * dy], [-0.2 * dx, 3, -0.2 * dy], [dy, 0, dx], palette.metal, undefined, "none");
    m.disc([0, 4.7, 0], (a) => [Math.cos(a) * 2.5 * dx, Math.sin(a) * 2.8, Math.cos(a) * 2.5 * dy], [dy, 0, dx], inks.white);
  }
  m.disc([0, 4.7, 0], (a) => [Math.cos(a) * 2.5, 0, Math.sin(a) * 2.5], [0, 1, 0], inks.white);

  const trees = placeTrees(city);
  const mesh = new THREE.InstancedMesh(m.build(), paperMaterial({ folds: true, painted: true }, { side: THREE.DoubleSide }), trees.length);
  const colors = [inks.green, "#5fc394", "#7fd3a6", "#2f9c70", inks.blush].map((c) => new THREE.Color(c));
  const random = seeded(5);
  const place = new THREE.Matrix4();
  trees.forEach(([x, y, size], i) => {
    place.makeRotationY(random() * 6).scale(new THREE.Vector3(size, size * (0.85 + random() * 0.4), size)).setPosition(x, 0.1, y);
    mesh.setMatrixAt(i, place);
    // A cherry tree in blossom now and then.
    mesh.setColorAt(i, colors[random() < 0.05 ? 4 : Math.floor(random() * 4)]);
  });
  return mesh;
}
