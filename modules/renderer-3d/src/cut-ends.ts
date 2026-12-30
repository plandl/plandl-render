import { cutEndsGeometry } from "@plandl/core/geometry";
import type { LocalPoint } from "@plandl/core/geometry";
import type { CutEnds, Point } from "@plandl/core";

// How a wardrobe or a cabinet with an angled or a rounded end is laid out for the plain look and for the styles: its straight part,
// and a unit of its own at each end that is cut.

type CutEndsGeometry = ReturnType<typeof cutEndsGeometry>;
type CutEnd = CutEndsGeometry["cuts"][number];

/** The unit at a cut end: from where its cut leaves the straight front to the end of the piece. */
export interface CutEndUnit extends CutEnd {
  /** Its stretch of the piece along the wall. */
  a0: number;
  a1: number;
  /** Its outline with its front, or its curve, set back by `back`, and its end by `gap`. */
  behind(back: number, gap?: number): LocalPoint[];
  /** A rectangle turned to an angled end's cut, as wide as the cut, its last edge along it. */
  front: { footprint: [Point, Point, Point, Point]; width: number; depth: number };
}

export interface CutEndsLayout {
  /** The rectangle the piece is cut from, WIDTH x DEPTH. */
  footprint: [Point, Point, Point, Point];
  width: number;
  depth: number;
  geometry: CutEndsGeometry;
  units: CutEndUnit[];
  /** The whole outline, set back as a unit's is. */
  behind(back: number, gap?: number): LocalPoint[];
}

/** What is left of a convex shape on the side of a line where `na` x a + `nd` x d is at most `most`. */
export function halfOf(points: readonly LocalPoint[], na: number, nd: number, most: number): LocalPoint[] {
  const over = ({ a, d }: LocalPoint): number => na * a + nd * d - most;
  return points.flatMap((point, index) => {
    const next = points[(index + 1) % points.length]!;
    const [here, there] = [over(point), over(next)];
    const crossing = (here < -1e-6 && there > 1e-6) || (here > 1e-6 && there < -1e-6);
    const share = here / (here - there);
    return [
      ...(here <= 1e-6 ? [point] : []),
      ...(crossing ? [{ a: point.a + (next.a - point.a) * share, d: point.d + (next.d - point.d) * share }] : [])
    ];
  });
}

/** From the piece's outline as core has it: along its back from its start, over its end and its front, and back to its start. */
export function cutEndsLayout(outline: readonly Point[], ends: CutEnds): CutEndsLayout {
  const [start, end] = outline as [Point, Point, ...Point[]];
  const width = Math.hypot(end.x - start.x, end.y - start.y);
  const along = { x: (end.x - start.x) / width, y: (end.y - start.y) / width };
  const last = outline.at(-1)!;
  const deep = Math.hypot(last.x - start.x, last.y - start.y);
  const inward = { x: (last.x - start.x) / deep, y: (last.y - start.y) / deep };
  const depth = Math.max(...outline.map((point) => (point.x - start.x) * inward.x + (point.y - start.y) * inward.y));
  const plan = ({ a, d }: LocalPoint): Point => ({ x: start.x + along.x * a + inward.x * d, y: start.y + along.y * a + inward.y * d });
  const geometry = cutEndsGeometry(width, depth, ends);
  const behind = (back: number, gap = 0): LocalPoint[] => {
    let points: LocalPoint[] = geometry.outline;
    geometry.outline.forEach((from, index) => {
      const to = geometry.outline[(index + 1) % geometry.outline.length]!;
      const length = Math.hypot(to.a - from.a, to.d - from.d);
      // The outline runs with the piece on one side of it, so this points out of it.
      const out = { a: (to.d - from.d) / length, d: (from.a - to.a) / length };
      const set = out.d > 1e-6 ? back : out.d < -1e-6 ? 0 : gap;
      if (set > 0) points = halfOf(points, out.a, out.d, out.a * from.a + out.d * from.d - set);
    });
    return points;
  };
  return {
    footprint: [plan({ a: 0, d: 0 }), plan({ a: width, d: 0 }), plan({ a: width, d: depth }), plan({ a: 0, d: depth })],
    width,
    depth,
    geometry,
    behind,
    units: geometry.cuts.map((cut): CutEndUnit => {
      const atEnd = cut.at === "END";
      const [a0, a1] = atEnd ? [cut.to.a, width] : [0, cut.to.a];
      // Along the cut the same way round as the front is.
      const [left, right] = atEnd ? [cut.to, cut.from] : [cut.from, cut.to];
      const back = cut.size * Math.SQRT1_2;
      const behindIt = ({ a, d }: LocalPoint): Point => plan({ a: a - cut.facing.a * back, d: d - cut.facing.d * back });
      return {
        ...cut,
        a0,
        a1,
        behind: (set, gap = 0) => atEnd ? halfOf(behind(set, gap), -1, 0, -a0) : halfOf(behind(set, gap), 1, 0, a1),
        front: { footprint: [behindIt(left), behindIt(right), plan(right), plan(left)], width: cut.size * Math.SQRT2, depth: back }
      };
    })
  };
}
