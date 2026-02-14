import type { TileType } from "./grid";

/*
X X X X X X X X X X X
X | - - - - - - - | X
X | E E E | E E E | X
X | E E E | E E E | X
X | E E E | E E E | X
X | - - - + - - - | X
X | E E E | E E E | X
X | E E E | E E E | X
X | E E E | E E E | X
X | - - - - - - - | X
X X X X X X X X X X X
R = road
E = empty
*/

export const TEST_ROAD: TileType[][] = [
  ["empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty"],
  ["empty", "road", "road", "road", "road", "road", "road", "road", "road", "road", "empty"],
  ["empty", "road", "empty", "empty", "empty", "road", "empty", "empty", "empty", "road", "empty"],
  ["empty", "road", "empty", "empty", "empty", "road", "empty", "empty", "empty", "road", "empty"],
  ["empty", "road", "empty", "empty", "empty", "road", "empty", "empty", "empty", "road", "empty"],
  ["empty", "road", "road", "road", "road", "road", "road", "road", "road", "road", "empty"],
  ["empty", "road", "empty", "empty", "empty", "road", "empty", "empty", "empty", "road", "empty"],
  ["empty", "road", "empty", "empty", "empty", "road", "empty", "empty", "empty", "road", "empty"],
  ["empty", "road", "empty", "empty", "empty", "road", "empty", "empty", "empty", "road", "empty"],
  ["empty", "road", "road", "road", "road", "road", "road", "road", "road", "road", "empty"],
  ["empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty", "empty"],
];
