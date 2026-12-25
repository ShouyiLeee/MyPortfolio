import * as THREE from "three";
import { Baker } from "./baker";
import { BlackHole, DeepSpace } from "./deep-space";
import { FlightPlan, FOV, STATIONS } from "./flight";
import { Planet } from "./planet";
import { Post } from "./post";
import { Ship } from "./ship";
import { WORLDS, type WorldId } from "./worlds";

export type Quality = "low" | "medium" | "high";

interface Tier { maxDpr: number; minDpr: number; msaa: number; surface: number; detail: number; sky: number; atmosphere: number; hole: number; holeScale: number; stars: number; dust: number; bloom: number; shadows: boolean }

const TIERS: Record<Quality, Tier> = {
  low: { maxDpr: 1, minDpr: 0.6, msaa: 0, surface: 256, detail: 512, sky: 256, atmosphere: 6, hole: 80, holeScale: 0.45, stars: 1800, dust: 300, bloom: 5, shadows: false },
  medium: { maxDpr: 1.25, minDpr: 0.7, msaa: 0, surface: 512, detail: 768, sky: 512, atmosphere: 8, hole: 100, holeScale: 0.5, stars: 3500, dust: 700, bloom: 6, shadows: false },
  high: { maxDpr: 2, minDpr: 0.85, msaa: 4, surface: 768, detail: 1536, sky: 768, atmosphere: 14, hole: 160, holeScale: 0.75, stars: 6000, dust: 1200, bloom: 6, shadows: true },
};

/** Picks a starting tier from the GPU name; null means "do not render at all". */
export function detectQuality(gl: WebGL2RenderingContext): Quality | null {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return null;
  const phone = matchMedia("(pointer: coarse)").matches;
  if (phone) return /apple|adreno.*[78]\d\d|mali-g[67]\d\d|immortalis/i.test(name) ? "medium" : "low";
  if (/nvidia|geforce|rtx|radeon rx|radeon pro|apple m\d|arc/i.test(name)) return "high";
  return "medium";
}

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  quality: Quality;
  reducedMotion: boolean;
  /** Current scroll position expressed as station index + drift within it. */
  getFlight: () => { t: number; drift: number };
  onReady: () => void;
  /** Called the first time the visitor plays with something in the scene. */
  onPlay: () => void;
}

export class Engine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.2, 3000);
  private plan = new FlightPlan();
  private space: DeepSpace;
  private hole: BlackHole;
  private ship: Ship;
  private post: Post;
  private baker: Baker;
  private tier: Tier;
  private worlds: { planet: Planet; from: number; to: number }[] = [];
  private raf = 0;
  private last = 0;
  private time = 0;
  private current = 0;
  private drift = 0;
  private velocity = new THREE.Vector3();
  private lastCamera = new THREE.Vector3();
  private ray = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerSmooth = new THREE.Vector2();
  private sun = new THREE.Vector3();
  private intro = 0;
  private started = false;
  private disposed = false;
  private dpr: number;
  private samples: number[] = [];
  private lastActive = 0;
  private skipped = false;
  private snapFade = 1;
  private grab: { target: Planet | BlackHole; scale: number; x: number; y: number; moved: number; at: number; vx: number; vy: number } | null = null;
  private hover: PointerEvent | null = null;
  /** Resolution only adapts once baking is over, so loading hitches do not count. */
  private settled = false;

  constructor(private options: EngineOptions) {
    const { canvas, gl, quality } = options;
    const tier = (this.tier = TIERS[quality]);
    this.renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: false, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // grading pass writes sRGB itself
    this.renderer.shadowMap.enabled = tier.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = true;
    this.dpr = Math.min(devicePixelRatio, tier.maxDpr);

    this.space = new DeepSpace(tier.stars, tier.dust);
    this.scene.add(this.space.group);
    STATIONS.forEach((s, i) => {
      if (s.world === "hole") return;
      const planet = new Planet(WORLDS[s.world], s.radius, tier.atmosphere, START_ANGLE[s.world]);
      planet.group.position.set(...s.position);
      this.worlds.push({ planet, from: i, to: i });
      this.scene.add(planet.group);
    });
    // The home world seen again from the moon.
    const far = new Planet(WORLDS.home, 12, 6, 2.4);
    far.group.position.set(112, 32, -430);
    this.worlds.push({ planet: far, from: 1, to: 1 });
    this.scene.add(far.group);

    const last = STATIONS[STATIONS.length - 1];
    this.hole = new BlackHole(last.radius, tier.hole, tier.holeScale);
    this.hole.mesh.position.set(...last.position);
    this.scene.add(this.hole.mesh);

    this.ship = new Ship(this.scene, this.renderer, tier.shadows);
    this.post = new Post(this.renderer, tier.msaa, tier.bloom);
    this.baker = new Baker(this.renderer, () => this.nextFrame());
    this.resize();
    this.current = options.getFlight().t;
  }

  private nextFrame() {
    return new Promise<void>((resolve) => (document.hidden ? setTimeout(resolve, 30) : requestAnimationFrame(() => resolve())));
  }

  async start() {
    addEventListener("resize", this.resize);
    addEventListener("pointermove", this.onPointer, { passive: true });
    addEventListener("pointerdown", this.onDown);
    addEventListener("pointermove", this.onDrag, { passive: true });
    addEventListener("pointerup", this.onUp);
    addEventListener("pointercancel", this.onUp);
    addEventListener("scroll", this.onScroll, { passive: true });
    document.addEventListener("visibilitychange", this.onVisibility);

    const scene = this.precompile();
    const sky = this.baker.sky(this.tier.sky).then((texture) => {
      this.space.setSky(texture);
      this.hole.setSky(texture);
    });

    // Bake whatever the visitor is looking at first, then spread outwards.
    const here = Math.round(this.options.getFlight().t);
    const order = [...new Set(this.worlds.map((w) => w.planet.spec.id))].sort((a, b) => this.distance(a, here) - this.distance(b, here));
    const ship = this.ship.load("/models/ship.glb").catch((error) => console.warn("Ship model unavailable", error));
    for (const [index, id] of order.entries()) {
      const spec = WORLDS[id];
      const baked = await this.baker.surface(spec, spec.detailed ? this.tier.detail : this.tier.surface);
      if (this.disposed) return;
      this.worlds.filter((w) => w.planet.spec.id === id).forEach((w) => w.planet.apply(baked));
      if (index === 0) {
        await Promise.all([scene, sky]);
        if (this.disposed) return;
        this.begin();
      }
    }
    await ship;
    this.settled = true;
  }

  private distance(id: WorldId, here: number) {
    return Math.abs(STATIONS.findIndex((s) => s.world === id) - here);
  }

  /** Compile everything against the HDR target before the first visible frame. */
  private async precompile() {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => { if (!o.visible) hidden.push(o); });
    hidden.forEach((o) => (o.visible = true));
    this.renderer.setRenderTarget(this.post.main);
    const ready = this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    hidden.forEach((o) => (o.visible = false));
    return Promise.all([ready, this.hole.compile(this.renderer, this.camera)]);
  }

  private begin() {
    this.started = true;
    this.last = performance.now();
    this.lastActive = this.last;
    this.frame(this.last);
    this.options.onReady();
  }

  private onPointer = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    this.pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    this.lastActive = performance.now();
  };
  /** What is under the pointer: the ship first, then the nearest world. */
  private pick(e: PointerEvent): { ship: true } | { target: Planet | BlackHole; point: THREE.Vector3; scale: number } | null {
    // Text and controls keep their normal behaviour.
    if (!this.started || (e.target as Element | null)?.closest?.(".panel, .actions, .hero p, header, nav, footer, a, button")) return null;
    const cam = this.camera;
    const h = this.options.canvas.clientHeight || innerHeight;
    this.ray.setFromCamera(P2.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / h) * 2), cam);
    BALL.set(this.ship.group.position, 1.75);
    if (this.ship.loaded && this.ray.ray.intersectsSphere(BALL)) return { ship: true };
    let best: { target: Planet | BlackHole; point: THREE.Vector3; scale: number } | null = null, near = Infinity;
    const test = (target: Planet | BlackHole, centre: THREE.Vector3, radius: number) => {
      const point = this.ray.ray.intersectSphere(BALL.set(centre, radius), new THREE.Vector3());
      const distance = point?.distanceTo(cam.position) ?? Infinity;
      if (!point || distance >= near) return;
      near = distance;
      // Radians per pixel, so the surface keeps up with the finger.
      const pixels = (radius / centre.distanceTo(cam.position) / Math.tan(THREE.MathUtils.degToRad(FOV / 2))) * (h / 2);
      best = { target, point, scale: 1 / Math.max(pixels, 60) };
    };
    for (const { planet } of this.worlds) if (planet.group.visible) test(planet, planet.group.position, planet.radius);
    if (this.hole.mesh.visible) test(this.hole, this.hole.mesh.position, this.hole.rs * 4.5);
    return best;
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const hit = this.pick(e);
    if (!hit) return;
    this.lastActive = performance.now();
    this.options.onPlay();
    if ("ship" in hit) return this.ship.barrelRoll();
    hit.target.fling(0, 0);
    this.grab = { target: hit.target, scale: hit.scale, x: e.clientX, y: e.clientY, moved: 0, at: performance.now(), vx: 0, vy: 0 };
    document.body.classList.add("grabbing");
  };

  private onDrag = (e: PointerEvent) => {
    const g = this.grab;
    if (!g) {
      if (e.pointerType !== "touch") this.hover = e;
      return;
    }
    if (!e.isPrimary) return;
    const now = performance.now(), dx = e.clientX - g.x, dy = e.clientY - g.y, dt = Math.max(now - g.at, 4) / 1000;
    g.moved += Math.hypot(dx, dy);
    g.target.turn(dx * g.scale, dy * g.scale, this.camera);
    g.vx += ((dx * g.scale) / dt - g.vx) * 0.35;
    g.vy += ((dy * g.scale) / dt - g.vy) * 0.35;
    g.x = e.clientX; g.y = e.clientY; g.at = now;
    this.lastActive = now;
  };

  private onUp = (e: PointerEvent) => {
    const g = this.grab;
    if (!g || !e.isPrimary) return;
    this.grab = null;
    this.hover = e;
    document.body.classList.remove("grabbing");
    if (e.type === "pointercancel") return; // the browser took over to scroll
    if (g.moved < 6) {
      if (g.target instanceof BlackHole) g.target.flare();
      else {
        const hit = this.pick(e);
        if (hit && "point" in hit && hit.target === g.target) g.target.pulse(hit.point);
      }
    } else if (performance.now() - g.at < 120 && !this.options.reducedMotion) g.target.fling(g.vx, g.vy);
  };

  /** Lights the ring band for a skill group; -1 clears it. */
  highlightBand(index: number) {
    this.worlds.forEach(({ planet }) => planet.spec.rings && planet.highlightBand(index));
    this.lastActive = performance.now();
  }

  private onScroll = () => { this.lastActive = performance.now(); };
  private onVisibility = () => {
    if (!this.started) return;
    cancelAnimationFrame(this.raf);
    if (!document.hidden) {
      this.last = performance.now();
      this.samples = [];
      this.raf = requestAnimationFrame(this.frame);
    }
  };

  resize = () => {
    const w = innerWidth, h = this.options.canvas.clientHeight || innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.plan.layout(w / h);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    const pw = Math.max(1, Math.round(w * this.dpr)), ph = Math.max(1, Math.round(h * this.dpr));
    this.post.resize(pw, ph);
    this.hole.resize(pw, ph);
  };

  /** Drops resolution when frames run long, raises it again when there is headroom. */
  private adapt(ms: number) {
    this.samples.push(ms);
    if (this.samples.length < 50) return;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const p70 = sorted[Math.floor(sorted.length * 0.7)];
    this.samples = [];
    const ceiling = Math.min(devicePixelRatio, this.tier.maxDpr);
    let next = this.dpr;
    if (p70 > 21) next = Math.max(this.tier.minDpr, this.dpr * (p70 > 34 ? 0.72 : 0.87));
    else if (p70 < 11.5) next = Math.min(ceiling, this.dpr * 1.08);
    if (Math.abs(next - this.dpr) > 0.02) {
      this.dpr = next;
      this.resize();
    }
  }

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const elapsed = now - this.last;
    // On fast displays an idle scene runs at half rate to save power.
    const idle = now - this.lastActive > 2500 && this.intro >= 1;
    if (idle && elapsed < 11 && !this.skipped) { this.skipped = true; return; }
    this.skipped = false;
    this.last = now;
    if (elapsed > 0 && elapsed < 250 && !idle && this.settled) this.adapt(elapsed);
    this.render(Math.min(elapsed / 1000, 0.05));
  };

  private render(dt: number) {
    const calm = this.options.reducedMotion;
    const target = this.options.getFlight();
    if (calm) {
      // No travel: dip to black and cut between stops.
      const stop = Math.round(target.t);
      if (stop !== this.current) {
        this.snapFade = Math.max(0, this.snapFade - dt * 5);
        if (this.snapFade === 0) this.current = stop;
      } else this.snapFade = Math.min(1, this.snapFade + dt * 3);
      this.drift = 0;
      this.intro = 1;
    } else {
      this.time += dt;
      const k = 1 - Math.exp(-dt * 3.4);
      this.current += (target.t - this.current) * k;
      this.drift += (target.drift - this.drift) * k;
      this.intro = Math.min(1, this.intro + dt / 5.5);
      this.pointerSmooth.lerp(this.pointer, 1 - Math.exp(-dt * 2.4));
    }
    const s = this.plan.sample(this.current, this.drift);
    const cam = this.camera;
    cam.position.copy(s.position);
    cam.quaternion.copy(s.quaternion);
    Q.setFromEuler(E.set(-this.pointerSmooth.y * 0.012, -this.pointerSmooth.x * 0.02, 0));
    cam.quaternion.multiply(Q);

    // Opening shot: the sun clears the limb of the home world, then day spreads.
    this.sun.copy(s.sun);
    const dawn = 1 - easeInOut(this.intro);
    if (dawn > 0 && this.current < 0.9) {
      V.set(cam.aspect < 0.9 ? -0.06 : 0.12, cam.aspect < 0.9 ? 0.02 : 0.1, -1).normalize().applyQuaternion(s.quaternion);
      const angle = this.sun.angleTo(V);
      A.crossVectors(this.sun, V).normalize();
      this.sun.applyAxisAngle(A, angle * dawn);
      cam.position.addScaledVector(V, -5 * dawn);
    }
    cam.updateMatrixWorld();

    V.copy(cam.position).sub(this.lastCamera);
    this.lastCamera.copy(cam.position);
    if (V.length() > 200 || dt === 0) V.set(0, 0, 0);
    // Velocity in camera space, units per 60 Hz frame.
    V.multiplyScalar(dt > 0 ? 1 / 60 / dt : 0);
    this.velocity.lerp(V, 1 - Math.exp(-dt * 9));
    const speed = this.velocity.length();
    const local = V.copy(this.velocity).applyQuaternion(Q.copy(cam.quaternion).invert());

    for (const { planet, from, to } of this.worlds) {
      const visible = planet.ready && this.current > from - 0.97 && this.current < to + 0.97;
      planet.group.visible = visible;
      if (visible) planet.update(dt, this.sun, cam);
    }
    const holeOn = this.current > STATIONS.length - 1.75;
    this.hole.mesh.visible = holeOn;

    if (this.hover) {
      const hit = this.pick(this.hover);
      document.body.style.cursor = !hit ? "" : "ship" in hit ? "pointer" : "grab";
      this.hover = null;
    }

    this.ship.update(dt, this.time, cam, s.ship, s.shipQuat, this.sun, s.fill, local, calm);
    const fadeIn = Math.min(1, this.intro * 3.2);
    const nearHole = THREE.MathUtils.smoothstep(this.current, STATIONS.length - 1.7, STATIONS.length - 1.1);
    this.space.update(this.time, cam, this.sun, this.velocity, 1, Math.max(1, this.dpr), 1 - nearHole);

    const u = this.post.final.uniforms;
    P.copy(cam.position).addScaledVector(this.sun, 1500).project(cam);
    u.uSunPos.value.set(P.x, P.y);
    u.uSunVis.value = this.sunVisibility(cam, P) * (1 - nearHole);
    u.uTime.value = calm ? 0 : this.time % 100;
    u.uWarp.value = calm ? 0 : THREE.MathUtils.smoothstep(speed, 0.7, 6);
    u.uExposure.value = s.exposure;
    u.uFade.value = (calm ? this.snapFade : 1) * fadeIn * (2 - fadeIn);

    if (holeOn) this.hole.render(this.renderer, cam, dt, this.time);
    this.renderer.setRenderTarget(this.post.main);
    this.renderer.render(this.scene, cam);
    this.post.render();
  }

  private sunVisibility(cam: THREE.PerspectiveCamera, ndc: THREE.Vector3) {
    if (ndc.z > 1) return 0;
    let v = 1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(ndc.x), Math.abs(ndc.y)), 0.9, 1.25);
    for (const { planet } of this.worlds) {
      if (!planet.group.visible) continue;
      A.copy(planet.group.position).sub(cam.position);
      const along = A.dot(this.sun);
      if (along < 0) continue;
      const miss = Math.sqrt(Math.max(0, A.lengthSq() - along * along));
      const r = planet.radius;
      v *= THREE.MathUtils.smoothstep(miss, r * 0.99, r * 1.05);
    }
    return v;
  }

  get stats() {
    return { dpr: this.dpr, t: this.current, calls: this.renderer.info.render.calls, ready: this.worlds.every((w) => w.planet.ready) && this.ship.loaded };
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    removeEventListener("resize", this.resize);
    removeEventListener("pointermove", this.onPointer);
    removeEventListener("pointerdown", this.onDown);
    removeEventListener("pointermove", this.onDrag);
    removeEventListener("pointerup", this.onUp);
    removeEventListener("pointercancel", this.onUp);
    document.body.classList.remove("grabbing");
    document.body.style.cursor = "";
    removeEventListener("scroll", this.onScroll);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.worlds.forEach((w) => w.planet.dispose());
    this.hole.dispose();
    this.space.dispose();
    this.ship.dispose();
    this.post.dispose();
    this.baker.dispose();
    this.renderer.dispose();
  }
}

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const V = new THREE.Vector3(), A = new THREE.Vector3(), P = new THREE.Vector3();
const P2 = new THREE.Vector2(), BALL = new THREE.Sphere();
const Q = new THREE.Quaternion(), E = new THREE.Euler();
const START_ANGLE: Record<WorldId, number> = { home: 0.6, moon: 0.3, ringed: 0, verdant: 1.2, ice: 0.4, storm: 2.1, ember: 0.9 };
