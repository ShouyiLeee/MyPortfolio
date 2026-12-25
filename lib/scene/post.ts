import * as THREE from "three";

/** HDR render target -> mip-chain bloom -> one combined grading pass. */

const VERT = `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DOWN = /* glsl */ `
varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uFirst;
vec3 s(float x, float y) { return texture2D(uTex, vUv + uTexel * vec2(x, y)).rgb; }
vec3 k(vec3 c) { c = min(c, vec3(60.0)); return uFirst > 0.5 ? c / (1.0 + 0.25 * max(c.r, max(c.g, c.b))) : c; }
void main() {
  vec3 a = k(s(-1.0, -1.0)) + k(s(1.0, -1.0)) + k(s(-1.0, 1.0)) + k(s(1.0, 1.0));
  vec3 b = k(s(-2.0, -2.0)) + k(s(2.0, -2.0)) + k(s(-2.0, 2.0)) + k(s(2.0, 2.0));
  vec3 c = k(s(0.0, -2.0)) + k(s(-2.0, 0.0)) + k(s(2.0, 0.0)) + k(s(0.0, 2.0));
  vec3 o = a * 0.125 + b * 0.03125 + c * 0.0625 + k(s(0.0, 0.0)) * 0.125;
  if (uFirst > 0.5) { float l = max(o.r, max(o.g, o.b)); o *= smoothstep(0.35, 1.3, l); }
  gl_FragColor = vec4(o, 1.0);
}`;

const UP = /* glsl */ `
varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uWeight;
vec3 s(float x, float y) { return texture2D(uTex, vUv + uTexel * vec2(x, y)).rgb; }
void main() {
  vec3 o = s(0.0, 0.0) * 4.0 + (s(-1.0, 0.0) + s(1.0, 0.0) + s(0.0, -1.0) + s(0.0, 1.0)) * 2.0
    + s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0);
  gl_FragColor = vec4(o / 16.0 * uWeight, 1.0);
}`;

const FINAL = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTex, uBloom;
uniform vec2 uRes, uSunPos;
uniform float uTime, uExposure, uWarp, uSunVis, uFade, uBloomGain;
vec3 aces(vec3 c) {
  c = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ring(vec2 p, float r, float w) { return smoothstep(w, 0.0, abs(length(p) - r)); }
#ifdef FXAA
vec3 tm(vec2 uv) { vec3 c = texture2D(uTex, uv).rgb; return c / (1.0 + max(c.r, max(c.g, c.b))); }
float luma(vec3 c) { return sqrt(dot(c, vec3(0.299, 0.587, 0.114))); }
vec3 smoothed(vec2 uv) {
  vec2 px = 1.0 / uRes;
  vec3 m = tm(uv);
  float lm = luma(m), nw = luma(tm(uv + px * vec2(-1.0, -1.0))), ne = luma(tm(uv + px * vec2(1.0, -1.0)));
  float sw = luma(tm(uv + px * vec2(-1.0, 1.0))), se = luma(tm(uv + px * vec2(1.0, 1.0)));
  float lo = min(lm, min(min(nw, ne), min(sw, se))), hi = max(lm, max(max(nw, ne), max(sw, se)));
  if (hi - lo > max(0.04, hi * 0.12)) {
    vec2 d = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
    float k = 1.0 / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * 0.03, 0.008));
    d = clamp(d * k, -8.0, 8.0) * px;
    vec3 a = 0.5 * (tm(uv + d * -0.1667) + tm(uv + d * 0.1667));
    vec3 b = a * 0.5 + 0.25 * (tm(uv + d * -0.5) + tm(uv + d * 0.5));
    float lb = luma(b);
    m = lb < lo || lb > hi ? a : b;
  }
  return m / max(1.0 - max(m.r, max(m.g, m.b)), 0.004);
}
#endif
void main() {
  vec2 c = vUv - 0.5;
  float r2 = dot(c, c);
  vec3 col;
  if (uWarp > 0.02) {
    /* Radial motion blur with split colour while the ship is at speed */
    col = vec3(0.0);
    float j = hash(gl_FragCoord.xy + uTime);
    for (int i = 0; i < 10; i++) {
      float f = (float(i) + j) / 10.0;
      vec2 o = c * (1.0 - f * uWarp * 0.055);
      vec2 ca = c * r2 * uWarp * 0.018;
      col += vec3(texture2D(uTex, 0.5 + o + ca).r, texture2D(uTex, 0.5 + o).g, texture2D(uTex, 0.5 + o - ca).b);
    }
    col /= 10.0;
  } else {
    #ifdef FXAA
    col = smoothed(vUv);
    #else
    vec2 ca = c * r2 * 0.004;
    col = vec3(texture2D(uTex, vUv + ca).r, texture2D(uTex, vUv).g, texture2D(uTex, vUv - ca).b);
    #endif
  }
  col += texture2D(uBloom, vUv).rgb * uBloomGain;

  if (uSunVis > 0.001) {
    float asp = uRes.x / uRes.y;
    vec2 s = uSunPos, p = vUv * 2.0 - 1.0;
    vec2 d = (p - s) * vec2(asp, 1.0);
    vec3 f = vec3(0.22, 0.5, 1.0) * exp(-abs(d.y) * 120.0) * exp(-abs(d.x) * 1.7) * 0.32;
    f += vec3(1.0, 0.7, 0.4) * exp(-length(d) * 3.2) * 0.14;
    vec2 q = p * vec2(asp, 1.0), g = s * vec2(asp, 1.0);
    f += vec3(0.10, 0.4, 0.5) * smoothstep(0.17, 0.12, length(q + g * 0.42)) * 0.022;
    f += vec3(0.5, 0.3, 0.12) * smoothstep(0.08, 0.05, length(q + g * 0.75)) * 0.035;
    f += vec3(0.15, 0.25, 0.6) * ring(q + g * 1.15, 0.34, 0.035) * 0.02;
    f += vec3(0.4, 0.5, 0.2) * smoothstep(0.045, 0.03, length(q - g * 0.35)) * 0.03;
    col += f * uSunVis;
  }

  col *= uExposure * (1.0 - r2 * 0.75);
  col = aces(col * 1.12);
  /* Cool shadows, warm highlights */
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, col * mix(vec3(0.93, 1.0, 1.1), vec3(1.04, 1.0, 0.95), smoothstep(0.0, 0.55, l)), 0.7);
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  float n = hash(gl_FragCoord.xy + fract(uTime) * 531.0) - 0.5;
  col += n * mix(0.018, 0.012, l);
  gl_FragColor = vec4(col * uFade, 1.0);
}`;

export class Post {
  readonly main: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private quad: THREE.Mesh;
  private down: THREE.ShaderMaterial;
  private up: THREE.ShaderMaterial;
  readonly final: THREE.ShaderMaterial;

  constructor(private renderer: THREE.WebGLRenderer, samples: number, private levels: number) {
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
    for (let i = 0; i < levels; i++) {
      this.mips.push(new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false }));
    }
    const make = (fragmentShader: string, uniforms: Record<string, unknown>, additive = false) => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false,
      uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
      ...(additive && { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }),
    });
    this.down = make(DOWN, { uTex: null, uTexel: new THREE.Vector2(), uFirst: 0 });
    this.up = make(UP, { uTex: null, uTexel: new THREE.Vector2(), uWeight: 1 }, true);
    this.final = make(FINAL, {
      uTex: this.main.texture, uBloom: this.mips[0].texture, uRes: new THREE.Vector2(), uSunPos: new THREE.Vector2(),
      uTime: 0, uExposure: 1, uWarp: 0, uSunVis: 0, uFade: 1, uBloomGain: 0.16,
    });
    if (!samples) this.final.defines.FXAA = "";
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(geo, this.final);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  resize(w: number, h: number) {
    this.main.setSize(w, h);
    this.final.uniforms.uRes.value.set(w, h);
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }

  private pass(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  render() {
    const { renderer, mips } = this;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    let source = this.main;
    mips.forEach((mip, i) => {
      const u = this.down.uniforms;
      u.uTex.value = source.texture;
      u.uTexel.value.set(1 / source.width, 1 / source.height);
      u.uFirst.value = i === 0 ? 1 : 0;
      this.pass(this.down, mip);
      source = mip;
    });
    for (let i = this.levels - 1; i > 0; i--) {
      const u = this.up.uniforms;
      u.uTex.value = mips[i].texture;
      u.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height);
      u.uWeight.value = 0.9;
      this.pass(this.up, mips[i - 1]);
    }
    this.pass(this.final, null);
    renderer.autoClear = auto;
  }

  dispose() {
    [this.main, ...this.mips, this.down, this.up, this.final, this.quad.geometry].forEach((d) => d.dispose());
  }
}
