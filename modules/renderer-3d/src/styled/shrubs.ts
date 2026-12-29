// Bushes with twigs and leaves of their own in place of the scene's domes, and the small shrubs of the beds round a house
// without a plot.
import { BufferGeometry, Float32BufferAttribute } from "three";
import { PLANT_KINDS } from "../season.js";
import type { StyledMaterial, StyledPart, StyledSolid } from "./types.js";

/** A point as a vertex buffer holds it. */
export type Spot = readonly [x: number, y: number, z: number];

/**
 * Adds a leaf to `faces`, folded about a raised midrib: from its `base`, `run` far at `angle` and `rise` up. The same
 * makes the little sprays of the borders and the leaves on full-size shrubs.
 */
export function blade(faces: number[], base: Spot, angle: number, run: number, rise: number, width: number): void {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const point = (t: number, w: number, h: number): Spot => [base[0] + run * t * dx - w * dy, base[1] + run * t * dy + w * dx, base[2] + rise * t + h];
  const tip = point(1, 0, 0);
  const mid = point(0.52, 0, width * 0.48);
  const left = point(0.46, width, 0);
  const right = point(0.46, -width, 0);
  faces.push(...base, ...right, ...mid, ...right, ...tip, ...mid, ...tip, ...left, ...mid, ...left, ...base, ...mid);
}

/** Adds a four-sided stem to `faces`, `r` thick at `from` and about half that at `to`. */
export function twig(faces: number[], from: Spot, to: Spot, r: number): void {
  const step = (Math.PI * 2) / 4;
  const point = (p: Spot, a: number, w: number): Spot => [p[0] + Math.cos(a) * w, p[1] + Math.sin(a) * w, p[2]];
  for (let i = 0; i < 4; i++) {
    const a = i * step;
    const b = a + step;
    const p = point(from, a, r);
    const q = point(from, b, r);
    const t = point(to, a, r * 0.47);
    const u = point(to, b, r * 0.47);
    faces.push(...p, ...q, ...t, ...t, ...q, ...u);
  }
}

/**
 * A bush as twigs, sprays of leaves and blossom. It keeps the scene's centre, spread, height, species and calendar. Each
 * spray grows and falls (season-look.ts) at the twig it is on.
 */
export function shrubParts(s: StyledSolid): StyledPart[] {
  const xs = s.footprint.map((p) => p.x);
  const ys = s.footprint.map((p) => p.y);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const y = (Math.min(...ys) + Math.max(...ys)) / 2;
  const r = Math.min(Math.max(...xs) - x, Math.max(...ys) - y);
  const h = s.top - s.bottom;
  const evergreen = s.plantType === "EVERGREEN";
  const flowering = s.plantType === "FLOWERING";
  let state = (Math.imul(x, 16381) ^ Math.imul(y, 131071)) >>> 0;
  const rand = (): number => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const parts: StyledPart[] = [];
  function add(material: StyledMaterial, kind?: number, at?: Spot): number[] {
    const faces: number[] = [];
    const plant = kind === undefined || !at ? {} : { plant: { x: at[0], y: at[1], z: at[2], kind, seed: rand() } };
    parts.push({ material, footprint: [], bottom: s.bottom, top: s.top, faces, ...plant });
    return faces;
  }
  const wood = add("bark");
  const origin: Spot = [x, y, s.bottom];
  // Spiral shoots over a dome, with short side shoots low on the skirt.
  const count = Math.round(Math.min(104, 36 + r * 0.1));
  for (let i = 0; i < count; i++) {
    const a = 2.39996 * i + rand() * 0.38;
    const t = (i + rand()) / count;
    const reach = (0.66 + rand() * 0.125) * Math.sin(1.56 * Math.sqrt(t));
    const z = (0.85 - 0.62 * t ** 1.6) * (0.9 + rand() * 0.1);
    const at = (dist: number, height: number, theta = a): Spot => [
      x + r * dist * Math.cos(theta),
      y + r * dist * Math.sin(theta),
      s.bottom + h * height
    ];
    const elbow = at(reach * 0.52, z * 0.45, a + 0.22);
    const end = at(reach, z);
    const thickness = Math.min(10, r * 0.012);
    twig(wood, origin, elbow, thickness);
    twig(wood, elbow, end, thickness * 0.53);
    const leaves = evergreen ? add("evergreen") : add(rand() < 0.4 ? "leaf" : "foliage", PLANT_KINDS.bush, elbow);
    const n = evergreen ? 18 : 13;
    for (let j = 0; j < n; j++) {
      const v = (j + 1) / n;
      const along = (k: 0 | 1 | 2): number => elbow[k] + v * (end[k] - elbow[k]);
      const angle = a + (j % 2 ? 1 : -1) * (0.42 + rand() * 1.52);
      const run = r * (0.11 + 0.086 * rand());
      const rise = h * (0.015 + rand() * (evergreen ? 0.122 : 0.085));
      blade(leaves, [along(0), along(1), along(2)], angle, run, rise, run * (evergreen ? 0.19 : 0.38));
    }
    if (flowering && rand() < 0.42) blossom(add("blossom", PLANT_KINDS.flower, end), end, a, Math.min(r * 0.062, h * 0.05));
  }
  return parts;
}

/** Three little flowers of five petals at the end of a shoot that points at `a`. */
function blossom(petals: number[], end: Spot, a: number, size: number): void {
  for (let j = 0; j < 3; j++) {
    const b = a + j * 2.4;
    const bud: Spot = [end[0] + size * Math.cos(b), end[1] + size * Math.sin(b), end[2] + size * (0.65 + j * 0.36)];
    for (let k = 0; k < 5; k++) {
      const angle = b + k * Math.PI * 0.4;
      blade(petals, bud, angle, size * 0.88, size * (0.44 - 0.67 * Math.cos(angle - a)), size * 0.38);
    }
  }
}

/** A shrub about a unit across for the borders: many small ones are instances of this single crown. */
export function borderShrub(): BufferGeometry {
  const positions: number[] = [];
  const colours: number[] = [];
  for (let i = 0; i < 64; i++) {
    const a = i * 2.39996;
    const t = (i + 0.5) / 64;
    const r = 0.32 * Math.sqrt(t);
    blade(positions, [r * Math.cos(a), r * Math.sin(a), 0.45 - 0.74 * t], a + Math.sin(i) * 0.65, 0.17, 0.2 - 0.17 * t, 0.079);
    const light = (1.32 - 0.66 * t) * (0.87 + 0.14 * Math.cos(i * 7.1));
    for (let j = 0; j < 12; j++) {
      const c = light * (j % 3 === 0 ? 0.62 : 1.16);
      colours.push(c, c, c * 0.88);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}
