import * as THREE from "three";
import { NOISE } from "./glsl";

/** Nebula cube, point stars, sun disc, speed streaks and the black hole. */

const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

export class DeepSpace {
  readonly group = new THREE.Group();
  readonly sun: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private sky: THREE.ShaderMaterial;
  private stars: THREE.ShaderMaterial;
  private streaks: THREE.ShaderMaterial;
  private streakMesh: THREE.LineSegments;
  private disposables: { dispose(): void }[] = [];

  constructor(starCount: number, dustCount: number) {
    this.sky = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthTest: false, depthWrite: false,
      uniforms: { uSky: { value: null }, uGain: { value: 0 } },
      vertexShader: `varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position * 500.0, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `varying vec3 vD; uniform samplerCube uSky; uniform float uGain; void main() { gl_FragColor = vec4(textureCube(uSky, normalize(vD)).rgb * uGain, 1.0); }`,
    });
    const skyMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), this.sky);
    skyMesh.renderOrder = -10;
    skyMesh.frustumCulled = false;

    const rnd = seeded(77);
    const pos = new Float32Array(starCount * 3), info = new Float32Array(starCount * 2);
    const axis = new THREE.Vector3(0.42, 0.86, -0.28).normalize();
    const v = new THREE.Vector3();
    for (let i = 0; i < starCount; i++) {
      do {
        v.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1);
      } while (v.lengthSq() > 1 || v.lengthSq() < 0.01);
      v.normalize();
      // Most stars gather along the galactic plane.
      if (rnd() < 0.55) v.addScaledVector(axis, -v.dot(axis) * (0.55 + 0.4 * rnd())).normalize();
      v.toArray(pos, i * 3);
      info[i * 2] = Math.pow(rnd(), 9);
      info[i * 2 + 1] = rnd();
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute("info", new THREE.BufferAttribute(info, 2));
    this.stars = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uScale: { value: 1 }, uGain: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec2 info; uniform float uTime, uScale, uGain; varying vec3 vC;
        void main() {
          vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position * 500.0, 1.0);
          gl_Position = p.xyww;
          float tw = 0.82 + 0.18 * sin(uTime * (1.0 + info.y * 3.0) + info.y * 60.0);
          float size = mix(1.15, 4.4, info.x) * uScale;
          gl_PointSize = size;
          vec3 warm = vec3(1.0, 0.72, 0.45), cool = vec3(0.6, 0.78, 1.0);
          vec3 tint = info.y < 0.5 ? mix(warm, vec3(1.0), info.y * 2.0) : mix(vec3(1.0), cool, info.y * 2.0 - 1.0);
          vC = tint * mix(0.14, 5.0, info.x) * tw * uGain;
        }`,
      fragmentShader: `varying vec3 vC; void main() { vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(d)); gl_FragColor = vec4(vC * a * a, 1.0); }`,
    });
    const starMesh = new THREE.Points(starGeo, this.stars);
    starMesh.frustumCulled = false;
    starMesh.renderOrder = -9;

    this.sun = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uGain: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vUv; uniform float uGain;
          void main() {
            float r = length(vUv);
            float edge = smoothstep(1.0, 0.7, r);
            vec3 core = vec3(1.0, 0.92, 0.74) * 46.0 * smoothstep(0.062, 0.05, r);
            vec3 glow = vec3(1.0, 0.72, 0.38) * (0.020 / (r * r + 0.012) - 0.02) * 0.62;
            gl_FragColor = vec4((core + max(glow, 0.0)) * edge * uGain, 1.0);
          }`,
      }),
    );
    this.sun.renderOrder = 1;
    this.sun.frustumCulled = false;

    // Dust streaks: a box of particles that wraps around the camera.
    const seg = new Float32Array(dustCount * 6), end = new Float32Array(dustCount * 2);
    for (let i = 0; i < dustCount; i++) {
      const p = [rnd(), rnd(), rnd()];
      seg.set([...p, ...p], i * 6);
      end.set([0, 1], i * 2);
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(seg, 3));
    dustGeo.setAttribute("tail", new THREE.BufferAttribute(end, 1));
    this.streaks = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uSpeed: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float tail; uniform vec3 uCam, uVel; uniform float uSpeed; varying float vA;
        const float B = 70.0;
        void main() {
          vec3 p = mod(position * B - uCam, B) - B * 0.5;
          float d = length(p);
          vA = smoothstep(B * 0.5, B * 0.2, d) * smoothstep(1.5, 6.0, d) * uSpeed * (1.0 - tail);
          p += uVel * tail;
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0);
        }`,
      fragmentShader: `varying float vA; void main() { gl_FragColor = vec4(vec3(0.55, 0.8, 1.0) * vA, 1.0); }`,
    });
    this.streakMesh = new THREE.LineSegments(dustGeo, this.streaks);
    this.streakMesh.frustumCulled = false;

    this.group.add(skyMesh, starMesh, this.sun, this.streakMesh);
    this.disposables.push(skyMesh.geometry, this.sky, starGeo, this.stars, this.sun.geometry, this.sun.material, dustGeo, this.streaks);
  }

  setSky(texture: THREE.CubeTexture) {
    this.sky.uniforms.uSky.value = texture;
  }

  update(time: number, camera: THREE.Camera, sunDir: THREE.Vector3, velocity: THREE.Vector3, gain: number, pointScale: number, sunGain: number) {
    this.stars.uniforms.uTime.value = time;
    this.stars.uniforms.uScale.value = pointScale;
    this.stars.uniforms.uGain.value = gain;
    this.sky.uniforms.uGain.value = gain;
    this.sun.material.uniforms.uGain.value = sunGain;
    this.sun.visible = sunGain > 0.001;
    this.sun.position.copy(camera.position).addScaledVector(sunDir, 1500);
    this.sun.quaternion.copy(camera.quaternion);
    this.sun.scale.setScalar(900);
    const speed = velocity.length();
    this.streakMesh.visible = speed > 0.02;
    this.streaks.uniforms.uCam.value.copy(camera.position);
    this.streaks.uniforms.uVel.value.copy(velocity).multiplyScalar(1.6);
    this.streaks.uniforms.uSpeed.value = Math.min(1.2, speed * 0.5);
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
  }
}

const HOLE_FRAG = /* glsl */ `
precision highp float; precision highp int;
varying vec3 vWorld; varying vec2 vQ;
uniform vec3 uCenter, uAxis;
uniform float uRs, uTime, uReveal, uFlare;
uniform samplerCube uSky;
${NOISE}
vec3 starlight(vec3 d) {
  vec3 p = d * 90.0, i = floor(p), h = hash33(i);
  float s = smoothstep(0.16, 0.0, length(p - i - 0.25 - h * 0.5)) * step(0.955, h.x);
  return mix(vec3(1.0, 0.75, 0.5), vec3(0.65, 0.8, 1.0), h.y) * s * (0.3 + 4.0 * h.z * h.z * h.z);
}
vec3 heat(float t) { return mix(vec3(1.0, 0.22, 0.04), mix(vec3(1.0, 0.62, 0.26), vec3(0.95, 0.95, 1.0), smoothstep(0.55, 1.0, t)), smoothstep(0.05, 0.6, t)); }
void main() {
  vec3 ro = (cameraPosition - uCenter) / uRs;
  vec3 rd = normalize(vWorld - cameraPosition);
  /* Start where gravity begins to matter */
  float b = dot(ro, rd);
  float R = 14.0;
  float disc = b * b - dot(ro, ro) + R * R;
  if (disc < 0.0) discard;
  vec3 p = ro + rd * max(-b - sqrt(disc), 0.0);
  vec3 v = rd;
  vec3 h = cross(p, v);
  float h2 = dot(h, h);
  vec3 u1 = normalize(cross(uAxis, vec3(0.0, 0.0, 1.0)));
  vec3 u2 = cross(uAxis, u1);
  vec3 col = vec3(0.0);
  float through = 1.0;
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  bool fell = false;
  int order = 0;
  float side = dot(p, uAxis);
  for (int i = 0; i < STEPS + uZero; i++) {
    float r2 = dot(p, p), r = sqrt(r2);
    if (r < 1.0) { fell = true; break; }
    if (r > R + 0.5 && dot(p, v) > 0.0) break;
    float dt = clamp((r - 0.85) * mix(0.085, 0.17, smoothstep(2.0, 6.0, r)), 0.025, 1.3) * STEP_SCALE;
    if (i == 0) dt *= jitter;
    v += -1.5 * h2 * p / (r2 * r2 * r) * dt;
    vec3 q = p + v * dt;
    float ns = dot(q, uAxis);
    /* Images past the second are sub-pixel rings that only alias */
    if (ns * side < 0.0 && ++order < 3) {
      vec3 c = mix(p, q, side / (side - ns));
      float cr = length(c);
      if (cr > 2.4 && cr < 9.5) {
        float x = (cr - 2.4) / 7.1;
        float ang = atan(dot(c, u2), dot(c, u1));
        float w = 1.9 / pow(cr, 1.5);
        /* Two phases cross-faded so the shear never winds up */
        float T = 26.0, f0 = fract(uTime / T), f1 = fract(uTime / T + 0.5);
        float a0 = ang - w * f0 * T, a1 = ang - w * f1 * T;
        float n0 = fbm(vec3(cos(a0) * 1.7, sin(a0) * 1.7, cr * 2.1) * 1.4 + vec3(0.0, 0.0, 3.0), 5);
        float n1 = fbm(vec3(cos(a1) * 1.7, sin(a1) * 1.7, cr * 2.1) * 1.4 + vec3(9.0), 5);
        float n = mix(n1, n0, 1.0 - abs(f0 * 2.0 - 1.0));
        float rings = 0.5 + 0.5 * gnoise(vec3(cr * 5.5, 1.5, 0.5)) + 0.3 * gnoise(vec3(cr * 17.0, 4.5, 0.5));
        float dens = smoothstep(0.0, 0.05, x) * pow(1.0 - x, 1.7) * clamp(0.62 + n * 1.7, 0.0, 1.6) * (0.45 + rings);
        vec3 orbit = normalize(cross(uAxis, c)) * (0.78 / sqrt(max(cr - 1.0, 0.4)));
        float dop = sqrt(1.0 - dot(orbit, orbit)) / (1.0 + dot(orbit, normalize(v)));
        float t = clamp(pow(1.0 - x, 2.2) * 0.75 * dop, 0.0, 1.2);
        vec3 em = heat(t) * dens * pow(dop, 2.8) * (0.55 + 5.5 * pow(1.0 - x, 5.0));
        col += through * em * (1.25 + uFlare * (0.15 + 1.1 * exp(-pow((x - (1.0 - uFlare)) * 5.0, 2.0))));
        through *= 1.0 - clamp(dens * 0.75, 0.0, 0.94);
      }
    }
    side = ns;
    p = q;
    if (through < 0.02) break;
  }
  if (!fell) {
    vec3 d = normalize(v);
    col += through * (textureCube(uSky, d).rgb + starlight(d));
  }
  float edge = smoothstep(1.0, 0.72, length(vQ));
  gl_FragColor = vec4(col, 1.0) * edge * uReveal;
}`;

/**
 * Light bending is the most expensive shader here, and its result is soft, so
 * it renders to a smaller buffer that a plain quad then places in the scene.
 */
export class BlackHole {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private tracer: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private scene = new THREE.Scene();
  private buffer = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  private reveal = 0;
  private momentum = new THREE.Vector2();

  constructor(readonly rs: number, steps: number, private scale: number) {
    const plane = new THREE.PlaneGeometry(2, 2);
    const blend = {
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    } as const;
    this.tracer = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      ...blend,
      depthTest: false,
      defines: { STEPS: steps, STEP_SCALE: (150 / steps).toFixed(2) },
      uniforms: {
        uZero: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uAxis: { value: new THREE.Vector3(0.26, 0.93, 0.27).normalize() },
        uRs: { value: rs }, uTime: { value: 0 }, uSky: { value: null }, uReveal: { value: 0 }, uFlare: { value: 0 },
      },
      vertexShader: `varying vec3 vWorld; varying vec2 vQ; void main() { vQ = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: HOLE_FRAG,
    }));
    this.scene.add(this.tracer);
    this.mesh = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      ...blend,
      uniforms: { uTex: { value: this.buffer.texture } },
      vertexShader: `varying vec4 vP; void main() { vP = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = vP; }`,
      fragmentShader: `varying vec4 vP; uniform sampler2D uTex; void main() { gl_FragColor = texture2D(uTex, vP.xy / vP.w * 0.5 + 0.5); }`,
    }));
    this.mesh.scale.setScalar(rs * 13);
    this.mesh.visible = false;
    this.mesh.renderOrder = 1;
  }

  setSky(texture: THREE.CubeTexture) {
    this.tracer.material.uniforms.uSky.value = texture;
  }

  /** Tips the accretion disc about the camera's axes. */
  turn(x: number, y: number, camera: THREE.Camera) {
    const axis = this.tracer.material.uniforms.uAxis.value as THREE.Vector3;
    axis.applyAxisAngle(TURN.set(0, 0, 1).applyQuaternion(camera.quaternion), -x * 0.6);
    axis.applyAxisAngle(TURN.set(1, 0, 0).applyQuaternion(camera.quaternion), y * 0.6).normalize();
  }

  fling(x: number, y: number) {
    this.momentum.set(x, y).clampLength(0, 3);
  }

  flare() {
    this.tracer.material.uniforms.uFlare.value = 1;
  }

  resize(w: number, h: number) {
    this.buffer.setSize(Math.max(2, Math.round(w * this.scale)), Math.max(2, Math.round(h * this.scale)));
  }

  compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    renderer.setRenderTarget(this.buffer);
    const ready = renderer.compileAsync(this.scene, camera);
    renderer.setRenderTarget(null);
    return ready;
  }

  render(renderer: THREE.WebGLRenderer, camera: THREE.Camera, dt: number, time: number) {
    this.reveal = Math.min(1, this.reveal + dt);
    if (this.momentum.lengthSq() > 1e-5) {
      this.turn(this.momentum.x * dt, this.momentum.y * dt, camera);
      this.momentum.multiplyScalar(Math.exp(-dt * 2.4));
    }
    this.mesh.lookAt(camera.position);
    this.tracer.position.copy(this.mesh.position);
    this.tracer.quaternion.copy(this.mesh.quaternion);
    this.tracer.scale.copy(this.mesh.scale);
    const u = this.tracer.material.uniforms;
    u.uReveal.value = this.reveal;
    u.uFlare.value = Math.max(0, u.uFlare.value - dt / 1.6);
    u.uTime.value = time;
    u.uCenter.value.copy(this.mesh.position);
    renderer.setRenderTarget(this.buffer);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.scene, camera);
    renderer.setClearColor(0x000000, 1);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.tracer.material.dispose();
    this.buffer.dispose();
  }
}

const TURN = new THREE.Vector3();
