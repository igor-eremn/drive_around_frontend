import * as THREE from "three";

// The city is a printed map that pops up. Every surface is flat ink on paper:
// light only decides how densely a face is hatched.

/** Shared by every paper material, so one write moves the whole city. */
export const paper = {
  /** 0 is a flat map, 1 is fully popped up. */
  rise: { value: 0 },
  /** The city unfolds outward from here. */
  focus: { value: new THREE.Vector2() },
  pixelRatio: { value: 1 },
  /** Screen x of the line between two futures, in device pixels; negative when there is only one. */
  split: { value: -1 },
};

type Options = {
  /** Lies flat when the map is folded. */
  folds?: boolean;
  /** Pure white parts take the instance's colour. */
  painted?: boolean;
  /** Even tone instead of hatching, for things that move. */
  solid?: boolean;
  /** Walls carry a window grid in their `facade` attribute. */
  windows?: string;
  /** Has the creases of a folded sheet. */
  creased?: boolean;
  /** Which side of the split it belongs to: 0 left, 1 right. */
  future?: 0 | 1;
};

const VERTEX_HEAD = /* glsl */ `
attribute vec2 edge;
attribute vec2 facade;
varying vec2 vEdge;
varying vec2 vFacade;
varying vec3 vPaperPos;
varying vec3 vPaperNormal;
varying float vRise;
uniform float uRise;
uniform vec2 uFocus;
`;

const FRAGMENT_HEAD = /* glsl */ `
#include <shadowmask_pars_fragment>
varying vec2 vEdge;
varying vec2 vFacade;
varying vec3 vPaperPos;
varying vec3 vPaperNormal;
varying float vRise;
uniform float uPixelRatio;
uniform float uSplit;
const vec3 OVERPRINT = vec3(0.22, 0.27, 0.62); // blue ink over any colour

// Parallel ink lines whose spacing stays about the same on screen at any zoom.
float hatch(float at, float amount) {
  float pixel = max(fwidth(at), 1e-5);
  float level = log2(pixel * 5.0 * uPixelRatio);
  float spacing = exp2(floor(level));
  vec2 q = vec2(at / spacing, at / (spacing * 2.0));
  vec2 peak = abs(fract(q) - 0.5) * 2.0;
  vec2 soft = 2.0 * pixel / vec2(spacing, spacing * 2.0);
  vec2 line = smoothstep(1.0 - amount - soft, 1.0 - amount + soft, peak);
  return mix(line.x, line.y, fract(level));
}
`;

const SPLIT_TEST = (future: 0 | 1) =>
  future === 0 ? "if (uSplit >= 0.0 && gl_FragCoord.x > uSplit) discard;" : "if (uSplit < 0.0 || gl_FragCoord.x <= uSplit) discard;";

export function paperMaterial(options: Options = {}, base: THREE.MeshLambertMaterialParameters = {}) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, ...base });
  material.customProgramCacheKey = () => JSON.stringify(options);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uRise: paper.rise, uFocus: paper.focus, uPixelRatio: paper.pixelRatio, uSplit: paper.split });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>${VERTEX_HEAD}`)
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
        vEdge = edge;
        vFacade = facade;
        vec4 ground = vec4(position, 1.0);
        vec3 facing = normal;
        #ifdef USE_INSTANCING
          ground = instanceMatrix * ground;
          facing = mat3(instanceMatrix) * facing;
        #endif
        vPaperPos = (modelMatrix * ground).xyz;
        vPaperNormal = mat3(modelMatrix) * facing;
        float delay = min(distance(vPaperPos.xz, uFocus) / 1500.0, 1.0);
        vRise = smoothstep(0.0, 1.0, uRise * 2.0 - delay);
        ${options.folds ? "transformed.y = min(transformed.y, 0.25) + max(0.0, transformed.y - 0.25) * max(vRise, 0.01);" : ""}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <clipping_planes_pars_fragment>", `#include <clipping_planes_pars_fragment>${FRAGMENT_HEAD}`)
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\n${options.future === undefined ? "" : SPLIT_TEST(options.future)}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${options.windows ?? ""}`)
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        vec3 facing = normalize(vPaperNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        float sun = dot(facing, vec3(-0.56, 0.72, 0.42));
        float shade = 0.42 * (1.0 - smoothstep(0.05, 0.4, sun));
        shade = max(shade, 0.36 * (1.0 - getShadowMask()) * vRise);
        vec3 ink = diffuseColor.rgb;
        ${options.creased ? /* glsl */ `
        vec2 fold = abs(fract(vPaperPos.xz / vec2(393.4, 480.0) + vec2(0.0, 0.5)) - 0.5) * vec2(393.4, 480.0);
        ink *= 1.0 - 0.07 * exp(-fold.x / 9.0) - 0.07 * exp(-fold.y / 9.0);` : ""}
        ${options.solid ? "ink *= mix(vec3(1.0), OVERPRINT, shade * 0.6);" : /* glsl */ `
        float along = abs(facing.y) > 0.6
          ? (vPaperPos.x + vPaperPos.z) * 0.707
          : (vPaperPos.x * facing.z - vPaperPos.z * facing.x + vPaperPos.y) * 0.707;
        ink *= mix(vec3(1.0), OVERPRINT, hatch(along, shade) * step(0.01, shade) * 0.75);`}
        // Outlines, fading out on faces too small to hold them.
        vec2 step2 = max(fwidth(vEdge), vec2(1e-5));
        vec2 inset = min(vEdge, 1.0 - vEdge) / step2;
        float room = 1.0 / max(step2.x, step2.y) / uPixelRatio;
        float outline = 1.0 - smoothstep(0.5, 1.4, min(inset.x, inset.y) / uPixelRatio);
        ink = mix(ink, vec3(0.017, 0.03, 0.19), outline * smoothstep(3.0, 16.0, room) * 0.85);
        outgoingLight = ink;
        #include <opaque_fragment>`,
      );
  };
  return material;
}

/** Shows any other material on one side of the split only. */
export function inFuture<M extends THREE.Material>(material: M, future: 0 | 1): M {
  material.customProgramCacheKey = () => `future ${future}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSplit = paper.split;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uSplit;")
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\n${SPLIT_TEST(future)}`);
  };
  return material;
}
