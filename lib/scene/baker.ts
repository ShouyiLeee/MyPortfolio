import * as THREE from "three";
import { NOISE } from "./glsl";
import type { WorldSpec } from "./worlds";

/**
 * Generates planet surfaces on the GPU into cubemaps, one face at a time, so
 * no textures are downloaded and the main thread never blocks for long.
 */

const VERT = /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const HEAD = /* glsl */ `
precision highp float;
precision highp int;
varying vec2 vP;
uniform int uFace;
uniform float uSeed, uFreq, uLevel, uRelief, uSize;
uniform vec3 uPal[6];
uniform samplerCube uHeight;
${NOISE}
vec3 faceDir() {
  float a = vP.x, b = vP.y;
  vec3 d;
  if (uFace == 0) d = vec3(1.0, -b, -a);
  else if (uFace == 1) d = vec3(-1.0, -b, a);
  else if (uFace == 2) d = vec3(a, 1.0, b);
  else if (uFace == 3) d = vec3(a, -1.0, -b);
  else if (uFace == 4) d = vec3(a, -b, 1.0);
  else d = vec3(-a, -b, -1.0);
  return normalize(d);
}
/* xyz = F1, F2, random id of the nearest cell */
vec3 cells(vec3 p) {
  vec3 i = floor(p), f = p - i;
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int n = 0; n < 27 + uZero; n++) {
    vec3 o = vec3(n % 3, (n / 3) % 3, n / 9) - 1.0;
    vec3 h = hash33(i + o);
    vec3 r = o + h - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h.x; } else if (d < d2) d2 = d;
  }
  return vec3(sqrt(d1), sqrt(d2), id);
}
`;

/** Each generator writes (height, a, b, c) to the intermediate cubemap. */
const HEIGHT: Record<WorldSpec["kind"], string> = {
  TERRA: /* glsl */ `
vec4 field(vec3 p) {
  vec3 q = p * uFreq + uSeed;
  vec3 w = fbm3(q * 1.1, 4);
  float c = fbm(q * 0.85 + w * 1.1, 9) + 0.12 * w.x;
  float m = ridged(q * 2.4 + w * 0.8, 8);
  float land = smoothstep(uLevel, uLevel + 0.22, c);
  float moist = fbm(q * 1.7 + w * 1.4 + 91.0, 6);
  float h = c + land * m * m * 0.55 * smoothstep(-0.1, 0.2, fbm(q * 1.3 + 53.0, 3) + 0.1);
  return vec4(h, m, moist, land);
}`,
  MOON: /* glsl */ `
vec4 field(vec3 p) {
  vec3 q = p * uFreq + uSeed;
  float base = fbm(q * 1.2, 8);
  float maria = smoothstep(-0.04, 0.14, fbm(q * 0.9 + 40.0, 5));
  float h = base * 0.35, rays = 0.0;
  float s = 1.5, a = 0.36;
  for (int k = 0; k < 7 + uZero; k++) {
    vec3 u = q * s + float(k) * 7.3, i = floor(u), f = u - i;
    float amount = mix(1.0, 0.45, maria * step(1.0, float(k)));
    /* Every neighbouring crater adds its own fading profile, so cells never show */
    for (int n = 0; n < 27 + uZero; n++) {
      vec3 o = vec3(n % 3, (n / 3) % 3, n / 9) - 1.0;
      vec3 id = hash33(i + o);
      float pick = fract(id.z * 7.31 + id.x * 3.7);
      if (pick < 0.42) continue;
      float r = mix(0.12, 0.42, pick * pick * pick);
      float d = length(o + 0.2 + id * 0.6 - f) / r;
      if (d > 2.4) continue;
      float bowl = d < 1.0 ? mix(-0.55, 0.36, d * d * d) : 0.36 * exp(-(d - 1.0) * 4.0) * smoothstep(2.4, 1.6, d);
      float peak = k < 2 ? 0.2 * exp(-d * d * 30.0) : 0.0;
      h += (bowl + peak) * a * r * 2.3 * amount;
      if (pick > 0.93) rays += a * smoothstep(2.4, 0.4, d) * (0.6 + 0.4 * gnoise(u * 9.0));
    }
    s *= 1.93; a *= 0.53;
  }
  return vec4(h, maria, rays, base);
}`,
  GAS: /* glsl */ `
vec3 swirl(vec3 p, vec3 c, float size, float turns, inout float eye) {
  vec3 d = p - c;
  d.y *= 1.9;
  float r = length(d) / size;
  float k = exp(-r * r * 1.6);
  eye = max(eye, k);
  float ang = turns * k;
  return mix(p, p * cos(ang) + cross(c, p) * sin(ang) + c * dot(c, p) * (1.0 - cos(ang)), 1.0);
}
vec4 field(vec3 p) {
  float eye = 0.0;
  for (int k = 0; k < 9 + uZero; k++) {
    vec3 h = hash33(vec3(float(k) * 3.0, uSeed, 5.0));
    float lat = (h.x - 0.5) * 1.35, lon = h.y * 6.2832;
    vec3 c = vec3(cos(lon) * cos(lat), sin(lat), sin(lon) * cos(lat));
    p = swirl(p, c, mix(0.06, k == 0 ? 0.4 : 0.17, h.z), 5.0 * sign(lat), eye);
  }
  vec3 q = p * uFreq;
  vec3 st = vec3(1.0, 3.2, 1.0);
  vec3 w = fbm3(q * 2.2 * st + uSeed, 5);
  vec3 w2 = fbm3(q * 5.0 * st + w * 2.6 + uSeed, 5);
  float y = p.y + 0.055 * w.x + 0.045 * w2.x + 0.014 * fbm(q * 17.0 * st + w2 * 5.0, 5);
  float v = 0.5 + 0.9 * gnoise(vec3(uSeed, y * uLevel, 0.5)) + 0.35 * gnoise(vec3(uSeed, y * uLevel * 3.3, 7.5));
  float fine = fbm(vec3(q.x, y * 14.0, q.z) * 3.0 + w2 * 3.0, 6);
  return vec4(v + fine * 0.25, fine, eye, w2.y);
}`,
  ICE: /* glsl */ `
vec4 field(vec3 p) {
  vec3 q = p * uFreq + uSeed;
  vec3 w = fbm3(q * 1.4, 5);
  float ridges = 0.0, rust = 0.0;
  for (int i = 0; i < 9 + uZero; i++) {
    float fi = float(i);
    vec3 a = normalize(hash33(vec3(fi, uSeed, 3.0)) - 0.5);
    float n = gnoise((q + a * dot(q, a) * -0.75) * (1.1 + fi * 0.55) + w * 0.55 + fi * 13.0);
    float width = 0.034 / (1.0 + fi * 0.12);
    float band = smoothstep(width * 2.4, 0.0, abs(n));
    float fade = smoothstep(-0.25, 0.2, gnoise(q * 1.7 + fi * 5.0));
    ridges += (smoothstep(width * 0.8, width * 0.35, abs(abs(n) - width * 0.55)) - 0.8 * smoothstep(width * 0.35, 0.0, abs(n))) * fade * (1.0 - fi * 0.07);
    rust = max(rust, band * fade * (1.0 - fi * 0.06));
  }
  float chaos = smoothstep(0.06, 0.24, fbm(q * 1.5 + 61.0, 5));
  vec3 c = cells(q * 9.0 + w * 2.0);
  float plates = smoothstep(0.02, 0.12, c.y - c.x) * (0.5 + 0.5 * c.z);
  float h = fbm(q * 3.0, 9) * 0.35 + ridges * 0.32 + chaos * plates * 0.22;
  return vec4(h, rust, chaos * (1.0 - plates * 0.6), w.x);
}`,
  LAVA: /* glsl */ `
vec4 field(vec3 p) {
  vec3 q = p * uFreq + uSeed;
  vec3 w = fbm3(q * 1.8, 6);
  vec3 a = cells(q * 1.5 + w * 0.9);
  vec3 b = cells(q * 4.6 + w * 1.7);
  vec3 c = cells(q * 14.0 + w * 3.0);
  float e1 = a.y - a.x, e2 = b.y - b.x, e3 = c.y - c.x;
  float hot = smoothstep(-0.12, 0.26, fbm(q * 0.9 + 23.0, 4));
  float crack = max(smoothstep(0.10, 0.0, e1), max(smoothstep(0.09, 0.0, e2) * hot, smoothstep(0.10, 0.0, e3) * hot * hot * 0.75));
  float h = fbm(q * 2.5, 9) * 0.5 + smoothstep(0.0, 0.35, e1) * 0.22 + smoothstep(0.0, 0.2, e2) * 0.12 + ridged(q * 3.0 + w, 7) * 0.2;
  float glow = crack * (0.35 + 0.65 * hot) * (0.55 + 0.9 * fbm(q * 9.0, 4) + 0.3);
  return vec4(h, glow, a.z, hot);
}`,
};

/** colour(p, f) returns rgb + smoothness; glow(p, f) returns emission mask. */
const COLOUR: Record<WorldSpec["kind"], string> = {
  TERRA: /* glsl */ `
vec4 colour(vec3 p, vec4 f) {
  float e = f.x - uLevel;
  float n = fbm(p * 24.0 + uSeed, 5);
  if (e < 0.0) {
    vec3 c = mix(uPal[1], uPal[0], 1.0 - exp(e * 16.0));
    float ice = smoothstep(0.86, 0.92, abs(p.y) + n * 0.14);
    return vec4(mix(c, uPal[5], ice), mix(1.0, 0.15, ice));
  }
  float temp = 1.05 - pow(abs(p.y), 1.6) * 1.35 - e * 0.95 + n * 0.22;
  float wet = f.z * 1.9 + 0.12 + n * 0.3 - smoothstep(0.55, 0.15, abs(abs(p.y) - 0.38)) * 0.12;
  vec3 c = mix(uPal[2], uPal[3], smoothstep(-0.16, 0.16, wet));
  c = mix(c, uPal[3] * 0.55, smoothstep(0.18, 0.5, wet) * smoothstep(0.35, 0.8, temp));
  c = mix(c, uPal[4], smoothstep(0.42, 0.75, f.y + n * 0.25) * 0.75);
  c = mix(c, uPal[2] * 1.15, smoothstep(0.018, 0.0, e) * 0.7);
  c *= 0.82 + 0.5 * f.y + n * 0.35;
  c = mix(c, uPal[5], smoothstep(0.2, 0.08, temp - f.y * 0.12));
  return vec4(c, 0.0);
}
float glow(vec3 p, vec4 f) {
  float e = f.x - uLevel;
  float region = smoothstep(-0.06, 0.2, fbm(p * 4.0 + uSeed * 2.0, 5) + 0.09);
  float coast = smoothstep(0.0, 0.006, e) * smoothstep(0.2, 0.0, e);
  float habitable = smoothstep(0.88, 0.6, abs(p.y)) * smoothstep(0.75, 0.45, f.y);
  vec3 big = cells(p * 26.0), town = cells(p * 95.0 + 3.0);
  float city = smoothstep(0.42, 0.0, big.x) * step(0.35, big.z);
  float dots = smoothstep(0.42, 0.05, town.x) * step(0.25, town.z);
  float roads = smoothstep(0.05, 0.0, big.y - big.x) * 0.35;
  float grain = smoothstep(-0.05, 0.3, gnoise(p * 230.0));
  return clamp((city * (0.45 + 0.9 * grain) + dots * 0.35 + roads * grain) * region * coast * habitable, 0.0, 1.0);
}`,
  MOON: /* glsl */ `
vec4 colour(vec3 p, vec4 f) {
  float n = fbm(p * 30.0 + uSeed, 6);
  vec3 c = mix(uPal[2], uPal[1], smoothstep(-0.25, 0.3, f.w));
  c = mix(c, uPal[0], f.y * 0.8);
  c = mix(c, uPal[4], clamp(f.z * 1.6, 0.0, 0.7));
  return vec4(c * (0.92 + n * 0.55), 0.0);
}
float glow(vec3 p, vec4 f) { return 0.0; }`,
  GAS: /* glsl */ `
vec4 colour(vec3 p, vec4 f) {
  float v = clamp(f.x, 0.0, 1.0);
  vec3 c = mix(uPal[0], uPal[1], smoothstep(0.05, 0.32, v));
  c = mix(c, uPal[3], smoothstep(0.3, 0.46, v) * 0.7);
  c = mix(c, uPal[2], smoothstep(0.42, 0.62, v));
  c = mix(c, uPal[4], smoothstep(0.68, 0.95, v));
  c = mix(c, uPal[5], smoothstep(0.25, 0.9, f.z) * 0.55);
  c = mix(c, uPal[5], smoothstep(0.72, 1.0, abs(p.y)) * 0.55);
  c *= 0.92 + f.y * 0.75 + f.w * 0.3;
  return vec4(c, 0.0);
}
float glow(vec3 p, vec4 f) { return 0.0; }`,
  ICE: /* glsl */ `
vec4 colour(vec3 p, vec4 f) {
  float n = fbm(p * 18.0 + uSeed, 6);
  vec3 c = mix(uPal[1], uPal[2], smoothstep(-0.2, 0.25, n + f.w * 0.6));
  c = mix(c, uPal[0], smoothstep(-0.05, 0.35, f.w + n * 0.3) * 0.75);
  c = mix(c, uPal[4], smoothstep(0.25, 0.9, f.z) * 0.55);
  c = mix(c, uPal[5], smoothstep(0.0, 0.7, f.y) * 0.55);
  c = mix(c, uPal[3], smoothstep(0.45, 1.0, f.y) * 0.8);
  return vec4(c * (0.95 + n * 0.3), 0.45 * (1.0 - f.y));
}
float glow(vec3 p, vec4 f) { return 0.0; }`,
  LAVA: /* glsl */ `
vec4 colour(vec3 p, vec4 f) {
  float n = fbm(p * 16.0 + uSeed, 7);
  vec3 c = mix(uPal[0], uPal[1], smoothstep(-0.2, 0.3, n + f.x * 0.4));
  c = mix(c, uPal[4], smoothstep(0.3, 0.7, f.x) * 0.6);
  float sulphur = smoothstep(0.05, 0.3, fbm(p * 5.0 + uSeed * 3.0, 6)) * (1.0 - f.w * 0.6);
  c = mix(c, mix(uPal[2], uPal[3], smoothstep(-0.1, 0.2, n)), sulphur * 0.85);
  c = mix(c, uPal[0] * 0.5, smoothstep(0.02, 0.4, f.y) * 0.8);
  return vec4(c, 0.12 * f.w);
}
float glow(vec3 p, vec4 f) { return clamp(f.y, 0.0, 1.0); }`,
};

const CLOUDS = /* glsl */ `
void main() {
  vec3 p = faceDir();
  float eye = 0.0;
  for (int k = 0; k < 7 + uZero; k++) {
    vec3 h = hash33(vec3(float(k) * 5.0, uSeed, 2.0));
    float lat = (h.x > 0.5 ? 1.0 : -1.0) * mix(0.25, 0.85, h.z), lon = h.y * 6.2832;
    vec3 c = vec3(cos(lon) * cos(lat), sin(lat), sin(lon) * cos(lat));
    float r = length(p - c) / mix(0.1, 0.24, h.x);
    float ang = 4.2 * exp(-r * 1.4) * sign(lat);
    p = p * cos(ang) + cross(c, p) * sin(ang) + c * dot(c, p) * (1.0 - cos(ang));
    eye += exp(-r * r * 2.0) * 0.22 - exp(-r * r * 140.0) * 0.5;
  }
  vec3 q = p * vec3(1.0, 1.5, 1.0) * 1.7 + uSeed;
  vec3 w = fbm3(q * 1.3, 5);
  vec3 w2 = fbm3(q * 2.6 + w * 1.8, 5);
  float big = fbm(q + w * 1.5, 6);
  float fine = fbm(q * 5.0 + w2 * 3.2, 8);
  float puff = 1.0 - cells(q * 11.0 + w2 * 4.0).x;
  float bands = 0.10 * cos(p.y * 9.0) + 0.06 * abs(p.y);
  float d = big * 1.25 + fine * 0.75 + bands + eye + (puff - 0.5) * 0.14;
  float cover = smoothstep(0.52 - uLevel, 1.06 - uLevel, d);
  float wisps = smoothstep(0.02, 0.5, fbm(q * vec3(2.0, 7.0, 2.0) + w * 3.0, 7) + 0.1) * 0.24;
  gl_FragColor = vec4(clamp(max(cover, wisps * smoothstep(-0.25, 0.15, big)), 0.0, 1.0), d, 0.0, 1.0);
}`;

const SKY = /* glsl */ `
void main() {
  vec3 p = faceDir();
  vec3 axis = normalize(vec3(0.42, 0.86, -0.28));
  float lat = dot(p, axis);
  vec3 w = fbm3(p * 2.2 + uSeed, 6);
  float band = exp(-pow((lat + w.x * 0.22) * 3.6, 2.0));
  float core = exp(-pow(length(p - normalize(vec3(0.55, -0.05, -0.83))) * 1.25, 2.0));
  float dust = smoothstep(-0.12, 0.3, fbm(p * 4.6 + w * 1.7, 9)) ;
  float lanes = smoothstep(0.0, 0.32, fbm(p * vec3(5.0) + w * 2.4 + 30.0, 9) + 0.12 - abs(lat) * 0.7);
  vec3 c = vec3(0.0016, 0.0035, 0.0085);
  c += band * (0.35 + 0.9 * core) * dust * vec3(0.026, 0.040, 0.075);
  c += band * core * dust * vec3(0.12, 0.075, 0.04);
  c *= 1.0 - 0.82 * lanes * band;
  float neb = smoothstep(0.05, 0.5, fbm(p * 2.0 + w * 2.2 + 80.0, 9));
  c += neb * neb * vec3(0.01, 0.055, 0.11) * smoothstep(0.75, 0.1, abs(lat));
  c += smoothstep(0.14, 0.5, fbm(p * 2.7 + w * 2.0 + 140.0, 9)) * vec3(0.016, 0.008, 0.007) * (0.4 + band);
  gl_FragColor = vec4(c * vec3(0.78, 1.0, 1.3), 1.0);
}`;

const heightMain = (kind: WorldSpec["kind"]) =>
  `${HEAD}${HEIGHT[kind]}\nvoid main() { gl_FragColor = field(faceDir()); }`;

const colourMain = (kind: WorldSpec["kind"]) =>
  `${HEAD}${COLOUR[kind]}\nvoid main() { vec3 p = faceDir(); vec4 c = colour(p, textureLod(uHeight, p, 0.0)); gl_FragColor = vec4(sqrt(clamp(c.rgb, 0.0, 1.0)), c.a); }`;

/** Object-space normal from height differences, emission mask in alpha. */
const normalMain = (kind: WorldSpec["kind"]) => `${HEAD}${COLOUR[kind]}
float H(vec3 p) { float h = textureLod(uHeight, p, 0.0).x; ${kind === "TERRA" ? "return max(h, uLevel);" : "return h;"} }
void main() {
  vec3 p = faceDir();
  vec3 t = normalize(cross(abs(p.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), p));
  vec3 b = cross(p, t);
  float e = 2.0 / uSize;
  float dx = H(normalize(p + t * e)) - H(normalize(p - t * e));
  float dy = H(normalize(p + b * e)) - H(normalize(p - b * e));
  vec3 n = normalize(p - (t * dx + b * dy) * uRelief / (2.0 * e));
  gl_FragColor = vec4(n * 0.5 + 0.5, glow(p, textureLod(uHeight, p, 0.0)));
}`;

export interface BakedSurface {
  colour: THREE.CubeTexture;
  normal: THREE.CubeTexture;
  clouds: THREE.CubeTexture | null;
}

export class Baker {
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private targets: THREE.WebGLCubeRenderTarget[] = [];
  private disposed = false;

  constructor(private renderer: THREE.WebGLRenderer, private yieldFrame: () => Promise<void>) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(geo);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  private target(size: number, half: boolean, mips: boolean) {
    const rt = new THREE.WebGLCubeRenderTarget(size, {
      type: half ? THREE.HalfFloatType : THREE.UnsignedByteType,
      generateMipmaps: mips,
      minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      anisotropy: mips ? Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) : 1,
    });
    return rt;
  }

  /** Starts compiling straight away; call the result to draw all six faces. */
  private prepare(fragmentShader: string, uniforms: Record<string, unknown>, rt: THREE.WebGLCubeRenderTarget) {
    const { renderer } = this;
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      uniforms: Object.fromEntries(Object.entries({ uZero: 0, uFace: 0, uSize: rt.width, uHeight: null, ...uniforms }).map(([k, value]) => [k, { value }])),
    });
    // Compile against the real target (its colour space is part of the program key).
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(this.quad.geometry, material));
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(rt, 0);
    const ready = renderer.compileAsync(scene, this.camera);
    renderer.setRenderTarget(previous);

    return async () => {
      await ready;
      const mips = rt.texture.generateMipmaps;
      for (let face = 0; face < 6 && !this.disposed; face++) {
        this.quad.material = material;
        material.uniforms.uFace.value = face;
        rt.texture.generateMipmaps = mips && face === 5;
        const back = renderer.getRenderTarget();
        const auto = renderer.autoClear;
        renderer.autoClear = false;
        renderer.setRenderTarget(rt, face);
        renderer.render(this.scene, this.camera);
        renderer.setRenderTarget(back);
        renderer.autoClear = auto;
        await this.yieldFrame();
      }
      rt.texture.generateMipmaps = mips;
      material.dispose();
    };
  }

  private uniforms(spec: WorldSpec) {
    return {
      uSeed: spec.seed, uFreq: spec.frequency, uLevel: spec.level, uRelief: spec.relief,
      uPal: spec.palette.map((hex) => new THREE.Color(hex)),
    };
  }

  async surface(spec: WorldSpec, size: number): Promise<BakedSurface> {
    const height = this.target(size, true, false);
    const colour = this.target(size, false, true);
    const normal = this.target(size, false, true);
    const clouds = spec.clouds ? this.target(size, false, true) : null;
    this.targets.push(colour, normal);
    if (clouds) this.targets.push(clouds);

    const uniforms = this.uniforms(spec);
    const textured = { ...uniforms, uHeight: height.texture };
    const steps = [
      this.prepare(heightMain(spec.kind), uniforms, height),
      this.prepare(colourMain(spec.kind), textured, colour),
      this.prepare(normalMain(spec.kind), textured, normal),
    ];
    if (clouds) steps.push(this.prepare(HEAD + CLOUDS, { ...uniforms, uSeed: spec.clouds!.seed, uLevel: spec.clouds!.cover }, clouds));
    for (const step of steps) await step();
    height.dispose();
    return { colour: colour.texture, normal: normal.texture, clouds: clouds?.texture ?? null };
  }

  async sky(size: number) {
    const rt = this.target(size, true, false);
    this.targets.push(rt);
    await this.prepare(HEAD + SKY, { uSeed: 3.7, uFreq: 1, uLevel: 0, uRelief: 0, uPal: Array.from({ length: 6 }, () => new THREE.Color()) }, rt)();
    return rt.texture;
  }

  dispose() {
    this.disposed = true;
    this.targets.forEach((t) => t.dispose());
    this.quad.geometry.dispose();
  }
}
