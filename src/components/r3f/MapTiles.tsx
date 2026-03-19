import { useLayoutEffect, useMemo, useRef } from "react";
import { Object3D, type InstancedMesh } from "three";
import * as THREE from "three";
import { useAppStore } from "../../store/useAppStore";
import type { TileDir } from "../../store/grid";
import { TILE_HEIGHT, TILE_SIZE, gridToWorldPosition } from "./mapGeometry";

type Position = [number, number, number];

const ROAD_COLOR = "#6b6867";    // dark asphalt
const HOUSE_COLOR = "#ea580c";   // orange-red
const EMPTY_COLOR = "#1c4925";   // light gray
const ARROW_COLOR = "#ffffff";   // amber yellow

// Matches the angle convention used in AgentLayer (N points -Z)
const DIR_ANGLE: Record<TileDir, number> = {
  N:  0,
  NE: -Math.PI / 4,
  E:  -Math.PI / 2,
  SE: (-3 * Math.PI) / 4,
  S:  Math.PI,
  SW: (3 * Math.PI) / 4,
  W:  Math.PI / 2,
  NW: Math.PI / 4,
};

/** Flat chevron arrow lying in the XZ plane, tip pointing -Z (forward at angle=0). */
function useFlatArrowGeometry(): THREE.BufferGeometry {
  return useMemo(() => {
    const w = TILE_SIZE * 0.28;
    const l = TILE_SIZE * 0.52;

    const shape = new THREE.Shape();
    shape.moveTo(0, l / 2);              // tip
    shape.lineTo(-w, -l / 2);            // back-left
    shape.lineTo(-w * 0.3, -l * 0.08);  // inner notch left
    shape.lineTo(w * 0.3, -l * 0.08);   // inner notch right
    shape.lineTo(w, -l / 2);             // back-right
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape);
    // Shape is in XY plane; rotate so tip (Y+) → -Z and shape lies flat in XZ
    geo.rotateX(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }, []);
}

function TileInstances({
  positions,
  color,
}: {
  positions: Position[];
  color: string;
}) {
  const meshRef = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    if (!meshRef.current) return;
    const temp = new Object3D();
    for (let i = 0; i < positions.length; i += 1) {
      const [x, y, z] = positions[i];
      temp.position.set(x, y, z);
      temp.updateMatrix();
      meshRef.current.setMatrixAt(i, temp.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [positions]);

  if (positions.length === 0) return null;

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, positions.length]}>
      <boxGeometry args={[TILE_SIZE, TILE_HEIGHT, TILE_SIZE]} />
      <meshBasicMaterial color={color} />
    </instancedMesh>
  );
}

function ArrowInstances({
  positions,
  angle,
  geometry,
}: {
  positions: Position[];
  angle: number;
  geometry: THREE.BufferGeometry;
}) {
  const meshRef = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    if (!meshRef.current) return;
    const temp = new Object3D();
    for (let i = 0; i < positions.length; i += 1) {
      const [x, y, z] = positions[i];
      // Place arrow just above the tile top surface
      temp.position.set(x, y + TILE_HEIGHT * 0.5 + 0.02, z);
      temp.rotation.set(0, angle, 0);
      temp.updateMatrix();
      meshRef.current.setMatrixAt(i, temp.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [positions, angle]);

  if (positions.length === 0) return null;

  return (
    <instancedMesh ref={meshRef} args={[geometry, undefined, positions.length]}>
      <meshBasicMaterial color={ARROW_COLOR} side={THREE.DoubleSide} />
    </instancedMesh>
  );
}

export default function MapTiles() {
  const grid = useAppStore((state) => state.grid);
  const arrowGeo = useFlatArrowGeometry();

  const grouped = useMemo(() => {
    if (!grid) {
      return {
        roadByDir: {} as Record<string, Position[]>,
        roadUnknown: [] as Position[],
        house: [] as Position[],
        empty: [] as Position[],
      };
    }

    const roadByDir: Record<string, Position[]> = {};
    const roadUnknown: Position[] = [];
    const house: Position[] = [];
    const empty: Position[] = [];

    for (let y = 0; y < grid.height; y += 1) {
      for (let x = 0; x < grid.width; x += 1) {
        const pos: Position = gridToWorldPosition(grid, x, y, 0, TILE_HEIGHT);
        const tile = grid.tiles[y][x];

        switch (tile.type) {
          case "road":
            if (tile.dir) {
              if (!roadByDir[tile.dir]) roadByDir[tile.dir] = [];
              roadByDir[tile.dir].push(pos);
            } else {
              roadUnknown.push(pos);
            }
            break;
          case "house":
            house.push(pos);
            break;
          default:
            empty.push(pos);
            break;
        }
      }
    }

    // Collect all road positions for the base tile layer
    const allRoad = [...roadUnknown, ...Object.values(roadByDir).flat()];
    return { roadByDir, allRoad: allRoad, house, empty };
  }, [grid]);

  if (!grid) return null;

  return (
    <>
      <TileInstances positions={grouped.empty} color={EMPTY_COLOR} />
      <TileInstances positions={grouped.house} color={HOUSE_COLOR} />
      <TileInstances positions={grouped.allRoad} color={ROAD_COLOR} />
      {(Object.entries(DIR_ANGLE) as [TileDir, number][]).map(([dir, angle]) => (
        <ArrowInstances
          key={dir}
          positions={grouped.roadByDir[dir] ?? ([] as Position[])}
          angle={angle}
          geometry={arrowGeo}
        />
      ))}
    </>
  );
}
