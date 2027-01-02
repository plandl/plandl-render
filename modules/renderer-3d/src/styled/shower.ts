import type { ResolvedPartition } from "@plandl/core";
import { edgeWithoutPartitions } from "@plandl/core/geometry";
import { FIT, fits, lowestUnder, type Overhead } from "../overhead.js";
import { SHOWER_DOOR_BOTTOM, SHOWER_HANDLE } from "../shower-door.js";
import { StyledFrame, distance, rounded } from "./frame.js";
import { boards, either, frontUnder, inside, level, lowest, type Top } from "./slope-top.js";
import type { Furnished, PlacedFurniture, Point, ShowerLayout, StyledForm, StyledMaterial, StyledPart, StyledSolid, StyleName } from "./types.js";

// Draws a shower: its tray and drain, tiles on the solid walls behind it, the glass round it, and its fittings.

/** From and to along a wall, mm from the tray's corner. */
type Span = [number, number];
/** How high the lip round a tray's pan is, mm. */
const LIP = 15;
/** How far the glass ends inside its frame, mm. */
const INSIDE = 2;
const roller: StyledForm = { shape: "roller", segments: 16 };

// Use the placed tray, including the scene's mirroring of shaped trays. Its first edge runs along the supply wall. The
// last vertex is the end of the side against the corner, even on a quadrant or pentagonal tray.
function trayFrame(tray: StyledPart): StyledFrame {
  const p = tray.footprint;
  return StyledFrame.of([p[0]!, p[1]!, p[2]!, p.at(-1)!], tray.bottom);
}

/** How a shower stands against the walls of its room: undefined for one drawn without a tray, or too small for this. */
export function showerLayout(solid: StyledSolid, item: PlacedFurniture, solids: readonly StyledSolid[]): ShowerLayout | undefined {
  // Whole: what is over it cuts it once it is drawn (furniture.ts).
  const s = solid.whole ? { ...solid, ...solid.whole } : solid;
  const tray = s.parts?.[0];
  if (!s.parts || tray?.material !== "sanitary" || tray.footprint.length < 4) return;
  const rect = tray.footprint;
  const f = trayFrame(tray);
  const { width: w, depth: d } = f;
  if (Math.min(w, d) < 350 || s.top - tray.bottom < 1800) return;
  const shape = item.enclosure?.shape;
  const walls: StyledSolid[] = [],
    partitions: Pick<ResolvedPartition, "footprint" | "height">[] = [];
  for (const other of solids) {
    if (other.storey !== s.storey) continue;
    if (other.kind === "post" && /(^|\/)partition@/.test(other.id)) {
      if (other.material !== "wood") partitions.push({ footprint: other.footprint, height: other.top - other.bottom });
    }
    // A wall that ends at what is over it is as high as it can be.
    const high = s.overhead ? Math.min(s.top, lowestUnder(s.overhead, other.footprint)) - 1 : s.top;
    if (other.kind === "wall" && other.bottom <= tray.top && other.top >= high) walls.push(other);
  }
  // Intersect with the wall faces, not the room rectangle. Tile only solid masonry, avoiding low sills, windows,
  // openings and glass partitions.
  function support(p: Point, q: Point): Span[] {
    const span = distance(p, q),
      u = (q.x - p.x) / span,
      v = (q.y - p.y) / span;
    const runs: Span[] = [];
    for (const wall of walls) {
      const onLine = wall.footprint.filter((r) => Math.abs((r.x - p.x) * v - (r.y - p.y) * u) < 1);
      if (onLine.length < 2) continue;
      const along = onLine.map((r) => (r.x - p.x) * u + (r.y - p.y) * v);
      const a = Math.max(0, Math.min(...along)),
        b = Math.min(span, Math.max(...along));
      if (b > a) runs.push([a, b]);
    }
    const result: Span[] = [];
    for (const [a, b] of runs.sort((a, b) => a[0] - b[0])) {
      const last = result.at(-1);
      if (last && last[1] + 1 >= a) last[1] = Math.max(last[1], b);
      else result.push([a, b]);
    }
    return result;
  }
  const back = support(rect[0]!, rect[1]!);
  const sides = [0, w].map((x) => {
    // A curved or diagonal entry cuts short the outer side of the tray.
    const length = x && rect.length > 4 ? distance(rect[1]!, rect[2]!) : d;
    return support(f.at(x, 0), f.at(x, length));
  });
  let panes = s.parts.filter((p) => p.material === "glass");
  // Its doors are solids of their own (showerDoorParts), and what is left here is fixed.
  const doored = solids.some((other) => other.id.startsWith(`${s.id}:door:`));
  const tracks = s.parts.filter((p) => p.material === "metal" && Math.abs(p.top - s.top) < 1);
  if (!shape) {
    // A plain tray can be against either side wall or neither. The plain model always picks the same side. Keep its
    // clipped front door.
    panes = panes.filter(({ footprint: [a, b] }) => Math.abs((b!.x - a!.x) * f.inward.x + (b!.y - a!.y) * f.inward.y) < 1);
    if (panes[0] && !doored) panes[0] = { ...panes[0], door: true };
    for (const [index, runs] of sides.entries()) {
      const x = index * w,
        sign = index ? -1 : 1;
      let from = 0;
      for (const [to, end] of [...runs, [d, d] as const]) {
        if (to - from > 30) {
          const origin = f.at(x, 0);
          for (const [a, b] of edgeWithoutPartitions(f.at(x, from), f.at(x, to), partitions as ResolvedPartition[])) {
            let near = distance(origin, a);
            const far = distance(origin, b);
            const at = (u: number, v: number): Point => f.at(x + u * sign, v);
            const fixed = (...footprint: Point[]) => panes.push({ material: "glass", bottom: tray.top, top: s.top, footprint });
            // Return the screen around a window jamb. Clear the 68 mm projecting sill and land on solid wall beyond the
            // casing.
            const gap = index ? w - (back.at(-1)?.[1] ?? w) : (back[0]?.[0] ?? 0);
            if (near < 1 && far > 160 && gap > 0 && gap <= 100 && w >= 680) {
              const end = gap + 100;
              fixed(at(6, 78), at(end, 78), at(end, 86), at(6, 86));
              fixed(at(end - 8, 0), at(end - 8, 78), at(end, 78), at(end, 0));
              near = 86;
            }
            fixed(at(6, near), at(6, far), at(14, far), at(14, near));
          }
        }
        from = end;
      }
    }
  }
  // A pentagon's middle pane, on its diagonal, is its door.
  if (shape === "PENTAGON" && panes[1] && !doored) panes[1] = { ...panes[1], door: true };
  return { w, d, shape, back, sides, panes, tracks, doored };
}

export function showerParts(s: Furnished, style: StyleName): StyledPart[] {
  if (!s.shower) return s.parts;
  const { w, d, shape, back, sides, panes, tracks, doored } = s.shower;
  const tray = s.parts[0]!,
    floor = tray.bottom,
    H = s.top - floor;
  const f = trayFrame(tray);
  const deco = style === "art-deco",
    country = style === "country";
  const finish = deco || country ? "metal" : "dark";
  const edge = deco ? "metal" : country ? "dark" : "trim";
  const parts: StyledPart[] = [];
  const box = (...args: Parameters<StyledFrame["box"]>) => parts.push(f.box(...args));
  const disc = (mat: StyledMaterial, x: number, y: number, r: number, lo: number, hi: number, taper = 1, n = 20) =>
    parts.push(f.ellipse(mat, x, y, r, r, lo, hi, { shape: "round", taper }, n));
  const socket = (mat: StyledMaterial, x: number, z: number, r: number, near: number, far: number) =>
    box(mat, x - r, near, x + r, far, z - r, z + r, roller, true);
  const sideX = (index: number, depth: number): number => (index ? w - depth : depth);

  // Ceramic lining is on the wet side of the wall. A small raised lip surrounds a recessed pan that follows the exact
  // outline of the tray.
  const base = tray.top - floor,
    inset = country ? 28 : deco ? 21 : 16;
  const over = s.overhead && !fits({ footprint: tray.footprint, bottom: floor, top: s.top }, s.overhead, FIT) ? s.overhead : undefined;
  /** The tiles on a wall, `f` along it, to just under the strip along what is over them. */
  function lining(f: StyledFrame, a: number, b: number, thick: number): void {
    const front = frontUnder(f, over!, a, b, 0, H, 0, thick + 4);
    if (!front) return;
    const own = new StyledFrame([f.at(front.x0, 0), f.at(front.x1, 0), f.at(front.x1, f.depth), f.at(front.x0, f.depth)], front.x1 - front.x0, f.depth, f.floor);
    const line = (by: number): Top => inside(front.top, by);
    const strip = (mat: StyledMaterial, lo: number | Top, hi: Top, d0: number, d1: number): void => {
      parts.push(...boards(own, mat, 0, own.width, lo, hi, d0, d1));
    };
    strip("shower-tile", base, line(2), 0, thick);
    strip(edge, line(8), front.top, thick, thick + 4);
    if (deco) strip(edge, line(42), line(37), thick, thick + 3);
  }
  if (over) {
    for (const [a, b] of back) lining(f, a, b, 12);
    for (const [i, runs] of sides.entries()) {
      const side = StyledFrame.of([f.at(i * w, 0), f.at(i * w, d), f.at(w - i * w, d), f.at(w - i * w, 0)], floor);
      for (const [a, b] of runs) lining(side, a, b, 11);
    }
  } else for (const [a, b] of back) {
    // To just under the top of the strip that ends them.
    box("shower-tile", a, 0, b, 12, base, H - 2);
    box(edge, a, 12, b, 16, H - 8, H);
    if (deco) box(edge, a, 12, b, 15, H - 42, H - 37);
  }
  if (!over) for (const [i, runs] of sides.entries()) {
    for (const [a, b] of runs) {
      const strip = (mat: StyledMaterial, t0: number, t1: number, lo: number, hi: number) =>
        box(mat, sideX(i, i ? t1 : t0), a, sideX(i, i ? t0 : t1), b, lo, hi);
      strip("shower-tile", 0, 11, base, H - 2);
      strip(edge, 11, 15, H - 8, H);
      if (deco) strip(edge, 11, 14, H - 42, H - 37);
    }
  }
  const z = tray.top - LIP;
  parts.push({ ...tray, form: undefined, top: z, material: deco ? "stone" : "sanitary" });
  const outer = tray.footprint;
  const centre = f.at(w / 2, d / 2);
  const inner = outer.map((p) => ({
    x: p.x + ((centre.x - p.x) * 2 * inset) / Math.min(w, d),
    y: p.y + ((centre.y - p.y) * 2 * inset) / Math.min(w, d)
  }));
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length;
    parts.push({ material: deco ? "stone" : "sanitary", footprint: [outer[i]!, outer[j]!, inner[j]!, inner[i]!], bottom: z, top: tray.top });
  }
  const x = shape ? w * 0.4 : w / 2,
    y = shape ? d * 0.4 : d / 2;
  if (country) {
    disc("metal", x, y, 52, base - 15, base - 11);
    disc("dark", x, y, 43, base - 11, base - 10);
    disc("trim", x, y, 38, base - 10, base - 8);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      disc("dark", x + Math.cos(a) * 27, y + Math.sin(a) * 27, 4, base - 8, base - 7, 1, 8);
    }
  } else {
    const r = deco ? 58 : Math.min(245, w * 0.28),
      cy = deco ? y : 86;
    box(edge, x - r, cy - 28, x + r, cy + 28, base - 15, base - 11, rounded(3));
    for (let n = 0; n < 5; n++) box("dark", x - r + 9, cy - 21 + n * 9, x + r - 9, cy - 16 + n * 9, base - 11, base - 9);
  }

  // Wall flanges, mixer, exposed supply and overhead rose: all of it lower where something is over it.
  const arm = Math.min(365, d * 0.43);
  const wet = [f.at(Math.max(0, x - 200), 0), f.at(Math.min(w, x + 200), 0), f.at(Math.min(w, x + 200), arm + 150), f.at(Math.max(0, x - 200), arm + 150)];
  const high = over ? Math.min(H, lowestUnder(over, wet) - FIT - floor) : H;
  const lowered = high < H;
  const head = high - 68,
    valve = lowered ? Math.min(1080, high - 560) : 1080;
  const radius = Math.min(w * 0.21, d * 0.22, country ? 110 : deco ? 124 : 142);
  for (const height of [valve, high - 188]) {
    socket(finish, x, height, 34, 0, 24);
    socket(finish, x, height, 13, 22, 70);
  }
  disc(finish, x, 67, 12, valve, high - 17);
  box(finish, x - 12, 67, x + 12, arm, high - 40, high - 16, roller, true);
  disc(finish, x, arm, 11, head - 4, high - 17);
  disc(edge, x, arm, 20, head - 1, head + 14);
  if (country) {
    disc(finish, x, arm, radius, head - 28, head + 2, 0.35, 32);
    disc(finish, x, arm, radius + 4, head - 34, head - 26, 1, 32);
    disc("sanitary", x, arm, radius - 5, head - 38, head - 33, 1, 32);
  } else if (deco) {
    disc("metal", x, arm, radius * 0.67, head - 9, head + 4, 0.8, 8);
    disc("metal", x, arm, radius, head - 28, head - 7, 0.95, 8);
    disc("dark", x, arm, radius - 8, head - 31, head - 27, 1, 8);
  } else {
    box("dark", x - radius, arm - radius, x + radius, arm + radius, head - 12, head + 1, rounded(6));
    box("trim", x - radius + 7, arm - radius + 7, x + radius - 7, arm + radius - 7, head - 16, head - 12, rounded(3));
  }
  const face = head - (deco ? 31 : country ? 38 : 16);
  for (let a = -3; a <= 3; a++) {
    for (let b = -3; b <= 3; b++) {
      if ((country || deco) && Math.hypot(a, b) > 3.3) continue;
      disc(deco ? "metal" : "dark", x + (a * radius) / 4, arm + (b * radius) / 4, 3.5, face - 3, face, 1, 6);
    }
  }
  const bar = Math.min(112, w * 0.21);
  box(finish, x - bar, 42, x + bar, 92, valve - 25, valve + 25, country ? roller : rounded(9));
  for (const side of [-1, 1]) {
    const u = x + side * (bar - 24);
    socket(finish, u, valve, 31, 0, 32);
    socket(finish, u, valve, 19, 30, 105);
    if (country) {
      socket("sanitary", u, valve, 14, 104, 132);
      box("metal", u - 32, 113, u + 32, 127, valve - 7, valve + 7, roller);
      disc("metal", u, 120, 7, valve - 32, valve + 32);
    } else {
      socket(edge, u, valve, 25, 98, 132);
      socket(finish, u, valve, 20, 130, 136);
      box(deco ? "dark" : "trim", u - 2, 135, u + 2, 138, valve + 4, valve + 17);
    }
  }

  // Height-adjustable hand shower and the hanging loop of its hose.
  const hand = x + Math.min(172, w * 0.24),
    cradle = lowered ? Math.min(1480, high - 220) : 1480;
  for (const h of lowered ? [cradle - 230, cradle + 150] : [1250, 1630]) socket(finish, hand, h, 16, 0, 58);
  disc(finish, hand, 56, 9, lowered ? cradle - 242 : 1238, lowered ? cradle + 162 : 1642);
  socket(finish, hand, cradle, 20, 45, 113);
  disc(country ? "sanitary" : finish, hand, 110, 15, cradle - 105, cradle + 86);
  if (deco || country) {
    socket(finish, hand, cradle + 112, 50, 86, 125);
    socket(country ? "sanitary" : "dark", hand, cradle + 112, 43, 124, 129);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      socket("metal", hand + Math.sin(a) * 28, cradle + 112 + Math.cos(a) * 28, 3.6, 128, 131);
    }
  } else {
    box(finish, hand - 16, 94, hand + 16, 126, cradle + 70, cradle + 185, rounded(7));
    for (let i = 0; i < 6; i++) socket("trim", hand, cradle + 87 + i * 16, 3, 125, 128);
  }
  disc(finish, x, 67, 14, valve - 57, valve - 20);
  disc(finish, hand, 110, 16, cradle - 124, cradle - 96);
  const knots = (
    [
      [x, 67, valve - 54],
      [x, 105, 810],
      [x - 12, 164, 538],
      [x + 39, 190, 461],
      [hand - 34, 184, 482],
      [hand + 18, 158, 670],
      [hand, 110, cradle - 115]
    ] as const
  ).map(([a, b, h], k) => ({ ...f.at(a, b), z: floor + (lowered && k > 0 && k < 6 ? (h * valve) / 1080 : h) }));
  box(country ? "metal" : "trim", x - 32, 54, hand + 32, 206, lowered ? (444 * valve) / 1080 : 444, cradle - 110, { shape: "hose", knots });

  // A small shelf with pump and capped bottles on the other side.
  if (w >= 680 && high > 1500 && back.some(([a, b]) => a <= x - 220 && b >= x - 54)) {
    const u = x - 181;
    box(finish, u - 65, 10, u + 65, 116, 1300, 1310, rounded(5));
    for (const [a, mat, h] of [
      [u - 28, "lacquer", 1432],
      [u + 29, "sanitary", 1405]
    ] as const) {
      disc(mat, a, 62, 24, 1310, h);
      disc(mat, a, 62, 24, h, h + 18, 0.5);
      disc(finish, a, 62, 12, h + 18, h + 32);
      disc(country ? "wood" : edge, a, 62, 25.5, 1340, 1357);
    }
    box(finish, u - 37, 56, u - 1, 68, 1464, 1472, rounded(3));
  }
  // A curve's glass is level all round.
  const round = over && shape === "QUADRANT" ? Math.min(...panes.map((pane) => lowestUnder(over, pane.footprint))) - FIT : Infinity;
  for (const [i, whole] of panes.entries()) {
    const pane = whole.top > round ? { ...whole, top: round } : whole;
    const curved = shape === "QUADRANT" && i > 0 && i < panes.length - 1;
    const slides = shape === "CORNER_ENTRY" && !doored;
    panel(parts, pane, floor, style, {
      curved,
      screen: shape === "WALK_IN",
      slides,
      over,
      grasp: over && Math.min(SHOWER_HANDLE, lowestUnder(over, tray.footprint) - FIT - 200 - floor),
      hinged: pane.door,
      // A quadrant drawn with no doors of its own has a handle in the middle of its curve.
      handle: slides ? (i === 0 ? "end" : "start") : pane.door || (curved && !doored && i === Math.floor(panes.length / 2)) ? "start" : undefined
    });
  }
  for (const track of tracks) parts.push({ ...track, material: finish });
  if (shape === "QUADRANT") joinArc(parts);
  return parts;
}

/** A shower's door, a solid of its own: its glass in the style's frame, with its hinges and handles. */
export function showerDoorParts(s: Furnished, style: StyleName): StyledPart[] {
  const parts: StyledPart[] = [];
  const panes = s.parts.filter((p) => p.material === "glass");
  const slides = s.id.includes(":door:") && (s.slide !== undefined || panes.length > 1);
  const floor = s.bottom - SHOWER_DOOR_BOTTOM;
  // The handle where the scene hung it, which is the middle of what a click takes hold of.
  const lower = s.overhead && s.grip ? { over: s.overhead, grasp: s.grip.bottom + 190 - floor } : {};
  for (const [i, pane] of panes.entries()) {
    panel(parts, pane, floor, style, { ...lower, curved: panes.length > 1, hinged: !slides, handle: i === 0 ? "start" : undefined, outside: slides ? "flush" : "handle" });
  }
  joinArc(parts);
  return parts;
}

// A single bent sheet has no reflective end faces at the polygon seams. Join just the contiguous facets, never a gap
// clipped by a partition or left for the doors.
function joinArc(parts: StyledPart[]): void {
  const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  // A curve's facets lie at an angle to each other; the straight glass beside it, whose end is in line with it, is not one.
  const facets = parts.filter((p) => p.material === "shower-glass" && p.facet);
  const runs: StyledPart[][] = [];
  for (const facet of facets) {
    const run = runs.at(-1);
    if (run && distance(run.at(-1)!.footprint[1]!, facet.footprint[0]!) <= 3) run.push(facet);
    else runs.push([facet]);
  }
  for (const [first, ...rest] of runs) {
    const outer = [first!.footprint[0]!],
      inner = [first!.footprint[3]!];
    let last = first!.footprint;
    for (const { footprint } of rest) {
      outer.push(mid(last[1]!, footprint[0]!));
      inner.push(mid(last[2]!, footprint[3]!));
      last = footprint;
    }
    if (rest.length > 0) first!.footprint = [...outer, last[1]!, last[2]!, ...inner.reverse()];
    for (const p of rest) parts.splice(parts.indexOf(p), 1);
  }
  for (const facet of facets) delete facet.facet;
}

/** How a pane of a shower is drawn. */
interface PaneLook {
  /** One facet of a curve, with no posts of its own. */
  curved?: boolean | undefined;
  /** A walk-in's screen: no more than its edges. */
  screen?: boolean | undefined;
  /** A side drawn whole, half of which slides. */
  slides?: boolean | undefined;
  hinged?: boolean | undefined;
  /** The end its handle is at. */
  handle?: "start" | "end" | undefined;
  /** What is on the outside of a door that opens: the same handle, or a pull flush with the glass where fixed glass passes it. */
  outside?: "handle" | "flush" | undefined;
  /** What is over it, and how high its handle is then. */
  over?: readonly Overhead[] | undefined;
  grasp?: number | undefined;
}

// Use the clipped panes as local frames. Each pane's second axis points towards the tray, so handles stay on the right
// face even after mirroring.
function panel(
  parts: StyledPart[],
  pane: StyledPart,
  floor: number,
  style: StyleName,
  { curved, screen, slides, hinged, handle, outside, over, grasp = SHOWER_HANDLE }: PaneLook
): void {
  const deco = style === "art-deco",
    country = style === "country";
  const finish = deco || country ? "metal" : "dark";
  const f = StyledFrame.of(pane.footprint, floor);
  const { width, depth } = f;
  if (width < 1 || depth < 1) return;
  const top = pane.top - floor,
    base = pane.bottom - floor;
  const box = (...args: Parameters<StyledFrame["box"]>) => parts.push(f.box(...args));
  // Under a slope its frame runs along it.
  const front = over && !curved && !fits(pane, over, FIT) ? frontUnder(f, over, 0, width, base, top, -5, depth + 6) : undefined;
  if (over && !curved && !front && !fits(pane, over, FIT)) return;
  const line = (by: number): Top => either(inside(front!.top, by), level(0, front!.x1 - front!.x0, -1), 0, front!.x1 - front!.x0, Math.max);
  /** How high it is from a to b. */
  const high = (a: number, b: number): number => {
    if (!front) return top;
    const [from, to] = [a, b].map((x) => Math.min(front.x1 - front.x0, Math.max(0, x - front.x0))) as [number, number];
    return to > from ? base + lowest(front.top, from, to) : base;
  };
  const glass = curved || width < 4 * INSIDE ? pane.footprint : [f.at(INSIDE, 0), f.at(width - INSIDE, 0), f.at(width - INSIDE, depth), f.at(INSIDE, depth)];
  if (front) {
    const wide = front.x1 - front.x0;
    const own = new StyledFrame([f.at(front.x0, 0), f.at(front.x1, 0), f.at(front.x1, depth), f.at(front.x0, depth)], wide, depth, floor + base);
    const add = (mat: StyledMaterial, a: number, b: number, lo: number | Top, hi: number | Top, out: number): void => {
      if (b - a > 1) parts.push(...boards(own, mat, a, b, lo, hi, -out, depth + out));
    };
    const rail = deco ? 23 : country ? 18 : 7;
    const post = Math.min(wide / 4, deco ? 18 : country ? 15 : 5);
    const sill = either(level(0, wide, rail), front.top, 0, wide, Math.min);
    const head = either(line(rail), level(0, wide, rail), 0, wide, Math.max);
    add("shower-glass", INSIDE, wide - INSIDE, INSIDE, line(INSIDE), 0);
    add(finish, 0, wide, 0, sill, 4);
    add(finish, 0, wide, head, front.top, 4);
    if (deco) add("metal", 0, wide, line(45), line(40), 2);
    for (const start of [0, wide - post]) add(finish, start, start + post, rail, head, 5);
  } else parts.push({ ...pane, footprint: glass, bottom: pane.bottom + INSIDE, top: pane.top - INSIDE, material: "shower-glass", ...(curved ? { facet: true } : {}) });
  // Polished edge and sill channel. Keep the quadrant's arc continuous.
  const rail = deco ? 23 : country ? 18 : 7;
  if (!front) {
    box(finish, 0, -4, width, depth + 4, base, base + rail);
    box(finish, 0, -4, width, depth + 4, top - rail, top);
    if (deco) box("metal", 0, -2, width, depth + 2, top - 45, top - 40);
  }
  if (!curved && !front) {
    const post = Math.min(width / 4, deco ? 18 : country ? 15 : 5);
    for (const start of [0, width - post]) box(finish, start, -5, start + post, depth + 5, base + rail, top - rail);
  }
  if (screen || width < 70) return;
  if (slides && !front) {
    box(finish, width / 2 - 6, -4, width / 2 + 6, depth + 4, base + rail, top - rail);
    for (const z of [base + rail, top - rail - 12]) box(finish, 0, -5, width, depth + 5, z, z + 12);
  }
  if (hinged && width > 220) {
    const upper = high(width - 59, width - 5) - 320;
    for (const z of upper > base + 420 ? [base + 315, upper] : [base + 315]) {
      box(finish, width - 59, -5, width - 5, depth + 6, z - 35, z + 35, rounded(4));
      parts.push(f.ellipse(finish, width - 16, 6, 10, 10, z - 44, z + 44));
    }
  }
  if (!handle) return;
  const u = handle === "end" ? width - 65 : slides || curved || outside === "flush" ? Math.min(65, width / 2) : Math.min(75, width / 2);
  const h = deco ? 157 : country ? 88 : 120;
  // The handle inside, and outside on a door that opens out.
  for (const out of outside === "handle" ? [false, true] : [false]) {
    const across = (from: number, to: number): [number, number] => (out ? [depth - to, depth - from] : [from, to]);
    const [near, far] = across(-5, 52);
    for (const z of [grasp - h, grasp + h]) box(finish, u - 10, near, u + 10, far, z - 10, z + 10, roller, true);
    const [d0, d1] = across(38, 56);
    const middle = out ? depth - 46 : 46;
    if (deco) box("metal", u - 9, d0, u + 9, d1, grasp - 32 - h, grasp + 32 + h, rounded(4));
    else parts.push(f.ellipse(finish, u, middle, 10, 10, grasp - 20 - h, grasp + 20 + h));
    if (country) parts.push(f.ellipse("sanitary", u, middle, 13, 13, grasp - 60, grasp + 60));
  }
  if (outside === "flush") box(finish, u - 14, -3, u + 14, 0, grasp - 70, grasp + 70, rounded(3));
}
