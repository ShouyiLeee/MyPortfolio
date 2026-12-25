import * as THREE from "three";
import type { BakedSurface } from "./baker";
import { CHAPMAN, RING, SPHERE } from "./glsl";
import type { WorldSpec } from "./worlds";

const SURFACE_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const SURFACE_FRAG = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform vec3 uCenter, uSun, uSunColour, uAmbient, uEmission, uCloudTint, uScatter;
uniform float uRadius, uCloudSpin, uNight, uH, uDensity, uReveal;
uniform mat3 uSpin;
uniform vec3 uAxis, uPulseDir, uPulseColour;
uniform float uPulse;
uniform vec2 uRing;
uniform samplerCube uColour, uNormal, uClouds;
${SPHERE}${CHAPMAN}${RING}
vec3 spin(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 G = normalize(vWorld - uCenter);
  vec3 d = G * uSpin;                       /* transpose(uSpin) * G */
  vec4 tex = textureCube(uColour, d);
  vec4 nt = textureCube(uNormal, d);
  vec3 albedo = tex.rgb * tex.rgb;
  vec3 N = normalize(uSpin * (nt.rgb * 2.0 - 1.0));
  float mu = dot(G, uSun);
  float smooth_ = tex.a;

  vec3 light = uSunColour;
  #ifdef ATMOSPHERE
    light *= exp(-uScatter * uDensity * uH * chapman(1.0 / uH, 0.0, mu));
  #endif

  float ndl = max(dot(N, uSun), 0.0) * smoothstep(-0.12, 0.08, mu);
  #ifdef GASEOUS
    ndl = pow(clamp(mu * 0.94 + 0.06, 0.0, 1.0), 0.85) * mix(1.0, 0.75 + 0.5 * dot(N - G, uSun), 0.6);
  #endif

  float shade = 1.0;
  #ifdef RINGS
    float t = dot(uCenter - vWorld, uAxis) / dot(uSun, uAxis);
    if (t > 0.0) {
      float r = length(vWorld + uSun * t - uCenter) / uRadius;
      shade = 1.0 - 0.88 * ringDensity((r - uRing.x) / (uRing.y - uRing.x));
    }
  #endif

  vec3 col = albedo * light * ndl * shade;

  /* Water and ice glint */
  vec3 Hv = normalize(V + uSun);
  float a = mix(0.55, 0.36, smooth_); a *= a;
  float nh = max(dot(N, Hv), 0.0);
  float D = a * a / (3.14159 * pow(nh * nh * (a * a - 1.0) + 1.0, 2.0));
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(V, Hv), 0.0), 5.0);
  col += light * D * F * ndl * smooth_ * shade * 1.15;

  col += albedo * uAmbient * (0.6 + 0.4 * dot(N, V));

  float night = mix(1.0, smoothstep(0.08, -0.14, mu), uNight);
  vec3 emission = uEmission * nt.a * nt.a * night;

  #ifdef CLOUDS
    vec3 axisSun = normalize(uSun - G * mu + 1e-4);
    vec3 cd = spin(d, vec3(0.0, 1.0, 0.0), uCloudSpin);
    vec3 sd = spin(normalize(G + axisSun * 0.007 * clamp(1.0 / max(mu, 0.15), 1.0, 4.0)) * uSpin, vec3(0.0, 1.0, 0.0), uCloudSpin);
    float cloud = textureCube(uClouds, cd).r;
    float shadow = textureCube(uClouds, sd, 1.5).r;
    col *= 1.0 - 0.72 * shadow;
    /* Relief: thicker towards the sun means this side is shaded. */
    float lit = clamp(1.0 + (cloud - textureCube(uClouds, spin(normalize(G + axisSun * 0.0035) * uSpin, vec3(0.0, 1.0, 0.0), uCloudSpin)).r) * 2.4, 0.35, 1.5);
    vec3 cloudCol = uCloudTint * light * pow(clamp(mu * 0.95 + 0.05, 0.0, 1.0), 0.8) * lit * 0.5 + uCloudTint * uAmbient;
    float cover = cloud * (0.35 + 0.65 * cloud);
    col = mix(col, cloudCol, cover);
    emission *= 1.0 - 0.85 * cloud;
  #endif

  col += emission;

  /* Scan wave spreading from where the visitor clicked */
  if (uPulse > 0.0) {
    float front = uPulse * 3.3;
    float away = acos(clamp(dot(d, uPulseDir), -1.0, 1.0)) - front;
    float wave = exp(-away * away * 700.0) + 0.35 * exp(away * 5.0) * step(away, 0.0);
    col += uPulseColour * wave * pow(1.0 - uPulse, 1.2) * (0.4 + 1.6 * dot(albedo, vec3(0.4)));
  }
  gl_FragColor = vec4(col * uReveal, 1.0);
}`;

const ATMO_FRAG = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform vec3 uCenter, uSun, uSunColour, uScatter;
uniform float uRadius, uH, uDensity, uHaze, uTop, uReveal;
uniform int uZero;
${SPHERE}${CHAPMAN}
void main() {
  vec3 ro = (cameraPosition - uCenter) / uRadius;
  vec3 rd = normalize(vWorld - cameraPosition);
  vec2 hit = raySphere(ro, rd, uTop);
  if (hit.y < 0.0) discard;
  float t0 = max(hit.x, 0.0), t1 = hit.y;
  vec2 ground = raySphere(ro, rd, 1.0);
  if (ground.x > 0.0 && ground.x < 1e8) t1 = min(t1, ground.x);
  float X = 1.0 / uH;
  float dt = (t1 - t0) / float(STEPS);
  float depth = 0.0;
  vec3 sum = vec3(0.0), sumMie = vec3(0.0);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < STEPS + uZero; i++) {
    vec3 p = ro + rd * (t0 + dt * (float(i) + jitter));
    float r = length(p);
    float h = max(r - 1.0, 0.0) / uH;
    float rho = exp(-h) * dt;
    depth += rho;
    float toSun = chapman(X, h, dot(p / r, uSun)) * uH;
    vec3 tr = exp(-uDensity * (uScatter + 0.06 * uHaze) * (toSun + depth));
    sum += rho * tr;
    sumMie += rho * tr;
  }
  float c = dot(rd, uSun);
  float phaseR = 0.0597 * (1.0 + c * c);
  float g = 0.76;
  float phaseM = 0.0796 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5);
  vec3 col = uSunColour * uDensity * (sum * uScatter * phaseR + sumMie * 0.12 * uHaze * phaseM) * 3.4;
  float alpha = 1.0 - exp(-uDensity * dot(uScatter, vec3(0.333)) * depth);
  gl_FragColor = vec4(col, alpha * 0.9) * uReveal;
}`;

const RING_VERT = /* glsl */ `
varying vec3 vWorld; varying vec3 vLocal;
void main() { vLocal = position; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const RING_FRAG = /* glsl */ `
precision highp float;
varying vec3 vWorld; varying vec3 vLocal;
uniform vec3 uCenter, uSun, uSunColour, uAxis;
uniform float uRadius, uReveal, uBand, uBandGain;
uniform vec2 uRing;
${SPHERE}${RING}
void main() {
  float r = length(vLocal);
  float t = (r - uRing.x) / (uRing.y - uRing.x);
  float d = ringDensity(t);
  if (d < 0.003) discard;
  vec3 V = normalize(vWorld - cameraPosition);
  vec3 p = (vWorld - uCenter) / uRadius;
  /* Planet shadow with a soft penumbra */
  float along = dot(p, uSun);
  float miss = length(p - uSun * along);
  float shadow = along < 0.0 ? smoothstep(0.975, 1.03, miss) : 1.0;
  float grain = 0.86 + 0.28 * rhash(floor(r * 900.0) + floor(atan(vLocal.z, vLocal.x) * 60.0) * 0.17);
  float fwd = pow(max(dot(V, uSun), 0.0), 6.0) * 1.8;
  float same = step(0.0, dot(uSun, uAxis) * dot(-V, uAxis));
  float lit = mix(0.42 * (1.0 - d * 0.6), 0.95, same) + fwd * (1.0 - d * 0.55);
  vec3 tint = mix(vec3(0.80, 0.62, 0.43), vec3(0.93, 0.87, 0.76), smoothstep(0.1, 0.8, rnoise(t * 22.0 + 4.0)));
  tint = mix(tint, vec3(0.55, 0.6, 0.66), smoothstep(0.66, 0.9, t) * 0.6);
  vec3 col = tint * uSunColour * 0.34 * lit * grain * shadow + tint * 0.004;
  float a = clamp(d * 1.05, 0.0, 0.97);
  /* One of six bands lights up with the matching skill group */
  float band = smoothstep(0.085, 0.06, abs(t - uBand)) * uBandGain;
  col = col * (1.0 - 0.55 * uBandGain) + vec3(1.0, 0.56, 0.02) * band * (0.35 + 0.65 * d) * grain * 2.8;
  gl_FragColor = vec4(col * a, a) * uReveal;
}`;

export class Planet {
  readonly group = new THREE.Group();
  readonly spec: WorldSpec;
  private surface: THREE.ShaderMaterial;
  private materials: THREE.ShaderMaterial[] = [];
  private uniforms;
  private baseTilt: THREE.Quaternion;
  private spinQuat = new THREE.Quaternion();
  private geometries: THREE.BufferGeometry[] = [];
  private angle = 0;
  private reveal = 0;
  private turned = new THREE.Quaternion();
  private momentum = new THREE.Vector2();
  private bandTarget = -1;
  ready = false;

  constructor(spec: WorldSpec, radius: number, steps: number, startAngle = 0) {
    this.spec = spec;
    this.angle = startAngle;
    this.baseTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(...spec.tilt));
    const atmo = spec.atmosphere;
    const top = atmo ? 1 + atmo.height * 7 : 1;
    this.uniforms = {
      uCenter: { value: this.group.position },
      uZero: { value: 0 },
      uSun: { value: new THREE.Vector3(0, 0, 1) },
      uSunColour: { value: new THREE.Color(1, 0.95, 0.88).multiplyScalar(2.9) },
      uAmbient: { value: new THREE.Color(0.004, 0.006, 0.011) },
      uRadius: { value: radius },
      uReveal: { value: 0 },
      uPulse: { value: 0 },
      uPulseDir: { value: new THREE.Vector3(0, 1, 0) },
      uPulseColour: { value: new THREE.Color(0.35, 0.8, 1).multiplyScalar(2.2) },
      uBand: { value: 0.5 },
      uBandGain: { value: 0 },
      uScatter: { value: new THREE.Vector3(...(atmo?.scatter ?? [0, 0, 0])) },
      uH: { value: atmo?.height ?? 0.01 },
      uDensity: { value: atmo?.density ?? 0 },
      uHaze: { value: atmo?.haze ?? 0 },
      uTop: { value: top },
      uAxis: { value: new THREE.Vector3(0, 1, 0).applyQuaternion(this.baseTilt) },
      uRing: { value: new THREE.Vector2(spec.rings?.inner ?? 0, spec.rings?.outer ?? 0) },
      uSpin: { value: new THREE.Matrix3() },
      uColour: { value: null as THREE.CubeTexture | null },
      uNormal: { value: null as THREE.CubeTexture | null },
      uClouds: { value: null as THREE.CubeTexture | null },
      uCloudTint: { value: new THREE.Color(spec.clouds?.tint ?? "#fff") },
      uCloudSpin: { value: 0 },
      uEmission: { value: new THREE.Color(spec.emission?.color ?? "#000").multiplyScalar(spec.emission?.strength ?? 0) },
      uNight: { value: spec.emission?.nightOnly ? 1 : 0 },
    };

    this.surface = new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT,
      fragmentShader: SURFACE_FRAG,
      uniforms: this.uniforms,
      defines: {
        ...(atmo && { ATMOSPHERE: "" }),
        ...(spec.clouds && { CLOUDS: "" }),
        ...(spec.rings && { RINGS: "" }),
        ...(spec.kind === "GAS" && { GASEOUS: "" }),
      },
    });
    const sphere = new THREE.SphereGeometry(radius, 144, 96);
    this.geometries.push(sphere);
    this.materials.push(this.surface);
    const body = new THREE.Mesh(sphere, this.surface);
    this.group.add(body);

    if (atmo) {
      const shell = new THREE.SphereGeometry(radius * top * 1.004, 96, 64);
      const material = new THREE.ShaderMaterial({
        vertexShader: SURFACE_VERT,
        fragmentShader: ATMO_FRAG,
        uniforms: this.uniforms,
        defines: { STEPS: steps },
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      });
      const mesh = new THREE.Mesh(shell, material);
      mesh.renderOrder = 2;
      this.geometries.push(shell);
      this.materials.push(material);
      this.group.add(mesh);
    }

    if (spec.rings) {
      const { inner, outer } = spec.rings;
      const geo = new THREE.RingGeometry(inner, outer, 256, 1).rotateX(-Math.PI / 2);
      const material = new THREE.ShaderMaterial({
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      });
      const mesh = new THREE.Mesh(geo, material);
      mesh.scale.setScalar(radius);
      mesh.quaternion.copy(this.baseTilt);
      mesh.renderOrder = 3;
      this.geometries.push(geo);
      this.materials.push(material);
      this.group.add(mesh);
    }
    this.group.visible = false;
  }

  apply(baked: BakedSurface) {
    this.uniforms.uColour.value = baked.colour;
    this.uniforms.uNormal.value = baked.normal;
    this.uniforms.uClouds.value = baked.clouds;
    this.ready = true;
  }

  setAmbient(r: number, g: number, b: number) {
    this.uniforms.uAmbient.value.setRGB(r, g, b);
  }

  get radius() {
    return this.uniforms.uRadius.value;
  }

  /** Turns the globe about the camera's axes. Ringed worlds only spin, so bands stay in the ring plane. */
  turn(x: number, y: number, camera: THREE.Camera) {
    if (this.spec.rings) {
      this.angle += x;
      return;
    }
    this.turned.premultiply(ROT.setFromAxisAngle(AXIS.set(0, 1, 0).applyQuaternion(camera.quaternion), x));
    this.turned.premultiply(ROT.setFromAxisAngle(AXIS.set(1, 0, 0).applyQuaternion(camera.quaternion), y)).normalize();
  }

  /** Radians per second left over when the visitor lets go. */
  fling(x: number, y: number) {
    this.momentum.set(x, y).clampLength(0, 7);
  }

  /** point: world position on the surface. */
  pulse(point: THREE.Vector3) {
    this.uniforms.uPulseDir.value.copy(point).sub(this.group.position).normalize().applyQuaternion(ROT.copy(this.spinQuat).invert());
    this.uniforms.uPulse.value = 0.001;
  }

  /** index 0..5, or -1 for none. */
  highlightBand(index: number) {
    this.bandTarget = index;
  }

  update(dt: number, sun: THREE.Vector3, camera: THREE.Camera) {
    if (this.momentum.lengthSq() > 1e-5) {
      this.turn(this.momentum.x * dt, this.momentum.y * dt, camera);
      this.momentum.multiplyScalar(Math.exp(-dt * 1.7));
    }
    const u = this.uniforms;
    if (u.uPulse.value > 0) u.uPulse.value = u.uPulse.value + dt / 2.4 >= 1 ? 0 : u.uPulse.value + dt / 2.4;
    const ease = 1 - Math.exp(-dt * 9);
    if (this.bandTarget >= 0) u.uBand.value += (0.17 + this.bandTarget * 0.15 - u.uBand.value) * ease;
    u.uBandGain.value += ((this.bandTarget >= 0 ? 1 : 0) - u.uBandGain.value) * ease;
    this.reveal = Math.min(1, this.reveal + dt * 1.4);
    this.uniforms.uReveal.value = this.reveal;
    this.uniforms.uSun.value.copy(sun);
    this.angle += dt * this.spec.spin;
    this.uniforms.uCloudSpin.value = -this.angle * 0.35;
    this.spinQuat.setFromAxisAngle(UP, this.angle).premultiply(this.baseTilt).premultiply(this.turned);
    this.uniforms.uSpin.value.setFromMatrix4(TMP.makeRotationFromQuaternion(this.spinQuat));
  }

  dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const TMP = new THREE.Matrix4();
const ROT = new THREE.Quaternion();
const AXIS = new THREE.Vector3();
