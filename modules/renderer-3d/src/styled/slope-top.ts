import type { StyledFrame } from "./frame.js";
import type { StyledPart } from "./types.js";

// The top of a front that is cut to the slope of a stair over it: how high it is along its width, and what lies a rail's
// width inside it.

/** A point of a front seen from before it: across it, and up. */
export interface FrontPoint {
  a: number;
  z: number;
}

/** A front's top edge from its left to its right, `a` never falling: a step in it is two points at one `a`. */
export type Top = readonly FrontPoint[];

/** Points nearer each other than this are one, and a bend smaller than it is none, mm. */
const SAME = 0.01;
/** The scene rounds a piece's corners to a tenth of a millimetre: two a little further apart can be one place across a turned leaf. */
const ROUNDED = 0.25;

/** A level top. */
export const level = (a0: number, a1: number, z: number): Top => [
  { a: a0, z },
  { a: a1, z }
];

/** The corners of a panel's piece, with how high it is at each above `bottom`. Undefined for a shape that scene.ts cuts none to. */
function corners(piece: StyledPart, f: StyledFrame, bottom: number): { a: number; d: number; z: number }[] | undefined {
  const high = piece.top - bottom;
  let heights = piece.footprint.map(() => high);
  if (piece.form) {
    // To a slope (under-stair.ts): the two heights of its back, then those of its front.
    if (piece.form.shape !== "loft" || piece.footprint.length !== 4) return undefined;
    const [back, front] = (piece.form.sections ?? []).map(({ ring }) => ring);
    if (back?.length !== 4 || front?.length !== 4) return undefined;
    const low = piece.bottom - bottom;
    heights = [back[3]!, back[2]!, front[2]!, front[3]!].map(([, w]) => low + (high - low) * w);
  }
  return piece.footprint.map((point, k) => ({ ...f.local(point), z: heights[k]! }));
}

/**
 * The top of a panel made of pieces, above `bottom`: at each place across it as low as it is anywhere in its thickness.
 * Undefined where the pieces leave a gap.
 */
export function topOf(pieces: readonly StyledPart[], f: StyledFrame, bottom: number): Top | undefined {
  const outlines = pieces.map((piece) => corners(piece, f, bottom));
  const edges = outlines.map((outline) => outline?.map((p, k) => [p, outline[(k + 1) % outline.length]!] as const));
  const stops = [0, f.width, ...outlines.flatMap((outline) => outline?.map(({ a }) => a) ?? [])].sort((p, q) => p - q).filter((a, k, all) => k === 0 || a - all[k - 1]! > ROUNDED);
  const top: FrontPoint[] = [];
  for (let k = 1; k < stops.length; k++) {
    const [a0, a1] = [stops[k - 1]!, stops[k]!];
    const middle = (a0 + a1) / 2;
    let [z0, z1, deep] = [Infinity, Infinity, 0];
    for (const piece of edges) {
      if (!piece) return undefined;
      const ds: number[] = [];
      for (const [p, q] of piece) {
        if ((p.a < middle) === (q.a < middle)) continue;
        const at = (a: number, key: "d" | "z"): number => p[key] + ((q[key] - p[key]) * (a - p.a)) / (q.a - p.a);
        z0 = Math.min(z0, at(a0, "z"));
        z1 = Math.min(z1, at(a1, "z"));
        ds.push(at(middle, "d"));
      }
      if (ds.length > 1) deep += Math.max(...ds) - Math.min(...ds);
    }
    if (deep < f.depth - 1) return undefined;
    top.push({ a: a0, z: z0 }, { a: a1, z: z1 });
  }
  return plain(top);
}

/** Without the points that bend nothing. */
function plain(top: Top): Top {
  const kept: FrontPoint[] = [];
  for (const point of top) {
    const last = kept.at(-1);
    if (last && Math.hypot(point.a - last.a, point.z - last.z) < SAME) continue;
    const before = kept.at(-2);
    if (before && last) {
      const [da, dz] = [point.a - before.a, point.z - before.z];
      const off = Math.abs((last.a - before.a) * dz - (last.z - before.z) * da) / Math.hypot(da, dz);
      const between = (last.a - before.a) * da + (last.z - before.z) * dz;
      if (off < SAME && between > 0 && between < da * da + dz * dz) kept.pop();
    }
    kept.push(point);
  }
  return kept;
}

/** The line `by` mm inside a top, measured square to each of its slopes, its corners mitred. It runs on past both ends: see `along`. */
export function inside(top: Top, by: number): Top {
  let edges = top.slice(1).map((q, k) => {
    const p = top[k]!;
    const length = Math.hypot(q.a - p.a, q.z - p.z);
    const [da, dz] = [(q.a - p.a) / length, (q.z - p.z) / length];
    return { a: p.a + dz * by, z: p.z - da * by, da, dz };
  });
  for (;;) {
    const bends: FrontPoint[] = [];
    let gone: (typeof edges)[number] | undefined;
    for (let k = 1; k < edges.length && !gone; k++) {
      const [p, q] = [edges[k - 1]!, edges[k]!];
      const turn = p.da * q.dz - p.dz * q.da;
      // Two that run side by side, what was between them gone: the lower one stays.
      if (Math.abs(turn) < 1e-6) {
        gone = p.da * (q.z - p.z) - p.dz * (q.a - p.a) > 0 ? q : p;
        break;
      }
      const t = ((q.a - p.a) * q.dz - (q.z - p.z) * q.da) / turn;
      const bend = { a: p.a + p.da * t, z: p.z + p.dz * t };
      const last = bends.at(-1);
      // An edge shorter than its corners take up has none of it left.
      if (last && (bend.a - last.a) * p.da + (bend.z - last.z) * p.dz <= 0) gone = p;
      bends.push(bend);
    }
    if (gone) {
      const without = gone;
      edges = edges.filter((edge) => edge !== without);
      continue;
    }
    const on = ({ a, z, da, dz }: FrontPoint & { da: number; dz: number }, at: number): FrontPoint => ({ a: at, z: z + ((at - a) * dz) / da });
    const [first, last] = [edges[0]!, edges.at(-1)!];
    return [on(first, Math.min(top[0]!.a, bends[0]?.a ?? Infinity) - 1), ...bends, on(last, Math.max(top.at(-1)!.a, bends.at(-1)?.a ?? -Infinity) + 1)];
  }
}

/** The stretch of a top from `a0` to `a1`. */
export function along(top: Top, a0: number, a1: number): Top {
  const at = (a: number, k: number): FrontPoint => {
    const [p, q] = [top[k]!, top[k + 1]!];
    return { a, z: q.a - p.a < 1e-9 ? p.z : p.z + ((q.z - p.z) * (a - p.a)) / (q.a - p.a) };
  };
  // Where there is a step at either end, the side of it that is in the stretch.
  let from = top.findIndex((_, k) => k + 1 < top.length && top[k + 1]!.a > a0 + 1e-9);
  let to = top.findLastIndex((p) => p.a < a1 - 1e-9);
  from = Math.max(0, from);
  to = Math.min(top.length - 2, to);
  return plain([at(a0, from), ...top.slice(from + 1, to + 1), at(a1, to)]);
}

/** The lowest a top is from `a0` to `a1`. */
export const lowest = (top: Top, a0: number, a1: number): number => Math.min(...along(top, a0, a1).map(({ z }) => z));
