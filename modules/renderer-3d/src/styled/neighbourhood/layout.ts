// The land round a plot shared out between its edges: one plan-space subdivision for all the scenery, in PlanDL's
// millimetres. Each strip is clipped against the property and the strips beside it. A point in a shared strip belongs to
// the nearer fence, including opposite sides of a notch. The geometry and what moves on it go by the same allocation.
import type { Point, ResolvedPlotEdge } from "@plandl/core";
import { anticlockwise, area, clipConvex, convexPieces, subtractConvex } from "@plandl/core/geometry";

/** An edge of the plot, as far as the land beyond it goes by it, mm. */
export type LandEdge = Pick<ResolvedPlotEdge, "index" | "start" | "end" | "length" | "inward" | "beyond">;

/** A plot, as far as the land round it goes by it. */
export interface Land {
  edges: readonly LandEdge[];
  points: readonly Point[];
}

/** The land that belongs to one edge of a plot, mm. Along the edge is measured from its first corner. */
export interface Zone {
  edge: LandEdge;
  previous: LandEdge;
  next: LandEdge;
  /** How far out its strip goes, and how far the plot itself comes out past the edge's line. */
  reach: number;
  overhang: number;
  /** Whether no part of the plot lies past the edge's line. */
  exposed: boolean;
  /** Where the strip begins and ends along the edge: a street with a free end goes on past the corner. */
  start: number;
  end: number;
  /** The whole strip, before anything is cut from it. */
  outline: Point[];
  /** What is left of it: convex pieces, anticlockwise. */
  pieces: Point[][];
  /** Whether anything was cut from the strip. */
  clipped: boolean;
  /** The longest stretch along the edge that nothing is cut from, for people and cars. */
  clear: [number, number];
  /** A cliff's ravine: how much wider it gets at its far side to the left and the right, and the ground cut away for it. */
  left: number;
  right: number;
  hole?: Point[];
  /** On a cliff that has the mountains behind it: how far out they begin, metres. */
  ridgeOffset?: number;
  /** The street goes round the corner after this edge. */
  bend?: boolean;
  /** The size of the planted corner after this edge, metres, and its outline. */
  corner?: number;
  cornerBounds?: Point[];
}

/** A strip while the land is being shared out: with what the plot hides of it, and what the plot leaves. */
interface Claim extends Zone {
  shadows: Point[][];
  visible: Point[][];
}

/** How deep a neighbour's garden is, metres. */
export const gardenDepth = 28;
export const isStreet = (edge: Pick<LandEdge, "beyond">): boolean => edge.beyond === "ROAD" || edge.beyond === "FOOTPATH";

const DEPTHS: Record<NonNullable<LandEdge["beyond"]>, number> = {
  ROAD: 10400,
  FOOTPATH: 3000,
  FIELD: 25000,
  FOREST: 28000,
  NEIGHBOUR: gardenDepth * 1000,
  CLIFF: 39000,
  BEACH: 32000
};
const depthOf = (edge: LandEdge): number => (edge.beyond ? DEPTHS[edge.beyond] : 3000);

const layouts = new WeakMap<Land, Map<number, Zone>>();

/** The point `u` along an edge and `d` out from it, mm. */
export const atEdge = (edge: LandEdge, u: number, d: number): Point => ({
  x: edge.start.x + ((edge.end.x - edge.start.x) * u) / edge.length - edge.inward.x * d,
  y: edge.start.y + ((edge.end.y - edge.start.y) * u) / edge.length - edge.inward.y * d
});

/** The rectangle from `a` to `b` along an edge, and from `near` to `far` out from it. */
export function strip(edge: LandEdge, a: number, b: number, near: number, far: number): Point[] {
  return anticlockwise([atEdge(edge, a, near), atEdge(edge, b, near), atEdge(edge, b, far), atEdge(edge, a, far)]);
}

const depth = (e: LandEdge, p: Point): number => (e.start.x - p.x) * e.inward.x + (e.start.y - p.y) * e.inward.y;
const along = (e: LandEdge, p: Point): number => ((p.x - e.start.x) * (e.end.x - e.start.x) + (p.y - e.start.y) * (e.end.y - e.start.y)) / e.length;
const overlap = (a: readonly Point[], b: readonly Point[]): boolean => area(clipConvex(a, b)) > 1;
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;

/** The edge whose land the point (x, y) is on, if it is on any. */
export function allocatedEdge(plot: Land, x: number, y: number): LandEdge | undefined {
  // Every piece is convex and anticlockwise.
  const within = (piece: readonly Point[]): boolean =>
    piece.every((a, i) => {
      const b = piece[(i + 1) % piece.length]!;
      return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= -0.001;
    });
  for (const zone of neighbourhoodLayout(plot).values()) if (zone.pieces.some(within)) return zone.edge;
  return undefined;
}

// Extrude the first obstruction outwards. Cutting out just the property
// would leave a second, disconnected street behind the opposite wing.
function shadow(edge: LandEdge, ring: readonly Point[], reach: number): Point[] {
  const points = ring.map((p) => ({ u: along(edge, p), d: depth(edge, p) })).sort((a, b) => a.u - b.u || a.d - b.d);
  const chain: { u: number; d: number }[] = [];
  for (const c of points) {
    while (chain.length >= 2) {
      const a = chain.at(-2)!;
      const b = chain.at(-1)!;
      if ((b.u - a.u) * (c.d - a.d) > (c.u - a.u) * (b.d - a.d)) break;
      chain.pop();
    }
    chain.push(c);
  }
  chain.push({ u: points.at(-1)!.u, d: reach }, { u: points[0]!.u, d: reach });
  // A coincident end at the far edge would make a zero-length cutting
  // line, leaving a second copy of the entire subject in subtractConvex.
  return anticlockwise(
    chain
      .filter(({ u, d }, i) => {
        const next = chain[(i + 1) % chain.length]!;
        return Math.hypot(u - next.u, d - next.d) > 0.001;
      })
      .map(({ u, d }) => atEdge(edge, u, d))
  );
}

// The half of a competing strip on its side of the angle bisector.
function nearer(ring: readonly Point[], other: LandEdge, edge: LandEdge): Point[] {
  // Collinear street extensions can meet across an opening. In that
  // case the nearer endpoint decides instead of the shared normal.
  const collinear = dot(edge.inward, other.inward) > 1 - 1e-12 && Math.abs(depth(edge, other.start)) < 0.001;
  const toRight = along(edge, other.start) > 0;
  const middle = toRight ? (edge.length + along(edge, other.start)) / 2 : along(edge, other.end) / 2;
  const dist = collinear
    ? (p: Point): number => (along(edge, p) - middle) * (toRight ? 1 : -1)
    : (p: Point): number => depth(edge, p) - depth(other, p);
  const result: Point[] = [];
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length]!;
    const x = dist(a);
    const y = dist(b);
    if (x >= 0) result.push(a);
    if (x * y < 0) {
      const t = x / (x - y);
      result.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
    }
  }
  return result.filter((p, i) => {
    const next = result[(i + 1) % result.length]!;
    return Math.hypot(p.x - next.x, p.y - next.y) > 0.001;
  });
}

/** Whether a convex outline lies wholly on an edge's land. */
export function fits(zone: Pick<Zone, "pieces">, ring: readonly Point[]): boolean {
  const requested = area(ring);
  return requested > 1 && zone.pieces.reduce((sum, p) => sum + area(clipConvex(ring, p)), 0) >= requested - 1;
}

/** An edge's whole strip, with what the plot itself hides of it. */
function claim(plot: Land, property: readonly Point[][], i: number): Claim {
  const { edges, points } = plot;
  const edge = edges[i]!;
  const previous = edges[(i + edges.length - 1) % edges.length]!;
  const next = edges[(i + 1) % edges.length]!;
  const reach = depthOf(edge);
  const overhang = Math.max(0, ...points.map((p) => depth(edge, p)));
  const exposed = overhang < 0.01;
  // A continuation only makes sense at a free end. On a skewed frontage
  // stop before the next garden instead of running a road through its house.
  function extension(adjacent: LandEdge): number {
    if (!isStreet(edge) || isStreet(adjacent) || !exposed || dot(edge.inward, adjacent.inward) > 1e-6) return 0;
    return edge.beyond === "ROAD" ? 28000 : 15000;
  }
  const start = -extension(previous);
  const end = edge.length + extension(next);
  const outline = strip(edge, start, end, 0, reach);
  const shadows = exposed
    ? []
    : property
        .map((p) => clipConvex(p, outline))
        .filter((p) => area(p) > 1)
        .map((p) => shadow(edge, p, reach));
  const visible = shadows.reduce<Point[][]>((pieces, cut) => pieces.flatMap((p) => subtractConvex(p, cut)), [outline]);
  return {
    edge,
    previous,
    next,
    reach,
    overhang,
    exposed,
    start,
    end,
    outline,
    left: 0,
    right: 0,
    shadows,
    visible,
    pieces: [outline],
    clipped: false,
    clear: [start, end]
  };
}

/** Cuts from each strip what the plot hides of it and what other strips have a better claim to. */
function share(zones: readonly Claim[]): void {
  for (const z of zones) {
    const { edge, outline } = z;
    const blocked = [...z.shadows];
    for (const other of zones) {
      if (other === z || !overlap(outline, other.outline)) continue;
      // A right of way has priority over decorative planting. Split two
      // streets (or two garden strips) where their offsets meet.
      if (isStreet(edge) && !isStreet(other.edge)) continue;
      for (const piece of other.visible) {
        const cut = isStreet(other.edge) && !isStreet(edge) ? piece : nearer(piece, other.edge, edge);
        if (area(cut) > 1) blocked.push(cut);
      }
    }
    const gaps: [number, number][] = [];
    for (const poly of blocked) {
      const intersection = clipConvex(outline, poly);
      if (area(intersection) <= 1) continue;
      z.pieces = z.pieces.flatMap((p) => subtractConvex(p, poly));
      const coords = intersection.map((p) => along(edge, p));
      gaps.push([Math.min(...coords), Math.max(...coords)]);
    }
    z.clipped = gaps.length > 0;
    // Actors need full lane width, not merely an intact centreline.
    let ranges: [number, number][] = [[z.start, z.end]];
    for (const [low, high] of gaps)
      ranges = ranges.flatMap(([a, b]) => {
        const sides: [number, number][] = [
          [a, Math.min(b, low)],
          [Math.max(a, high), b]
        ];
        return sides.filter(([x, y]) => y - x > 1);
      });
    z.clear = ranges.sort(([a, b], [c, d]) => d - c - (b - a))[0] ?? [0, 0];
  }
}

function allocate(plot: Land): Map<number, Zone> {
  const property = convexPieces(anticlockwise(plot.points));
  const zones = plot.edges.map((_, i) => claim(plot, property, i));
  share(zones);
  // A ravine widens into a free corner only if the added triangle is
  // disjoint from every other strip. Keep each ground cut a simple polygon.
  const land = zones.flatMap((z) => z.pieces);
  const occupied = property.concat(land);
  const open = (poly: readonly Point[]): boolean => occupied.every((p) => !overlap(poly, p));
  const cliffs = zones.filter((z) => z.edge.beyond === "CLIFF");
  // Share the distant panorama on split and nearly parallel frontages.
  // Start it beyond nearby lots even on the inner sides of a deep notch.
  const ridges: LandEdge[] = [];
  for (const z of cliffs.toSorted((a, b) => b.edge.length - a.edge.length)) {
    if (ridges.some((e) => dot(e.inward, z.edge.inward) > 0.8)) continue;
    ridges.push(z.edge);
    z.ridgeOffset = Math.max(0, ...occupied.flat().map((p) => depth(z.edge, p) / 1000 - 32));
  }
  for (const z of cliffs) {
    if (!z.exposed || z.clipped) continue;
    const e = z.edge;
    for (const sign of [-1, 1]) {
      const adjacent = sign < 0 ? z.previous : z.next;
      if (isStreet(adjacent) || Math.abs(dot(e.inward, adjacent.inward)) > 1e-5) continue;
      const u = sign < 0 ? 0 : e.length;
      // Neighbouring ravines fan out towards their shared diagonal.
      // Keep a planted saddle between them. A wider fan fits a lone cliff.
      const extra = 36000 * (adjacent.beyond === "CLIFF" ? 0.74 : 1.28);
      const triangle = anticlockwise([atEdge(e, u, 3000), atEdge(e, u, 39000), atEdge(e, u + sign * extra, 39000)]);
      if (open(triangle)) {
        if (sign < 0) z.left = extra;
        else z.right = extra;
        occupied.push(triangle);
      }
    }
    const inset = Math.min(12, e.length * 0.05);
    z.hole = anticlockwise([
      atEdge(e, inset, 3000),
      atEdge(e, e.length - inset, 3000),
      atEdge(e, e.length + z.right - inset, 39000),
      atEdge(e, -z.left + inset, 39000)
    ]);
  }
  // Bound each exterior corner independently. Concave corners are already
  // filled by the trimmed strips. A far side of a U can limit a convex corner.
  for (const [i, z] of zones.entries()) {
    const { edge: e, next } = z;
    if (depth(e, next.end) >= -0.01) continue;
    const a = e.inward;
    const b = next.inward;
    const following = zones[(i + 1) % zones.length]!;
    if (isStreet(e) && isStreet(next)) {
      const r = e.beyond === next.beyond ? depthOf(e) : 2500;
      const turn = Math.atan2(a.x * b.y - a.y * b.x, dot(a, b));
      const steps = Math.ceil(18 * Math.abs(turn));
      const start = Math.atan2(-a.y, -a.x);
      const fan: Point[] = [e.end];
      for (let k = 0; k <= steps; k++) {
        const t = start + (turn * k) / steps;
        fan.push({ x: e.end.x + r * Math.cos(t), y: e.end.y + r * Math.sin(t) });
      }
      if (open(fan)) {
        z.bend = true;
        occupied.push(anticlockwise(fan));
      }
      continue;
    }
    if (z.end > e.length || following.start < 0) continue;
    const corner = (x: number, y: number): Point => ({ x: e.end.x - a.x * x - b.x * y, y: e.end.y - a.y * x - b.y * y });
    const wing = (x: number): number => (Math.max(0, x - 3000) * z.right) / 36000;
    const other = (y: number): number => (Math.max(0, y - 3000) * following.left) / 36000;
    for (let r = 26000; r >= 2000; r *= 0.65) {
      const quad = anticlockwise([corner(0, 0), corner(r, wing(r)), corner(r + other(r), r + wing(r)), corner(other(r), r)]);
      if (open(quad)) {
        z.corner = r / 1000;
        z.cornerBounds = quad;
        occupied.push(quad);
        break;
      }
    }
  }
  return new Map(zones.map(({ shadows: _shadows, visible: _visible, ...zone }) => [zone.edge.index, zone]));
}

/** The land beyond each edge of a plot, by the edge's index. Worked out once for each plot. */
export function neighbourhoodLayout(plot: Land): Map<number, Zone> {
  let result = layouts.get(plot);
  if (!result) {
    result = allocate(plot);
    layouts.set(plot, result);
  }
  return result;
}
