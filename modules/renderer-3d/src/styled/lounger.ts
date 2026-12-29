import type { MeshSink } from "../mesh.js";
import { rounded } from "./frame.js";
import type { Furnished, Point, Recline, StyledPart, StyleName } from "./types.js";

// Draws a sun lounger in each style, its back raised on a pair of stays.

/** The parts of a lounger as the scene has it: four legs, its frame, the seat and the back. */
type LoungerParts = [StyledPart, StyledPart, StyledPart, StyledPart, StyledPart, StyledPart, StyledPart];

// A real hinge at the head of the seat, in the plan's rotated local frame. Rotate the shading normals too, so the back
// catches the sun correctly.
export function loungerParts(s: Furnished, style: StyleName): StyledPart[] {
  const [a, b, c, d, frame, seat, back] = s.parts as LoungerParts;
  const country = style === "country",
    deco = style === "art-deco";
  const material = country ? "wood" : deco ? "metal" : "dark";
  const round = (part: StyledPart, radius: number): StyledPart => ({ ...part, form: rounded(radius) });
  const parts = [a, b, c, d].map((p) => round({ ...p, material }, 9));
  parts.push(round({ ...frame, material }, 14));
  const centre = (p: StyledPart): Point => p.footprint.reduce((v, q) => ({ x: v.x + q.x / 4, y: v.y + q.y / 4 }), { x: 0, y: 0 });
  const { x, y } = centre(back),
    { x: u, y: v } = centre(seat);
  const length = Math.hypot(x - u, y - v),
    dx = (x - u) / length,
    dy = (y - v) / length;
  const along = (p: Point): number => (p.x - x) * dx + (p.y - y) * dy;
  const near = Math.min(...back.footprint.map(along));
  const angle = country ? 0.49 : deco ? 0.62 : 0.55;
  const hinge: Recline = { x: (x + dx * near) / 1000, y: (y + dy * near) / 1000, z: seat.bottom / 1000, dx, dy, angle };
  const pad: StyledPart = { ...back, top: seat.top, hinge };
  /** Adds a cushion as `n` pads, end to end. */
  function sections(p: StyledPart, n: number): void {
    const coords = p.footprint.map(along),
      low = Math.min(...coords),
      high = Math.max(...coords);
    for (let i = 0; i < n; i++) {
      const start = low + (i * (high - low)) / n + 2;
      const end = low + ((i + 1) * (high - low)) / n - 2;
      const footprint = p.footprint.map((point, k) => {
        const step = (coords[k]! < (high + low) * 0.5 ? start : end) - coords[k]!;
        return { x: point.x + dx * step, y: point.y + dy * step };
      });
      parts.push(round({ ...p, footprint, material: deco ? "soft" : "linen" }, country ? 29 : deco ? 22 : 18));
    }
  }
  sections(seat, country ? 5 : deco ? 3 : 1);
  sections(pad, country ? 2 : 1);
  // The head pad (two separate pads in Country) needs a rigid back and a pair of stays. Measure along the bed from the
  // cushion hinge.
  const span = Math.max(...back.footprint.map(along)) - near;
  const halfWidth = Math.max(...back.footprint.map((p) => (p.y - y) * dx - (p.x - x) * dy));
  function rail(from: number, to: number, side: number, radius: number, bottom: number, top: number, pivot: Recline): void {
    const point = (t: number, w: number): Point => ({ x: x + dx * (near + t) - dy * w, y: y + dy * (near + t) + dx * w });
    const left = side - radius,
      right = side + radius;
    const footprint = [point(from, left), point(to, left), point(to, right), point(from, right)];
    parts.push(round({ footprint, bottom, top, material, hinge: pivot }, 5));
  }
  rail(10, span - 20, 0, halfWidth - 17, seat.bottom - 24, seat.bottom, hinge);
  // Tilt each stay back from its foot until its top meets the inclined board 16 mm below the upholstery, regardless of
  // the style angle.
  const foot = span * 0.9;
  const run = foot - (span * 0.7 * Math.cos(angle) + 16 * Math.sin(angle));
  const rise = span * 0.7 * Math.sin(angle) - 16 * Math.cos(angle);
  const pivot: Recline = {
    x: hinge.x + (dx * foot) / 1000,
    y: hinge.y + (dy * foot) / 1000,
    z: frame.top / 1000,
    dx: -dx,
    dy: -dy,
    angle: Math.atan2(rise, run)
  };
  for (const sign of [-1, 1]) {
    rail(foot - Math.hypot(run, rise), foot, sign * (halfWidth - 52), 14, frame.top - 12, frame.top + 12, pivot);
  }
  const pillow = pad.footprint.map((p) => {
    const t = along(p);
    const step = (t > 0 ? -near - 42 : -near - 213) - t;
    return { x: p.x + dx * step - (p.x - x - dx * t) * 0.19, y: p.y + dy * step - (p.y - y - dy * t) * 0.19 };
  });
  parts.push(round({ ...pad, footprint: pillow, bottom: seat.top - 4, top: seat.top + 68, material: deco ? "linen" : "soft" }, 31));
  return parts;
}

/** Turns the triangles of a part, from `start` in the sink on, about its hinge. */
export function recline(group: MeshSink, start: number, { x, y, z, dx, dy, angle }: Recline): void {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  for (const values of [group.positions, group.normals]) {
    const normal = values === group.normals;
    for (let i = start; i < values.length; i += 3) {
      const t = (values[i]! - (normal ? 0 : x)) * dx + (values[i + 1]! - (normal ? 0 : y)) * dy;
      const h = values[i + 2]! - (normal ? 0 : z);
      const shift = t * (c - 1) - h * s;
      values[i]! += shift * dx;
      values[i + 1]! += shift * dy;
      values[i + 2]! += t * s + h * (c - 1);
    }
  }
}
