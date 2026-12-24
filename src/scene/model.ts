import * as THREE from "three";
import type { City } from "../city/types";

// The city is an architect's model: matte plaster, card and wood under studio
// light. Seen from straight above it lies flat and turns into a plan.

/** Shared by every model material, so one write moves the whole city. */
export const model = {
  /** 0 is a flat plan, 1 is the standing model. */
  rise: { value: 0 },
  /** The city rises outward from here. */
  focus: { value: new THREE.Vector2() },
  /** Screen x of the line between two futures, in device pixels; negative when there is only one. */
  split: { value: -1 },
  /** Building heights seen from above, for soft shading between them. */
  heights: { value: null as THREE.Texture | null },
};

type Options = {
  /** Lies flat in the plan. */
  folds?: boolean;
  /** Pure white parts take the instance's colour. */
  painted?: boolean;
  /** Keeps its colour strong in shadow, for the traffic. */
  vivid?: boolean;
  /** Darker where taller buildings stand around it. */
  nestled?: boolean;
  /** Walls have a faint score line at every floor. */
  floors?: number;
  /** Tone in the plan, instead of its own colour. */
  plan?: string;
  /** Which side of the split it belongs to: 0 left, 1 right. */
  future?: 0 | 1;
};

const SPLIT_TEST = (future: 0 | 1) =>
  future === 0 ? "if (uSplit >= 0.0 && gl_FragCoord.x > uSplit) discard;" : "if (uSplit < 0.0 || gl_FragCoord.x <= uSplit) discard;";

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
uniform float uSplit;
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
`;

export function modelMaterial(options: Options = {}, base: THREE.MeshLambertMaterialParameters = {}) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, ...base });
  const plan = options.plan ? new THREE.Color(options.plan) : null;
  material.customProgramCacheKey = () => JSON.stringify(options);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uRise: model.rise, uFocus: model.focus, uSplit: model.split, uHeights: model.heights });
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
        vFacade = facade;
        vec4 ground = vec4(position, 1.0);
        vec3 facing = normal;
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
      .replace("#include <common>", `#include <common>${FRAGMENT_HEAD}`)
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\n${options.future === undefined ? "" : SPLIT_TEST(options.future)}`)
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        vec3 flatColor = ${plan ? `vec3(${plan.toArray().map((c) => c.toFixed(4)).join(", ")})` : "diffuseColor.rgb"};
        ${options.floors ? /* glsl */ `
        if (vFacade.x >= 0.0) {
          float level = vFacade.y / ${options.floors.toFixed(2)};
          float blur = fwidth(level);
          float line = 1.0 - smoothstep(0.03, 0.03 + blur * 1.5, abs(fract(level + 0.5) - 0.5));
          outgoingLight *= 1.0 - 0.13 * line * (1.0 - smoothstep(0.08, 0.35, blur));
        }` : ""}
        ${options.nestled ? "outgoingLight *= mix(0.42, 1.0, openSky(vModelPos, normalize(vModelNormal)));" : ""}
        ${options.vivid ? "outgoingLight = mix(outgoingLight, diffuseColor.rgb, 0.4);" : ""}
        outgoingLight = mix(flatColor, outgoingLight, vRise);
        #include <opaque_fragment>`,
      );
  };
  return material;
}

/** Shows any other material on one side of the split only. */
export function inFuture<M extends THREE.Material>(material: M, future: 0 | 1): M {
  material.customProgramCacheKey = () => `future ${future}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSplit = model.split;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uSplit;")
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\n${SPLIT_TEST(future)}`);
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
