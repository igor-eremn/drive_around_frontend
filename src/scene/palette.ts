// A handful of inks on white paper.
export const inks = {
  white: "#ffffff",
  sheet: "#f3f5f4",
  block: "#e3e7f1",
  mist: "#c3cbe6",
  sky: "#8fcdf0",
  blue: "#5a78dc",
  ink: "#1f2c75",
  mint: "#a9e0bf",
  green: "#3fae7f",
  lemon: "#ffe98f",
  yellow: "#ffcf24",
  blush: "#ffc4cb",
  pink: "#ff6478",
};

export const palette = {
  mat: "#17514f",
  grass: inks.sheet,
  lawn: inks.mint,
  water: inks.sky,
  bank: inks.mist,
  pavement: inks.block,
  curb: inks.mist,
  plaza: "#eef0f6",
  street: inks.white,
  avenue: inks.lemon,
  boulevard: inks.yellow,
  highway: inks.blush,
  paint: inks.mist,
  centerPaint: inks.blue,
  concrete: inks.sheet,
  metal: inks.ink,
  route: inks.ink,
  thread: "#f0203c",
};

/** Wall and roof colours by building style. */
export const facades: { wall: string; roof: string }[] = [
  { wall: inks.white, roof: inks.pink },
  { wall: inks.blush, roof: inks.white },
  { wall: inks.white, roof: inks.green },
  { wall: inks.white, roof: inks.blue },
  { wall: inks.lemon, roof: inks.white },
  { wall: inks.white, roof: inks.yellow },
];

export const glassTowers = [inks.sky, inks.mist, inks.mint];

export const lightColors = ["#f0203c", "#ffb400", "#12b76a"];

const spots = Object.values(inks).map((hex) => ({ hex, rgb: channels(hex) }));
const snapped = new Map<string, string>();

function channels(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

/** The closest ink to a colour: the press only has these. */
export function toInk(hex: string): string {
  let best = snapped.get(hex);
  if (best) return best;
  const [r, g, b] = channels(hex);
  let distance = Infinity;
  for (const spot of spots) {
    const d = Math.hypot(spot.rgb[0] - r, spot.rgb[1] - g, spot.rgb[2] - b);
    if (d < distance) [best, distance] = [spot.hex, d];
  }
  snapped.set(hex, best!);
  return best!;
}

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
