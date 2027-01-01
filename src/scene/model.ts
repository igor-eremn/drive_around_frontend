import * as THREE from "three";
import type { City } from "../city/types";
import type { Lamp } from "./detailGeometry";
import { ROLLING, SURFACES } from "./surfaces";

// By day the city stands in studio light, made of brick, plaster and asphalt, or
// plain like an architect's model where the computer is slow. At night it is a photograph with the shutter left open: dark
// blocks, lamps on the asphalt, lit windows, and the traffic drawing in light.
// Seen from straight above it lies flat and turns into a plan.

/** Shared by every model material, so one write moves the whole city. */
export const model = {
  /** 0 is a flat plan, 1 is the standing model. */
  rise: { value: 0 },
  /** The city rises outward from here. */
  focus: { value: new THREE.Vector2() },
  /** 0 is the model by day, 1 the city at night. */
  night: { value: 1 },
  /** 0 is a dry street, 1 a wet one that reflects. */
  wet: { value: 0 },
  /** 1 shows what things are made of, 0 keeps them plain for slow computers. */
  rich: { value: 1 },
  /** Seconds the city has run, for drops and waves. */
  time: { value: 0 },
  /** Where street lamps light the ground, seen from above. */
  glow: { value: null as THREE.Texture | null },
  /** Building heights seen from above, for soft shading between them. */
  heights: { value: null as THREE.Texture | null },
};

/** Shows surfaces in detail, or plain. */
export const setRich = (rich: boolean) => void (model.rich.value = rich ? 1 : 0);

type Options = {
  /** Lies flat in the plan. */
  folds?: boolean;
  /** Pure white parts take the instance's colour. */
  painted?: boolean;
  /** Keeps its colour strong in shadow, for the traffic. */
  vivid?: boolean;
  /** Has wheels that turn, and windows to look through. Needs `part` and `motion`. */
  rolls?: boolean;
  /** Darker where taller buildings stand around it. */
  nestled?: boolean;
  /** Walls have a faint score line at every floor. */
  floors?: number;
  /** Tone in the plan, instead of its own colour. */
  plan?: string;
};

const HALF = 1240; // metres covered by the height map, each way
const TALLEST = 200;

const VERTEX_HEAD = /* glsl */ `
attribute vec2 facade;
varying vec2 vFacade;
varying vec3 vModelPos;
varying vec3 vModelNormal;
varying float vRise;
uniform float uRise;
uniform vec2 uFocus;
`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec2 vFacade;
varying vec3 vModelPos;
varying vec3 vModelNormal;
varying float vRise;
uniform float uNight, uWet, uTime, uRich;
uniform sampler2D uGlow;
uniform sampler2D uHeights;

// How much of the sky the buildings around a point leave open.
float openSky(vec3 at, vec3 facing) {
  float hidden = 0.0;
  vec2 front = facing.xz * 9.0; // walls look outward, not into their own building
  for (int i = 0; i < 8; i++) {
    float angle = float(i) * 2.4;
    float reach = 5.0 + float(i) * 2.6;
    vec2 spot = at.xz + front + vec2(cos(angle), sin(angle)) * reach;
    float height = textureLod(uHeights, spot / ${(HALF * 2).toFixed(1)} + 0.5, 2.0 + float(i) * 0.25).r * ${TALLEST.toFixed(1)};
    hidden += clamp((height - at.y) / (reach * 2.0), 0.0, 1.0);
  }
  return 1.0 - hidden / 8.0;
}

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// Soft spots, for ground that has been used.
float worn(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(cell), hash(cell + vec2(1, 0)), f.x), mix(hash(cell + vec2(0, 1)), hash(cell + vec2(1, 1)), f.x), f.y);
}

vec3 lampsAt(vec2 at) { return texture2D(uGlow, at / ${(HALF * 2).toFixed(1)} + 0.5).rgb; }

// The building a mirror looks at, if any: its colour, and 1 for a hit.
vec4 skyline(vec3 at, vec3 way, float night) {
  for (int i = 1; i <= 6; i++) {
    float reach = float(i * i) * 2.1 + 3.0;
    vec3 spot = at + way * reach;
    float top = textureLod(uHeights, spot.xz / ${(HALF * 2).toFixed(1)} + 0.5, 0.0).r * ${TALLEST.toFixed(1)};
    if (top < 1.0 || spot.y > top || spot.y < 0.0) continue;
    vec2 pane = vec2((spot.x + spot.z) / 2.6, spot.y / 3.2);
    vec2 in01 = abs(fract(pane) - 0.5);
    float glass = (1.0 - smoothstep(0.26, 0.36, in01.x)) * (1.0 - smoothstep(0.24, 0.34, in01.y));
    if (night < 0.5) return vec4(mix(vec3(0.52, 0.48, 0.43), vec3(0.16, 0.19, 0.22), glass * 0.8), 1.0);
    return vec4(vec3(0.010, 0.012, 0.022) + vec3(1.0, 0.62, 0.30) * glass * step(0.72, hash(floor(pane))) * 0.8, 1.0);
  }
  return vec4(0.0);
}

// What paint and glass reflect: the sky and buildings, and at night the street lamps around.
vec3 mirrored(vec3 at, vec3 facing, float night) {
  vec3 eye = normalize(at - cameraPosition);
  vec3 way = reflect(eye, facing);
  float edge = 0.06 + 0.94 * pow(1.0 - max(dot(-eye, facing), 0.0), 4.0);
  float up = smoothstep(-0.05, 0.6, way.y);
  vec4 seen = uRich > 0.5 ? skyline(at, way, night) : vec4(0.0);
  if (night < 0.5) return mix(mix(vec3(0.30, 0.29, 0.28), vec3(0.86, 0.92, 1.0), up), seen.rgb, seen.a) * edge + pow(max(dot(way, vec3(-0.51, 0.76, 0.4)), 0.0), 60.0) * 0.5 * (1.0 - seen.a);
  vec3 lamps = vec3(0.0);
  for (int i = 1; i <= 3; i++) lamps += lampsAt(at.xz + way.xz * float(i * i) * 2.2);
  return (mix(mix(vec3(0.012, 0.012, 0.018), vec3(0.03, 0.05, 0.12), up), seen.rgb, seen.a) + lamps * vec3(1.0, 0.5, 0.2) * 0.55 * smoothstep(-0.2, 0.25, way.y)) * (edge * 1.6 + 0.05);
}

${SURFACES}
// A wet street: darker, and a blurred mirror, most of all in puddles and far
// along the view. Grass only gets dark.
vec3 inRain(vec3 c, vec3 base, vec3 at) {
  vec3 eye = normalize(at - cameraPosition);
  vec2 away = normalize(eye.xz + 1e-4);
  float grass = clamp((base.g - max(base.r, base.b)) * 14.0, 0.0, 1.0);
  float puddle = smoothstep(0.53, 0.58, worn(at.xz * 0.13) * 0.6 + worn(at.xz * 0.47) * 0.4);
  float close = 1.0 - smoothstep(25.0, 90.0, distance(cameraPosition, at));
  float ring = 0.0;
  if (close > 0.0) { // drops landing
    vec2 cell = floor(at.xz * 1.4);
    float age = fract(uTime * 1.5 + hash(cell));
    float far = distance(fract(at.xz * 1.4), 0.3 + 0.4 * vec2(hash(cell + 3.1), hash(cell + 7.7)));
    ring = (1.0 - smoothstep(0.02, 0.06, abs(far - age * 0.3))) * (1.0 - age) * close;
  }
  float mirror = (0.22 + 0.78 * pow(1.0 - max(-eye.y, 0.0), 2.0)) * mix(0.42, 1.25, puddle) * (1.0 - 0.9 * grass) * (1.0 + ring * 0.9);
  vec3 lamps = vec3(0.0);
  float walls = 0.0;
  for (int i = 0; i < 5; i++) {
    float reach = 2.0 + float(i * i) * 2.4 + float(i) * 2.0;
    vec2 spot = at.xz + away * reach;
    vec3 lamp = lampsAt(spot);
    lamps += lamp * lamp * (1.0 - float(i) * 0.16);
    walls += step(0.04, textureLod(uHeights, spot / ${(HALF * 2).toFixed(1)} + 0.5, 1.0).r) * 0.2;
  }
  vec3 dark = vec3(0.012, 0.022, 0.052) + lamps * vec3(1.0, 0.45, 0.15) * 0.62 + vec3(1.0, 0.58, 0.28) * walls * 0.16;
  vec3 grey = mix(vec3(0.62, 0.66, 0.70), vec3(0.26, 0.26, 0.27), walls);
  vec3 seen = mix(grey * 0.62, dark, uNight);
  return c * mix(0.55, 0.48, uNight) * (1.0 - 0.45 * puddle * (1.0 - grass)) + seen * mirror;
}

// Facades carry metres along and up the wall. Below zero they are marks:
// -2 shines by itself, -3 is water.
vec3 atNight(vec3 base, vec3 at, vec3 facing, float sky, float storey, float vivid) {
  float moon = 0.3 + 0.7 * max(dot(facing, vec3(-0.51, 0.76, 0.4)), 0.0);
  if (vivid < 0.5) base = pow(base, vec3(2.4)) * 0.75; // plaster and paint turn dark
  vec3 c = base * vec3(0.022, 0.034, 0.088) * moon * mix(0.25, 1.0, sky) * (1.0 + vivid * 1.6) + vivid * vec3(0.012, 0.017, 0.036) * max(facing.y, 0.0);

  if (vFacade.x < -2.5) {
    // Water: the lamps of the far bank, smeared toward the eye.
    vec2 away = normalize(at.xz - cameraPosition.xz);
    if (uRich > 0.5) away = normalize(away + ripple(at.xz, distance(cameraPosition, at)).xz * 1.6);
    vec3 shine = vec3(0.0);
    for (int i = 1; i <= 6; i++) {
      float reach = float(i) * 13.0;
      shine += lampsAt(at.xz + away * reach) * (1.15 - reach / 90.0);
    }
    return vec3(0.0015, 0.005, 0.014) + shine * vec3(1.0, 0.42, 0.13) * 0.14;
  }

  vec3 lamp = lampsAt(at.xz + facing.xz * 5.0);
  float reaches = exp(-max(at.y, 0.0) / 8.0) * (facing.y > 0.5 ? 1.0 : 0.55);
  c += (base * 0.92 + 0.02 + vivid * 0.045) * lamp * vec3(1.0, 0.47, 0.17) * reaches * (1.0 + vivid * 0.6);

  if (vFacade.x < -1.5) return c + base * vFacade.y;
  if (vivid > 0.5 && vFacade.y > 0.0) c += mirrored(at, facing, 1.0) * vFacade.y;

  if (vFacade.x >= 0.0) {
    // One pane every 2.6 m on each floor. Every wall has its own evening.
    vec2 pane = vec2(vFacade.x / 2.6, vFacade.y / storey);
    vec2 id = floor(pane);
    vec2 in01 = fract(pane);
    float wall = floor(dot(at.xz, vec2(facing.x, facing.z)) * 0.5 + facing.x * 17.0);
    float who = hash(id + wall);
    float blur = max(fwidth(pane.x), fwidth(pane.y));
    float shop = 1.0 - step(1.0, id.y);
    float awake = mix(0.05, 0.42, hash(vec2(wall, 7.0))); // some houses sleep, some don't
    float lit = step(1.0 - mix(awake, 0.62, shop), who);
    vec2 edge = smoothstep(vec2(0.16, 0.22), vec2(0.20, 0.27), in01) * (1.0 - smoothstep(vec2(0.80, 0.78), vec2(0.84, 0.83), in01));
    float glass = edge.x * edge.y;
    vec3 warm = mix(vec3(1.0, 0.56, 0.22), vec3(1.0, 0.80, 0.52), hash(id * 1.7 + wall));
    vec3 tone = mix(warm, vec3(0.55, 0.78, 1.0), step(0.92, hash(id + wall * 3.1)));
    float power = mix(0.35, 0.95, hash(id * 2.3 + wall)) * mix(0.62, 1.15, shop);
    // Curtains, a crossbar, and rooms that are darker at the top.
    float curtain = smoothstep(0.0, 0.03, abs(in01.x - 0.5) - mix(0.10, 0.34, hash(id * 3.7 + wall)));
    float bar = (1.0 - smoothstep(0.010, 0.022, abs(in01.x - 0.5))) * (1.0 - shop);
    float room = mix(1.0, 0.62, curtain * (1.0 - shop)) * mix(1.12, 0.7, smoothstep(0.3, 0.8, in01.y));
    vec3 near = mix(c, mix(vec3(0.006, 0.010, 0.022), tone * power * room, lit) * (1.0 - 0.8 * bar), glass);
    if (uRich > 0.5 && blur < 0.5) near += mirrored(at, facing, 1.0) * glass * (1.0 - lit);
    // From far away the panes melt into one soft light.
    vec3 far = c + vec3(1.0, 0.62, 0.32) * mix(0.22 * awake, 0.13, shop);
    c = mix(near, far, smoothstep(0.45, 1.1, blur));
  }
  return c;
}
`;

export function modelMaterial(options: Options = {}, base: THREE.MeshLambertMaterialParameters = {}) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, ...base });
  const storey = options.floors ? options.floors.toFixed(2) : "3.2";
  const plan = options.plan ? new THREE.Color(options.plan) : null;
  material.customProgramCacheKey = () => JSON.stringify(options);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uRise: model.rise, uFocus: model.focus, uHeights: model.heights, uNight: model.night, uGlow: model.glow, uWet: model.wet, uTime: model.time, uRich: model.rich });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>${VERTEX_HEAD}${options.rolls ? ROLLING : ""}`)
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>${options.rolls ? "\nbool turns = part.z > 0.5 && part.z < 2.5;\nif (turns) objectNormal = rolled(objectNormal);" : ""}`)
      .replace(
        "#include <color_vertex>",
        options.painted
          ? `vColor.rgb = color;
             #ifdef USE_INSTANCING_COLOR
               if (min(color.r, min(color.g, color.b)) > 0.999) vColor.rgb = instanceColor.rgb;
             #endif`
          : "#include <color_vertex>",
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
        vFacade = facade;
        ${options.rolls ? /* glsl */ `
        vec3 hub = vec3(part.x, part.y, sign(position.z) * 0.9);
        if (turns) transformed = rolled(position - hub) + hub;
        vPart = part;
        vDriver = motion.z;
        vLocal = transformed;
        vLocalEye = transpose(mat3(instanceMatrix)) * (cameraPosition - instanceMatrix[3].xyz);` : ""}
        vec4 ground = vec4(transformed, 1.0);
        vec3 facing = objectNormal;
        #ifdef USE_INSTANCING
          ground = instanceMatrix * ground;
          facing = mat3(instanceMatrix) * facing;
        #endif
        vModelPos = (modelMatrix * ground).xyz;
        vModelNormal = mat3(modelMatrix) * facing;
        float delay = min(distance(vModelPos.xz, uFocus) / 1500.0, 1.0);
        vRise = smoothstep(0.0, 1.0, uRise * 2.0 - delay);
        ${options.folds ? "transformed.y = min(transformed.y, 0.25) + max(0.0, transformed.y - 0.25) * max(vRise, 0.01);" : ""}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>${options.rolls ? "\nvarying vec3 vPart, vLocal, vLocalEye;\nvarying float vDriver;" : ""}${FRAGMENT_HEAD}`)
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        vec3 flatColor = ${plan ? `vec3(${plan.toArray().map((c) => c.toFixed(4)).join(", ")})` : "diffuseColor.rgb"};
        vec3 unpainted = diffuseColor.rgb;
        ${options.vivid ? "" : /* glsl */ `
        if (uRich > 0.5) {
          vec3 plain = max(diffuseColor.rgb, 0.001);
          vec3 light = outgoingLight / plain;
          vec3 face = normalize(vModelNormal);
          if (vFacade.x >= 0.0) diffuseColor.rgb = wallSkin(plain, vFacade, ${storey});
          else if (vFacade.x > -1.5 && (face.y > 0.5 || plain.g - max(plain.r, plain.b) > 0.02)) diffuseColor.rgb = groundSkin(plain, vModelPos, face);
          outgoingLight = light * diffuseColor.rgb;
          if (uNight < 1.0 && vFacade.x >= 0.0) outgoingLight = dayWindows(outgoingLight, light, vModelPos, face, ${storey});
          if (uNight < 1.0 && vFacade.x < -2.5) {
            vec3 wave = ripple(vModelPos.xz, distance(cameraPosition, vModelPos));
            outgoingLight = vec3(0.075, 0.15, 0.165) * (0.6 + 0.4 * light) + mirrored(vModelPos, wave, 0.0);
          }
        }`}
        ${options.floors ? /* glsl */ `
        if (vFacade.x >= 0.0 && uRich < 0.5) {
          float level = vFacade.y / ${options.floors.toFixed(2)};
          float blur = fwidth(level);
          float line = 1.0 - smoothstep(0.03, 0.03 + blur * 1.5, abs(fract(level + 0.5) - 0.5));
          outgoingLight *= 1.0 - 0.13 * line * (1.0 - smoothstep(0.08, 0.35, blur));
        }` : ""}
        ${options.vivid ? "" : /* glsl */ `
        if (uRich < 0.5 && vModelNormal.y > 0.9 && vModelPos.y < 12.0) {
          float close = 1.0 - smoothstep(60.0, 260.0, distance(cameraPosition, vModelPos));
          float use = (worn(vModelPos.xz * 0.35) - 0.5) * 0.22 + (worn(vModelPos.xz * 2.1) - 0.5) * 0.12 + (hash(floor(vModelPos.xz * 14.0)) - 0.5) * 0.05 * close;
          outgoingLight *= 1.0 + use * close;
          diffuseColor.rgb *= 1.0 + use * 1.6 * close;
        }`}
        float sky = ${options.nestled ? "openSky(vModelPos, normalize(vModelNormal))" : "1.0"};
        outgoingLight *= mix(0.42, 1.0, sky);
        ${options.vivid ? `outgoingLight = mix(outgoingLight, diffuseColor.rgb, 0.4);
        if (vFacade.x > -1.5 && vFacade.y > 0.0) outgoingLight += mirrored(vModelPos, normalize(vModelNormal), 0.0) * vFacade.y;` : ""}
        outgoingLight = mix(flatColor, outgoingLight, vRise);
        // At night every colour sinks; dark materials would be lost.
        if (uNight > 0.0) outgoingLight = mix(outgoingLight, atNight(${options.vivid ? "diffuseColor.rgb" : "mix(diffuseColor.rgb, unpainted, 0.55 * uRich)"}, vModelPos, normalize(vModelNormal), sky, ${storey}, ${options.vivid ? "1.0" : "0.0"}), uNight);
        ${options.rolls ? /* glsl */ `
        if (uRich > 0.5 && vPart.z > 2.5 && vFacade.y > 0.95) {
          vec3 shown = cabin(vLocal, normalize(vLocal - vLocalEye), vPart.xy, step(vPart.z, 3.5), vDriver, uNight);
          outgoingLight = shown * 0.85 + mirrored(vModelPos, normalize(vModelNormal), step(0.5, uNight)) * mix(0.9, 0.4, uNight);
        }` : ""}
        if (uWet > 0.0) {
          ${options.vivid ? "" : "if (vModelNormal.y > 0.9 && vModelPos.y < 12.0 && vFacade.x > -1.5) outgoingLight = mix(outgoingLight, inRain(outgoingLight, diffuseColor.rgb, vModelPos), uWet * vRise);"}
          outgoingLight *= 1.0 - 0.22 * uWet * (1.0 - uNight) * vRise; // no sun
          float mist = 1.0 - exp(-max(distance(cameraPosition, vModelPos) - 150.0, 0.0) / 2600.0);
          outgoingLight = mix(outgoingLight, mix(vec3(0.50, 0.53, 0.56), vec3(0.010, 0.016, 0.034), uNight), mist * 0.55 * uWet * vRise);
        }
        #include <opaque_fragment>`,
      );
  };
  return material;
}

/** Draws every building from above, as grey as it is tall. */
export function heightMap(city: City, floorHeight: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2048;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 2048, 2048);
  const scale = 1024 / HALF;
  for (const [x, y, w, d, angle, floors] of city.buildings) {
    const grey = Math.min(255, Math.round(((floors * floorHeight) / TALLEST) * 255));
    ctx.setTransform(scale, 0, 0, scale, 1024, 1024);
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = `rgb(${grey},${grey},${grey})`;
    ctx.fillRect(-w / 2, -d / 2, w, d);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = false;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return map;
}

/** Draws the light of every street lamp on the ground, from above. */
export function glowMap(city: City, lamps: Lamp[]) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2048;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 2048, 2048);
  const scale = 1024 / HALF;
  ctx.setTransform(scale, 0, 0, scale, 1024, 1024);
  ctx.globalCompositeOperation = "lighter";
  // A little light everywhere on the road, so no street is lost in the dark.
  ctx.lineCap = "round";
  for (const road of city.roads) {
    const shade = { highway: 46, ramp: 40, boulevard: 50, avenue: 38, ring: 38, street: 22 }[road.class] ?? 22;
    ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
    ctx.lineWidth = road.halfWidth * 2 + 7;
    ctx.beginPath();
    for (let i = 0; i < road.path.length; i += 3) ctx.lineTo(road.path[i], road.path[i + 1]);
    ctx.stroke();
  }
  for (const { x, y, reach, power } of lamps) {
    const pool = ctx.createRadialGradient(x, y, 0, x, y, reach);
    const v = Math.round(255 * power);
    for (const [at, share] of [[0, 1], [0.3, 0.62], [0.65, 0.2], [1, 0]]) pool.addColorStop(at, `rgba(${v},${v},${v},${share})`);
    ctx.fillStyle = pool;
    ctx.fillRect(x - reach, y - reach, reach * 2, reach * 2);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = false;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  return map;
}
