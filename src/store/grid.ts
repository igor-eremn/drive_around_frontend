export type TileType = "road" | "house" | "empty";
export type TileDir = "N" | "S" | "E" | "W" | "NE" | "NW" | "SE" | "SW";

export type Tile = {
  type: TileType;
  dir?: TileDir;
};

export type Grid = {
  width: number;
  height: number;
  tiles: Tile[][];
};
