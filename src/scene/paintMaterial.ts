import * as THREE from "three";

/** For instanced meshes: only pure white parts take the instance's colour. */
export function paintMaterial() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <color_vertex>",
      `vColor.rgb = color;
      #ifdef USE_INSTANCING_COLOR
        if (min(color.r, min(color.g, color.b)) > 0.999) vColor.rgb = instanceColor.rgb;
      #endif`,
    );
  };
  return material;
}
