import { cornerUnit } from "@plandl/core/geometry";
import type { LocalBox, LocalPoint } from "@plandl/core/geometry";
import type { Point } from "@plandl/core";

// How a corner cabinet or sink is laid out for the plain look and for the styles: a base unit across a corner, between the units on
// the corner's two walls.

/** A corner unit in two frames: its own, along its walls, and one turned to its front, for its door and a sink's bowl and tap. */
export interface CornerUnitLayout {
  /** The square its two walls span: from the corner along its own wall, and along the corner's other wall. */
  footprint: [Point, Point, Point, Point];
  width: number;
  depth: number;
  /** A rectangle turned to its front: as wide as the front, its last edge along it, its first through the corner. */
  front: { footprint: [Point, Point, Point, Point]; width: number; depth: number; bowl: LocalBox; tap: LocalPoint };
  /**
   * Its outline in its own frame with the fronts set back by `back`, those of the units beside it too, so that what
   * stands behind them runs on round the corner; its two ends stop `gap` short of the units.
   */
  behind(back: number, gap?: number): LocalPoint[];
  /** That outline less the bowl, in five pieces. */
  roundBowl(back: number, gap?: number): LocalPoint[][];
}

/** From a corner unit's outline as core has it: the corner, its end on its wall, its front, and its end on the other wall. */
export function cornerUnitLayout(outline: readonly Point[]): CornerUnitLayout {
  const [corner, end, , , far] = outline as [Point, Point, Point, Point, Point];
  const width = Math.hypot(end.x - corner.x, end.y - corner.y);
  const depth = Math.hypot(far.x - corner.x, far.y - corner.y);
  const { front: [p, q], facing, bowl, tap } = cornerUnit(width, depth, "START");
  const plan = (a: number, d: number): Point => ({
    x: corner.x + (end.x - corner.x) * a / width + (far.x - corner.x) * d / depth,
    y: corner.y + (end.y - corner.y) * a / width + (far.y - corner.y) * d / depth
  });
  // The front's frame runs from its end on the other wall to its end on its own.
  const length = Math.hypot(p.a - q.a, p.d - q.d);
  const along = { a: (p.a - q.a) / length, d: (p.d - q.d) / length };
  const reach = p.a * facing.a + p.d * facing.d;
  const back = { a: q.a - facing.a * reach, d: q.d - facing.d * reach };
  const turned = (point: LocalPoint): LocalPoint => ({
    a: (point.a - back.a) * along.a + (point.d - back.d) * along.d,
    d: (point.a - back.a) * facing.a + (point.d - back.d) * facing.d
  });
  const [b0, b1, b2, b3] = bowl;
  const [near, , farBowl] = bowl.map(turned) as [LocalPoint, LocalPoint, LocalPoint, LocalPoint];
  /** Its two ends, the turns of its fronts, and its ends again: [end, turn] on its own wall, then on the other. */
  const turns = (set: number, gap: number): { own: LocalPoint[]; other: LocalPoint[] } => {
    const line = reach - set;
    const [ownFront, otherFront] = [p.d - set, q.a - set];
    const own = [{ a: width - gap, d: 0 }, { a: width - gap, d: ownFront }, { a: (line - ownFront * facing.d) / facing.a, d: ownFront }];
    const other = [{ a: otherFront, d: (line - otherFront * facing.a) / facing.d }, { a: otherFront, d: depth - gap }, { a: 0, d: depth - gap }];
    // On the front's own line it turns at the ends themselves.
    return set === 0 ? { own: [own[0]!, p], other: [q, other[2]!] } : { own, other };
  };
  return {
    footprint: [corner, end, plan(width, depth), far],
    width,
    depth,
    front: {
      footprint: [plan(back.a, back.d), plan(back.a + along.a * length, back.d + along.d * length), plan(p.a, p.d), plan(q.a, q.d)],
      width: length,
      depth: reach,
      bowl: { a0: farBowl.a, d0: farBowl.d, a1: near.a, d1: near.d },
      tap: turned(tap)
    },
    behind: (set, gap = 0) => {
      const { own, other } = turns(set, gap);
      return [{ a: 0, d: 0 }, ...own, ...other];
    },
    roundBowl: (set, gap = 0) => {
      const { own, other } = turns(set, gap);
      const middle = { a: (b2.a + b3.a) / 2, d: (b2.d + b3.d) / 2 };
      return [
        [own.at(-1)!, other[0]!, b1, b0],
        [...own, b0, b3],
        [...other, b2, b1],
        [{ a: 0, d: 0 }, own[0]!, b3, middle],
        [{ a: 0, d: 0 }, middle, b2, other.at(-1)!]
      ];
    }
  };
}
