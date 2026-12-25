import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const PLUME_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying float vT;
void main() {
  vT = uv.y;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const PLUME_FRAG = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying float vT;
uniform float uTime, uPower;
void main() {
  float face = pow(min(abs(dot(normalize(vN), normalize(vV))), 1.0), 1.6);
  float fade = pow(max(1.0 - vT, 0.0), 2.2);
  float shock = 0.75 + 0.45 * cos(vT * 34.0 - uTime * 5.0) * exp(-vT * 3.0);
  float flick = 0.92 + 0.08 * sin(uTime * 63.0) * sin(uTime * 41.0);
  vec3 c = mix(vec3(0.75, 0.93, 1.0) * 4.5, vec3(0.06, 0.42, 1.0) * 2.2, smoothstep(0.0, 0.3, vT));
  gl_FragColor = vec4(c * face * fade * shock * flick * uPower, 1.0);
}`;

export class Ship {
  readonly group = new THREE.Group();
  readonly light = new THREE.DirectionalLight(0xfff0dc, 5.2);
  private fill = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  private body = new THREE.Group();
  private plume: THREE.ShaderMaterial;
  private plumes: THREE.Mesh[] = [];
  private cone: THREE.BufferGeometry;
  private env: THREE.WebGLRenderTarget | null = null;
  private roll = 0;
  private pitch = 0;
  private reveal = 0;
  /** 0 at rest, otherwise progress through a barrel roll. */
  private stunt = 0;
  loaded = false;

  constructor(scene: THREE.Scene, private renderer: THREE.WebGLRenderer, shadows: boolean) {
    this.plume = new THREE.ShaderMaterial({
      vertexShader: PLUME_VERT, fragmentShader: PLUME_FRAG,
      uniforms: { uTime: { value: 0 }, uPower: { value: 0.6 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    // Unit plume: nozzle at z = 0, tip at z = 1.
    this.cone = new THREE.CylinderGeometry(0.16, 1, 1, 28, 12, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
    for (const [x, y, z, r] of [[-1.28, -0.02, 2.95, 0.31], [1.28, -0.02, 2.95, 0.31], [0, 0.03, 3.1, 0.38]]) {
      const mesh = new THREE.Mesh(this.cone, this.plume);
      mesh.position.set(x, y, z);
      mesh.userData.radius = r;
      mesh.renderOrder = 5;
      this.plumes.push(mesh);
      this.body.add(mesh);
    }
    this.group.add(this.body);
    this.group.visible = false;
    if (shadows) {
      this.light.castShadow = true;
      this.light.shadow.mapSize.set(1024, 1024);
      const c = this.light.shadow.camera;
      c.left = c.bottom = -2.4; c.right = c.top = 2.4; c.near = 1; c.far = 14;
      this.light.shadow.normalBias = 0.02;
      this.light.shadow.bias = -0.0006;
    }
    scene.add(this.group, this.light, this.light.target, this.fill);
  }

  async load(url: string) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(url);
    this.env = this.buildEnvironment();
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = o.receiveShadow = this.light.castShadow;
      const m = o.material as THREE.MeshStandardMaterial;
      m.envMap = this.env!.texture;
      m.envMapIntensity = 0.55;
      m.emissiveIntensity = 5;
      for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8;
    });
    this.body.add(gltf.scene);
    this.loaded = true;
    return gltf.scene;
  }

  /** A soft studio of deep blue sky, warm horizon and planet bounce for reflections. */
  private buildEnvironment() {
    const scene = new THREE.Scene();
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: `varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vD; void main() { vec3 d = normalize(vD);
        vec3 c = mix(vec3(0.05, 0.16, 0.32), vec3(0.012, 0.02, 0.045), smoothstep(-0.5, 0.35, d.y));
        c += vec3(0.5, 0.75, 1.0) * 0.8 * exp(-pow((d.y + 0.12) * 9.0, 2.0));
        c += vec3(1.0, 0.8, 0.55) * 7.0 * smoothstep(0.93, 0.99, dot(d, normalize(vec3(-0.6, 0.7, 0.4))));
        gl_FragColor = vec4(c, 1.0); }`,
    });
    const geo = new THREE.SphereGeometry(10, 32, 24);
    scene.add(new THREE.Mesh(geo, material));
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const rt = pmrem.fromScene(scene, 0, 0.1, 50);
    pmrem.dispose();
    geo.dispose();
    material.dispose();
    return rt;
  }

  barrelRoll() {
    if (!this.stunt) this.stunt = 0.001;
  }

  update(dt: number, time: number, camera: THREE.Camera, offset: THREE.Vector3, quat: THREE.Quaternion, sun: THREE.Vector3, fill: THREE.Color, velocity: THREE.Vector3, calm: boolean) {
    if (!this.loaded) return;
    this.group.visible = true;
    this.reveal = Math.min(1, this.reveal + dt * 0.5);
    const arrive = 1 - (1 - this.reveal) ** 3;
    const speed = Math.min(1, velocity.length() / 5);
    const wantRoll = THREE.MathUtils.clamp(-velocity.x * 0.22, -0.7, 0.7);
    const wantPitch = THREE.MathUtils.clamp(velocity.y * 0.12, -0.3, 0.3);
    this.roll += (wantRoll - this.roll) * (1 - Math.exp(-dt * 3));
    this.pitch += (wantPitch - this.pitch) * (1 - Math.exp(-dt * 3));

    let spin = 0, boost = 0;
    if (this.stunt) {
      this.stunt += dt / 1.25;
      if (this.stunt >= 1) this.stunt = 0;
      spin = this.stunt * this.stunt * (3 - 2 * this.stunt) * Math.PI * 2;
      boost = Math.sin(Math.PI * this.stunt);
    }

    // Fly in from behind the camera the first time.
    P.copy(offset);
    P.x += (1 - arrive) * -7; P.y += (1 - arrive) * -2.5; P.z += (1 - arrive) * 16;
    const bob = calm ? 0 : 1;
    P.y += Math.sin(time * 0.7) * 0.07 * bob;
    P.x += Math.sin(time * 0.43) * 0.05 * bob;
    P.z -= boost * 2.2;
    P.y += boost * 0.5;
    this.group.position.copy(P).applyQuaternion(camera.quaternion).add(camera.position);
    this.group.quaternion.copy(camera.quaternion).multiply(quat);
    this.group.scale.setScalar(0.52);
    this.body.rotation.set(this.pitch + Math.sin(time * 0.61) * 0.014 * bob, 0, this.roll + spin + Math.sin(time * 0.5) * 0.03 * bob);

    this.light.target.position.copy(this.group.position);
    this.light.position.copy(this.group.position).addScaledVector(sun, 7);
    this.fill.groundColor.copy(fill).multiplyScalar(2.2);
    this.fill.color.copy(fill).multiplyScalar(0.8);

    this.plume.uniforms.uTime.value = calm ? 0 : time;
    this.plume.uniforms.uPower.value = 0.8 + speed * 0.9 + (1 - arrive) * 0.8 + boost * 0.7;
    for (const m of this.plumes) {
      const r = m.userData.radius as number;
      m.scale.set(r, r, 3.2 + speed * 7 + (1 - arrive) * 3 + boost * 5);
    }
  }

  dispose() {
    this.cone.dispose();
    this.plume.dispose();
    this.env?.dispose();
    this.light.dispose();
    this.body.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
        const m = o.material;
        [m.map, m.normalMap, m.roughnessMap, m.emissiveMap, m.aoMap].forEach((t) => t?.dispose());
        m.dispose();
        o.geometry.dispose();
      }
    });
  }
}
const P = new THREE.Vector3();
