// What covers the ground: tufts of grass sown over a plot's lawn, and the shape of a fallen leaf.
import { BufferGeometry, Float32BufferAttribute } from "three";
import type { ColorRepresentation } from "three";
import type { Point } from "@plandl/core";
import type { StyledModel, StyledSolid } from "./types.js";

type Spot = [x: number, y: number, z: number];

function mesh(positions: readonly number[], colours: readonly number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A tuft of grass about a unit across: its blades share a root, and each folded ribbon curls towards its own tip. */
export function grassTuft(): BufferGeometry {
  const positions: number[] = [];
  const colours: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = 2.4 * i;
    const h = 1 - i * 0.092;
    const at = (r: number, w: number, z: number): Spot => [r * Math.cos(a) - w * Math.sin(a), r * Math.sin(a) + w * Math.cos(a), z * h - 0.45];
    const left = at(0.1, -0.21, 0);
    const right = at(0.1, 0.21, 0);
    const bendLeft = at(0.42, -0.14, 0.59);
    const bendRight = at(0.42, 0.14, 0.59);
    const tip = at(1.25 + 0.19 * i, 0, 0.99);
    positions.push(...left, ...right, ...bendLeft, ...bendLeft, ...right, ...bendRight, ...bendLeft, ...bendRight, ...tip);
    // Darker at the root, where the blades shade each other.
    for (const k of [0.42, 0.48, 0.95, 0.95, 0.48, 1, 0.95, 1, 1.36]) colours.push(k, k, k * 0.9);
  }
  return mesh(positions, colours);
}

/** Half a maple leaf's outline, from its stalk to its tip. */
const LEAF: readonly (readonly [number, number])[] = [
  [0, -0.22],
  [0.43, -0.31],
  [0.36, -0.16],
  [0.76, 0.02],
  [0.6, 0.11],
  [0.69, 0.42],
  [0.36, 0.29],
  [0.41, 0.58],
  [0.19, 0.41],
  [0.22, 0.65],
  [0, 1]
];
/** Where its ribs run to from the stalk: the midrib, the side veins and the stalk itself. */
const VEINS: readonly (readonly [number, number])[] = [
  [0, 1],
  [0.67, 0.4],
  [-0.67, 0.4],
  [0.65, 0.02],
  [-0.65, 0.02],
  [0, -0.83]
];

/** A fallen leaf about two units long, lying flat. */
export function autumnLeaf(): BufferGeometry {
  const positions: number[] = [];
  const colours: number[] = [];
  function triangle(a: Spot, b: Spot, c: Spot, k: number): void {
    positions.push(...a, ...b, ...c);
    for (const v of [0.63, k, k + 0.08]) colours.push(v, v, v);
  }
  for (const sign of [-1, 1]) {
    const at = ([x, y]: readonly [number, number]): Spot => [x * sign, y, 0.13 * x + 0.04 * Math.sin(y * 9)];
    for (let i = 1; i < LEAF.length; i++) triangle([0, -0.22, 0.035], at(LEAF[i - 1]!), at(LEAF[i]!), 0.86 + (i % 3) * 0.09);
  }
  for (const [x, y] of VEINS) triangle([-0.025, -0.23, 0.047], [0.025, -0.23, 0.047], [x, y, 0.143], 1.55);
  return mesh(positions, colours);
}

/** The most tufts on a plot, and on a square metre. */
const MOST_TUFTS = 19000;
const DENSEST = 27;

/** Puts a tuft down: where, how large along each axis, its colour, and how it is turned. Metres. */
export type Sow = (x: number, y: number, z: number, w: number, d: number, h: number, colour: ColorRepresentation, angle: number) => unknown;

// Beds sit on the lawn. The planted rectangle is left out, even along a diagonal fence, so no blade pokes through the mulch.
function bedded(beds: readonly StyledSolid[], x: number, y: number): boolean {
  return beds.some(({ footprint }) => {
    const [a, b, , d] = footprint as [Point, Point, Point, Point];
    return [b, d].every((p) => {
      const dx = p.x - a.x;
      const dy = p.y - a.y;
      const dot = (1000 * x - a.x) * dx + (1000 * y - a.y) * dy;
      return dot >= 0 && dot <= dx * dx + dy * dy;
    });
  });
}

/**
 * Sows a plot's lawn with grass. The scene has already cut its convex pieces round the paths and buildings; their
 * triangles are sown in proportion to their area, so thin strips stay sparse.
 */
export function seedLawn(model: Pick<StyledModel, "solids" | "ground">, rand: () => number, sow: Sow): void {
  const beds = model.solids.filter((s) => s.fitting === "FLOWERS");
  const triangles: { a: Point; b: Point; c: Point; area: number; z: number }[] = [];
  let total = 0;
  for (const s of model.solids) {
    if (s.material !== "lawn" || !s.id.startsWith("plot:")) continue;
    const a = s.footprint[0]!;
    for (let i = 2; i < s.footprint.length; i++) {
      const b = s.footprint[i - 1]!;
      const c = s.footprint[i]!;
      const area = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2e6;
      total += area;
      triangles.push({ a, b, c, area, z: (s.top - model.ground) / 1000 });
    }
  }
  const density = Math.min(DENSEST, MOST_TUFTS / total);
  for (const { a, b, c, area, z } of triangles) {
    const count = Math.floor(area * density + rand());
    for (let i = 0; i < count; i++) {
      const u = Math.sqrt(rand());
      const v = rand();
      const within = (axis: "x" | "y"): number => ((1 - u) * a[axis] + u * ((1 - v) * b[axis] + v * c[axis])) / 1000;
      const x = within("x");
      const y = within("y");
      if (bedded(beds, x, y)) continue;
      // Longer and yellower in some patches than in others.
      const patch = 0.5 + 0.25 * Math.sin(x * 3 + y) + 0.25 * Math.cos(0.45 * x - 2 * y);
      const height = 0.02 + (0.035 + 0.072 * patch) * rand() ** 2;
      sow(x, y, z + height * 0.41, 0.017, 0.017, height, patch > rand() ? 0x869b4a : 0x607e37, rand() * 6.28);
    }
  }
}
