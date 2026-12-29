// Flowers with stalks, leaves, petals and pollen of their own: in the plan's flower beds, and in the borders round a house
// without a plot.
import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import type { Point } from "@plandl/core";
import { blade, twig } from "./shrubs.js";
import type { Spot } from "./shrubs.js";
import type { StyledMaterial, StyledPart, StyledSolid, StyleName } from "./types.js";

/** The triangles of flowers, by what of the flower they are. */
interface Bouquet {
  stalk: number[];
  petals: number[];
  pollen: number[];
}

/** A flower head: how many petals a ring has, how far they stand up, and how many rings there are. */
interface Head {
  petals: number;
  cup: number;
  rings: number;
}

/** Adds a flower to a bouquet, `size` across half its head. */
function flower(into: Bouquet, root: Spot, head: Spot, size: number, angle: number, { petals, cup, rings }: Head): void {
  twig(into.stalk, root, head, size * 0.088);
  for (const t of [0.35, 0.62]) {
    const along = (k: 0 | 1 | 2): number => root[k] + (head[k] - root[k]) * t;
    blade(into.stalk, [along(0), along(1), along(2)], angle + 9 * t, size * 1.12, size * 0.75, size * 0.25);
  }
  // Tilt each whole flower about its own stem so it reads from the path as well as from above.
  const tilt = 0.38 + 0.28 * Math.sin(3 * angle);
  function point(theta: number, along: number, across: number, h: number): Spot {
    const x = along * Math.cos(theta) - across * Math.sin(theta);
    const y = along * Math.sin(theta) + across * Math.cos(theta);
    return [head[0] + size * x, head[1] + size * y, head[2] + size * (h - tilt * (x * Math.cos(angle) + y * Math.sin(angle)))];
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < petals; i++) {
      // A cupped base and a broad, rolled tip.
      const a = angle + ((i + j * 0.5) * 2 * Math.PI) / petals;
      const length = (1 - 0.23 * j) * (0.94 + 0.06 * Math.cos(a * 3));
      const w = (2.15 * length) / petals;
      const rise = cup + 0.26 * j + 0.08 * Math.sin(i * 7 + angle);
      const m = point(a, 0.57 * length, 0, 0.2 * rise);
      const l = point(a, 0.67 * length, w, rise * 0.63 + 0.07);
      const r = point(a, 0.67 * length, -w, rise * 0.63 + 0.07);
      const p = point(a, length, w * 0.6, rise);
      const q = point(a, length, -w * 0.6, rise);
      into.petals.push(...head, ...r, ...m, ...head, ...m, ...l, ...r, ...q, ...m, ...m, ...p, ...l, ...m, ...q, ...p);
    }
  }
  const centre = point(0, 0, 0, 0.29);
  for (let i = 0; i < 9; i++) {
    const a = (i * 2 * Math.PI) / 9;
    const b = ((i + 1) * 2 * Math.PI) / 9;
    into.pollen.push(...centre, ...point(a, 0.29, 0, 0.07), ...point(b, 0.29, 0, 0.07));
  }
}

function headOf(style: StyleName, material: StyledMaterial): Head {
  if (style === "modern") return { petals: 6, cup: 0.74, rings: 1 };
  if (style === "art-deco") return { petals: 7, cup: 0.32, rings: 2 };
  return material === "petal" ? { petals: 11, cup: 0.08, rings: 1 } : { petals: 7, cup: 0.25, rings: 1 };
}

/**
 * A flower bed's parts in a style: the plan's soil, and on the scene's planting centres clumps of leaves with six flowers
 * each. A clump's stalks, petals and pollen all grow from the soil (season-look.ts).
 */
export function flowerParts(s: StyledSolid, style: StyleName): StyledPart[] {
  const own = s.parts ?? [];
  const soil = own.find((p) => p.material === "soil");
  const flowers = own.filter((p) => p.plant && (p.material === "bloom" || p.material === "petal"));
  if (!soil || !flowers.length) return own;
  const parts: StyledPart[] = [soil];
  for (const p of flowers) {
    const { x, y, seed } = p.plant!;
    const z = soil.top;
    const h = Math.min(s.top - z, (p.top - z) * 1.64);
    // Keep within the soil on every side.
    const room = soil.footprint.map((a, i, points) => {
      const b = points[(i + 1) % points.length]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      return Math.abs((x - a.x) * dy - (y - a.y) * dx) / Math.hypot(dx, dy);
    });
    const [a, b] = p.footprint as [Point, Point];
    const radius = Math.min(...room, Math.hypot(b.x - a.x, b.y - a.y) * 1.16);
    if (!(h > 0 && radius > 0)) continue;
    const root: Spot = [x, y, z];
    const plant = { ...p.plant!, z };
    const add = (material: StyledMaterial): number[] => {
      const faces: number[] = [];
      parts.push({ material, footprint: [], bottom: z, top: s.top, plant, faces });
      return faces;
    };
    const leaves = [add("leaf"), add("foliage")] as const;
    const bouquet: Bouquet = { stalk: add("stalk"), petals: add(p.material), pollen: add("pollen") };
    const phase = seed * 19;
    const head = headOf(style, p.material);
    // Leaves spiral from the rosette. Outer blades curl away from the stalk.
    for (let i = 0; i < 22; i++) {
      const a = phase + i * 2.39996;
      const t = (i + 0.5) / 22;
      const r = radius * (0.31 + 0.65 * Math.sqrt(t));
      blade(leaves[i % 2 ? 1 : 0], root, a, r, h * (0.68 - 0.38 * t + 0.08 * Math.cos(3 * a)), r * (style === "modern" ? 0.13 : 0.21));
    }
    // One flower in the middle stands above the rest.
    for (let i = 0; i < 6; i++) {
      const a = phase + i * ((2 * Math.PI) / 5);
      const r = radius * (i === 0 ? 0.06 : 0.58);
      const size = Math.min(radius * (i === 0 ? 0.39 : 0.32), h * 0.21);
      const height = h * (i === 0 ? 1 : 0.81 + 0.11 * Math.cos(a * 2)) - size * (head.cup + 0.74);
      flower(bouquet, root, [x + r * Math.cos(a), y + r * Math.sin(a), z + height], size, a, head);
    }
  }
  return parts;
}

/**
 * A flower a unit high, violet with a deep `cup` or cream and open. The borders of a house without a plot can have
 * hundreds of sprays, all instances of these two.
 */
export function borderFlower(cup: boolean): BufferGeometry {
  const bouquet: Bouquet = { stalk: [], petals: [], pollen: [] };
  flower(bouquet, [0, 0, 0], [0.17, 0.13, 0.9], 0.145, 0.37, cup ? { petals: 6, cup: 0.66, rings: 1 } : { petals: 9, cup: 0.17, rings: 1 });
  const { stalk, petals, pollen } = bouquet;
  const colours = (
    [
      [stalk, 0x5c852d],
      [petals, cup ? 0xb991eb : 0xfff3c6],
      [pollen, 0xf2ad32]
    ] as const
  ).flatMap(([faces, tint]) => {
    const { r, g, b } = new Color(tint);
    return Array.from({ length: faces.length / 3 }, () => [r, g, b]).flat();
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([...stalk, ...petals, ...pollen], 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}
