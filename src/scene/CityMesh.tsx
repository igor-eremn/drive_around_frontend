import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { City } from "../city/types";
import { useApp } from "../store";
import { buildBuildings, FLOOR_HEIGHT } from "./buildingGeometry";
import { buildDetails, placeLamps } from "./detailGeometry";
import { buildGround, buildMarkings, buildStructures } from "./groundGeometry";
import { BASE, BASE_BOTTOM, streetNames, title } from "./lettering";
import { lampCones } from "./lightCones";
import { MeshBuilder } from "./meshBuilder";
import { glowMap, heightMap, model, modelMaterial } from "./model";
import { materials, palette, seeded } from "./palette";
import { placeTrees } from "./treePlacement";

/** Everything that stands still. Its shadows are rendered once and kept. */
export default function CityMesh({ city }: { city: City }) {
  const get = useThree((s) => s.get);
  const lamps = useMemo(() => placeLamps(city), [city]);
  const built = useMemo(() => {
    const parts = [
      new THREE.Mesh(buildGround(city), modelMaterial({ nestled: true })),
      new THREE.Mesh(buildMarkings(city), modelMaterial({ nestled: true }, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
      new THREE.Mesh(buildStructures(city), modelMaterial()),
      new THREE.Mesh(buildDetails(city, lamps), modelMaterial({ folds: true })),
      new THREE.Mesh(buildBuildings(city), modelMaterial({ folds: true, nestled: true, floors: FLOOR_HEIGHT, plan: palette.plan })),
      buildTrees(city),
      table(),
      lampCones(lamps),
    ];
    parts.forEach((mesh, i) => {
      mesh.receiveShadow = i <= 6;
      mesh.castShadow = i >= 2 && i <= 5;
      mesh.frustumCulled = false;
    });
    return parts;
  }, [city, lamps]);

  useEffect(() => {
    const heights = heightMap(city, FLOOR_HEIGHT);
    model.heights.value = heights;
    const glow = glowMap(city, lamps);
    model.glow.value = glow;
    get().gl.shadowMap.needsUpdate = true;
    return () => {
      heights.dispose();
      glow.dispose();
      built.forEach((mesh) => {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      });
    };
  }, [get, built, city, lamps]);

  useRising();
  return (
    <group>
      {built.map((mesh) => (
        <primitive key={mesh.id} object={mesh} />
      ))}
      <Lettering city={city} />
    </group>
  );
}

/** Raises the city, and lays it flat when seen from straight above. */
function useRising() {
  useFrame(({ camera }, delta) => {
    const { camera: mode, selected } = useApp.getState();
    const down = -camera.getWorldDirection(DIRECTION).y;
    const flat = mode === "top" && selected !== null ? 1 : THREE.MathUtils.smoothstep(down, 0.965, 0.992);
    // Rise around whatever the camera looks at.
    if (model.rise.value < 0.02) model.focus.value.set(camera.position.x + (DIRECTION.x * camera.position.y) / Math.max(down, 0.2), camera.position.z + (DIRECTION.z * camera.position.y) / Math.max(down, 0.2));
    const goal = 1 - flat;
    const step = Math.min(delta, 0.05) / 1.6;
    model.rise.value += THREE.MathUtils.clamp(goal - model.rise.value, -step, step);
  });
}
const DIRECTION = new THREE.Vector3();

/** Street names only show in the flat plan. */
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
    void Promise.all([title(), streetNames(city)]).then((list) => {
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
    names.current.material.opacity = 1 - THREE.MathUtils.smoothstep(model.rise.value, 0.1, 0.5);
    names.current.visible = names.current.material.opacity > 0.01;
  });
  return meshes.map((mesh, i) => <primitive key={mesh.id} ref={i === 1 ? names : undefined} object={mesh} />);
}

/** The studio table, fading into the wall behind it. */
function table() {
  const material = new THREE.MeshBasicMaterial({ color: palette.table });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWall = { value: new THREE.Color(palette.wall) };
    shader.uniforms.uNight = model.night;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vTable;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvTable = position.xy;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vTable;\nuniform vec3 uWall;\nuniform float uNight;").replace(
      "#include <color_fragment>",
      `diffuseColor.rgb = mix(diffuseColor.rgb, uWall, smoothstep(1300.0, 4200.0, length(vTable)));
      // The base's soft shadow.
      vec2 out2 = max(abs(vTable - vec2(30.0, 25.0)) - vec2(${BASE.x.toFixed(1)}, ${BASE.y.toFixed(1)}), 0.0);
      diffuseColor.rgb *= 1.0 - 0.45 * exp(-length(out2) / 45.0);
      vec3 dark = mix(vec3(0.0045, 0.0072, 0.019), vec3(0.003, 0.0052, 0.0176), smoothstep(900.0, 3600.0, length(vTable)));
      diffuseColor.rgb = mix(diffuseColor.rgb, dark + vec3(0.05, 0.028, 0.012) * exp(-length(out2) / 90.0), uNight);`,
    );
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = BASE_BOTTOM;
  return mesh;
}

/** Model trees, cut from sheets of card and stacked on a rod. */
function buildTrees(city: City): THREE.InstancedMesh {
  const m = new MeshBuilder();
  m.box(0, 0, 0.35, 0.35, 0, 0, 2.6, materials.walnut);
  for (const [h, r] of [[2.5, 1.7], [3.3, 2.5], [4.1, 2.7], [4.9, 2.2], [5.7, 1.4], [6.4, 0.6]]) m.prism(0, 0, r, r * 0.96, h, h + 0.3, 9, materials.white);

  const trees = placeTrees(city);
  const mesh = new THREE.InstancedMesh(m.build(), modelMaterial({ folds: true, painted: true }), trees.length);
  const colors = [materials.moss, "#cdd3c0", "#b7c0a8", "#d6d9cb", materials.limewood].map((c) => new THREE.Color(c));
  const random = seeded(5);
  const place = new THREE.Matrix4();
  trees.forEach(([x, y, size], i) => {
    place.makeRotationY(random() * 6).scale(new THREE.Vector3(size, size * (0.85 + random() * 0.4), size)).setPosition(x, 0.1, y);
    mesh.setMatrixAt(i, place);
    mesh.setColorAt(i, colors[random() < 0.05 ? 4 : Math.floor(random() * 4)]);
  });
  return mesh;
}
