import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { seeded } from "../scene/palette";
import { DRAWN, HOMES } from "./mixedCity";
import { BLOCK, LANGUAGES, SHARE, SIZE, WIDTH, type TeamUpdate } from "./settings";

// Streets, houses and cars of the language city. The simulation has x to the
// east and y to the north, so on screen y becomes -z.

const NEAR_CARS = 4000; // drawn with a body, per language
const NEAR = 450; // metres around the camera's target

const common = /* glsl */ `
uniform float uFar;
uniform vec3 uNight;
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
vec3 haze(vec3 c, float away) { return mix(uNight, c, exp(-pow(away / uFar, 2.0))); }`;

const groundVertex = /* glsl */ `
varying vec2 vAt;
void main() {
  vec4 at = modelMatrix * vec4(position, 1.0);
  vAt = vec2(at.x, -at.z);
  gl_Position = projectionMatrix * viewMatrix * at;
}`;

const groundFragment = /* glsl */ `
varying vec2 vAt;
${common}
float band(float d, float edge, float soft) { return 1.0 - smoothstep(edge - soft, edge + soft, d); }
void main() {
  float away = distance(cameraPosition, vec3(vAt.x, 0.0, -vAt.y)); // too big a plane to interpolate it
  vec2 block = floor(vAt / ${BLOCK}.0);
  vec2 off = abs(vAt - floor(vAt / ${BLOCK}.0 + 0.5) * ${BLOCK}.0); // metres to the middle of the nearest streets
  float soft = max(0.15, away * 0.0009);
  float road = max(band(off.x, 7.0, soft), band(off.y, 7.0, soft));
  float walk = max(band(off.x, 10.5, soft), band(off.y, 10.5, soft));
  float park = step(hash(block + 7.0), 0.09);
  vec3 c = mix(vec3(0.010, 0.016, 0.045), vec3(0.006, 0.030, 0.026), park);
  c = mix(c, vec3(0.030, 0.034, 0.062), walk);
  c = mix(c, vec3(0.012, 0.015, 0.034), road);
  // The line in the middle, not across junctions.
  float middle = max(band(off.x, 0.16, soft) * step(10.0, off.y) * step(0.5, fract(vAt.y / 9.0)), band(off.y, 0.16, soft) * step(10.0, off.x) * step(0.5, fract(vAt.x / 9.0)));
  c += middle * 0.10 * smoothstep(900.0, 200.0, away);
  // Street lamps every 30 m on both sides: pools of light close by, a warm shimmer from afar.
  vec2 lamp = abs(fract(vAt / 30.0) - 0.5) * 30.0;
  vec2 side = abs(off - 8.5);
  float pool = exp(-(side.x * side.x + lamp.y * lamp.y) / 46.0) + exp(-(side.y * side.y + lamp.x * lamp.x) / 46.0);
  float shimmer = 0.33 * (exp(-off.x * off.x / 120.0) + exp(-off.y * off.y / 120.0));
  c += vec3(1.0, 0.56, 0.22) * 0.13 * mix(pool, shimmer, smoothstep(500.0, 1800.0, away));
  vec2 inside = step(vec2(-10.0), vAt) * step(vAt, vec2(${SIZE - BLOCK + 10}.0));
  gl_FragColor = vec4(haze(mix(uNight, c, inside.x * inside.y), away), 1.0);
  #include <colorspace_fragment>
}`;

const houseVertex = /* glsl */ `
attribute vec4 place; // middle x and z, width, depth
attribute vec2 shape; // height, a random number
varying vec3 vNormal; varying vec2 vWall; varying float vAway, vHeight, vSeed;
void main() {
  vec3 size = vec3(place.z, shape.x, place.w);
  vec3 at = position * size + vec3(place.x, shape.x * 0.5, place.y);
  vNormal = normal;
  vWall = vec2(abs(normal.x) > 0.5 ? position.z * size.z : position.x * size.x, at.y);
  vHeight = shape.x;
  vSeed = shape.y;
  vAway = distance(cameraPosition, at);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`;

const houseFragment = /* glsl */ `
varying vec3 vNormal; varying vec2 vWall; varying float vAway, vHeight, vSeed;
${common}
void main() {
  float light = 0.55 + 0.3 * vNormal.x + 0.15 * vNormal.z;
  vec3 c = vec3(0.020, 0.028, 0.066) * light;
  if (vNormal.y > 0.5) {
    c = vec3(0.013, 0.019, 0.046) + 0.006 * vSeed;
  } else {
    vec2 cell = vWall / vec2(3.4, 3.3);
    vec2 id = floor(cell), in_ = fract(cell);
    float lit = step(0.70, hash(id + vSeed * 911.0 + vNormal.xz * 37.0));
    float pane = step(0.22, in_.x) * step(in_.x, 0.78) * step(0.25, in_.y) * step(in_.y, 0.80);
    float blur = smoothstep(350.0, 1300.0, vAway); // windows smaller than a pixel become their average
    vec3 warm = mix(vec3(1.0, 0.62, 0.28), vec3(0.75, 0.86, 1.0), step(0.85, hash(id.yx + vSeed * 77.0)));
    c += warm * mix(lit * pane * 0.42, 0.042, blur);
    c += vec3(1.0, 0.56, 0.22) * 0.075 * exp(-vWall.y / 7.0); // the street lamps from below
  }
  gl_FragColor = vec4(haze(c, vAway), 1.0);
  #include <colorspace_fragment>
}`;

const carPlace = /* glsl */ `
attribute vec4 car; // x, y, heading (plus 4 just after a bump), speed
uniform float uLater; // seconds since the last step
vec2 heading() {
  float h = mod(car.z, 4.0);
  return h < 0.5 ? vec2(1.0, 0.0) : h < 1.5 ? vec2(0.0, 1.0) : h < 2.5 ? vec2(-1.0, 0.0) : vec2(0.0, -1.0);
}
vec3 onStreet(float along, float across, float up) {
  vec2 dir = heading();
  vec2 at = car.xy + dir * (along + car.w * uLater) + vec2(dir.y, -dir.x) * across;
  return vec3(at.x, up, -at.y);
}`;

const streakVertex = /* glsl */ `
uniform float uPixel;
varying float vAlong, vAcross, vBump, vAway, vGain;
${carPlace}
void main() {
  vBump = step(3.5, car.z);
  vec3 middle = onStreet(0.0, 0.0, 0.7);
  vAway = distance(cameraPosition, middle);
  float thin = vAway * uPixel;
  float wide = mix(max(1.15, thin * 0.9), max(5.0, thin * 3.0), vBump);
  float long_ = mix(max(4.5 + car.w * 1.9, thin * 2.0), wide * 2.0, vBump);
  vAlong = position.x;
  vAcross = position.y;
  // From afar many cars share a pixel, so each gives less.
  vGain = mix(1.0, 0.42, smoothstep(1500.0, 9000.0, vAway));
  gl_Position = projectionMatrix * viewMatrix * vec4(onStreet((position.x - 1.0) * long_ + vBump * wide, position.y * wide, 0.7), 1.0);
}`;

const streakFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uFar;
varying float vAlong, vAcross, vBump, vAway, vGain;
void main() {
  float edge = 1.0 - vAcross * vAcross;
  vec3 deep = mix(uColor, uColor * uColor, smoothstep(1500.0, 6000.0, vAway)); // overlapping cars must not turn white
  vec3 streak = deep * edge * pow(vAlong, 1.7) * 1.25 + vec3(1.0) * edge * smoothstep(0.86, 1.0, vAlong) * 0.35 * smoothstep(2500.0, 700.0, vAway);
  float r = length(vec2(vAlong * 2.0 - 1.0, vAcross));
  vec3 burst = vec3(1.0, 0.52, 0.14) * pow(max(0.0, 1.0 - r), 2.0) * mix(1.1, 2.6, smoothstep(700.0, 4000.0, vAway));
  vec3 c = mix(streak, burst, vBump) * vGain * exp(-pow(vAway / uFar, 2.0));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

const bodyVertex = /* glsl */ `
varying vec3 vNormal; varying float vUp;
${carPlace}
void main() {
  vNormal = normal;
  vUp = position.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(onStreet(position.x - 2.2, position.z, position.y), 1.0);
}`;

const bodyFragment = /* glsl */ `
uniform vec3 uColor;
varying vec3 vNormal; varying float vUp;
void main() {
  vec3 paint = vUp > 1.02 && vNormal.y < 0.5 ? vec3(0.02, 0.03, 0.06) : uColor * 0.55;
  gl_FragColor = vec4(paint * (0.45 + 0.55 * max(vNormal.y, 0.0) + 0.15 * abs(vNormal.x)), 1.0);
  #include <colorspace_fragment>
}`;

/** Houses for every block, taller where a language lives, none in parks. */
function houses() {
  const random = seeded(20261230);
  const centres = HOMES.map(([x, y]) => ({ x: x * WIDTH, y: y * WIDTH, tall: 130, wide: 7 }));
  const hash = (x: number, y: number) => {
    // The same as in the shader, which paints the parks.
    const fract = (n: number) => n - Math.floor(n);
    let px = fract(x * 0.1031), py = fract(y * 0.1137);
    const d = px * (py + 33.33) + py * (px + 33.33);
    px += d;
    py += d;
    return fract((px + py) * px);
  };
  const place: number[] = [], shape: number[] = [];
  for (let bx = 0; bx < WIDTH - 1; bx++) {
    for (let by = 0; by < WIDTH - 1; by++) {
      if (hash(bx + 7, by + 7) <= 0.09) continue;
      const tall = centres.reduce((sum, c) => sum + c.tall * Math.exp(-((bx - c.x) ** 2 + (by - c.y) ** 2) / c.wide ** 2), 0);
      const columns = 2 + Math.floor(random() * 2), rows = 2;
      const w = 94 / columns, d = 94 / rows;
      for (let i = 0; i < columns; i++) {
        for (let j = 0; j < rows; j++) {
          if (random() < 0.08) continue; // a yard
          const inset = 3 + random() * 6;
          place.push(bx * BLOCK + 13 + (i + 0.5) * w, -(by * BLOCK + 13 + (j + 0.5) * d), w - inset, d - inset);
          shape.push(8 + random() * 16 + tall * random() ** 1.5, random());
        }
      }
    }
  }
  return { place: new Float32Array(place), shape: new Float32Array(shape) };
}

const car = (size: number) => {
  const cars = new THREE.InstancedBufferAttribute(new Float32Array(size * DRAWN), DRAWN);
  cars.setUsage(THREE.DynamicDrawUsage);
  return cars;
};

function upload(attribute: THREE.InstancedBufferAttribute, length: number) {
  attribute.clearUpdateRanges();
  if (length > 0) attribute.addUpdateRange(0, length);
  attribute.needsUpdate = true;
}

export class Night {
  readonly group = new THREE.Group();
  private readonly shared = {
    uFar: { value: 6000 }, uNight: { value: new THREE.Color("#0a1024") }, uPixel: { value: 0.001 }, uLater: { value: 0 },
  };
  private readonly streaks: THREE.InstancedBufferGeometry[] = [];
  private readonly bodies: THREE.InstancedBufferGeometry[] = [];

  constructor() {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(SIZE * 5, SIZE * 5).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({ uniforms: this.shared, vertexShader: groundVertex, fragmentShader: groundFragment }),
    );
    ground.position.set(SIZE / 2, 0, -SIZE / 2);
    this.group.add(ground);

    const { place, shape } = houses();
    const box = this.instanced(new THREE.BoxGeometry());
    box.setAttribute("place", new THREE.InstancedBufferAttribute(place, 4));
    box.setAttribute("shape", new THREE.InstancedBufferAttribute(shape, 2));
    box.instanceCount = shape.length / 2;
    this.put(box, new THREE.ShaderMaterial({ uniforms: this.shared, vertexShader: houseVertex, fragmentShader: houseFragment }), 0);

    const strip = new THREE.BufferGeometry();
    strip.setAttribute("position", new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    strip.setIndex([0, 1, 2, 0, 2, 3]);
    const body = mergeGeometries([new THREE.BoxGeometry(4.4, 0.8, 1.8).translate(0, 0.65, 0), new THREE.BoxGeometry(2.3, 0.55, 1.55).translate(-0.2, 1.3, 0)]);
    for (const { color } of LANGUAGES) {
      const uniforms = { ...this.shared, uColor: { value: new THREE.Color(color) } };
      const lights = this.instanced(strip);
      lights.setAttribute("car", car(SHARE));
      this.streaks.push(lights);
      this.put(lights, new THREE.ShaderMaterial({
        uniforms, vertexShader: streakVertex, fragmentShader: streakFragment, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      }), 2);
      const near = this.instanced(body);
      near.setAttribute("car", car(NEAR_CARS));
      this.bodies.push(near);
      this.put(near, new THREE.ShaderMaterial({ uniforms, vertexShader: bodyVertex, fragmentShader: bodyFragment, side: THREE.DoubleSide }), 1);
    }
    strip.dispose();
    body.dispose();
  }

  private instanced(from: THREE.BufferGeometry) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = from.index;
    for (const [name, attribute] of Object.entries(from.attributes)) geometry.setAttribute(name, attribute);
    geometry.instanceCount = 0;
    return geometry;
  }

  private put(geometry: THREE.BufferGeometry, material: THREE.Material, order: number) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; // the shaders place everything
    mesh.renderOrder = order;
    this.group.add(mesh);
  }

  /** New positions from the simulation. around: only cars near it get a body, and only when the camera is close. */
  show(teams: TeamUpdate[], around: THREE.Vector3, close: boolean) {
    teams.forEach(({ cars, count }, i) => {
      const all = this.streaks[i].getAttribute("car") as THREE.InstancedBufferAttribute;
      all.array.set(cars);
      upload(all, cars.length);
      this.streaks[i].instanceCount = count;

      const near = this.bodies[i].getAttribute("car") as THREE.InstancedBufferAttribute;
      let found = 0;
      if (close) {
        for (let k = 0; k < cars.length && found < NEAR_CARS; k += DRAWN) {
          if (Math.abs(cars[k] - around.x) > NEAR || Math.abs(cars[k + 1] + around.z) > NEAR) continue;
          for (let j = 0; j < DRAWN; j++) near.array[found * DRAWN + j] = cars[k + j];
          found++;
        }
        upload(near, found * DRAWN);
      }
      this.bodies[i].instanceCount = found;
    });
  }

  /** later: seconds of city time since the last positions. pixel: how wide a pixel is, 1 m away. */
  frame(later: number, pixel: number, camera: THREE.Camera) {
    this.shared.uLater.value = later;
    this.shared.uPixel.value = pixel;
    this.shared.uFar.value = Math.max(4200, camera.position.y * 3.2);
  }

  dispose() {
    for (const mesh of this.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
