import type { Point } from "@plandl/core";
import { convexPieces } from "@plandl/core/geometry";
import { signedArea } from "./geometry.js";
import { hash, shaped } from "./mesh.js";
import type { Material, Scene3D, Solid } from "./scene.js";
import { fenceParts } from "./styled/garden.js";
import type { StyledSolid } from "./styled/types.js";

// The shadows a model throws on level ground at a height, for the drawing: its solids projected along the light. What
// casts one is what does in the 3D view, but for the furniture, which the drawing shows over the light. No three.js here.

/** What lets the light through, as in the 3D view: glass, and a balcony's open guard, one see-through sheet in the model. */
const CLEAR: ReadonlySet<Material> = new Set(["glass", "pane", "railing", "water", "flame"]);
const WALLS: ReadonlySet<Material> = new Set(["outer-wall", "inner-wall", "wall-top"]);
/** Furniture, and what hangs and lies by a window and a door. */
const INDOORS: ReadonlySet<Solid["kind"]> = new Set(["furniture", "curtain", "mat"]);

/** What a solid is part of, where the light in a room asks (insolation.ts). */
interface Part {
  /** The window or door it is the frame or the leaf of, as openingKey names it. */
  opening?: string;
  /** The stair, by its name, its placed plan's before it. */
  stair?: string;
}

/** A convex shadow on the ground, and what throws it. */
export interface Shadow extends Part {
  ring: Point[];
}

/** A window, door or opening by its line, on a site in the placed plan of this name. */
export const openingKey = (line: number, plan?: string): string => `${plan === undefined ? "" : `${plan}/`}@${line}`;

/** Something that casts a shadow: a convex footprint raised between two heights; flat pieces in space; or a body by its corners. */
interface Caster extends Part {
  footprint?: readonly Point[];
  /** The box round it, seen from above. */
  box: Box;
  bottom: number;
  top: number;
  /** Triangles, three values a corner. */
  faces?: readonly number[];
  /** The corners of a body with no hollows, three values each: a clump of leaves, a branch. */
  corners?: readonly number[];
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

/** The box round corners of three values each, seen from above. */
const boxAround = (corners: readonly number[]): Box => boxOf(Array.from({ length: corners.length / 3 }, (_, i) => ({ x: corners[3 * i]!, y: corners[3 * i + 1]! })));

const casters = new WeakMap<Scene3D, Caster[]>();

/** What of a model casts a shadow, found once: only the sun moves while the time slides. */
function castersOf(model: Scene3D): Caster[] {
  const known = casters.get(model);
  if (known) return known;
  const found: Caster[] = [];
  let of: Part = {};
  const prism = ({ footprint, bottom, top }: { footprint: readonly Point[]; bottom: number; top: number }): void => {
    for (const piece of isConvex(footprint) ? [footprint] : convexPieces(footprint)) found.push({ ...of, footprint: piece, box: boxOf(piece), bottom, top });
  };
  for (const [index, solid] of model.solids.entries()) {
    of = partOf(solid.id);
    if (solid.material === "foliage" || solid.id.endsWith(":trunk")) {
      const parts = solid.parts ?? [];
      // A bed of flowers is too low and too fine to draw leaf by leaf.
      if (parts.length === 0 || parts.some(({ material }) => material === "soil")) prism(solid);
      // A plant's clumps of leaves and branches in the shapes the 3D view gives them, in leaf all year.
      else parts.forEach((part, place) => {
        if (part.material === "litter" || part.material === "blossom") return;
        const sink = { positions: [] as number[], normals: [] as number[] };
        shaped(part.footprint, part.bottom, part.top, part.form, sink, Math.floor(hash(index, place) * 1e5));
        const corners = distinct(sink.positions);
        found.push({ ...of, corners, box: boxAround(corners), bottom: part.bottom, top: part.top });
      });
    }
    else if (INDOORS.has(solid.kind)) continue;
    // Outside steps go down from the floor they are at: low, and drawn over the light on the ground round them.
    else if (/(^|\/)steps@/.test(solid.id)) continue;
    else if (solid.material === "railing" && solid.id.startsWith("fence:")) {
      // An open fence is one see-through sheet in the model: its rails let stripes of light by.
      fenceParts(solid as StyledSolid, "modern").forEach((rail) => prism(rail));
    } else if (solid.surfaces?.length) {
      for (const { material, positions } of solid.surfaces) {
        // Over a window cut to a gable the wall comes with it.
        if (!CLEAR.has(material)) found.push({ ...(WALLS.has(material) ? {} : of), faces: positions, box: boxAround(positions), bottom: solid.bottom, top: solid.top });
      }
    } else if (solid.parts && (solid.kind !== "door" || solid.parts.some((part) => CLEAR.has(part.material)))) {
      // A window's frame, a glass door's, the slats of a railing or a partition: the light comes by between them.
      for (const part of solid.parts) if (!CLEAR.has(part.material)) prism(part);
    } else if (!CLEAR.has(solid.material)) prism(solid);
  }
  casters.set(model, found);
  return found;
}

/** The corners of some triangles in metres, each once, in millimetres. */
function distinct(positions: readonly number[]): number[] {
  const corners = new Map<string, number[]>();
  for (let i = 0; i < positions.length; i += 3) {
    const corner = [0, 1, 2].map((k) => Math.round(positions[i + k]! * 1000));
    corners.set(corner.join(), corner);
  }
  return [...corners.values()].flat();
}

function partOf(id: string): Part {
  const [, plan = "", kind, name] = /^(.*\/)?(window|door|opening|stair)[@:]([^:~]+)/.exec(id) ?? [];
  return kind === "stair" ? { stair: `${plan}${name}` } : kind ? { opening: `${plan}@${name}` } : {};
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

/** Whether two boxes overlap. */
export const meet = (a: Box, b: Box): boolean => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;

/**
 * The shadows of a model on level ground at `height`, lit from `sun`, a unit vector towards it: convex polygons in plan
 * millimetres that overlap, all anticlockwise, so that they fill as one. With `within`, only those that reach one of its
 * boxes. None with the sun down.
 */
export function thrownShadows(model: Scene3D, sun: { x: number; y: number; z: number }, height: number, within?: readonly Box[]): Shadow[] {
  if (sun.z <= 0) return [];
  const slope = 1 / Math.max(0.001, sun.z);
  const across = -sun.x * slope;
  const along = -sun.y * slope;
  const shadows: Shadow[] = [];
  const lands = (box: Box): boolean => !within || within.some((ground) => meet(box, ground));
  // Most of a model shades none of the boxes: told by the box round a caster, thrown from its foot and from its top.
  const reaches = ({ box, bottom, top }: Caster): boolean => {
    const from = Math.max(0, bottom - height);
    const to = top - height;
    return lands({
      minX: box.minX + Math.min(across * from, across * to), maxX: box.maxX + Math.max(across * from, across * to),
      minY: box.minY + Math.min(along * from, along * to), maxY: box.maxY + Math.max(along * from, along * to)
    });
  };
  const add = (points: Point[], { opening, stair }: Part): void => {
    const size = signedArea(points);
    if (Math.abs(size) < 1 || !lands(boxOf(points))) return;
    shadows.push({ ring: size > 0 ? points : points.reverse(), ...(opening ? { opening } : {}), ...(stair ? { stair } : {}) });
  };
  for (const caster of castersOf(model)) {
    const { footprint, bottom, top, faces, corners } = caster;
    // What stands no higher than the ground throws nothing on it, and only what is over it of what does.
    if (top <= height + 1 || !reaches(caster)) continue;
    if (faces) {
      for (let i = 0; i + 8 < faces.length; i += 9) {
        const over = above([0, 3, 6].map((k) => ({ x: faces[i + k]!, y: faces[i + k + 1]!, z: faces[i + k + 2]! - height })));
        if (over.length >= 3) add(over.map(({ x, y, z }) => ({ x: x + across * z, y: y + along * z })), caster);
      }
      continue;
    }
    if (corners) {
      const thrown: Point[] = [];
      for (let i = 0; i < corners.length; i += 3) {
        const z = Math.max(0, corners[i + 2]! - height);
        thrown.push({ x: corners[i]! + across * z, y: corners[i + 1]! + along * z });
      }
      add(convexHull(thrown), caster);
      continue;
    }
    const from = Math.max(0, bottom - height);
    const to = top - height;
    const low = footprint!.map(({ x, y }) => ({ x: x + across * from, y: y + along * from }));
    const high = footprint!.map(({ x, y }) => ({ x: x + across * to, y: y + along * to }));
    add(convexHull([...low, ...high]), caster);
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
