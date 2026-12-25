import * as THREE from "three";
import type { WorldId } from "./worlds";

/**
 * The flight plan. Framing is described in screen units so every aspect ratio
 * gets a composed shot: x/y are NDC, r is the planet radius relative to half
 * the short side of the screen.
 */
interface Framing { x: number; y: number; r: number }
interface ShipPose { x: number; y: number; depth: number; rot: [number, number, number] }

export interface Station {
  id: string;
  world: WorldId | "hole";
  radius: number;
  position: [number, number, number];
  look: [number, number, number];
  wide: Framing;
  tall: Framing;
  /** Direction to the sun in camera space. */
  sun: [number, number, number];
  /** Bounce light tint for the ship and the shadow side. */
  fill: [number, number, number];
  ship: ShipPose;
  shipTall: ShipPose;
  exposure: number;
}

export const FOV = 34;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));

export const STATIONS: Station[] = [
  {
    id: "home", world: "home", radius: 12, position: [0, 0, 0], look: [0.02, 0.03, -0.05],
    wide: { x: 0.62, y: -0.62, r: 1.42 }, tall: { x: 0.42, y: 0.42, r: 1.25 },
    sun: [-0.8, 0.5, -0.3], fill: [0.10, 0.2, 0.34],
    ship: { x: 0.24, y: 0.36, depth: 17, rot: [0.18, -0.72, -0.28] },
    shipTall: { x: -0.32, y: 0.62, depth: 26, rot: [0.18, -0.72, -0.28] }, exposure: 1.0,
  },
  {
    id: "about", world: "moon", radius: 9, position: [46, -6, -250], look: [0.02, -0.05, 0.04],
    wide: { x: 0.5, y: -1.52, r: 1.72 }, tall: { x: 0.3, y: -0.95, r: 1.35 },
    sun: [0.86, 0.36, 0.12], fill: [0.05, 0.09, 0.15],
    ship: { x: 0.44, y: -0.18, depth: 24, rot: [0.1, 0.95, 0.24] },
    shipTall: { x: 0.45, y: 0.72, depth: 36, rot: [0.1, 0.95, 0.24] }, exposure: 1.05,
  },
  {
    id: "skills", world: "ringed", radius: 13, position: [-30, 22, -520], look: [-0.04, 0.02, -0.03],
    wide: { x: 0.66, y: 0.12, r: 0.72 }, tall: { x: 0.35, y: 0.55, r: 0.62 },
    sun: [-0.75, 0.42, 0.42], fill: [0.2, 0.15, 0.09],
    ship: { x: 0.36, y: -0.62, depth: 19, rot: [0.24, -0.5, 0.3] },
    shipTall: { x: 0.5, y: 0.12, depth: 40, rot: [0.24, -0.5, 0.3] }, exposure: 1.0,
  },
  {
    id: "chefgpt", world: "verdant", radius: 11, position: [40, -10, -800], look: [0, 0, 0.03],
    wide: { x: 0.5, y: 0.02, r: 0.8 }, tall: { x: 0.12, y: 0.46, r: 0.72 },
    sun: [-0.62, 0.42, 0.55], fill: [0.05, 0.2, 0.17],
    ship: { x: 0.2, y: -0.52, depth: 20, rot: [0.2, -0.62, -0.32] },
    shipTall: { x: -0.5, y: 0.14, depth: 40, rot: [0.2, -0.62, -0.32] }, exposure: 1.0,
  },
  {
    id: "vdt", world: "ice", radius: 11, position: [-36, 8, -1070], look: [0.02, 0.02, -0.03],
    wide: { x: -0.5, y: 0.0, r: 0.8 }, tall: { x: -0.1, y: 0.46, r: 0.72 },
    sun: [0.72, 0.4, 0.42], fill: [0.12, 0.2, 0.28],
    ship: { x: -0.14, y: 0.6, depth: 24, rot: [0.1, 0.75, 0.3] },
    shipTall: { x: 0.5, y: 0.78, depth: 42, rot: [0.1, 0.75, 0.3] }, exposure: 0.88,
  },
  {
    id: "mom", world: "storm", radius: 11, position: [34, 18, -1340], look: [-0.02, 0, 0.03],
    wide: { x: 0.5, y: 0.0, r: 0.8 }, tall: { x: 0.1, y: 0.46, r: 0.72 },
    sun: [-0.8, 0.22, 0.36], fill: [0.22, 0.12, 0.2],
    ship: { x: 0.3, y: 0.62, depth: 26, rot: [0.05, -0.9, -0.26] },
    shipTall: { x: 0.5, y: 0.78, depth: 42, rot: [0.05, -0.9, -0.26] }, exposure: 1.0,
  },
  {
    id: "skin", world: "ember", radius: 11, position: [-34, -8, -1610], look: [0, 0.02, -0.03],
    wide: { x: -0.5, y: 0.02, r: 0.8 }, tall: { x: -0.1, y: 0.46, r: 0.72 },
    sun: [0.86, 0.5, 0.02], fill: [0.34, 0.12, 0.03],
    ship: { x: -0.22, y: -0.58, depth: 22, rot: [0.28, 0.55, 0.34] },
    shipTall: { x: 0.45, y: 0.12, depth: 42, rot: [0.28, 0.55, 0.34] }, exposure: 1.05,
  },
  {
    id: "contact", world: "hole", radius: 3.6, position: [0, 6, -1900], look: [0.06, 0, 0.02],
    wide: { x: 0.44, y: 0.16, r: 0.2 }, tall: { x: 0.0, y: 0.58, r: 0.2 },
    sun: [-0.3, 0.5, 0.9], fill: [0.32, 0.17, 0.08],
    ship: { x: 0.02, y: 0.56, depth: 34, rot: [0.02, -0.42, -0.16] },
    shipTall: { x: -0.5, y: 0.82, depth: 46, rot: [0.02, -0.42, -0.16] }, exposure: 1.0,
  },
];

interface Pose { position: THREE.Vector3; quaternion: THREE.Quaternion; sun: THREE.Vector3; ship: THREE.Vector3; shipQuat: THREE.Quaternion; depth: number; side: number }

const smoother = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);

export interface FlightState {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  sun: THREE.Vector3;
  ship: THREE.Vector3;
  shipQuat: THREE.Quaternion;
  fill: THREE.Color;
  exposure: number;
}

export class FlightPlan {
  private poses: Pose[] = [];
  private curves: THREE.CubicBezierCurve3[] = [];
  private state: FlightState = {
    position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), sun: new THREE.Vector3(0, 0, 1),
    ship: new THREE.Vector3(), shipQuat: new THREE.Quaternion(), fill: new THREE.Color(), exposure: 1,
  };

  layout(aspect: number) {
    const portrait = aspect < 0.9;
    const short = Math.min(1, aspect);
    this.poses = STATIONS.map((s) => {
      const frame = portrait ? s.tall : s.wide;
      const pose = portrait ? s.shipTall : s.ship;
      const k = frame.r * TAN * short;
      const depth = s.radius * Math.sqrt(1 + 1 / (k * k));
      const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(...s.look));
      const local = new THREE.Vector3(frame.x * depth * TAN * aspect, frame.y * depth * TAN, -depth);
      return {
        position: new THREE.Vector3(...s.position).sub(local.applyQuaternion(quaternion)),
        quaternion,
        sun: new THREE.Vector3(...s.sun).normalize().applyQuaternion(quaternion),
        ship: new THREE.Vector3(pose.x * pose.depth * TAN * aspect, pose.y * pose.depth * TAN, -pose.depth),
        shipQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.rot[0], pose.rot[1], pose.rot[2], "YXZ")),
        depth,
        side: Math.sign(frame.x) || 1,
      };
    });
    this.curves = this.poses.slice(1).map((b, i) => {
      const a = this.poses[i], r = STATIONS[i].radius;
      const length = a.position.distanceTo(b.position);
      const swing = STATIONS[i].world === "ringed" ? 3.4 : 2.1;
      // Tall screens start further back, so they need a wider arc around the world.
      const c1 = new THREE.Vector3(-a.side * r * (portrait ? 6 : swing), r * (portrait ? 3.4 : 1.3), portrait ? -a.depth * 0.9 : -length * 0.22).applyQuaternion(a.quaternion).add(a.position);
      const c2 = new THREE.Vector3(0, 0, length * 0.42).applyQuaternion(b.quaternion).add(b.position);
      return new THREE.CubicBezierCurve3(a.position, c1, c2, b.position);
    });
  }

  /** t: station index with fraction; drift: -0.5..0.5 progress within a stop. */
  sample(t: number, drift: number): FlightState {
    const i = Math.min(Math.max(Math.floor(t), 0), STATIONS.length - 2);
    const e = smoother(THREE.MathUtils.clamp(t - i, 0, 1));
    const a = this.poses[i], b = this.poses[i + 1], out = this.state;
    this.curves[i].getPoint(e, out.position);
    out.quaternion.slerpQuaternions(a.quaternion, b.quaternion, e);
    const near = e < 0.5 ? a : b;
    const hold = Math.abs(1 - 2 * e) ** 2;
    V.set(-near.side * near.depth * 0.05 * drift, 0, -near.depth * 0.07 * drift).multiplyScalar(hold);
    out.position.add(V.applyQuaternion(out.quaternion));
    out.sun.copy(a.sun).lerp(b.sun, e).normalize();
    // The ship tucks in ahead of the camera while travelling.
    const cruise = Math.sin(Math.PI * e);
    out.ship.copy(a.ship).lerp(b.ship, e).lerp(CRUISE, cruise * 0.75);
    out.shipQuat.slerpQuaternions(a.shipQuat, b.shipQuat, e).slerp(IDENTITY, cruise * 0.85);
    const fa = STATIONS[i], fb = STATIONS[i + 1];
    out.fill.setRGB(...(fa.fill.map((v, k) => v + (fb.fill[k] - v) * e) as [number, number, number]));
    out.exposure = fa.exposure + (fb.exposure - fa.exposure) * e;
    return out;
  }
}

const V = new THREE.Vector3();
const CRUISE = new THREE.Vector3(0.4, -0.9, -15);
const IDENTITY = new THREE.Quaternion();
