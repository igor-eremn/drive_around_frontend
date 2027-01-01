// What things are made of, close up: brick, concrete, plaster, asphalt, paving,
// grass, water, and what car paint and glass show. All of it is computed from
// the place on the surface, so there are no pictures to load. Only used while
// the computer keeps up (uRich).

export const SURFACES = /* glsl */ `
// 1 on the stone, 0 in the joint between stones of that size. Every other row is shifted.
float stones(vec2 p, vec2 size, float joint, float shift) {
  p /= size;
  p.x += shift * mod(floor(p.y), 2.0);
  vec2 edge = min(fract(p), 1.0 - fract(p)) * size;
  return smoothstep(joint * 0.5, joint, min(edge.x, edge.y));
}
float stoneTone(vec2 p, vec2 size, float shift) {
  p /= size;
  p.x += shift * mod(floor(p.y), 2.0);
  return hash(floor(p));
}

// How visible a pattern of that size still is, before it would flicker.
float clear(float size, float pixel) { return 1.0 - smoothstep(0.25, 0.7, pixel / size); }

vec3 wallSkin(vec3 c, vec2 p, float storey) {
  float pixel = max(fwidth(p.x), fwidth(p.y));
  float stain = worn(vec2(p.x * 0.9, p.y * 0.12)) * 0.6 + worn(p * 0.35) * 0.4;
  float rough = (worn(p * 9.0) - 0.5) * clear(0.11, pixel);
  if (c.r - c.b > 0.2) { // wood
    float board = fract(p.x / 0.3);
    return c * (0.9 + 0.2 * hash(vec2(floor(p.x / 0.3), 3.0)) * clear(0.3, pixel)) * (1.0 - 0.35 * (1.0 - smoothstep(0.02, 0.07, board)) * clear(0.3, pixel));
  }
  if (c.b - c.r > 0.03) return c * vec3(0.50, 0.60, 0.66); // the frame of a glass tower
  if (c.r < 0.89) { // brick
    vec2 size = vec2(0.34, 0.12);
    float near = clear(0.12, pixel);
    float stone = stones(p, size, 0.018, 0.5);
    float lit = stones(p + vec2(0.012, -0.012), size, 0.018, 0.5) - stone; // the sun catches the upper edge
    vec3 clay = mix(vec3(0.50, 0.235, 0.155), vec3(0.62, 0.34, 0.235), mix(0.5, stoneTone(p, size, 0.5), near));
    return mix(clay, vec3(0.60, 0.55, 0.49), (1.0 - stone) * near * 0.8 + 0.12 * (1.0 - near)) * (0.86 + 0.28 * stain + rough * 0.25) * (1.0 - lit * 0.35 * near);
  }
  if (c.r < 0.94) { // concrete panels
    vec2 size = vec2(2.6, storey);
    float near = clear(0.06, pixel);
    float joint = 1.0 - stones(p, size, 0.05, 0.0);
    return vec3(0.52, 0.51, 0.485) * (0.9 + 0.2 * stoneTone(p, size, 0.0)) * (0.82 + 0.36 * stain + rough * 0.2) * (1.0 - 0.45 * joint * near);
  }
  return vec3(0.80, 0.735, 0.63) * (0.86 + 0.24 * stain + rough * 0.22); // plaster
}

vec3 groundSkin(vec3 c, vec3 at, vec3 facing) {
  vec2 p = at.xz;
  float pixel = max(length(dFdx(p)), length(dFdy(p)));
  float most = max(c.r, max(c.g, c.b));
  if (c.g - max(c.r, c.b) > 0.02) { // grass and leaves
    float tuft = mix(0.5, worn(p * 7.0), clear(0.14, pixel)) * 0.5 + mix(0.5, worn(p * 23.0), clear(0.045, pixel)) * 0.5;
    return mix(c * 0.55, vec3(0.20, 0.29, 0.085), 0.65) * (0.55 + 0.6 * tuft + 0.35 * worn(p * 0.22));
  }
  if (c.r - c.b > 0.15) return c;
  if (facing.y < 0.97) { // roof tiles, red or slate like the walls below
    vec2 tile = vec2(dot(p, normalize(vec2(-facing.z, facing.x) + 1e-5)), at.y / max(length(facing.xz), 0.1));
    float near = clear(0.3, pixel);
    vec3 clay = c.r > 0.94 ? vec3(0.40, 0.17, 0.11) : vec3(0.21, 0.225, 0.25);
    return clay * (0.85 + 0.3 * worn(p * 0.5)) * (1.0 + 0.3 * (stoneTone(tile, vec2(0.45, 0.35), 0.5) - 0.5) * near) * mix(0.9, 0.65 + 0.45 * fract(-tile.y / 0.35), near);
  }
  float grain = (hash(floor(p * 45.0)) - 0.5) * clear(0.022, pixel) + (worn(p * 17.0) - 0.5) * clear(0.06, pixel);
  if (most < 0.62) { // asphalt, with patches and cracks
    float tone = 0.48 + 0.14 * worn(p * 0.18) + 0.10 * (worn(p * 1.3) - 0.5) + grain * 0.16;
    vec2 cell = floor(p / vec2(11.0, 8.0)), in01 = fract(p / vec2(11.0, 8.0));
    vec2 box = step(vec2(0.25, 0.3), in01) * step(in01, vec2(0.25, 0.3) + 0.15 + 0.35 * vec2(hash(cell + 2.0), hash(cell + 5.0)));
    tone *= 1.0 - 0.22 * box.x * box.y * step(0.72, hash(cell));
    float crack = 1.0 - smoothstep(0.004, 0.02, abs(worn(p * 0.55) * 0.7 + worn(p * 2.3) * 0.3 - 0.5));
    return c * tone * (1.0 - 0.4 * crack * smoothstep(0.5, 0.7, worn(p * 0.11 + 9.0)) * clear(0.04, pixel));
  }
  if (most > 0.94) return c * (0.86 + 0.14 * smoothstep(0.25, 0.5, worn(p * 5.0) * 0.6 + worn(p * 19.0) * 0.4)) * (1.0 + grain * 0.1); // worn paint
  if (at.y > 1.0) return c * 0.8 * (1.0 + grain * 0.35); // gravel on a roof
  vec2 size = vec2(1.2, 0.8); // paving
  float near = clear(0.05, pixel);
  return vec3(0.60, 0.575, 0.54) * (most / 0.87) * (0.94 + 0.14 * (stoneTone(p, size, 0.5) - 0.5) * clear(0.8, pixel) + 0.18 * (worn(p * 0.4) - 0.5) + grain * 0.14) * (1.0 - 0.4 * (1.0 - stones(p, size, 0.03, 0.5)) * near);
}

// Small waves: which way the water faces.
vec3 ripple(vec2 p, float far) {
  vec2 a = p * 0.32 + vec2(uTime * 0.25, uTime * 0.1), b = p * 0.9 - vec2(uTime * 0.2, uTime * 0.35);
  vec2 e = vec2(0.15, 0.0);
  vec2 slope = vec2(worn(a + e) - worn(a - e), worn(a + e.yx) - worn(a - e.yx)) + 0.6 * vec2(worn(b + e) - worn(b - e), worn(b + e.yx) - worn(b - e.yx));
  return normalize(vec3(-slope.x, 2.2 + far * 0.01, -slope.y));
}

// The windows of a wall by day. They sit where the lit ones are at night.
vec3 dayWindows(vec3 c, vec3 light, vec3 at, vec3 facing, float storey) {
  vec2 pane = vec2(vFacade.x / 2.6, vFacade.y / storey);
  vec2 in01 = fract(pane);
  float blur = max(fwidth(pane.x), fwidth(pane.y));
  float shop = 1.0 - step(1.0, floor(pane.y));
  float wall = floor(dot(at.xz, vec2(facing.x, facing.z)) * 0.5 + facing.x * 17.0);
  vec2 soft = vec2(max(blur, 0.01));
  vec2 low = smoothstep(vec2(0.18, 0.245) - soft, vec2(0.18, 0.245) + soft, in01), high = 1.0 - smoothstep(vec2(0.82, 0.805) - soft, vec2(0.82, 0.805) + soft, in01);
  float glass = low.x * low.y * high.x * high.y;
  vec2 wide = smoothstep(vec2(0.15, 0.20) - soft, vec2(0.15, 0.20) + soft, in01) * (1.0 - smoothstep(vec2(0.85, 0.83) - soft, vec2(0.85, 0.83) + soft, in01));
  float bar = (1.0 - smoothstep(0.012, 0.012 + soft.x, abs(in01.x - 0.5))) * (1.0 - shop);
  float curtain = smoothstep(0.0, 0.03, abs(in01.x - 0.5) - mix(0.12, 0.4, hash(floor(pane) * 3.7 + wall))) * (1.0 - shop);
  vec3 room = mix(vec3(0.045, 0.055, 0.065), vec3(0.42, 0.41, 0.39), curtain * 0.7) * mix(1.0, 0.55, smoothstep(0.66, 0.80, in01.y)); // shaded by the lintel
  vec3 seen = room + mirrored(at, facing, 0.0) * 1.5;
  vec3 near = mix(c, vec3(0.82, 0.81, 0.79) * light, wide.x * wide.y);
  near = mix(near, seen, glass * (1.0 - bar));
  return mix(near, mix(c, vec3(0.16, 0.19, 0.22), 0.34), smoothstep(0.45, 1.1, blur));
}

// Where a ray meets an ellipsoid, and how much that spot faces up. Far away if it misses.
vec2 egg(vec3 from, vec3 way, vec3 middle, vec3 size) {
  vec3 o = (from - middle) / size, d = way / size;
  float a = dot(d, d), b = dot(o, d), h = b * b - a * (dot(o, o) - 1.0);
  if (h < 0.0) return vec2(99.0, 0.0);
  float t = (-b - sqrt(h)) / a;
  return vec2(t > 0.0 ? t : 99.0, (o + d * t).y);
}

// Through the window of a car: seats, a driver, and the windows on the other side.
// The seat is where the front seats stand and how high the roof is.
vec3 cabin(vec3 from, vec3 way, vec2 seat, float rear, float driver, float night) {
  vec3 c = mix(vec3(0.035, 0.036, 0.04), vec3(0.003, 0.004, 0.007), night);
  float side = way.z > 0.0 ? 0.66 : -0.66;
  vec3 far = from + way * min((side - from.z) / (abs(way.z) < 1e-3 ? 1e-3 : way.z), 9.0);
  float open = smoothstep(seat.y - 0.46, seat.y - 0.43, far.y) * (1.0 - smoothstep(seat.y - 0.14, seat.y - 0.11, far.y)) * step(seat.x - 1.1 * rear - 0.1, far.x) * step(far.x, seat.x + 0.7);
  c = mix(c, mix(vec3(0.34, 0.37, 0.40), vec3(0.075, 0.050, 0.028), night), open);
  float dim = mix(1.0, 0.16, night);
  float nearest = 90.0;
  for (int i = 0; i < 4; i++) {
    bool back = i > 1;
    if (back && rear < 0.5) break;
    vec3 at = vec3(seat.x - 0.2 - (back ? 0.85 : 0.0), seat.y - 0.62, i == 0 || i == 2 ? -0.36 : 0.36);
    vec2 rest = egg(from, way, at, vec3(0.1, 0.34, 0.23)), top = egg(from, way, at + vec3(0.0, 0.36, 0.0), vec3(0.06, 0.1, 0.13));
    if (top.x < rest.x) rest = top;
    if (rest.x < nearest) { nearest = rest.x; c = vec3(0.075, 0.072, 0.07) * (1.0 + 0.7 * rest.y) * dim; }
  }
  if (driver > 0.5) {
    vec3 at = vec3(seat.x, seat.y - 0.27, -0.36);
    vec2 chest = egg(from, way, at - vec3(0.02, 0.36, 0.0), vec3(0.14, 0.26, 0.23)), head = egg(from, way, at, vec3(0.1, 0.125, 0.085)), hair = egg(from, way, at + vec3(-0.025, 0.03, 0.0), vec3(0.1, 0.12, 0.092));
    if (chest.x < nearest) { nearest = chest.x; c = vec3(0.13, 0.17, 0.25) * (1.0 + 0.6 * chest.y) * dim; }
    if (head.x < nearest) { nearest = head.x; c = vec3(0.50, 0.32, 0.23) * (0.8 + 0.3 * head.y) * dim; }
    if (hair.x < nearest) c = vec3(0.06, 0.04, 0.03) * (1.0 + 0.5 * hair.y) * dim;
  }
  return c;
}
`;

/** Turns and steers wheels. `part` is where the wheel is, its radius, and 2 if it steers. `motion` is how far it rolled, and where it steers. */
export const ROLLING = /* glsl */ `
attribute vec3 part;
attribute vec3 motion;
varying vec3 vPart, vLocal, vLocalEye;
varying float vDriver;
vec3 rolled(vec3 p) {
  float a = -motion.x / part.y, s = sin(a), c = cos(a);
  p = vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
  if (part.z < 1.5) return p;
  s = sin(-motion.y); c = cos(-motion.y);
  return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
}
`;
