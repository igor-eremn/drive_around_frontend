import { useLayoutEffect, useMemo, useRef } from "react";
import { Object3D, type InstancedMesh } from "three";
import * as THREE from "three";
import { useAppStore } from "../../store/useAppStore";
import type { Grid, TileDir } from "../../store/grid";
import { TILE_HEIGHT, TILE_SIZE, gridToWorldPosition } from "./mapGeometry";

type Position = [number, number, number];
type FlatMark = { pos: Position; rotY: number };

// ─── Palette (urban) ─────────────────────────────────────────────────────────

const SIDEWALK_COLOR = "#b6b0a4"; // warm concrete next to roads
const GROUND_A = "#8b9197"; // inner-block pavement checker
const GROUND_B = "#84898f";
const ROAD_COLOR = "#3d4045"; // asphalt
const WATER_COLOR = "#2f6ea8";
const RAIL_COLOR = "#cfd4da";
const EDGE_LINE_COLOR = "#e5e7eb"; // white edge line
const DIVIDER_COLOR = "#eab308"; // yellow center divider (opposing traffic)
const LANE_DASH_COLOR = "#d9dde2"; // white dashes between same-direction lanes
const ARROW_COLOR = "#f8fafc";
const PARKING_COLOR = "#71767d"; // lighter than road asphalt, reads as a lot
const STALL_LINE_COLOR = "#eef0f2";
const PARK_COLOR = "#5e8a52"; // park grass
const TRUNK_COLOR = "#6b4a2f";
const FOLIAGE_COLOR = "#3e7c46";

// Flat road markings float slightly above the tile top to avoid z-fighting.
const TILE_TOP = TILE_HEIGHT;
const LINE_Y = TILE_TOP + 0.006;
const ARROW_Y = TILE_TOP + 0.012;

const LINE_WIDTH = 0.055;
const LINE_EDGE_INSET = TILE_SIZE / 2 - 0.07;
const DASH_LENGTH = TILE_SIZE * 0.3;
const DASH_OFFSET = TILE_SIZE * 0.25;

const WATER_HEIGHT = 0.72;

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
// an E flow component. Used to decide where dividers belong, so turning
// tiles get their dashes too.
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
const laneDashGeo = flatPlane(TILE_SIZE * 0.34, 0.045);
const stopLineGeo = flatPlane(TILE_SIZE * 0.82, 0.12);
const stallLineGeo = flatPlane(TILE_SIZE * 0.9, 0.04);

/** Road-style arrow (stem + triangular head), tip pointing -Z at rotY = 0. */
function buildArrowGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.23); // tip
  shape.lineTo(-0.11, 0.03);
  shape.lineTo(-0.045, 0.03);
  shape.lineTo(-0.045, -0.23);
  shape.lineTo(0.045, -0.23);
  shape.lineTo(0.045, 0.03);
  shape.lineTo(0.11, 0.03);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  // Shape is in XY with +Y forward; lay flat so forward becomes -Z.
  geo.rotateX(-Math.PI / 2);
  return geo;
}

const arrowGeo = buildArrowGeometry();

const tileGeo = new THREE.BoxGeometry(TILE_SIZE, TILE_HEIGHT, TILE_SIZE);
const waterGeo = new THREE.BoxGeometry(TILE_SIZE, WATER_HEIGHT, TILE_SIZE);
// Mini trees for park tiles: trunk + blobby foliage, scaled per instance.
// Only local offsets are baked into the geometry — instances are positioned
// at the tile top, so per-instance scaling makes taller trees, not floating
// ones.
const trunkGeo = new THREE.CylinderGeometry(0.05, 0.07, 0.3, 6);
trunkGeo.translate(0, 0.15, 0);
const foliageGeo = new THREE.IcosahedronGeometry(0.24, 0);
foliageGeo.translate(0, 0.44, 0);
// Bridge railing: a low wall along the edge of a bridge tile.
const railGeo = new THREE.BoxGeometry(TILE_SIZE, 0.16, 0.06);
railGeo.translate(0, TILE_HEIGHT + 0.08 - LINE_Y, 0); // positioned via LINE-height marks

// ─── Instanced helpers ───────────────────────────────────────────────────────

function BoxInstances({
  positions,
  geometry,
  color,
  y,
}: {
  positions: Position[];
  geometry: THREE.BufferGeometry;
  color: string;
  y?: number;
}) {
  const meshRef = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    if (!meshRef.current) return;
    const temp = new Object3D();
    for (let i = 0; i < positions.length; i += 1) {
      const [x, py, z] = positions[i];
      temp.position.set(x, y ?? py, z);
      temp.updateMatrix();
      meshRef.current.setMatrixAt(i, temp.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [positions, y]);

  if (positions.length === 0) return null;

  return (
    <instancedMesh ref={meshRef} args={[geometry, undefined, positions.length]}>
      <meshLambertMaterial color={color} />
    </instancedMesh>
  );
}

function MarkInstances({
  marks,
  geometry,
  color,
  opacity = 1,
  lit = false,
}: {
  marks: FlatMark[];
  geometry: THREE.BufferGeometry;
  color: string;
  opacity?: number;
  lit?: boolean;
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
      {lit ? (
        <meshLambertMaterial color={color} />
      ) : (
        <meshBasicMaterial
          color={color}
          transparent={opacity < 1}
          opacity={opacity}
          depthWrite={opacity >= 1}
        />
      )}
    </instancedMesh>
  );
}

function TreeInstances({
  trees,
  geometry,
  color,
}: {
  trees: { pos: Position; rotY: number; scale: number }[];
  geometry: THREE.BufferGeometry;
  color: string;
}) {
  const meshRef = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    if (!meshRef.current) return;
    const temp = new Object3D();
    for (let i = 0; i < trees.length; i += 1) {
      const [x, y, z] = trees[i].pos;
      temp.position.set(x, y, z);
      temp.rotation.set(0, trees[i].rotY, 0);
      temp.scale.setScalar(trees[i].scale);
      temp.updateMatrix();
      meshRef.current.setMatrixAt(i, temp.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [trees]);

  if (trees.length === 0) return null;

  return (
    <instancedMesh ref={meshRef} args={[geometry, undefined, trees.length]}>
      <meshLambertMaterial color={color} />
    </instancedMesh>
  );
}

// ─── Grid analysis ───────────────────────────────────────────────────────────

function isDrivable(grid: Grid, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return false;
  const type = grid.tiles[y][x].type;
  return type === "road" || type === "intersection" || type === "parking";
}

function isIntersection(grid: Grid, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return false;
  return grid.tiles[y][x].type === "intersection";
}

function isWater(grid: Grid, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return false;
  return grid.tiles[y][x].type === "water";
}

function dirAt(grid: Grid, x: number, y: number): TileDir | undefined {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return undefined;
  return grid.tiles[y][x].dir;
}

type Tree = { pos: Position; rotY: number; scale: number };

type TileGroups = {
  sidewalk: Position[];
  groundA: Position[];
  groundB: Position[];
  road: Position[];
  parking: Position[];
  park: Position[];
  water: Position[];
  trees: Tree[];
  rails: FlatMark[];
  edgeLines: FlatMark[];
  dividerDashes: FlatMark[];
  laneDashes: FlatMark[];
  stopLines: FlatMark[];
  stallLines: FlatMark[];
  arrows: FlatMark[];
};

const FORWARD: Record<string, [number, number]> = {
  N: [0, -1],
  S: [0, 1],
  E: [1, 0],
  W: [-1, 0],
};

function groupTiles(grid: Grid): TileGroups {
  const groups: TileGroups = {
    sidewalk: [],
    groundA: [],
    groundB: [],
    road: [],
    parking: [],
    park: [],
    water: [],
    trees: [],
    rails: [],
    edgeLines: [],
    dividerDashes: [],
    laneDashes: [],
    stopLines: [],
    stallLines: [],
    arrows: [],
  };

  const half = TILE_SIZE / 2;
  const stopInset = TILE_SIZE / 2 - 0.1;
  const railInset = TILE_SIZE / 2 - 0.05;

  for (let y = 0; y < grid.height; y += 1) {
    for (let x = 0; x < grid.width; x += 1) {
      const tile = grid.tiles[y][x];
      const [cx, , cz] = gridToWorldPosition(grid, x, y, 0, TILE_HEIGHT);
      const base: Position = [cx, TILE_HEIGHT / 2, cz];

      if (tile.type === "water") {
        groups.water.push([cx, WATER_HEIGHT / 2, cz]);
        continue;
      }

      if (tile.type === "park") {
        groups.park.push(base);
        // Deterministic mini trees: a coordinate hash decides presence,
        // offset, rotation and size — no stored state, stable per reload.
        const h = ((x * 73856093) ^ (y * 19349663)) >>> 0;
        if (h % 10 < 6) {
          const ox = ((((h >> 3) % 7) - 3) / 7) * 0.6;
          const oz = ((((h >> 6) % 7) - 3) / 7) * 0.6;
          groups.trees.push({
            pos: [cx + ox, TILE_HEIGHT, cz + oz],
            rotY: ((h >> 9) % 628) / 100,
            scale: 0.75 + ((h >> 4) % 60) / 100,
          });
        }
        continue;
      }

      if (tile.type === "parking") {
        groups.parking.push(base);
        // Painted stall box: back edge (opposite the exit direction) plus
        // the side separators between adjacent spots. Shared separators are
        // drawn once (only when the previous neighbor isn't also a spot).
        if (tile.dir && FORWARD[tile.dir]) {
          const [fx, fy] = FORWARD[tile.dir];
          const exitsEW = tile.dir === "E" || tile.dir === "W";
          groups.stallLines.push({
            pos: [cx - fx * half, LINE_Y, cz - fy * half],
            rotY: exitsEW ? Math.PI / 2 : 0,
          });
          if (exitsEW) {
            // Run stacks vertically: separators on N/S edges.
            if (grid.tiles[y - 1]?.[x]?.type !== "parking") {
              groups.stallLines.push({ pos: [cx, LINE_Y, cz - half], rotY: 0 });
            }
            groups.stallLines.push({ pos: [cx, LINE_Y, cz + half], rotY: 0 });
          } else {
            // Run stacks horizontally: separators on E/W edges.
            if (grid.tiles[y]?.[x - 1]?.type !== "parking") {
              groups.stallLines.push({ pos: [cx - half, LINE_Y, cz], rotY: Math.PI / 2 });
            }
            groups.stallLines.push({ pos: [cx + half, LINE_Y, cz], rotY: Math.PI / 2 });
          }
        }
        continue;
      }

      if (tile.type !== "road" && tile.type !== "intersection") {
        // Urban ground: sidewalks along roads, pavement checker elsewhere.
        const nextToRoad =
          isDrivable(grid, x, y - 1) ||
          isDrivable(grid, x, y + 1) ||
          isDrivable(grid, x - 1, y) ||
          isDrivable(grid, x + 1, y);
        if (nextToRoad) {
          groups.sidewalk.push(base);
        } else {
          ((x + y) % 2 === 0 ? groups.groundA : groups.groundB).push(base);
        }
        continue;
      }

      groups.road.push(base);

      // ── Bridge railings along edges that border water ──
      if (tile.bridge) {
        if (isWater(grid, x, y - 1)) {
          groups.rails.push({ pos: [cx, LINE_Y, cz - railInset], rotY: 0 });
        }
        if (isWater(grid, x, y + 1)) {
          groups.rails.push({ pos: [cx, LINE_Y, cz + railInset], rotY: 0 });
        }
        if (isWater(grid, x - 1, y)) {
          groups.rails.push({ pos: [cx - railInset, LINE_Y, cz], rotY: Math.PI / 2 });
        }
        if (isWater(grid, x + 1, y)) {
          groups.rails.push({ pos: [cx + railInset, LINE_Y, cz], rotY: Math.PI / 2 });
        }
      }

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

      // ── Lane separators (checked toward south/east so each shared edge is
      // emitted exactly once) ──
      const south = dirAt(grid, x, y + 1);
      if (south) {
        const a = EW_COMPONENT[dir];
        const b = EW_COMPONENT[south];
        if (a && b && a !== b) {
          // Opposing flows: yellow center divider.
          groups.dividerDashes.push(
            { pos: [cx - DASH_OFFSET, LINE_Y, cz + half], rotY: 0 },
            { pos: [cx + DASH_OFFSET, LINE_Y, cz + half], rotY: 0 },
          );
        } else if (dir === south && (dir === "E" || dir === "W")) {
          // Same-direction lanes: white dashed separator.
          groups.laneDashes.push({ pos: [cx, LINE_Y, cz + half], rotY: 0 });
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
        } else if (dir === east && (dir === "N" || dir === "S")) {
          groups.laneDashes.push({ pos: [cx + half, LINE_Y, cz], rotY: Math.PI / 2 });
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

  return (
    <>
      <BoxInstances positions={groups.sidewalk} geometry={tileGeo} color={SIDEWALK_COLOR} />
      <BoxInstances positions={groups.groundA} geometry={tileGeo} color={GROUND_A} />
      <BoxInstances positions={groups.groundB} geometry={tileGeo} color={GROUND_B} />
      <BoxInstances positions={groups.road} geometry={tileGeo} color={ROAD_COLOR} />
      <BoxInstances positions={groups.parking} geometry={tileGeo} color={PARKING_COLOR} />
      <BoxInstances positions={groups.park} geometry={tileGeo} color={PARK_COLOR} />
      <BoxInstances positions={groups.water} geometry={waterGeo} color={WATER_COLOR} />
      <TreeInstances trees={groups.trees} geometry={trunkGeo} color={TRUNK_COLOR} />
      <TreeInstances trees={groups.trees} geometry={foliageGeo} color={FOLIAGE_COLOR} />
      <MarkInstances marks={groups.rails} geometry={railGeo} color={RAIL_COLOR} lit />
      <MarkInstances
        marks={groups.edgeLines}
        geometry={edgeLineGeo}
        color={EDGE_LINE_COLOR}
        opacity={0.85}
      />
      <MarkInstances
        marks={groups.dividerDashes}
        geometry={dashGeo}
        color={DIVIDER_COLOR}
      />
      <MarkInstances
        marks={groups.laneDashes}
        geometry={laneDashGeo}
        color={LANE_DASH_COLOR}
        opacity={0.8}
      />
      <MarkInstances
        marks={groups.stopLines}
        geometry={stopLineGeo}
        color={EDGE_LINE_COLOR}
      />
      <MarkInstances
        marks={groups.stallLines}
        geometry={stallLineGeo}
        color={STALL_LINE_COLOR}
        opacity={0.65}
      />
      <MarkInstances
        marks={groups.arrows}
        geometry={arrowGeo}
        color={ARROW_COLOR}
        opacity={0.55}
      />
    </>
  );
}
