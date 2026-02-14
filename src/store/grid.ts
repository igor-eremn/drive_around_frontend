export type TileType = "road" | "house" | "empty";

export type Tile = {
  type: TileType;
};

export type Grid = {
  width: number;
  height: number;
  tiles: Tile[][];
};
