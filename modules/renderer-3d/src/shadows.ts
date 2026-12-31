import type { Point } from "@plandl/core";
import { signedArea } from "./geometry.js";
import type { Material, Scene3D, Solid } from "./scene.js";
import { fenceParts } from "./styled/garden.js";
import type { StyledSolid } from "./styled/types.js";

// The shadows a model throws on level ground at a height, for the drawing: its solids projected along the light. What
// casts one is what does in the 3D view, but for the furniture, which the drawing shows over the light. No three.js here.

/** What lets the light through, as in the 3D view: glass, and a balcony's open guard, one see-through sheet in the model. */
const CLEAR: ReadonlySet<Material> = new Set(["glass", "pane", "railing", "water", "flame"]);
/** Furniture, and what hangs and lies by a window and a door. */
const INDOORS: ReadonlySet<Solid["kind"]> = new Set(["furniture", "curtain", "mat"]);

/** Something that casts a shadow: a footprint raised between two heights, its top smaller by `narrowing`, or flat pieces in space. */
interface Caster {
  footprint?: readonly Point[];
  convex?: boolean;
  bottom: number;
  top: number;
  narrowing?: number;
  /** Triangles, three values a corner. */
  faces?: readonly number[];
}

export interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export function boxOf(points: readonly Point[]): Box {
  const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const { x, y } of points) {
    box.minX = Math.min(box.minX, x);
    box.maxX = Math.max(box.maxX, x);
    box.minY = Math.min(box.minY, y);
    box.maxY = Math.max(box.maxY, y);
  }
  return box;
}

const casters = new WeakMap<Scene3D, Caster[]>();

/** What of a model casts a shadow, found once: only the sun moves while the time slides. */
function castersOf(model: Scene3D): Caster[] {
  const known = casters.get(model);
  if (known) return known;
  const found: Caster[] = [];
  const prism = ({ footprint, bottom, top }: { footprint: readonly Point[]; bottom: number; top: number }, narrowing?: number): void => {
    found.push({ footprint, convex: isConvex(footprint), bottom, top, ...(narrowing ? { narrowing } : {}) });
  };
  for (const solid of model.solids) {
    if (solid.material === "foliage") {
      // A crown narrows to its top, and lets light in under it.
      prism({ footprint: solid.footprint, bottom: (solid.top + solid.bottom) / 2, top: solid.top }, 0.46);
    } else if (solid.id.endsWith(":trunk")) prism(solid);
    else if (INDOORS.has(solid.kind)) continue;
    // Outside steps go down from the floor they are at: low, and drawn over the light on the ground round them.
    else if (/(^|\/)steps@/.test(solid.id)) continue;
    else if (solid.material === "railing" && solid.id.startsWith("fence:")) {
      // An open fence is one see-through sheet in the model: its rails let stripes of light by.
      fenceParts(solid as StyledSolid, "modern").forEach((rail) => prism(rail));
    } else if (solid.surfaces?.length) {
      for (const { material, positions } of solid.surfaces) {
        if (!CLEAR.has(material)) found.push({ faces: positions, bottom: solid.bottom, top: solid.top });
      }
    } else if (solid.kind === "railing" ? solid.parts : solid.parts?.some((part) => CLEAR.has(part.material))) {
      // A window's frame, a glass door's, a railing's slats: the light comes by between them.
      for (const part of solid.parts!) if (!CLEAR.has(part.material)) prism(part);
    } else if (!CLEAR.has(solid.material)) prism(solid);
  }
  casters.set(model, found);
  return found;
}

function isConvex(points: readonly Point[]): boolean {
  let turn = 0;
  return points.every((b, index) => {
    const a = points.at(index - 1)!;
    const c = points[(index + 1) % points.length]!;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) return true;
    if (turn === 0) turn = Math.sign(cross);
    return Math.sign(cross) === turn;
  });
}

/**
 * The shadows of a model on level ground at `height`, lit from `sun`, a unit vector towards it: polygons in plan
 * millimetres that overlap, all wound the same way, so that they fill as one. With `within`, only those that reach one
 * of its boxes. None with the sun down.
 */
export function thrownShadows(model: Scene3D, sun: { x: number; y: number; z: number }, height: number, within?: readonly Box[]): Point[][] {
  if (sun.z <= 0) return [];
  const slope = 1 / Math.max(0.001, sun.z);
  const across = -sun.x * slope;
  const along = -sun.y * slope;
  const shadows: Point[][] = [];
  const reaches = (points: readonly Point[]): boolean => {
    if (!within) return true;
    const box = boxOf(points);
    return within.some((ground) => box.minX < ground.maxX && box.maxX > ground.minX && box.minY < ground.maxY && box.maxY > ground.minY);
  };
  const add = (points: Point[]): void => {
    const size = signedArea(points);
    if (Math.abs(size) < 1 || !reaches(points)) return;
    shadows.push(size > 0 ? points : points.reverse());
  };
  for (const { footprint, convex, bottom, top, narrowing, faces } of castersOf(model)) {
    // What stands no higher than the ground throws nothing on it, and only what is over it of what does.
    if (top <= height + 1) continue;
    if (faces) {
      for (let i = 0; i + 8 < faces.length; i += 9) {
        const over = above([0, 3, 6].map((k) => ({ x: faces[i + k]!, y: faces[i + k + 1]!, z: faces[i + k + 2]! - height })));
        if (over.length >= 3) add(over.map(({ x, y, z }) => ({ x: x + across * z, y: y + along * z })));
      }
      continue;
    }
    const from = Math.max(0, bottom - height);
    const to = top - height;
    const low = footprint!.map(({ x, y }) => ({ x: x + across * from, y: y + along * from }));
    let high = footprint!.map(({ x, y }) => ({ x: x + across * to, y: y + along * to }));
    if (!reaches([...low, ...high])) continue;
    if (narrowing) {
      const x = high.reduce((sum, point) => sum + point.x, 0) / high.length;
      const y = high.reduce((sum, point) => sum + point.y, 0) / high.length;
      high = high.map((point) => ({ x: x + (point.x - x) * narrowing, y: y + (point.y - y) * narrowing }));
    }
    if (convex) {
      add(convexHull([...low, ...high]));
      continue;
    }
    add([...low]);
    add([...high]);
    low.forEach((point, index) => {
      const next = (index + 1) % low.length;
      add([point, low[next]!, high[next]!, high[index]!]);
    });
  }
  return shadows;
}

/** The part of a flat piece in space at Z 0 and over it. */
function above(points: ReadonlyArray<Point & { z: number }>): Array<Point & { z: number }> {
  if (points.every(({ z }) => z >= 0)) return [...points];
  return points.flatMap((a, index) => {
    const b = points[(index + 1) % points.length]!;
    const kept = a.z >= 0 ? [a] : [];
    if (a.z >= 0 === b.z >= 0) return kept;
    const t = a.z / (a.z - b.z);
    return [...kept, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: 0 }];
  });
}

/** The convex hull of some points, anticlockwise (Andrew's monotone chain). */
function convexHull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length < 3) return sorted;
  const half = (list: readonly Point[]): Point[] => {
    const chain: Point[] = [];
    for (const point of list) {
      while (chain.length > 1) {
        const a = chain.at(-2)!;
        const b = chain.at(-1)!;
        if ((b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x) > 0) break;
        chain.pop();
      }
      chain.push(point);
    }
    chain.pop();
    return chain;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}
