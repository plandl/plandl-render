import { cornerBasin } from "@plandl/core/geometry";
import type { LocalPoint } from "@plandl/core/geometry";
import type { BathShape, FurnitureEnd } from "@plandl/core";

// How a corner basin is laid out in 3D: in a frame turned to its front, "across" running along the front and "out" from the
// corner toward it.

export interface CornerBasinLayout {
  mirrored: boolean;
  /** The outline and the bowl's edge, point for point, going round from the corner: the rim lies between them. */
  outline: LocalPoint[];
  bowl: LocalPoint[];
  /** The turned frame's rectangle in the piece's own frame: through the corner, along the front, and its size. */
  turned: { corners: [LocalPoint, LocalPoint, LocalPoint, LocalPoint]; width: number; depth: number };
  /** The bowl's middle and the tap's foot in the turned frame, and how far the bowl's back edge is from the tap. */
  middle: LocalPoint;
  tap: LocalPoint;
  reach: number;
  /** From which `a` to which the outline runs in the turned frame, `d` out from the corner. */
  span(d: number): [number, number];
}

/** The outline with points on its straight sides too, so that the rim turns evenly round the bowl. */
function subdivided(outline: readonly LocalPoint[], step: number): LocalPoint[] {
  return outline.flatMap((from, index) => {
    const to = outline[(index + 1) % outline.length]!;
    const pieces = Math.max(1, Math.round(Math.hypot(to.a - from.a, to.d - from.d) / step));
    return Array.from({ length: pieces }, (_, k) => ({ a: from.a + (to.a - from.a) * k / pieces, d: from.d + (to.d - from.d) * k / pieces }));
  });
}

export function cornerBasinLayout(width: number, depth: number, shape: BathShape, at: FurnitureEnd): CornerBasinLayout {
  const { mirrored, outline, facing, bowl, tap } = cornerBasin(width, depth, shape, at);
  const along = { a: facing.d, d: -facing.a };
  const flat = ({ a, d }: LocalPoint): LocalPoint => ({ a: a * along.a + d * along.d, d: a * facing.a + d * facing.d });
  const own = ({ a, d }: LocalPoint): LocalPoint => ({ a: a * along.a + d * facing.a, d: a * along.d + d * facing.d });
  const points = outline.map(flat);
  const a0 = Math.min(...points.map(({ a }) => a));
  const a1 = Math.max(...points.map(({ a }) => a));
  const out = Math.max(...points.map(({ d }) => d));
  const middle = flat(bowl);
  const edge = subdivided(outline, Math.min(width, depth) / 10);
  const foot = flat(tap);
  return {
    mirrored,
    outline: edge,
    bowl: edge.map((point) => {
      const from = flat(point);
      const angle = Math.atan2((from.d - middle.d) / bowl.ry, (from.a - middle.a) / bowl.rx);
      return own({ a: middle.a + bowl.rx * Math.cos(angle), d: middle.d + bowl.ry * Math.sin(angle) });
    }),
    turned: { corners: [own({ a: a0, d: 0 }), own({ a: a1, d: 0 }), own({ a: a1, d: out }), own({ a: a0, d: out })], width: a1 - a0, depth: out },
    middle: { a: middle.a - a0, d: middle.d },
    tap: { a: foot.a - a0, d: foot.d },
    reach: middle.d - bowl.ry - foot.d,
    span: (d) => {
      const met = points.flatMap((from, index) => {
        const to = points[(index + 1) % points.length]!;
        if ((from.d - d) * (to.d - d) > 0 || from.d === to.d) return from.d === d ? [from.a] : [];
        return [from.a + (to.a - from.a) * (d - from.d) / (to.d - from.d)];
      });
      return [Math.min(...met) - a0, Math.max(...met) - a0];
    }
  };
}
