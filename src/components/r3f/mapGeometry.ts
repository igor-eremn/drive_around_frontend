import type { Grid } from "../../store/grid";

export const TILE_SIZE = 1;
export const TILE_GAP = 0;
export const TILE_HEIGHT = 1;

// Converts grid coordinates (x,y) to world coordinates.
// `level` is vertical layers: 0 = tile layer, 1 = first layer above tiles.
export function gridToWorldPosition(
  grid: Grid,
  x: number,
  y: number,
  level: number,
  objectHeight: number,
): [number, number, number] {
  const offsetX = (grid.width * (TILE_SIZE + TILE_GAP) - TILE_GAP) / 2;
  const offsetZ = (grid.height * (TILE_SIZE + TILE_GAP) - TILE_GAP) / 2;

  const worldX = x * (TILE_SIZE + TILE_GAP) - offsetX + TILE_SIZE / 2;
  const worldY = level * TILE_HEIGHT + objectHeight / 2;
  const worldZ = y * (TILE_SIZE + TILE_GAP) - offsetZ + TILE_SIZE / 2;

  return [worldX, worldY, worldZ];
}
