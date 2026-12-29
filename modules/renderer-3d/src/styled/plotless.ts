// Where the flower beds lie round a plan without a plot, clear of its doors, terraces and garages. Metres, in the
// scene's own axes.
import type { Point } from "@plandl/core";
import type { StyledModel } from "./types.js";

/** A bed: its middle and its size along x and y. */
export type Bed = [x: number, y: number, w: number, d: number];

export interface Planting {
  /** The middle of the building and its size. */
  cx: number;
  cy: number;
  w: number;
  d: number;
  beds: Bed[];
  /** Whether a plant of radius `r` at a point leaves the way to every entrance open. */
  clear(x: number, y: number, r?: number): boolean;
  /** Whether a point is within the building's bounds. */
  inside(x: number, y: number): boolean;
}

export function planting(model: StyledModel): Planting {
  const { min, max } = model.bounds;
  const left = min.x / 1000;
  const right = max.x / 1000;
  const front = min.y / 1000;
  const back = max.y / 1000;
  const approaches: (Point & { r: number; out: Point })[] = model.entrances.map(({ x, y, width, out }) => ({
    x: x / 1000,
    y: y / 1000,
    r: width / 2000 + 0.6,
    out
  }));
  const clear = (x: number, y: number, r = 0): boolean =>
    approaches.every((p) => {
      const dx = x - p.x;
      const dy = y - p.y;
      return dx * p.out.x + dy * p.out.y < -r || Math.abs(dx * p.out.y - dy * p.out.x) > p.r + r;
    });
  const beds: Bed[] = [];
  // Fit short runs either side of a door, terrace or garage access.
  function border(start: number, end: number, constant: number, vertical: boolean): void {
    const count = Math.ceil((end - start) / 0.4);
    const pitch = (end - start) / count;
    let from: number | undefined;
    for (let i = 0; i <= count; i++) {
      const v = start + (i + 0.5) * pitch;
      const free = i < count && (vertical ? clear(constant, v, 0.65) : clear(v, constant, 0.65));
      if (free) from ??= i;
      if (!free && from !== undefined) {
        const span = (i - from) * pitch;
        const middle = start + ((i + from) * pitch) / 2;
        if (span > 0.78) beds.push(vertical ? [constant, middle, 1.08, span] : [middle, constant, span, 1.08]);
        from = undefined;
      }
    }
  }
  for (const y of [front - 0.63, back + 0.63]) border(left, right, y, false);
  for (const x of [left - 0.63, right + 0.63]) border(front, back, x, true);
  return {
    cx: (left + right) / 2,
    cy: (front + back) / 2,
    w: right - left,
    d: back - front,
    beds,
    clear,
    inside: (x, y) => x > left && x < right && y > front && y < back
  };
}
