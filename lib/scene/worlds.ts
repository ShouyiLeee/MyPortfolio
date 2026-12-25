/** Definitions of the baked worlds: palettes and generator parameters. */

export type SurfaceKind = "TERRA" | "MOON" | "GAS" | "ICE" | "LAVA";
export type WorldId = "home" | "moon" | "ringed" | "verdant" | "ice" | "storm" | "ember";

export interface WorldSpec {
  id: WorldId;
  kind: SurfaceKind;
  /** Close-up worlds are baked at double resolution. */
  detailed?: boolean;
  seed: number;
  frequency: number;
  /** TERRA: sea level. GAS: band count. */
  level: number;
  relief: number;
  palette: [string, string, string, string, string, string];
  clouds?: { seed: number; cover: number; tint: string };
  atmosphere?: { scatter: [number, number, number]; height: number; density: number; haze: number };
  emission?: { color: string; strength: number; nightOnly: boolean };
  rings?: { inner: number; outer: number };
  /** Axial tilt and starting spin, radians. */
  tilt: [number, number, number];
  spin: number;
}

export const WORLDS: Record<WorldId, WorldSpec> = {
  home: {
    id: "home", kind: "TERRA", detailed: true, seed: 4.2, frequency: 1.45, level: 0.015, relief: 0.05,
    palette: ["#04142e", "#0f5f86", "#a98a5c", "#2c4a22", "#6d6258", "#f2f6fa"],
    clouds: { seed: 8.1, cover: 0.52, tint: "#ffffff" },
    atmosphere: { scatter: [0.17, 0.42, 1.0], height: 0.013, density: 26, haze: 0.5 },
    emission: { color: "#ffb765", strength: 11, nightOnly: true },
    tilt: [0.25, 0, -0.35], spin: 0.006,
  },
  moon: {
    id: "moon", kind: "MOON", detailed: true, seed: 2.6, frequency: 1.6, level: 0, relief: 0.05,
    palette: ["#4b4845", "#8d8984", "#b9b4ac", "#5b5753", "#d8d3ca", "#ffffff"],
    tilt: [0.1, 0, 0.1], spin: 0.002,
  },
  ringed: {
    id: "ringed", kind: "GAS", seed: 12.4, frequency: 1, level: 7, relief: 0.004,
    palette: ["#7a5433", "#c79b62", "#ecd6a6", "#a87746", "#f7ecd0", "#8fa3ad"],
    atmosphere: { scatter: [0.75, 0.6, 0.42], height: 0.012, density: 10, haze: 0.4 },
    rings: { inner: 1.32, outer: 2.45 },
    tilt: [0.42, 0, 0.3], spin: 0.012,
  },
  verdant: {
    id: "verdant", kind: "TERRA", seed: 31.7, frequency: 1.9, level: 0.05, relief: 0.05,
    palette: ["#03302f", "#17a08a", "#d3a64e", "#2f7a2b", "#7d6a4a", "#fbf4dc"],
    clouds: { seed: 21.4, cover: 0.42, tint: "#fff6e4" },
    atmosphere: { scatter: [0.2, 0.72, 0.62], height: 0.014, density: 22, haze: 0.6 },
    emission: { color: "#ffcf7a", strength: 7, nightOnly: true },
    tilt: [0.2, 0, 0.4], spin: 0.012,
  },
  ice: {
    id: "ice", kind: "ICE", seed: 7.9, frequency: 1.5, level: 0, relief: 0.022,
    palette: ["#8fb4c8", "#dce9ef", "#f8fbfc", "#8a5038", "#3b7f9f", "#b98a70"],
    atmosphere: { scatter: [0.35, 0.65, 1.0], height: 0.008, density: 14, haze: 0.2 },
    tilt: [-0.2, 0, 0.2], spin: 0.01,
  },
  storm: {
    id: "storm", kind: "GAS", seed: 44.1, frequency: 1.25, level: 10, relief: 0.005,
    palette: ["#3a2350", "#a4587f", "#efc3ae", "#6b3f78", "#fbe8d8", "#e08a63"],
    atmosphere: { scatter: [0.8, 0.45, 0.7], height: 0.014, density: 12, haze: 0.5 },
    tilt: [0.3, 0, -0.35], spin: 0.02,
  },
  ember: {
    id: "ember", kind: "LAVA", seed: 17.3, frequency: 2.1, level: 0, relief: 0.04,
    palette: ["#17120f", "#3a2c24", "#8c5a2b", "#c98a34", "#5a4a40", "#ffd27a"],
    atmosphere: { scatter: [1.0, 0.45, 0.16], height: 0.011, density: 12, haze: 0.7 },
    emission: { color: "#ff6a1a", strength: 5.5, nightOnly: false },
    tilt: [0.1, 0, 0.25], spin: 0.008,
  },
};
