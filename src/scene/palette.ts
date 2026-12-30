// What the model is made of. Strong colour is kept for the traffic.
export const materials = {
  white: "#ffffff",
  plaster: "#fbfaf8",
  chalk: "#f0efec",
  card: "#dfdedb",
  board: "#c6c4c0",
  felt: "#aeadaa",
  graphite: "#3b3d41",
  limewood: "#dcc19a",
  walnut: "#ab8155",
  moss: "#c3cbb4",
  acrylic: "#adc0c6",
  frosted: "#dbe4e6",
};

export const palette = {
  wall: "#c3c6c8",
  table: "#8b8f92",
  grass: materials.chalk,
  lawn: "#d3d8c7",
  water: materials.acrylic,
  bank: materials.card,
  pavement: materials.chalk,
  curb: materials.card,
  plaza: materials.card,
  street: materials.board,
  avenue: "#bab9b5",
  boulevard: materials.felt,
  highway: "#bab9b5",
  paint: materials.plaster,
  centerPaint: materials.plaster,
  concrete: materials.plaster,
  metal: materials.graphite,
  plan: "#5d6064",
  route: "#1b53d9",
  thread: "#f0203c",
  rescue: "#f26a1b",
};

/** Wall and roof by building style: all plaster, cast in slightly different batches. */
export const facades: { wall: string; roof: string }[] = [
  { wall: materials.plaster, roof: materials.plaster },
  { wall: materials.chalk, roof: materials.plaster },
  { wall: materials.plaster, roof: materials.chalk },
  { wall: "#f6f5f2", roof: "#f6f5f2" },
  { wall: materials.plaster, roof: materials.plaster },
  { wall: materials.chalk, roof: materials.chalk },
];

export const lightColors = ["#f0203c", "#ffb400", "#12b76a"];

const spots = [...new Set([...Object.values(materials), ...Object.values(palette), "#f6f5f2"])].map((hex) => ({ hex, rgb: channels(hex) }));
const snapped = new Map<string, string>();

function channels(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

/** The closest material to a colour: the model shop only has these. */
export function toMaterial(hex: string): string {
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
