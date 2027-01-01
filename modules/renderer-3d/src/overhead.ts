import type { Point } from "@plandl/core";
import { stairUnderside, undersideAt } from "@plandl/core/geometry";
import type { LowCeiling } from "@plandl/core/geometry";
import { anticlockwise as ccw, area as areaOf, clipConvex, subtractConvex } from "./geometry.js";
import type { LoftSection, Part, Solid } from "./scene.js";

// What is over a piece of furniture where the room is lower than its ceiling: a stair's flight or landing, or the slope of
// an attic's roof. The plain look and the styles cut what they draw with the same function here, so nothing of either
// reaches through it.

/** A plane over a convex outline: `z` high at (x, y), rising by dx and dy, mm in the model. */
export interface Overhead {
  outline: Point[];
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
}

/** A piece stops this far short of what is over it, mm. */
export const FIT = 10;
/** A part of a style's that ends this far short of it, mm, still fits. */
const TOUCH = 1;
/** Edges rounded off by this or less, mm, are square where a part is cut. */
const SQUARED = 12;
/** A cut part keeps its faces apart where its top is steeper than this: a loft shades a gentler turn as one curve. */
const STEEP = Math.tan((38 * Math.PI) / 180);

type Box = Parameters<typeof stairUnderside>[0]["bounds"];
type At = Point & { z: number };

/** What `cutTo` cuts: a part of the plain look or of a style, in any of their forms. */
export interface Cuttable {
  footprint: Point[];
  bottom: number;
  top: number;
  form?: { shape?: string; radius?: number; taper?: number; sections?: LoftSection[]; knots?: At[]; rings?: readonly (readonly At[])[] } | undefined;
  faces?: number[];
}

export const heightOver = (over: Overhead, { x, y }: Point): number => over.z + (x - over.x) * over.dx + (y - over.y) * over.dy;

/** The part of a convex polygon where `value`, which changes evenly across it, is not negative. */
export function keepWhere(polygon: readonly Point[], value: (at: Point) => number): Point[] {
  return polygon.flatMap((p, k) => {
    const q = polygon[(k + 1) % polygon.length]!;
    const [vp, vq] = [value(p), value(q)];
    const kept = vp >= 0 ? [p] : [];
    if ((vp >= 0) === (vq >= 0)) return kept;
    const t = vp / (vp - vq);
    return [...kept, { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }];
  });
}

/** The undersides of stairs over the rooms of a storey whose floor is at `floor`: level, or sloping between two lines. */
export function stairOverheads(ceilings: readonly LowCeiling[], floor: number): Overhead[] {
  return ceilings.flatMap(({ part, box }) => {
    const axis = part.toward === "LEFT" || part.toward === "RIGHT" ? "X" : "Y";
    const [low, high] = [box[`min${axis}`], box[`max${axis}`]];
    const bends = part.toward && part.span ? part.span.filter((at) => at > low + 1 && at < high - 1).sort((a, b) => a - b) : [];
    const stops = [low, ...bends, high];
    return stops.slice(1).map((to, k): Overhead => {
      const { minX, maxX, minY, maxY }: Box = { ...box, [`min${axis}`]: stops[k]!, [`max${axis}`]: to };
      const at = (x: number, y: number): number => floor + undersideAt(part, { x, y });
      const z = at(minX, minY);
      return {
        outline: [{ x: minX, y: minY }, { x: maxX, y: minY }, { x: maxX, y: maxY }, { x: minX, y: maxY }],
        x: minX, y: minY, z,
        dx: (at(maxX, minY) - z) / (maxX - minX),
        dy: (at(minX, maxY) - z) / (maxY - minY)
      };
    });
  });
}

/** A roof's underside given as triangles: those of one slope joined, as far as what they make together is convex. */
export function roofOverheads(triangles: ReadonlyArray<readonly At[]>): Overhead[] {
  const planes: Overhead[] = [];
  for (const triangle of triangles) {
    const [a, b, c] = triangle as [At, At, At];
    const det = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    if (Math.abs(det) < 2) continue;
    const dx = ((b.z - a.z) * (c.y - a.y) - (c.z - a.z) * (b.y - a.y)) / det;
    const dy = ((c.z - a.z) * (b.x - a.x) - (b.z - a.z) * (c.x - a.x)) / det;
    let plane: Overhead = { outline: ccw(triangle.map(({ x, y }) => ({ x, y }))), x: a.x, y: a.y, z: a.z, dx, dy };
    for (let k = 0; k < planes.length; k += 1) {
      const other = planes[k]!;
      if (other.outline.some((point) => Math.abs(heightOver(plane, point) - heightOver(other, point)) > 0.5)) continue;
      const both = hull([...other.outline, ...plane.outline]);
      if (Math.abs(areaOf(both) - areaOf(other.outline) - areaOf(plane.outline)) > 1 + areaOf(both) * 1e-6) continue;
      plane = { ...other, outline: both };
      planes.splice(k, 1);
      k = -1;
    }
    planes.push(plane);
  }
  return planes;
}

/** The convex outline round some points, anticlockwise, without the corners that turn nowhere. */
function hull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((p, q) => p.x - q.x || p.y - q.y);
  const half = (list: readonly Point[]): Point[] => {
    const kept: Point[] = [];
    for (const point of list) {
      while (kept.length > 1) {
        const [p, q] = [kept.at(-2)!, kept.at(-1)!];
        const length = Math.hypot(point.x - p.x, point.y - p.y) || 1;
        if (((q.x - p.x) * (point.y - p.y) - (q.y - p.y) * (point.x - p.x)) / length > 0.01) break;
        kept.pop();
      }
      kept.push(point);
    }
    return kept.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** The lowest there is over an outline: Infinity where nothing is. */
export function lowestUnder(overheads: readonly Overhead[], outline: readonly Point[]): number {
  let lowest = Infinity;
  for (const over of overheads) {
    const shared = clipConvex(outline, over.outline);
    if (shared.length < 3 || areaOf(shared) < 0.5) continue;
    lowest = Math.min(lowest, ...shared.map((point) => heightOver(over, point)));
  }
  return lowest;
}

/** Those of them that are over an outline, or within `reach` of it, mm. */
export function overheadsNear(overheads: readonly Overhead[], outline: readonly Point[], reach: number): Overhead[] {
  const xs = outline.map(({ x }) => x), ys = outline.map(({ y }) => y);
  const [x0, x1, y0, y1] = [Math.min(...xs) - reach, Math.max(...xs) + reach, Math.min(...ys) - reach, Math.max(...ys) + reach];
  const box = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  return overheads.filter((over) => areaOf(clipConvex(box, over.outline)) > 1);
}

/** The highest points of a part whose form is not as high all over: undefined for one that is. */
function crest(part: Cuttable): At[] | undefined {
  const { footprint, bottom, top, form, faces } = part;
  if (faces) return Array.from({ length: faces.length / 3 }, (_, k) => ({ x: faces[3 * k]!, y: faces[3 * k + 1]!, z: faces[3 * k + 2]! }));
  switch (form?.shape) {
    case "loft": {
      const [c0, c1, , c3] = footprint as [Point, Point, Point, Point];
      return (form.sections ?? []).flatMap(({ v, ring }) => ring.map(([u, w]) => ({
        x: c0.x + (c1.x - c0.x) * u + (c3.x - c0.x) * v,
        y: c0.y + (c1.y - c0.y) * u + (c3.y - c0.y) * v,
        z: bottom + (top - bottom) * w
      })));
    }
    case "skin": return form.rings?.flat();
    case "hose": return form.knots?.flatMap((knot) => [0, 1, 2, 3].map((k) => ({
      x: knot.x + Math.round(Math.cos(k * Math.PI / 2)) * (form.radius ?? 8),
      y: knot.y + Math.round(Math.sin(k * Math.PI / 2)) * (form.radius ?? 8),
      z: knot.z + (form.radius ?? 8)
    })));
    case "ellipsoid": {
      const xs = footprint.map(({ x }) => x), ys = footprint.map(({ y }) => y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      return [0, 0.3, 0.6, 0.85, 1].flatMap((r) => Array.from({ length: r ? 16 : 1 }, (_, k) => ({
        x: (x0 + x1) / 2 + ((x1 - x0) / 2) * r * Math.cos(k * Math.PI / 8),
        y: (y0 + y1) / 2 + ((y1 - y0) / 2) * r * Math.sin(k * Math.PI / 8),
        z: (bottom + top) / 2 + ((top - bottom) / 2) * Math.sqrt(1 - r * r)
      })));
    }
    default: return undefined;
  }
}

/** Whether a part keeps `gap` clear of what is over it. */
export function fits(part: Cuttable, overheads: readonly Overhead[], gap = TOUCH): boolean {
  const points = crest(part);
  if (!points) return part.top <= lowestUnder(overheads, part.footprint) - gap + 1e-6;
  return overheads.every((over) => {
    const xs = over.outline.map(({ x }) => x), ys = over.outline.map(({ y }) => y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return points.every((point) => point.x < x0 || point.x > x1 || point.y < y0 || point.y > y1
      || point.z <= heightOver(over, point) - gap || !within(point, over.outline));
  });
}

/** A point this near the edge of an outline, mm, is beside it: a top that steps up there does so at the edge. */
const EDGE = 0.3;

/** Whether a point is in a convex outline, anticlockwise. */
const within = (point: Point, outline: readonly Point[]): boolean => outline.every((p, k) => {
  const q = outline[(k + 1) % outline.length]!;
  return (q.x - p.x) * (point.y - p.y) - (q.y - p.y) * (point.x - p.x) >= EDGE * Math.hypot(q.x - p.x, q.y - p.y);
});

/** Whether an outline turns the same way at every corner. */
function convex(outline: readonly Point[]): boolean {
  const anticlockwise = ccw(outline);
  return anticlockwise.every((p, k) => {
    const q = anticlockwise[(k + 1) % anticlockwise.length]!, r = anticlockwise[(k + 2) % anticlockwise.length]!;
    return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) >= -1;
  });
}

/** A block over a convex outline, its top on a plane: a loft, or level. */
function sloping<P extends Cuttable>(part: P, footprint: Point[], over: Overhead): P {
  const heights = footprint.map((point) => Math.min(part.top, heightOver(over, point) - FIT));
  const top = Math.max(...heights), low = Math.min(...heights);
  if (top - low < 1) return { ...part, footprint, top: low };
  const steep = Math.hypot(over.dx, over.dy) > STEEP ? { crease: 5 } : {};
  const share = (height: number): number => (height - part.bottom) / (top - part.bottom);
  const [p, q, r, s] = footprint as [Point, Point, Point, Point];
  if (footprint.length === 4 && Math.hypot(p.x + r.x - q.x - s.x, p.y + r.y - q.y - s.y) < 1) {
    const [a, b, c, d] = heights.map(share) as [number, number, number, number];
    return { ...part, footprint, top, form: { shape: "loft", sections: [{ v: 0, ring: [[0, 0], [1, 0], [1, b], [0, a]] }, { v: 1, ring: [[0, 0], [1, 0], [1, c], [0, d]] }], ...steep } };
  }
  // Any other outline in slices across the box round it, one at each of its corners.
  const length = Math.hypot(q.x - p.x, q.y - p.y);
  const along = { x: (q.x - p.x) / length, y: (q.y - p.y) / length };
  const local = footprint.map(({ x, y }) => ({ u: (x - p.x) * along.x + (y - p.y) * along.y, v: (y - p.y) * along.x - (x - p.x) * along.y }));
  const us = local.map(({ u }) => u), vs = local.map(({ v }) => v);
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const at = (u: number, v: number): Point => ({ x: p.x + along.x * u - along.y * v, y: p.y + along.y * u + along.x * v });
  const stops = [...vs].sort((a, b) => a - b).filter((v, k, all) => k === 0 || v - all[k - 1]! > 0.1);
  const sections = stops.map((v): LoftSection => {
    const across = local.flatMap((a, k) => {
      const b = local[(k + 1) % local.length]!;
      if (Math.abs(a.v - v) <= 0.1) return [a.u];
      return (a.v - v) * (b.v - v) < 0 && Math.abs(b.v - v) > 0.1 ? [a.u + ((b.u - a.u) * (v - a.v)) / (b.v - a.v)] : [];
    });
    const [left, right] = [Math.min(...across), Math.max(...across)];
    const [l, m] = [left, right].map((u) => (u - u0) / (u1 - u0)) as [number, number];
    const [zl, zm] = [left, right].map((u) => share(Math.min(part.top, heightOver(over, at(u, v)) - FIT))) as [number, number];
    return { v: (v - v0) / (v1 - v0), ring: [[l, 0], [m, 0], [m, zm], [l, zl]] };
  });
  return { ...part, footprint: [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], top, form: { shape: "loft", sections, ...steep } };
}

/**
 * A part cut to what is over it: itself where it fits. A plain block is cut to the slope, and a part of another shape
 * level, or left out where too little of it would be left.
 */
export function cutTo<P extends Cuttable>(part: P, overheads: readonly Overhead[], gap = TOUCH): P[] {
  if (fits(part, overheads, gap)) return [part];
  const { form, faces, ...rest } = part;
  const block = !faces && (!form || (form.shape === "rounded" && (form.radius ?? 20) <= SQUARED)) && (form?.taper ?? 1) === 1 && convex(part.footprint);
  if (!block) {
    const high = lowestUnder(overheads, part.footprint) - FIT;
    if (faces || form?.shape === "skin" || form?.shape === "hose" || form?.shape === "lathe" || form?.shape === "rim") return [];
    const tall = high - part.bottom;
    const whole = form?.shape === "loft" || form?.shape === "ellipsoid" || form?.shape === "roller" || (form?.taper ?? 1) !== 1;
    return tall <= (whole ? (part.top - part.bottom) / 2 : FIT) ? [] : [{ ...part, top: Math.min(part.top, high) }];
  }
  const plain = rest as P;
  let left = [ccw(part.footprint)];
  const cut: P[] = [];
  const some = (outline: Point[]): boolean => outline.length >= 3 && areaOf(outline) > 1;
  for (const over of overheads) {
    const under = left.map((piece) => ccw(clipConvex(piece, over.outline))).filter(some);
    if (under.length === 0) continue;
    left = left.flatMap((piece) => subtractConvex(piece, over.outline)).filter(some);
    const clear = (point: Point): number => heightOver(over, point) - FIT;
    for (const piece of under) {
      const full = clean(keepWhere(piece, (point) => clear(point) - part.top));
      if (some(full)) cut.push({ ...plain, footprint: full });
      const low = clean(keepWhere(keepWhere(piece, (point) => part.top - clear(point)), (point) => clear(point) - part.bottom - FIT));
      if (some(low)) cut.push(sloping(plain, low, over));
    }
  }
  return [...left.map((footprint) => ({ ...plain, footprint })), ...cut];
}

/** An outline without the corners that lie on each other or on the line between their neighbours. */
function clean(outline: readonly Point[]): Point[] {
  const apart = outline.filter((p, k) => {
    const q = outline[(k + 1) % outline.length]!;
    return Math.hypot(q.x - p.x, q.y - p.y) > 0.05;
  });
  return apart.filter((q, k) => {
    const p = apart[(k + apart.length - 1) % apart.length]!, r = apart[(k + 1) % apart.length]!;
    return Math.abs((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)) > 0.05 * Math.hypot(r.x - p.x, r.y - p.y);
  });
}

/** A board `thick` under the slope that a block was cut to, `by` mm under its top: a lid on what the block encloses. */
export function lid<P extends Cuttable>(piece: P, thick: number, by: number): P {
  const sections = piece.form?.shape === "loft" ? piece.form.sections : undefined;
  if (!sections) return { ...piece, bottom: Math.max(piece.bottom, piece.top - by - thick), top: piece.top - by };
  const up = piece.top - piece.bottom;
  const tops = sections.flatMap(({ ring }) => [ring[2]![1], ring[3]![1]]).map((w) => piece.bottom + w * up - by);
  const bottom = Math.max(piece.bottom, Math.min(...tops) - thick), top = piece.top - by;
  const share = (height: number): number => (Math.max(bottom, height) - bottom) / (top - bottom);
  return {
    ...piece, bottom, top,
    form: {
      ...piece.form, shape: "loft",
      sections: sections.map(({ v, ring }) => {
        const [l, m, zm, zl] = [ring[0]![0], ring[1]![0], piece.bottom + ring[2]![1] * up - by, piece.bottom + ring[3]![1] * up - by];
        return { v, ring: [[l, share(zl - thick)], [m, share(zm - thick)], [m, share(zm)], [l, share(zl)]] as Array<[number, number]> };
      })
    }
  };
}

/** How thick a wardrobe's boards are, mm. */
export const WARDROBE_BOARD = 18;
/** And those of a wall cabinet in the styles (styled/casework.ts), mm. */
const CABINET_BOARD = 17;
/** The lid along a slope keeps this far inside the sides, and in from the back and the front, mm. */
const INSIDE = 20;
const INSIDE_BACK = 14;
/** And this far under the tops of the boards that stand, which would flicker with it nearer, mm. */
const LID_UNDER = 3;

/**
 * Parts cut to what is over them, of a piece of furniture `top` high. Where a slope takes the board on top of a wardrobe or a
 * wall cabinet away, one lies along the slope between its sides instead.
 */
export function cutParts<P extends Cuttable>(parts: readonly P[], top: number, bottom: number, overheads: readonly Overhead[], gap = TOUCH): P[] {
  return parts.flatMap((part): P[] => {
    const cut = cutTo(part, overheads, gap);
    const board = !part.form && !part.faces && part.footprint.length === 4 && Math.abs(part.top - top) < 1 && part.top - part.bottom < WARDROBE_BOARD + 0.1 && part.top - part.bottom > CABINET_BOARD - 0.1;
    if (!board || cut[0] === part) return cut;
    const [a, b, c, d] = part.footprint as [Point, Point, Point, Point];
    const wide = Math.hypot(b.x - a.x, b.y - a.y), deep = Math.hypot(d.x - a.x, d.y - a.y);
    if (Math.min(wide, deep) < 100) return cut;
    const [u, v] = [INSIDE / wide, INSIDE_BACK / deep];
    const at = (s: number, t: number): Point => ({ x: a.x + (b.x - a.x) * s + (d.x - a.x) * t, y: a.y + (b.y - a.y) * s + (d.y - a.y) * t });
    const inner = { ...part, bottom, footprint: [at(u, v), at(1 - u, v), at(1 - u, 1 - v), at(u, 1 - v)] };
    return [...cut, ...cutTo(inner, overheads, gap).filter((piece) => piece.top < part.top - 1 || piece.form).map((piece) => lid(piece, part.top - part.bottom, LID_UNDER))];
  });
}

/** One level plane over a whole outline, as low as the lowest of some over it. */
function levelOver(overheads: readonly Overhead[], outline: readonly Point[]): Overhead[] {
  const z = lowestUnder(overheads, outline);
  if (!Number.isFinite(z)) return [];
  const xs = outline.map(({ x }) => x), ys = outline.map(({ y }) => y);
  const [x0, x1, y0, y1] = [Math.min(...xs) - 200, Math.max(...xs) + 200, Math.min(...ys) - 200, Math.max(...ys) + 200];
  return [{ outline: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], x: x0, y: y0, z, dx: 0, dy: 0 }];
}

/** How far round a piece what is over it can matter to what a style draws of it, mm. */
const ROUND = 250;

/**
 * A piece of furniture with what is over it. Where it is too high it is cut down to fit, its plain parts to the slope and
 * the others level, and `whole` keeps how it was for the styles, which draw their own shapes and cut those.
 */
export function fitUnder(solid: Solid, all: readonly Overhead[]): Solid {
  const near = overheadsNear(all, solid.footprint, ROUND);
  if (near.length === 0) return solid;
  // A door that slides, straight or round a curve, is as high as it can be all the way.
  const slides = solid.slide !== undefined || (solid.hinge !== undefined && solid.parts!.filter(({ material }) => material === "glass").length > 1);
  const way = slides ? [...solid.footprint, ...solid.open!.flatMap(({ footprint }) => footprint)] : undefined;
  const overhead = way ? levelOver(near, hull(way)) : near;
  const limit = (footprint: readonly Point[]): number => lowestUnder(overhead, footprint) - FIT;
  const fit = (parts: readonly Part[]): Part[] => cutParts(parts, solid.top, solid.bottom, overhead, FIT);
  const parts = solid.parts && fit(solid.parts);
  const same = parts ? parts.length === solid.parts!.length && parts.every((part, k) => part === solid.parts![k]) : solid.top <= limit(solid.footprint);
  if (same) return { ...solid, overhead };
  const top = Math.max(solid.bottom + FIT, parts && parts.length > 0 ? Math.min(solid.top, Math.max(...parts.map((part) => part.top))) : Math.min(solid.top, limit(solid.footprint)));
  // A leaf swings out from under the stair as it stands shut: as high as it is there.
  const open = solid.open && solid.parts ? solid.open.flatMap((part, k) => {
    const shut = solid.parts![k] ? fit([solid.parts![k]!]) : [part];
    return shut.length > 0 ? [{ ...part, top: Math.min(part.top, Math.max(...shut.map((piece) => piece.top))) }] : [];
  }) : undefined;
  return {
    ...solid, top, overhead, ...(parts ? { parts, whole: { parts: solid.parts!, top: solid.top } } : {}), ...(open ? { open } : {}),
    ...(solid.grip ? { grip: { ...solid.grip, top: Math.min(solid.grip.top, top) } } : {})
  };
}
