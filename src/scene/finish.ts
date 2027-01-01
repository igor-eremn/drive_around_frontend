import * as THREE from "three";

// The last touch on the finished picture at night: bright lights glow into the
// dark around them, shadows turn blue and highlights warm.

const SIZES = [2, 4, 8, 16, 32]; // the picture shrinks step by step, and every step back adds a wider glow

const vertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const shrink = /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uPixel; // of uFrom
uniform bool uFirst;
varying vec2 vUv;
vec3 bright(vec2 at) {
  vec3 c = texture2D(uFrom, at).rgb;
  if (!uFirst) return c;
  c = pow(c, vec3(2.2));
  float most = max(c.r, max(c.g, c.b));
  return c * smoothstep(0.35, 1.0, most);
}
void main() {
  vec3 c = bright(vUv) * 4.0;
  for (int i = 0; i < 4; i++) c += bright(vUv + uPixel * vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0));
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;

const grow = /* glsl */ `
uniform sampler2D uFrom;
uniform vec2 uPixel;
varying vec2 vUv;
void main() {
  vec3 c = vec3(0.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++)
    c += texture2D(uFrom, vUv + uPixel * vec2(x, y)).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
  gl_FragColor = vec4(c / 16.0, 1.0);
}`;

const finish = /* glsl */ `
uniform sampler2D uPicture, uGlow;
uniform float uPower;
varying vec2 vUv;
void main() {
  vec3 was = texture2D(uPicture, vUv).rgb;
  vec3 c = pow(was, vec3(2.2));
  c += texture2D(uGlow, vUv).rgb * 0.18 * (1.0 - c * 0.8);
  c = pow(c, vec3(1.0 / 2.2));
  float light = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(light), c, 1.1);
  c += mix(vec3(-0.012, 0.002, 0.022), vec3(0.030, 0.008, -0.028), smoothstep(0.08, 0.6, light)); // blue shadows, warm lights
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.22); // contrast
  c *= 1.0 - 0.3 * smoothstep(0.35, 0.95, distance(vUv, vec2(0.5)) * 1.25);
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; // no bands in the dark
  gl_FragColor = vec4(mix(was, c, uPower), 1.0);
}`;

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending) =>
  new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader, uniforms, blending, transparent: blending !== THREE.NoBlending, depthTest: false, depthWrite: false });

export class Finish {
  private readonly size = new THREE.Vector2();
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private readonly eye = new THREE.Camera();
  private readonly glows = SIZES.map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
  private picture = new THREE.FramebufferTexture(1, 1);
  private readonly shrink = pass(shrink, { uFrom: { value: null }, uPixel: { value: new THREE.Vector2() }, uFirst: { value: true } });
  private readonly grow = pass(grow, { uFrom: { value: null }, uPixel: { value: new THREE.Vector2() } }, THREE.AdditiveBlending);
  private readonly last = pass(finish, { uPicture: { value: null }, uGlow: { value: null }, uPower: { value: 1 } });

  constructor() {
    this.quad.frustumCulled = false;
  }

  /** Works on what was just drawn on the screen. */
  apply(gl: THREE.WebGLRenderer, power: number) {
    const { x: w, y: h } = gl.getDrawingBufferSize(this.size);
    if (this.picture.image.width !== w || this.picture.image.height !== h) this.resize(w, h);
    gl.copyFramebufferToTexture(this.picture);
    const clear = gl.autoClear;
    gl.autoClear = false;

    let from: THREE.Texture = this.picture;
    this.glows.forEach((glow, i) => {
      this.draw(gl, this.shrink, from, i === 0 ? w : this.glows[i - 1].width, i === 0 ? h : this.glows[i - 1].height, glow, i === 0);
      from = glow.texture;
    });
    for (let i = this.glows.length - 1; i > 0; i--) this.draw(gl, this.grow, this.glows[i].texture, this.glows[i].width, this.glows[i].height, this.glows[i - 1]);

    const { uPicture, uGlow, uPower } = this.last.uniforms;
    [uPicture.value, uGlow.value, uPower.value] = [this.picture, this.glows[0].texture, power];
    this.quad.material = this.last;
    gl.setRenderTarget(null);
    gl.render(this.quad, this.eye);
    gl.autoClear = clear;
  }

  private draw(gl: THREE.WebGLRenderer, material: THREE.ShaderMaterial, from: THREE.Texture, width: number, height: number, to: THREE.WebGLRenderTarget, first = false) {
    material.uniforms.uFrom.value = from;
    material.uniforms.uPixel.value.set(1 / width, 1 / height);
    if (material.uniforms.uFirst) material.uniforms.uFirst.value = first;
    this.quad.material = material;
    gl.setRenderTarget(to);
    gl.render(this.quad, this.eye);
  }

  private resize(w: number, h: number) {
    this.picture.dispose();
    this.picture = new THREE.FramebufferTexture(w, h);
    this.picture.minFilter = this.picture.magFilter = THREE.LinearFilter;
    this.glows.forEach((glow, i) => glow.setSize(Math.max(1, Math.ceil(w / SIZES[i])), Math.max(1, Math.ceil(h / SIZES[i]))));
  }

  dispose() {
    this.picture.dispose();
    for (const thing of [...this.glows, this.shrink, this.grow, this.last, this.quad.geometry]) thing.dispose();
  }
}
