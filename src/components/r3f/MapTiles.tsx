import { useLayoutEffect, useMemo, useRef } from "react";
import { Object3D, type InstancedMesh } from "three";
import { useAppStore } from "../../store/useAppStore";

const TILE_SIZE = 1;
const TILE_HEIGHT = 0.1;
const TILE_GAP = 0.06;

type Position = [number, number, number];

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

export default function MapTiles() {
  const grid = useAppStore((state) => state.grid);

  const grouped = useMemo(() => {
    if (!grid) return { road: [], house: [], empty: [] };

    const offsetX = (grid.width * (TILE_SIZE + TILE_GAP) - TILE_GAP) / 2;
    const offsetZ = (grid.height * (TILE_SIZE + TILE_GAP) - TILE_GAP) / 2;

    const road: Position[] = [];
    const house: Position[] = [];
    const empty: Position[] = [];

    for (let y = 0; y < grid.height; y += 1) {
      for (let x = 0; x < grid.width; x += 1) {
        const px = x * (TILE_SIZE + TILE_GAP) - offsetX + TILE_SIZE / 2;
        const pz = y * (TILE_SIZE + TILE_GAP) - offsetZ + TILE_SIZE / 2;
        const pos: Position = [px, TILE_HEIGHT / 2, pz];

        switch (grid.tiles[y][x].type) {
          case "road":
            road.push(pos);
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

    return { road, house, empty };
  }, [grid]);

  if (!grid) return null;

  return (
    <>
      <TileInstances positions={grouped.empty} color="#cbd5e1" />
      <TileInstances positions={grouped.road} color="#374151" />
      <TileInstances positions={grouped.house} color="#f97316" />
    </>
  );
}
