import { TEST_ROAD } from "./test_road";

export type TileType = "road" | "house" | "empty";

export type Tile = {
  type: TileType;
};

export type Grid = {
  width: number;
  height: number;
  tiles: Tile[][];
};

function assertGridRectangular(tiles: TileType[][]): void {
  const width = tiles[0]?.length ?? 0;
  const hasDifferentRowLengths = tiles.some((row) => row.length !== width);
  if (hasDifferentRowLengths) {
    throw new Error("Invalid grid preset: all rows must have the same length.");
  }
}

export function createInitialGrid(): Grid {
  assertGridRectangular(TEST_ROAD);
  const height = TEST_ROAD.length;
  const width = TEST_ROAD[0]?.length ?? 0;
  const tiles = TEST_ROAD.map((row) => row.map((type) => ({ type })));

  return {
    width,
    height,
    tiles,
  };
}
