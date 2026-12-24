export const palette = {
  sky: "#cfe6f2",
  grass: "#b3c990",
  lawn: "#9cc07c",
  water: "#6db3c8",
  bank: "#b9ab92",
  pavement: "#ddd6c8",
  curb: "#c4bcad",
  plaza: "#d3bd99",
  asphalt: "#5f646b",
  highway: "#6a6e75",
  paint: "#f4f2ea",
  centerPaint: "#f2c14e",
  concrete: "#cfcac0",
  metal: "#3b4248",
  route: "#1479ff",
};

/** Wall and roof colours by building style. */
export const facades: { wall: string; roof: string }[] = [
  { wall: "#f1e4cb", roof: "#b8664b" },
  { wall: "#d39a80", roof: "#95604f" },
  { wall: "#b9cbb0", roof: "#6f7f73" },
  { wall: "#a9c3d4", roof: "#5e7485" },
  { wall: "#ead09a", roof: "#9c6a45" },
  { wall: "#f6f1e8", roof: "#7d858c" },
];

export const carPaint = ["#f7f7f4", "#c9ced3", "#3f4750", "#d6453d", "#2f6fb3", "#f2b632", "#2f9c8c", "#e8803a"];

export const lightColors = ["#f0342b", "#ffb81c", "#22c26b"];

/** Repeatable random numbers, so scenery is the same on every load. */
export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
