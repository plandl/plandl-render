// What stands or hangs flat on a wall and is thinner there than the trim: a mirror, the back of a shoe bench or of a
// wardrobe, a shower's tiles. The trim (interior.ts) ends at its sides instead of running on in front of it.
import { SEE_THROUGH } from "./catalog.js";
import { isChimneyBreast } from "./chimney.js";
import { furnitureParts } from "./furniture.js";
import type { StyledModel, StyledPart, StyledSolid, StyleName } from "./types.js";
import type { WallRun } from "./interior.js";

/** A rectangle of a wall, mm: `a` to `b` along it, `low` to `high` above the room's floor. */
export interface WallArea {
  a: number;
  b: number;
  low: number;
  high: number;
  /** Of what covers it: a mirror, which hangs with nothing of its own below it. */
  hangs?: boolean;
}

/** A part of a piece with its back on the wall, and its face `front` out from it. */
interface WallBack extends WallArea {
  front: number;
}

/** How far from the wall a part's back may be and still be on it, mm: a cupboard's carcass is drawn 1 mm off it, and the side of its door 4. */
const TOUCHING = 2;
const DOOR_TOUCHING = 4.5;
/** A piece with a part thinner than this can have the trim in front of it, which stands up to 41 mm out below a door's head. */
const THIN = 41;

/**
 * How much of its box a part fills from the bottom up, 0 to 1: all of it unless it has a form, a board under a stair's
 * slope as far as its low corner, and none where its edges are well rounded off, which would leave the trim's end in view.
 */
function filled({ form }: StyledPart): number {
  if (!form || (form.shape === "rounded" && (form.radius ?? 0) <= 3)) return 1;
  if (form.shape !== "loft" || !form.sections) return 0;
  return Math.min(
    ...form.sections.map(({ ring }) => {
      const [a, b, c, d] = ring;
      const upright = ring.length === 4 && a![0] === 0 && a![1] === 0 && b![0] === 1 && b![1] === 0 && c![0] === 1 && d![0] === 0;
      return upright ? Math.min(c![1], d![1]) : 0;
    })
  );
}

/** The part of `run`'s wall a box covers, or nothing for one that is not on it or not square to it. */
function onWall(run: WallRun, part: Pick<StyledPart, "footprint" | "bottom" | "top">): WallBack | undefined {
  if (part.footprint.length !== 4) return undefined;
  const u = part.footprint.map((p) => (run.vertical ? p.y : p.x));
  const d = part.footprint.map((p) => run.sign * ((run.vertical ? p.x : p.y) - run.face));
  const a = Math.min(...u),
    b = Math.max(...u),
    back = Math.min(...d),
    front = Math.max(...d);
  if (Math.abs(back) > (front > 2 * THIN ? DOOR_TOUCHING : TOUCHING) || front < 1 || b <= run.start || a >= run.end) return undefined;
  // The lip of a shower's tray is mitred at its corners.
  const square = part.footprint.every((_, i) => (Math.min(u[i]! - a, b - u[i]!) < 0.1 || (front < THIN && front - d[i]! < 0.1)) && Math.min(d[i]! - back, front - d[i]!) < 0.1);
  return square ? { a, b, low: part.bottom - run.floor, high: part.top - run.floor, front } : undefined;
}

/**
 * For each wall, `covered`: the areas the trim leaves to the furniture on it, and `boards`: the headboards and the like
 * a window's sill would stand out of, each with its face `front` out from the wall.
 */
export function wallBacks(model: StyledModel, style: StyleName): (run: WallRun) => { covered: WallArea[]; boards: WallBack[] } {
  const furniture = new Map<number, StyledSolid[]>();
  const chimneys = model.solids.filter(isChimneyBreast);
  for (const solid of model.solids) {
    if (solid.kind !== "furniture" || !solid.parts?.length) continue;
    const storey = furniture.get(solid.storey);
    if (storey) storey.push(solid);
    else furniture.set(solid.storey, [solid]);
  }
  // A piece in a corner is on two walls.
  const drawn = new Map<StyledSolid, StyledPart[]>();
  const partsOf = (solid: StyledSolid): StyledPart[] => {
    let parts = drawn.get(solid);
    if (!parts) drawn.set(solid, (parts = furnitureParts(solid, style).filter((part) => !SEE_THROUGH.has(part.material) && !part.faces)));
    return parts;
  };
  return (run) => {
    const covered: WallArea[] = [],
      boards: WallBack[] = [];
    for (const solid of furniture.get(run.storey) ?? []) {
      const u = solid.footprint.map((p) => (run.vertical ? p.y : p.x));
      const d = solid.footprint.map((p) => run.sign * ((run.vertical ? p.x : p.y) - run.face));
      if (Math.abs(Math.min(...d)) > TOUCHING || Math.max(...u) <= run.start || Math.min(...u) >= run.end) continue;
      const backs = partsOf(solid).flatMap((part) => {
        const back = onWall(run, part);
        return back ? [{ back, share: filled(part) }] : [];
      });
      boards.push(...backs.map(({ back }) => back));
      // The thick parts beside a thin one count too, so that the trim ends outside the piece and not inside it.
      const whole = backs.filter(({ share }) => share > 0).map(({ back, share }) => ({ ...back, high: back.low + (back.high - back.low) * share, hangs: solid.material === "mirror" }));
      if (whole.some((back) => back.front < THIN)) covered.push(...whole);
    }
    // The trim runs on a little way into a chimney's breast, and has nothing of its own inside it.
    for (const solid of chimneys) {
      const breast = solid.storey === run.storey && onWall(run, solid);
      if (breast && breast.b - breast.a > 4 * UNDER && breast.front > 2 * THIN) covered.push({ ...breast, a: breast.a + UNDER, b: breast.b - UNDER });
    }
    return { covered, boards };
  };
}

/** How far under a covered area what is below it stops, mm: level with it, its top would lie in one plane with the top of a shower's tray or a plinth. */
const UNDER = 3;

/** What is left of an area of a wall without the `covered` ones: the pieces beside each first, whole, then those below and above it. */
export function uncovered(area: WallArea, covered: readonly WallArea[]): WallArea[] {
  let pieces = [area];
  for (const c of covered) {
    pieces = pieces.flatMap((p) => {
      if (c.a >= p.b || c.b <= p.a || c.low >= p.high || c.high <= p.low) return [p];
      const a = Math.max(p.a, c.a),
        b = Math.min(p.b, c.b);
      return [
        { ...p, b: a },
        { ...p, a: b },
        { ...p, a, b, high: c.low - (c.hangs ? 0 : UNDER) },
        { ...p, a, b, low: c.high }
      ].filter((q) => q.b > q.a && q.high > q.low);
    });
  }
  return pieces;
}
