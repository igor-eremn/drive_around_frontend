import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useAppStore } from "../../store/useAppStore";
import type { Building, Grid } from "../../store/grid";
import { TILE_HEIGHT, TILE_SIZE, gridToWorldPosition } from "./mapGeometry";

const FLOOR_HEIGHT = 0.3;
const FOOTPRINT_MARGIN = 0.14; // gap to the tile edge so buildings don't touch

// ─── Procedural textures ─────────────────────────────────────────────────────
//
// One repeat of the facade texture is a 4x4 grid of windows; UVs are scaled
// per building so windows stay square instead of stretching with size.

type FacadeStyle = {
  wall: string;
  frame: string;
  windowDark: string;
  windowLit: string;
  litChance: number;
};

const FACADE_STYLES: FacadeStyle[] = [
  // concrete office
  { wall: "#9aa3ad", frame: "#7e8894", windowDark: "#25313e", windowLit: "#f5d98d", litChance: 0.3 },
  // brick residential
  { wall: "#a06a52", frame: "#8a5947", windowDark: "#2c2c34", windowLit: "#ffe3a1", litChance: 0.42 },
  // glass tower
  { wall: "#5d7286", frame: "#4b5d6e", windowDark: "#9db8cc", windowLit: "#d3e6f5", litChance: 0.5 },
];

// Deterministic tiny rng so facades don't change between reloads.
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeFacadeTexture(style: FacadeStyle, seed: number): THREE.Texture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const rng = mulberry32(seed);

  ctx.fillStyle = style.wall;
  ctx.fillRect(0, 0, size, size);

  const cell = size / 4;
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const x = col * cell;
      const y = row * cell;
      ctx.fillStyle = style.frame;
      ctx.fillRect(x + 6, y + 6, cell - 12, cell - 10);
      ctx.fillStyle = rng() < style.litChance ? style.windowLit : style.windowDark;
      ctx.fillRect(x + 8, y + 8, cell - 16, cell - 14);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeRoofTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#4b4e54";
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = "#5d6167";
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, size - 6, size - 6);
  // a couple of rooftop units
  ctx.fillStyle = "#5f646c";
  ctx.fillRect(14, 16, 14, 10);
  ctx.fillRect(36, 34, 12, 12);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const facadeTextures = FACADE_STYLES.map((style, i) => makeFacadeTexture(style, 11 + i * 97));
const wallMaterials = facadeTextures.map(
  (map) => new THREE.MeshLambertMaterial({ map }),
);
const roofMaterial = new THREE.MeshLambertMaterial({ map: makeRoofTexture() });

// ─── Geometry helpers ────────────────────────────────────────────────────────

// BoxGeometry UV faces come in the order +x, -x, +y, -y, +z, -z with 4 verts
// each and 0..1 UVs per face. Scale side faces so one texture repeat spans a
// fixed world size (square windows on every building).
function scaleBoxUVs(geo: THREE.BoxGeometry, w: number, h: number, d: number) {
  const uRepeat = (extent: number) => Math.max(1, Math.round(extent));
  const vRepeat = Math.max(1, Math.round(h / 1.2));
  const faceRepeats: [number, number][] = [
    [uRepeat(d), vRepeat], // +x
    [uRepeat(d), vRepeat], // -x
    [1, 1], // +y (hidden under roof cap)
    [1, 1], // -y (buried)
    [uRepeat(w), vRepeat], // +z
    [uRepeat(w), vRepeat], // -z
  ];

  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let face = 0; face < 6; face += 1) {
    const [ru, rv] = faceRepeats[face];
    for (let i = 0; i < 4; i += 1) {
      const idx = face * 4 + i;
      uv.setXY(idx, uv.getX(idx) * ru, uv.getY(idx) * rv);
    }
  }
  uv.needsUpdate = true;
}

// Tier stack per building size: taller buildings get set-backs.
function tiersFor(floors: number): { hFrac: number; fpFrac: number }[] {
  if (floors >= 12) {
    return [
      { hFrac: 0.5, fpFrac: 1 },
      { hFrac: 0.3, fpFrac: 0.82 },
      { hFrac: 0.2, fpFrac: 0.66 },
    ];
  }
  if (floors >= 6) {
    return [
      { hFrac: 0.62, fpFrac: 1 },
      { hFrac: 0.38, fpFrac: 0.8 },
    ];
  }
  return [{ hFrac: 1, fpFrac: 1 }];
}

function buildGeometries(grid: Grid, buildings: Building[]) {
  const wallsByKind: THREE.BufferGeometry[][] = FACADE_STYLES.map(() => []);
  const roofs: THREE.BufferGeometry[] = [];

  for (const b of buildings) {
    const [tileX, , tileZ] = gridToWorldPosition(grid, b.x, b.y, 0, 0);
    const cx = tileX + ((b.w - 1) / 2) * TILE_SIZE;
    const cz = tileZ + ((b.d - 1) / 2) * TILE_SIZE;
    const baseW = b.w * TILE_SIZE - FOOTPRINT_MARGIN;
    const baseD = b.d * TILE_SIZE - FOOTPRINT_MARGIN;
    const totalH = b.floors * FLOOR_HEIGHT;
    const kind = ((b.kind % FACADE_STYLES.length) + FACADE_STYLES.length) % FACADE_STYLES.length;

    let y = TILE_HEIGHT; // buildings stand on top of the ground tiles
    for (const tier of tiersFor(b.floors)) {
      const w = baseW * tier.fpFrac;
      const d = baseD * tier.fpFrac;
      const h = totalH * tier.hFrac;

      const wall = new THREE.BoxGeometry(w, h, d);
      scaleBoxUVs(wall, w, h, d);
      wall.translate(cx, y + h / 2, cz);
      wallsByKind[kind].push(wall);

      const cap = new THREE.BoxGeometry(w + 0.06, 0.06, d + 0.06);
      cap.translate(cx, y + h + 0.03, cz);
      roofs.push(cap);

      y += h;
    }
  }

  return {
    walls: wallsByKind.map((list) => (list.length ? mergeGeometries(list) : null)),
    roof: roofs.length ? mergeGeometries(roofs) : null,
  };
}

// ─── BuildingsLayer ──────────────────────────────────────────────────────────

export default function BuildingsLayer() {
  const grid = useAppStore((state) => state.grid);
  const buildings = useAppStore((state) => state.buildings);

  const merged = useMemo(() => {
    if (!grid || buildings.length === 0) return null;
    return buildGeometries(grid, buildings);
  }, [grid, buildings]);

  useEffect(() => {
    if (!merged) return;
    return () => {
      for (const geo of merged.walls) geo?.dispose();
      merged.roof?.dispose();
    };
  }, [merged]);

  if (!merged) return null;

  return (
    <group>
      {merged.walls.map((geo, kind) =>
        geo ? (
          <mesh key={kind} geometry={geo} material={wallMaterials[kind]} />
        ) : null,
      )}
      {merged.roof ? <mesh geometry={merged.roof} material={roofMaterial} /> : null}
    </group>
  );
}
