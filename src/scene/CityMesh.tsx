import { useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { City } from "../city/types";
import { buildBuildings, buildingMaterial } from "./buildingGeometry";
import { buildDetails } from "./detailGeometry";
import { buildGround, buildMarkings, buildStructures } from "./groundGeometry";
import { MeshBuilder } from "./meshBuilder";
import { seeded } from "./palette";
import { placeTrees } from "./treePlacement";

/** Everything that stands still. Its shadows are rendered once and kept. */
export default function CityMesh({ city }: { city: City }) {
  const get = useThree((s) => s.get);
  const built = useMemo(
    () => ({
      ground: buildGround(city),
      markings: buildMarkings(city),
      structures: buildStructures(city),
      details: buildDetails(city),
      buildings: buildBuildings(city),
      facade: buildingMaterial(),
      trees: buildTrees(city),
    }),
    [city],
  );

  useEffect(() => {
    get().gl.shadowMap.needsUpdate = true;
    return () => {
      built.trees.dispose();
      for (const part of [built.ground, built.markings, built.structures, built.details, built.buildings, built.facade]) part.dispose();
    };
  }, [get, built]);

  return (
    <group>
      <mesh geometry={built.ground} receiveShadow>
        <meshLambertMaterial vertexColors />
      </mesh>
      <mesh geometry={built.markings} receiveShadow>
        <meshLambertMaterial vertexColors polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
      <mesh geometry={built.structures} castShadow receiveShadow>
        <meshLambertMaterial vertexColors />
      </mesh>
      <mesh geometry={built.details} castShadow receiveShadow>
        <meshLambertMaterial vertexColors />
      </mesh>
      <mesh geometry={built.buildings} material={built.facade} castShadow receiveShadow />
      <primitive object={built.trees} />
    </group>
  );
}

function buildTrees(city: City): THREE.InstancedMesh {
  const trunk = new MeshBuilder();
  trunk.box(0, 0, 0.5, 0.5, 0, 0, 2.6, "#7d5f45");
  const crown = new THREE.IcosahedronGeometry(2.5, 1);
  crown.scale(1, 1.15, 1).translate(0, 4.6, 0);
  const geometry = mergeColored(trunk.build(), crown);

  const trees = placeTrees(city);
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), trees.length);
  const greens = ["#7dab60", "#8fb86a", "#6a9a60", "#a3bf70", "#dcb060"].map((c) => new THREE.Color(c));
  const random = seeded(5);
  const m = new THREE.Matrix4();
  trees.forEach(([x, y, size], i) => {
    m.makeRotationY(random() * 6).scale(new THREE.Vector3(size, size * (0.85 + random() * 0.4), size)).setPosition(x, 0.1, y);
    mesh.setMatrixAt(i, m);
    // One autumn tree in a while keeps the green from looking flat.
    mesh.setColorAt(i, greens[random() < 0.04 ? 4 : Math.floor(random() * 4)]);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Joins the brown trunk with a white crown that takes the instance colour. */
function mergeColored(trunk: THREE.BufferGeometry, crown: THREE.BufferGeometry) {
  const a = trunk.toNonIndexed();
  const b = crown.index ? crown.toNonIndexed() : crown;
  const count = b.getAttribute("position").count;
  const join = (name: string, second: ArrayLike<number>) =>
    new THREE.Float32BufferAttribute([...Array.from(a.getAttribute(name).array), ...Array.from(second)], 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", join("position", b.getAttribute("position").array));
  g.setAttribute("normal", join("normal", b.getAttribute("normal").array));
  g.setAttribute("color", join("color", new Float32Array(count * 3).fill(1)));
  return g;
}
