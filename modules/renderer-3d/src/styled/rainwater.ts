// Gutters along a pitched roof's eaves with their straps and end plates, pipes down the walls or posts that can carry
// them, and covers along its ridges. All worked out from the roof's own triangles, mm.
import type { Point } from "@plandl/core";
import { SLAB_THICKNESS } from "@plandl/core/geometry";
import type { StyledMaterial, StyledSolid, StyleName } from "./types.js";

/** A level edge of a roof: from (x, y) at height `z`, `length` along (dx, dy), with the downhill side on its right. */
export interface RoofRun {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  length: number;
  /** Along the top, where two pitches meet; else an eave. */
  ridge: boolean;
}

/** Where a pipe goes down: `u` along the run and `d` out from it, to the ground at `base`. */
export interface Outlet {
  u: number;
  d: number;
  base: number;
}

/** Triangles of one material, mm: a gutter, or a pipe hung at the height `anchor`, or a cover over a ridge at the height `ridge`. */
export interface Drainage {
  /** Tells it from the roof's other surfaces: it moves in one piece. */
  rainwater: true;
  material: StyledMaterial;
  positions: number[];
  downpipe?: true;
  anchor?: number;
  ridge?: number;
}

/** A roof's eaves and ridges. A shed roof's high edge is a flashing, and neither. */
export function roofRuns(roof: Pick<StyledSolid, "surfaces">): RoofRun[] {
  const runs: RoofRun[] = [];
  for (const { material, positions: p } of roof.surfaces ?? []) {
    if (material !== "roof-tile" && material !== "roof") continue;
    let low = Infinity;
    let high = -Infinity;
    for (let i = 2; i < p.length; i += 3) {
      low = Math.min(low, p[i]!);
      high = Math.max(high, p[i]!);
    }
    if (high - low < 1) continue;
    const edges = new Map<string, RoofRun & { shared?: boolean }>();
    for (let i = 0; i < p.length; i += 9) {
      for (let j = 0; j < 3; j++) {
        const a = i + 3 * j;
        const b = i + 3 * ((j + 1) % 3);
        const c = i + 3 * ((j + 2) % 3);
        const z = p[a + 2]!;
        if (p[b + 2] !== z || (z !== low && z !== high) || p[c + 2] === z) continue;
        const x = p[a]!;
        const y = p[a + 1]!;
        const u = p[b]!;
        const v = p[b + 1]!;
        const length = Math.hypot(u - x, v - y);
        if (length < 1) continue;
        const id = [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v), z].join(",");
        const twin = edges.get(id);
        if (twin) {
          twin.shared = true;
          continue;
        }
        // Turned so that the downhill side is on the right, on mirrored sites too.
        const flip = (u - x) * (p[c + 1]! - y) < (v - y) * (p[c]! - x);
        const sign = flip ? -1 : 1;
        edges.set(id, {
          x: flip ? u : x,
          y: flip ? v : y,
          z,
          dx: ((u - x) / length) * sign,
          dy: ((v - y) / length) * sign,
          length,
          ridge: z === high
        });
      }
    }
    for (const { shared, ...edge } of edges.values()) if (edge.ridge === !!shared) runs.push(edge);
  }
  return runs;
}

/** A point along a run and out from it. */
function local(run: RoofRun, point: Point): { u: number; d: number } {
  const x = point.x - run.x;
  const y = point.y - run.y;
  return { u: x * run.dx + y * run.dy, d: x * run.dy - y * run.dx };
}

/** A stretch of wall, or a post, that a pipe can be fixed to: from `lo` to `hi` along the run, its face `face` out. */
interface Support {
  lo: number;
  hi: number;
  face: number;
  top: number;
  bottom: number;
  storey: number;
}

/**
 * Where a run's water goes down, or nowhere. It needs uninterrupted masonry all the way to the ground, or one of the
 * posts this terrace's roof stands on: a window's head and sill alone cannot carry a pipe across the glass.
 */
export function outlet(run: RoofRun, roof: Pick<StyledSolid, "id">, solids: readonly StyledSolid[]): Outlet | undefined {
  const postPrefix = roof.id.match(/^(.*(?:terrace-roof|carport):[^:]+:)roof:/)?.[1];
  const supports: Support[] = [];
  const obstacles: { u: number; d: number }[][] = [];
  const prefix = roof.id.slice(0, roof.id.lastIndexOf("/") + 1);
  let base = Infinity;
  for (const s of solids) {
    if (!s.id.startsWith(prefix)) continue;
    if (s.kind === "roof" && s !== roof && s.top < run.z && s.surfaces) {
      obstacles.push(s.footprint.map((p) => local(run, p)));
      continue;
    }
    const carries = postPrefix
      ? s.kind === "post" && s.id.startsWith(`${postPrefix}post:`)
      : s.kind === "wall" && s.sides === "outer-wall" && !!s.outdoors?.length;
    if (!carries || s.top <= 0 || s.bottom >= run.z) continue;
    base = Math.min(base, Math.max(0, s.bottom));
    const poly = s.footprint.map((p) => local(run, p));
    for (const [i, a] of poly.entries()) {
      const b = poly[(i + 1) % poly.length]!;
      // Its outermost face, along the run and at most 1.6 m in under the eaves.
      if (Math.abs(a.d - b.d) > 1 || a.d > 1 || a.d < -1600) continue;
      if (!poly.every((p) => p.d <= a.d + 1)) continue;
      const outside = (o: Point): boolean => {
        const p = local(run, o);
        return Math.abs(p.u - (a.u + b.u) / 2) < 1 && Math.abs(p.d - a.d) < 1;
      };
      if (!postPrefix && !s.outdoors!.some(outside)) continue;
      const pad = postPrefix ? 0 : 78;
      const lo = Math.max(180, Math.min(a.u, b.u) + pad);
      const hi = Math.min(run.length - 180, Math.max(a.u, b.u) - pad);
      if (lo <= hi) supports.push({ lo, hi, face: a.d, top: s.top, bottom: s.bottom, storey: s.storey });
    }
  }
  const choices: (Outlet & { score: number })[] = [];
  for (const { lo, hi, face, bottom } of supports) {
    if (bottom > base + 2) continue;
    const inset = Math.min(120, (hi - lo) / 2);
    for (const u of [lo + inset, hi - inset, (hi + lo) / 2]) {
      const d = face + 68;
      // Avoid a lower porch or secondary roof under the offset bends.
      const blocked = obstacles.some(
        (poly) => poly.some((p) => p.u < u + 65) && poly.some((p) => p.u > u - 65) && poly.some((p) => p.d > d - 66) && poly.some((p) => p.d < 135)
      );
      if (blocked) continue;
      // Climb from the ground over the walls that stand on each other, a storey's floor between two.
      let end = base;
      let storey: number | undefined;
      const pieces = supports.filter((p) => u >= p.lo && u <= p.hi && Math.abs(face - p.face) < 2).sort((a, b) => a.bottom - b.bottom);
      for (const p of pieces) {
        const nextStorey = storey !== undefined && p.storey === storey + 1 && Math.abs(p.bottom - end - SLAB_THICKNESS) < 1;
        if (p.bottom > end + 2 && !nextStorey) continue;
        end = Math.max(end, p.top);
        storey = p.storey;
      }
      // Reach at least the first clamp below the angled offset.
      if (end < run.z - 425 - Math.abs(68 - d) * 0.45) continue;
      // Near an end of the run, and on the wall furthest out.
      choices.push({ u, d, base, score: Math.min(u, run.length - u) - face * 0.25 });
    }
  }
  return choices.sort((a, b) => a.score - b.score)[0];
}

/** A point of a gutter's section: out from the roof's edge and up from it. */
type Section = readonly [d: number, h: number];
type Spot = [x: number, y: number, z: number];

const arc = (r: number, n: number): Section[] =>
  Array.from({ length: n + 1 }, (_, i): Section => {
    const a = (Math.PI * i) / n;
    return [68 - r * Math.cos(a), -12 - r * Math.sin(a)];
  });
/** The gutters' sections: a box, a stepped one, and a half round. */
const PROFILES: Readonly<Record<StyleName, readonly Section[]>> = {
  modern: [
    [1, 0],
    [1, -88],
    [135, -88],
    [135, 0]
  ],
  "art-deco": [
    [1, 0],
    [1, -93],
    [89, -93],
    [89, -75],
    [108, -75],
    [108, -53],
    [125, -53],
    [125, -28],
    [144, -28],
    [144, 0]
  ],
  country: [[1, 0], ...arc(67, 12), [135, 0]]
};
/** How far a strap stands out from its gutter at least, and a gutter's end stays short of the plane of a wall it runs to, mm. */
const CLEAR = 3;
/** No gutter on an edge shorter than this, mm. */
const SHORTEST = 260;

/** A roof's gutters, pipes and ridge covers in a style; `solids` are all of the model's, whose walls the pipes go down. */
export function rainwater(roof: StyledSolid, solids: readonly StyledSolid[], style: StyleName): Drainage[] {
  const faces: Drainage[] = [];
  const modern = style === "modern";
  const country = style === "country";
  const metal = modern ? "dark" : country ? "copper" : "metal";
  const trim = modern ? "flashing" : country ? "copper" : "fascia";
  const runs = roofRuns(roof);
  for (const run of runs) {
    const { x, y, z, dx, dy, length: L } = run;
    if (L < SHORTEST) continue;
    const at = (u: number, d: number, h: number): Spot => [x + dx * u + dy * d, y + dy * u - dx * d, z + h];
    let p: number[] = [];
    function part(material: StyledMaterial, notes: Omit<Drainage, "rainwater" | "material" | "positions"> = {}): void {
      p = [];
      faces.push({ rainwater: true, positions: p, material, ...notes });
    }
    const quad = (a: Spot, b: Spot, c: Spot, d: Spot): number => p.push(...a, ...b, ...c, ...a, ...c, ...d);
    // How much further along the run its outer lip goes than its edge, for each mm out, to meet the next run's gutter at
    // a corner of a hipped roof, convex or re-entrant.
    const joint = (u: number): number | undefined => {
      const [endX, endY] = at(u, 0, 0);
      for (const other of runs) {
        if (other === run || other.ridge || other.length < SHORTEST || other.z !== z) continue;
        const edge = u === 0 ? other.length : 0;
        if (Math.hypot(other.x + other.dx * edge - endX, other.y + other.dy * edge - endY) > 0.1) continue;
        const dot = dx * other.dx + dy * other.dy;
        if (dot > -0.5) return (dx * other.dy - dy * other.dx) / (1 + dot);
      }
      return undefined;
    };
    const startJoint = run.ridge ? undefined : joint(0);
    const endJoint = run.ridge ? undefined : joint(L);
    const from = startJoint === undefined ? CLEAR : 0;
    const to = endJoint === undefined ? L - CLEAR : L;
    function channel(profile: readonly Section[], start: number, end: number): void {
      const point = (u: number, [d, h]: Section): Spot => at(u + d * (u === 0 ? (startJoint ?? 0) : u === L ? (endJoint ?? 0) : 0), d, h);
      for (let i = 1; i < profile.length; i++) {
        const a = profile[i - 1]!;
        const b = profile[i]!;
        quad(point(start, a), point(end, a), point(end, b), point(start, b));
      }
    }
    /** Closes a section at `u` with a fan of both-sided triangles about its middle. */
    function plate(u: number, section: readonly Section[], middle: Section): void {
      const c = at(u, ...middle);
      for (let i = 1; i < section.length; i++) {
        const a = at(u, ...section[i - 1]!);
        const b = at(u, ...section[i]!);
        p.push(...c, ...a, ...b, ...c, ...b, ...a);
      }
    }
    if (run.ridge) {
      // A rounded ridge cover with raised overlaps along individual tiles.
      const cap = (r: number): Section[] =>
        arc(r, 10)
          .map(([d, h]): Section => [d - 68, -h - 30])
          .reverse();
      part(country ? "clay" : metal, { ridge: z });
      channel(cap(86), -8, L + 8);
      for (let u = 250; u < L - 20; u += country ? 340 : 1200) channel(cap(92), u, u + 22);
      for (const u of [-8, L + 8]) plate(u, cap(86), [0, -18]);
      continue;
    }
    const outer = PROFILES[style];
    const inner = outer.map(([d, h]): Section => [68 + (d - 68) * 0.93, h * 0.93]);
    part(metal);
    channel([...outer, ...inner.reverse(), outer[0]!], from, to);
    const lip = outer.at(-1)![0];
    channel(
      [
        [lip - 7, -13],
        [lip + 6, -13],
        [lip + 6, 2],
        [lip - 7, 2],
        [lip - 7, -13]
      ],
      from,
      to
    );
    // End plates seal the trough. Straps wrap its outer curve.
    if (startJoint === undefined) plate(from, outer, [57, -16]);
    if (endJoint === undefined) plate(to, outer, [57, -16]);
    part(trim);
    const strap = outer.map(([d, h]): Section => [d + Math.sign(d - 68) * Math.max(Math.abs(d - 68) * 0.045, CLEAR), h && h + Math.min(h * 0.055, -CLEAR)]);
    const count = Math.ceil(L / 840);
    for (let j = 0; j < count; j++) {
      const start = ((j + 0.5) * L) / count;
      channel(strap, start - 12, start + 12);
    }
    const drain = outlet(run, roof, solids);
    if (!drain) continue;
    const { u, d, base } = drain;
    const low = base - z + 185;
    const bend = -300 - Math.abs(68 - d) * 0.45;
    if (low > bend - 290) continue;
    // Sweep a tube through the two offset elbows and turned-out shoe.
    // Rings at the bends bisect the adjacent axes so no joints are open.
    const n = modern ? 4 : 14;
    type Knot = readonly [d: number, h: number, r: number];
    function pipe(points: readonly Knot[]): void {
      const angle = (a: Knot, b: Knot): number => Math.atan2(b[0] - a[0], a[1] - b[1]);
      let last: Spot[] | undefined;
      for (const [i, knot] of points.entries()) {
        const [y, h, r] = knot;
        const before = points[i - 1];
        const after = points[i + 1];
        const tilt = before && after ? (angle(before, knot) + angle(knot, after)) / 2 : after ? angle(knot, after) : before ? angle(before, knot) : 0;
        const ring = Array.from({ length: n }, (_, j): Spot => {
          const t = ((j + (modern ? 0.5 : 0)) * 2 * Math.PI) / n;
          const radius = modern ? r * 1.28 : r;
          return at(u + radius * Math.cos(t), y + radius * Math.sin(t) * Math.cos(tilt), h + radius * Math.sin(t) * Math.sin(tilt));
        });
        for (let j = 0; last && j < n; j++) {
          const k = (j + 1) % n;
          quad(last[j]!, last[k]!, ring[k]!, ring[j]!);
        }
        last = ring;
      }
    }
    part(metal, { downpipe: true, anchor: z - 70 });
    pipe([
      [68, -70, 56],
      [68, -124, 55],
      [68, -170, 43],
      [68, -224, 43],
      [d, bend, 43],
      [d, low + 52, 43],
      [d + 105, low - 26, 43]
    ]);
    part(trim, { downpipe: true, anchor: z - 70 });
    pipe([
      [68, -114, 60],
      [68, -138, 60]
    ]);
    // Clamps down the wall, each with its bracket.
    for (let h = bend - 125; h > low + 95; h -= 1380) {
      pipe([
        [d, h, 49],
        [d, h - 26, 49]
      ]);
      channel(
        [
          [d - 39, h - 2],
          [d - 70, h - 2],
          [d - 70, h - 23],
          [d - 39, h - 23],
          [d - 39, h - 2]
        ],
        u - 16,
        u + 16
      );
    }
  }
  return faces;
}
