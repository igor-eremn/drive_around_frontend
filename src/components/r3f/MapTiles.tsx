import { useLayoutEffect, useMemo, useRef } from "react";
import { Object3D, type InstancedMesh } from "three";
import * as THREE from "three";
import { useAppStore } from "../../store/useAppStore";
import type { Grid, TileDir } from "../../store/grid";
import { TILE_HEIGHT, TILE_SIZE, gridToWorldPosition } from "./mapGeometry";

type Position = [number, number, number];
type FlatMark = { pos: Position; rotY: number };

// ─── Palette ─────────────────────────────────────────────────────────────────

const GRASS_A = "#4d8a45";
const GRASS_B = "#447c3d";
const ROAD_COLOR = "#3d4045"; // asphalt
const EDGE_LINE_COLOR = "#e5e7eb"; // white edge line
const DIVIDER_COLOR = "#eab308"; // yellow center divider
const ARROW_COLOR = "#f8fafc";
const HOUSE_WALL_COLOR = "#e7d6b8";
const HOUSE_ROOF_COLOR = "#c2542b";

// Flat road markings float slightly above the tile top to avoid z-fighting.
const TILE_TOP = TILE_HEIGHT;
const LINE_Y = TILE_TOP + 0.006;
const ARROW_Y = TILE_TOP + 0.012;

const LINE_WIDTH = 0.055;
const LINE_EDGE_INSET = TILE_SIZE / 2 - 0.07;
const DASH_LENGTH = TILE_SIZE * 0.3;
const DASH_OFFSET = TILE_SIZE * 0.25;

// Direction arrows only every few tiles so the road isn't covered in them.
const ARROW_EVERY = 3;

// Matches the angle convention used in AgentLayer (N points -Z)
const DIR_ANGLE: Record<TileDir, number> = {
  N: 0,
  NE: -Math.PI / 4,
  E: -Math.PI / 2,
  SE: (-3 * Math.PI) / 4,
  S: Math.PI,
  SW: (3 * Math.PI) / 4,
  W: Math.PI / 2,
  NW: Math.PI / 4,
};

const CARDINALS: TileDir[] = ["N", "S", "E", "W"];

// Direction components: a diagonal corner tile like NE carries both an N and
// an E flow component. Used to decide where the center divider belongs, so
// turning tiles get their dashes too.
const EW_COMPONENT: Partial<Record<TileDir, "E" | "W">> = {
  E: "E",
  W: "W",
  NE: "E",
  SE: "E",
  NW: "W",
  SW: "W",
};
const NS_COMPONENT: Partial<Record<TileDir, "N" | "S">> = {
  N: "N",
  S: "S",
  NE: "N",
  NW: "N",
  SE: "S",
  SW: "S",
};

// ─── Geometries (module-level, shared) ───────────────────────────────────────

/** Plane lying flat in XZ, width along X, depth along Z, facing up. */
function flatPlane(width: number, depth: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, depth);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

const edgeLineGeo = flatPlane(TILE_SIZE * 0.98, LINE_WIDTH);
const dashGeo = flatPlane(DASH_LENGTH, LINE_WIDTH);
const stopLineGeo = flatPlane(TILE_SIZE * 0.82, 0.12);

/** Road-style arrow (stem + triangular head), tip pointing -Z at rotY = 0. */
function buildArrowGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.23); // tip
  shape.lineTo(-0.11, 0.03); // head left
  shape.lineTo(-0.045, 0.03);
  shape.lineTo(-0.045, -0.23); // stem bottom left
  shape.lineTo(0.045, -0.23); // stem bottom right
  shape.lineTo(0.045, 0.03);
  shape.lineTo(0.11, 0.03); // head right
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  // Shape is in XY with +Y forward; lay flat so forward becomes -Z.
  geo.rotateX(-Math.PI / 2);
  return geo;
}

const arrowGeo = buildArrowGeometry();

const tileGeo = new THREE.BoxGeometry(TILE_SIZE, TILE_HEIGHT, TILE_SIZE);
const houseWallGeo = new THREE.BoxGeometry(0.62, 0.5, 0.62);
const houseRoofGeo = new THREE.BoxGeometry(0.72, 0.09, 0.72);

// ─── Instanced helpers ───────────────────────────────────────────────────────

function BoxInstances({
  positions,
  geometry,
  color,
}: {
  positions: Position[];
  geometry: THREE.BufferGeometry;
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
    <instancedMesh ref={meshRef} args={[geometry, undefined, positions.length]}>
      <meshLambertMaterial color={color} />
    </instancedMesh>
  );
}

function FlatMarkInstances({
  marks,
  geometry,
  color,
  opacity = 1,
}: {
  marks: FlatMark[];
  geometry: THREE.BufferGeometry;
  color: string;
  opacity?: number;
}) {
  const meshRef = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    if (!meshRef.current) return;
    const temp = new Object3D();
    for (let i = 0; i < marks.length; i += 1) {
      const [x, y, z] = marks[i].pos;
      temp.position.set(x, y, z);
      temp.rotation.set(0, marks[i].rotY, 0);
      temp.updateMatrix();
      meshRef.current.setMatrixAt(i, temp.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [marks]);

  if (marks.length === 0) return null;

  return (
    <instancedMesh ref={meshRef} args={[geometry, undefined, marks.length]}>
      <meshBasicMaterial
        color={color}
        transparent={opacity < 1}
        opacity={opacity}
        depthWrite={opacity >= 1}
      />
    </instancedMesh>
  );
}

// ─── Grid analysis ───────────────────────────────────────────────────────────

function isDrivable(grid: Grid, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return false;
  const type = grid.tiles[y][x].type;
  return type === "road" || type === "intersection";
}

function isIntersection(grid: Grid, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return false;
  return grid.tiles[y][x].type === "intersection";
}

function dirAt(grid: Grid, x: number, y: number): TileDir | undefined {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return undefined;
  return grid.tiles[y][x].dir;
}

type TileGroups = {
  grassA: Position[];
  grassB: Position[];
  road: Position[];
  houses: Position[];
  edgeLines: FlatMark[];
  dividerDashes: FlatMark[];
  stopLines: FlatMark[];
  arrows: FlatMark[];
};

// Direction of the cell a cardinal lane exits into.
const FORWARD: Record<string, [number, number]> = {
  N: [0, -1],
  S: [0, 1],
  E: [1, 0],
  W: [-1, 0],
};

function groupTiles(grid: Grid): TileGroups {
  const groups: TileGroups = {
    grassA: [],
    grassB: [],
    road: [],
    houses: [],
    edgeLines: [],
    dividerDashes: [],
    stopLines: [],
    arrows: [],
  };

  const half = TILE_SIZE / 2;
  const stopInset = TILE_SIZE / 2 - 0.1;

  for (let y = 0; y < grid.height; y += 1) {
    for (let x = 0; x < grid.width; x += 1) {
      const tile = grid.tiles[y][x];
      const [cx, , cz] = gridToWorldPosition(grid, x, y, 0, TILE_HEIGHT);
      const base: Position = [cx, TILE_HEIGHT / 2, cz];

      if (tile.type !== "road" && tile.type !== "intersection") {
        // Grass under everything that isn't drivable, in a subtle checker.
        ((x + y) % 2 === 0 ? groups.grassA : groups.grassB).push(base);
        if (tile.type === "house") {
          groups.houses.push([cx, 0, cz]);
        }
        continue;
      }

      groups.road.push(base);

      // ── White edge lines along borders with non-drivable tiles ──
      if (!isDrivable(grid, x, y - 1)) {
        groups.edgeLines.push({ pos: [cx, LINE_Y, cz - LINE_EDGE_INSET], rotY: 0 });
      }
      if (!isDrivable(grid, x, y + 1)) {
        groups.edgeLines.push({ pos: [cx, LINE_Y, cz + LINE_EDGE_INSET], rotY: 0 });
      }
      if (!isDrivable(grid, x - 1, y)) {
        groups.edgeLines.push({
          pos: [cx - LINE_EDGE_INSET, LINE_Y, cz],
          rotY: Math.PI / 2,
        });
      }
      if (!isDrivable(grid, x + 1, y)) {
        groups.edgeLines.push({
          pos: [cx + LINE_EDGE_INSET, LINE_Y, cz],
          rotY: Math.PI / 2,
        });
      }

      // Intersection boxes get no lane markings.
      if (tile.type === "intersection") continue;

      const dir = tile.dir;
      if (!dir) continue;

      // ── Yellow dashed divider between opposite-direction flows ──
      // Compared via direction *components* so turning (diagonal) tiles get
      // their dashes too. Only south/east neighbours are checked so each
      // shared edge is emitted exactly once.
      const south = dirAt(grid, x, y + 1);
      if (south) {
        const a = EW_COMPONENT[dir];
        const b = EW_COMPONENT[south];
        if (a && b && a !== b) {
          groups.dividerDashes.push(
            { pos: [cx - DASH_OFFSET, LINE_Y, cz + half], rotY: 0 },
            { pos: [cx + DASH_OFFSET, LINE_Y, cz + half], rotY: 0 },
          );
        }
      }
      const east = dirAt(grid, x + 1, y);
      if (east) {
        const a = NS_COMPONENT[dir];
        const b = NS_COMPONENT[east];
        if (a && b && a !== b) {
          groups.dividerDashes.push(
            { pos: [cx + half, LINE_Y, cz - DASH_OFFSET], rotY: Math.PI / 2 },
            { pos: [cx + half, LINE_Y, cz + DASH_OFFSET], rotY: Math.PI / 2 },
          );
        }
      }

      if (!CARDINALS.includes(dir)) continue;

      // ── Stop line where the lane runs into an intersection box ──
      const [fx, fy] = FORWARD[dir];
      if (isIntersection(grid, x + fx, y + fy)) {
        groups.stopLines.push({
          pos: [cx + fx * stopInset, LINE_Y + 0.002, cz + fy * stopInset],
          rotY: dir === "E" || dir === "W" ? Math.PI / 2 : 0,
        });
        continue; // no arrow on the stop-line tile
      }

      // ── Occasional direction arrows on straight lanes ──
      if ((x + y) % ARROW_EVERY === 0) {
        groups.arrows.push({ pos: [cx, ARROW_Y, cz], rotY: DIR_ANGLE[dir] });
      }
    }
  }

  return groups;
}

// ─── MapTiles ────────────────────────────────────────────────────────────────

export default function MapTiles() {
  const grid = useAppStore((state) => state.grid);

  const groups = useMemo(() => (grid ? groupTiles(grid) : null), [grid]);

  if (!grid || !groups) return null;

  const houseWalls: Position[] = groups.houses.map(([x, , z]) => [
    x,
    TILE_HEIGHT + 0.25,
    z,
  ]);
  const houseRoofs: Position[] = groups.houses.map(([x, , z]) => [
    x,
    TILE_HEIGHT + 0.545,
    z,
  ]);

  return (
    <>
      <BoxInstances positions={groups.grassA} geometry={tileGeo} color={GRASS_A} />
      <BoxInstances positions={groups.grassB} geometry={tileGeo} color={GRASS_B} />
      <BoxInstances positions={groups.road} geometry={tileGeo} color={ROAD_COLOR} />
      <BoxInstances positions={houseWalls} geometry={houseWallGeo} color={HOUSE_WALL_COLOR} />
      <BoxInstances positions={houseRoofs} geometry={houseRoofGeo} color={HOUSE_ROOF_COLOR} />
      <FlatMarkInstances
        marks={groups.edgeLines}
        geometry={edgeLineGeo}
        color={EDGE_LINE_COLOR}
        opacity={0.85}
      />
      <FlatMarkInstances
        marks={groups.dividerDashes}
        geometry={dashGeo}
        color={DIVIDER_COLOR}
      />
      <FlatMarkInstances
        marks={groups.stopLines}
        geometry={stopLineGeo}
        color={EDGE_LINE_COLOR}
      />
      <FlatMarkInstances
        marks={groups.arrows}
        geometry={arrowGeo}
        color={ARROW_COLOR}
        opacity={0.55}
      />
    </>
  );
}
