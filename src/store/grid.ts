export type TileType =
  | "road"
  | "house"
  | "empty"
  | "intersection"
  | "water"
  | "parking"
  | "park";
export type TileDir = "N" | "S" | "E" | "W" | "NE" | "NW" | "SE" | "SW";

export type Tile = {
  type: TileType;
  dir?: TileDir;
  // Road tile crossing water (rendered with railings).
  bridge?: boolean;
};

export type Grid = {
  width: number;
  height: number;
  tiles: Tile[][];
};

export type Building = {
  x: number;
  y: number;
  w: number; // footprint width in tiles
  d: number; // footprint depth in tiles
  floors: number;
  kind: number; // facade style index
};

export type LightGreen = "EW" | "NS" | "none";

export type LightState = {
  id: number;
  // Box origin (top-left tile of the 2x2 intersection box)
  x: number;
  y: number;
  green: LightGreen;
  arms: TileDir[];
};
