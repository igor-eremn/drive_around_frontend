import { useLayoutEffect, useMemo, useRef } from "react";
import { Text } from "@react-three/drei";
import { Object3D, type InstancedMesh } from "three";
import { useAppStore } from "../../store/useAppStore";
import type { TileDir } from "../../store/grid";
import { TILE_HEIGHT, TILE_SIZE, gridToWorldPosition } from "./mapGeometry";

type Position = [number, number, number];
type RoadMarker = {
  pos: Position;
  label: string;
};

const DIR_LABEL: Record<TileDir, string> = {
  N: "N",
  NE: "NE",
  E: "E",
  SE: "SE",
  S: "S",
  SW: "SW",
  W: "W",
  NW: "NW",
};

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
    if (!grid) {
      return {
        roadByDir: {} as Record<string, Position[]>,
        roadMarkers: [] as RoadMarker[],
        house: [] as Position[],
        empty: [] as Position[],
      };
    }

    const roadByDir: Record<string, Position[]> = {};
    const roadMarkers: RoadMarker[] = [];
    const house: Position[] = [];
    const empty: Position[] = [];

    for (let y = 0; y < grid.height; y += 1) {
      for (let x = 0; x < grid.width; x += 1) {
        const pos: Position = gridToWorldPosition(grid, x, y, 0, TILE_HEIGHT);

        const tile = grid.tiles[y][x];

        switch (tile.type) {
          case "road":
            {
              const key: TileDir | "road_unknown" = tile.dir ?? "road_unknown";
              if (!roadByDir[key]) roadByDir[key] = [];
              roadByDir[key].push(pos);
              if (tile.dir) {
                roadMarkers.push({
                  pos: [pos[0], pos[1] + TILE_HEIGHT * 0.55, pos[2]],
                  label: DIR_LABEL[tile.dir],
                });
              }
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

    return { roadByDir, roadMarkers, house, empty };
  }, [grid]);

  if (!grid) return null;

  return (
    <>
      <TileInstances positions={grouped.empty} color="#cbd5e1" />
      <TileInstances positions={grouped.roadByDir.E ?? []} color="#22c55e" />
      <TileInstances positions={grouped.roadByDir.W ?? []} color="#84cc16" />
      <TileInstances positions={grouped.roadByDir.N ?? []} color="#38bdf8" />
      <TileInstances positions={grouped.roadByDir.S ?? []} color="#60a5fa" />
      <TileInstances positions={grouped.roadByDir.NE ?? []} color="#f59e0b" />
      <TileInstances positions={grouped.roadByDir.NW ?? []} color="#f97316" />
      <TileInstances positions={grouped.roadByDir.SE ?? []} color="#fb7185" />
      <TileInstances positions={grouped.roadByDir.SW ?? []} color="#a78bfa" />
      <TileInstances positions={grouped.roadByDir.road_unknown ?? []} color="#374151" />
      <TileInstances positions={grouped.house} color="#f97316" />
      {grouped.roadMarkers.map((marker, index) => (
        <Text
          key={`${marker.pos[0]}-${marker.pos[2]}-${index}`}
          position={marker.pos}
          fontSize={0.28}
          color="#0f172a"
          anchorX="center"
          anchorY="middle"
        >
          {marker.label}
        </Text>
      ))}
    </>
  );
}
