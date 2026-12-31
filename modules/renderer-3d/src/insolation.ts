import { allSpaces, storeyPlan } from "@plandl/core";
import type { Point, ResolvedOpening, ResolvedPlan, ResolvedRoom } from "@plandl/core";
import { atticProfile, GABLE_HEAD_CLEARANCE, glassSpans, MIN_FANLIGHT, openingHeights, openingInward, spaceContains, spaceOutline, windowGlass, DEFAULT_STOREY_HEIGHT } from "@plandl/core/geometry";
import type { GableHead } from "@plandl/core/geometry";
import { area, clipConvex, EPSILON, subtractConvex, tidy } from "./geometry.js";
import type { Scene3D } from "./scene.js";
import { boxOf, meet, openingKey, thrownShadows } from "./shadows.js";
import type { Shadow } from "./shadows.js";
import { sunVector } from "./sun.js";
import { placedFloor } from "./sunlit-ground.js";

// Where direct sunlight reaches the floor through windows and doorless openings in walls to the outside, drawn on
// the 2D plan. Light passes an opening if it gets through both faces of the wall, so the patch is the overlap of the
// opening's outer and inner faces cast onto the floor along the sun's rays, kept to the room it falls in. Doors are
// closed. Given the plan's model, the shade the rest of the building throws there comes off it (shadows.ts): eaves, an
// overhang, a storey above, a covered terrace's roof, another wing, and on a plot the other buildings, the trees and the
// fences. The opening's own frame takes nothing off, and neither does furniture: the 3D view casts every shadow.

export interface SunPatch {
  /** The storey the patch is on, or undefined for a plan without STOREY. */
  storey?: string;
  /** The room the light falls in, and the line of the window or opening it comes through. */
  room: string;
  line: number;
  polygon: Point[];
  /** The shadows on it, which reach past it: convex polygons that overlap, all anticlockwise. Omitted where there are none. */
  shade?: Point[][];
  /** For a site, the placed plan the patch is in, in that plan's own coordinates; undefined on the site itself. */
  plan?: string;
}

const INTERIOR = new Set(["ROOM", "STAIR", "VOID"]);

function isHole(space: ResolvedRoom): boolean {
  return space.type === "VOID" || space.stair?.part === "TOP";
}

/** Whether a point lies inside a space: its rectangle, for a half room its side of the diagonal, and for a stair not the floor a room takes under it. */
function contains(space: ResolvedRoom, point: Point): boolean {
  const { minX, maxX, minY, maxY } = space.bounds;
  const inBox = point.x > minX + EPSILON && point.x < maxX - EPSILON && point.y > minY + EPSILON && point.y < maxY - EPSILON;
  return inBox && (!space.half && !space.under && !space.given || spaceContains(space, point));
}

/**
 * The sunlit floor patches of a plan for the sun at `position` (azimuth and altitude, degrees), with north `north`
 * degrees clockwise from the top of the drawing. Empty when the sun is at or below the horizon. With the plan's `model`
 * (buildScene), each has the shade of the building on it, and those wholly in the shade are left out.
 */
export function sunPatches(plan: ResolvedPlan, position: { azimuth: number; altitude: number }, north = 0, model?: Scene3D): SunPatch[] {
  const patches = windowPatches(plan, position, north);
  return model && patches.length > 0 ? shaded(patches, plan, model, sunVector(position, north)) : patches;
}

/** The patches less the building's shade, floor by floor: the shadows on one are found once for all its rooms. */
function shaded(patches: readonly SunPatch[], plan: ResolvedPlan, model: Scene3D, sun: { x: number; y: number; z: number }): SunPatch[] {
  const floors = new Map<string, SunPatch[]>();
  for (const patch of patches) {
    const key = JSON.stringify([patch.plan, patch.storey]);
    const floor = floors.get(key);
    if (floor) floor.push(patch);
    else floors.set(key, [patch]);
  }
  const left = new Map<SunPatch, SunPatch>();
  for (const floor of floors.values()) {
    const { plan: name, storey } = floor[0]!;
    const placement = plan.plans?.find((placed) => placed.name === name);
    const { x: dx, y: dy } = placement?.offset ?? { x: 0, y: 0 };
    const elevation = (placement?.plan ?? plan).storeys?.find((level) => level.name === storey)?.elevation ?? 0;
    const height = elevation + (placement ? placedFloor(model, placement.name) : 0);
    const boxes = floor.map(({ polygon }) => boxOf(polygon.map(({ x, y }) => ({ x: x + dx, y: y + dy }))));
    const shadows = thrownShadows(model, sun, height, boxes);
    if (dx !== 0 || dy !== 0) for (const shadow of shadows) shadow.ring = shadow.ring.map(({ x, y }) => ({ x: x - dx, y: y - dy }));
    const placed = shadows.map((shadow) => ({ ...shadow, box: boxOf(shadow.ring) }));
    for (const patch of floor) {
      const rest = lessShade(patch, placed);
      if (rest) left.set(patch, rest);
    }
  }
  return patches.flatMap((patch) => left.get(patch) ?? []);
}

/** Narrower than this, mm, light or shade is only where two edges meet: a patch's own wall ends along it. */
const SLIVER = 5;
const wide = (piece: readonly Point[]): boolean => {
  const around = piece.reduce((sum, point, index) => sum + Math.hypot(point.x - piece.at(index - 1)!.x, point.y - piece.at(index - 1)!.y), 0);
  return piece.length >= 3 && 2 * area(piece) > SLIVER * around;
};

/** A patch with the shadows on it, or undefined where they cover it. */
function lessShade(patch: SunPatch, shadows: ReadonlyArray<Shadow & { box: ReturnType<typeof boxOf> }>): SunPatch | undefined {
  const own = openingKey(patch.line, patch.plan);
  const stair = patch.plan === undefined ? patch.room : `${patch.plan}/${patch.room}`;
  const box = boxOf(patch.polygon);
  const shade: Point[][] = [];
  let lit = [patch.polygon];
  for (const shadow of shadows) {
    // The patch is the light through the whole of its opening, and a stair's steps are drawn over the light on them.
    if (shadow.opening === own || shadow.stair === stair || !meet(shadow.box, box)) continue;
    if (!wide(clipConvex(patch.polygon, shadow.ring))) continue;
    shade.push(shadow.ring);
    // Cutting leaves narrow pieces of a wide floor as well, so only specks go here.
    lit = lit.flatMap((piece) => subtractConvex(piece, shadow.ring)).filter((piece) => piece.length >= 3 && area(piece) > 1);
    if (lit.length === 0) return undefined;
  }
  // A line of light between two shadows that meet is none.
  if (!lit.some(wide) && lit.reduce((sum, piece) => sum + area(piece), 0) < area(patch.polygon) / 50) return undefined;
  return shade.length > 0 ? { ...patch, shade } : patch;
}

function windowPatches(plan: ResolvedPlan, position: { azimuth: number; altitude: number }, north: number): SunPatch[] {
  if (position.altitude <= 0 || !plan.grid) return [];
  const sun = sunVector(position, north);
  // Light travels away from the sun: across the floor by this much for every millimetre it drops.
  const reach = 1 / Math.tan((position.altitude * Math.PI) / 180);
  const flat = Math.hypot(sun.x, sun.y);
  const travel = flat > EPSILON ? { x: -sun.x / flat, y: -sun.y / flat } : { x: 0, y: 0 };
  const parts = plan.storeys ? plan.storeys.map((storey) => ({ name: storey.name as string | undefined, height: storey.height, basement: storey.basement === true, part: storeyPlan(plan, storey.name) })) : [{ name: undefined, height: DEFAULT_STOREY_HEIGHT, basement: false, part: plan }];
  const patches: SunPatch[] = [];
  for (const { name, height, basement, part } of parts) {
    const heights = openingHeights(height, basement);
    const interior = allSpaces(part).filter((space) => INTERIOR.has(space.type));
    const gables = gableHeads(plan, name, part, heights);
    const seen = new Set<string>();
    for (const opening of part.openings) {
      if (opening.type === "DOOR" && !opening.glass) continue;
      const id = `${opening.type}:${Math.round(opening.start.x)},${Math.round(opening.start.y)},${Math.round(opening.end.x)},${Math.round(opening.end.y)}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const glass = windowGlass(opening, heights);
      // A window with doors set into it lets the sun in beside them and, where it is higher, over them; a glass door
      // through its own glass, a solid one not at all.
      const lights: Array<[ResolvedOpening, [number, number]]> = opening.type === "DOOR" ? [[opening, [0, heights.door]]]
        : opening.type === "OPENING" ? [[opening, [0, heights.opening]]]
          : !opening.doors ? [[opening, [glass.sill, glass.head]]]
            : [
              ...glassSpans(opening).map((span): [ResolvedOpening, [number, number]] => [stretch(opening, span), [glass.sill, glass.head]]),
              ...(glass.head - heights.door >= MIN_FANLIGHT ? opening.doors.map((span): [ResolvedOpening, [number, number]] => [stretch(opening, span), [heights.door, glass.head]]) : [])
            ];
      const patch = lights.flatMap(([light, range]) => throughOpening(light, interior, travel, reach, range, light === opening ? gables.get(opening.location.line) : undefined));
      for (const piece of patch) patches.push({ ...(name !== undefined ? { storey: name } : {}), ...piece, line: opening.location.line });
    }
  }
  // A site's placed plans light their own floors, each in its own coordinates, named after its PLAN line.
  for (const placement of plan.plans ?? []) {
    for (const patch of windowPatches(placement.plan, position, north)) patches.push({ ...patch, plan: placement.name });
  }
  return patches;
}

const headsOf = new WeakMap<ResolvedPlan, Map<string | undefined, ReadonlyMap<number, GableHead>>>();

/**
 * The heads of the windows cut to a gable under the roof they are in, by their lines: the glass's height along each, mm
 * over the floor. Found once for a plan, as only the sun moves while the time slides.
 */
function gableHeads(plan: ResolvedPlan, storey: string | undefined, part: ResolvedPlan, heights: ReturnType<typeof openingHeights>): ReadonlyMap<number, GableHead> {
  let storeys = headsOf.get(plan);
  if (!storeys) headsOf.set(plan, (storeys = new Map()));
  const known = storeys.get(storey);
  if (known) return known;
  const heads = new Map<number, GableHead>();
  const attic = atticProfile(part);
  if (attic) for (const opening of part.openings) {
    if (opening.type !== "WINDOW" || opening.doors || opening.inferred) continue;
    const head = attic.windowHead(opening, windowGlass(opening, heights).sill);
    if (head) heads.set(opening.location.line, head.map(({ at, z }) => ({ at, z: z - GABLE_HEAD_CLEARANCE })));
  }
  storeys.set(storey, heads);
  return heads;
}

/** One stretch of an opening, from `from` to `to` mm along it, as an opening of its own. */
function stretch(opening: ResolvedOpening, [from, to]: [number, number]): ResolvedOpening {
  const at = (a: number): Point => ({ x: opening.start.x + (opening.end.x - opening.start.x) * a / opening.width, y: opening.start.y + (opening.end.y - opening.start.y) * a / opening.width });
  return { ...opening, start: at(from), end: at(to), width: to - from };
}

function throughOpening(
  opening: ResolvedOpening,
  interior: ResolvedRoom[],
  travel: Point,
  reach: number,
  [low, high]: [number, number],
  /** A head that is not level, along the opening. */
  head: GableHead = [{ at: 0, z: high }, { at: opening.width, z: high }]
): Array<{ room: string; polygon: Point[] }> {
  const named = openingInward(opening);
  const middle = { x: (opening.start.x + opening.end.x) / 2, y: (opening.start.y + opening.end.y) / 2 };
  const probe = (sign: number, face: number): Point => ({ x: middle.x + named.x * sign * (face + 50), y: middle.y + named.y * sign * (face + 50) });
  const inside = interior.find((space) => contains(space, probe(1, opening.faces.inside)));
  const outside = interior.find((space) => contains(space, probe(-1, opening.faces.outside)));
  // Only an opening between the outside (or a terrace) and an interior space lets the sun in.
  if (inside && outside) return [];
  const room = inside ?? outside;
  // Light into a void or a stairwell on this storey falls to the floor below it, which this drawing does not show.
  if (!room || isHole(room)) return [];
  const sign = inside ? 1 : -1;
  const inward = { x: named.x * sign, y: named.y * sign };
  if (travel.x * inward.x + travel.y * inward.y <= EPSILON) return [];
  const innerFace = sign > 0 ? opening.faces.inside : opening.faces.outside;
  const outerFace = sign > 0 ? opening.faces.outside : opening.faces.inside;
  const cast = (point: Point, height: number): Point => ({ x: point.x + travel.x * height * reach, y: point.y + travel.y * height * reach });
  const face = (offset: number): Point[] => {
    const a = { x: opening.start.x + inward.x * offset, y: opening.start.y + inward.y * offset };
    const b = { x: opening.end.x + inward.x * offset, y: opening.end.y + inward.y * offset };
    const along = (at: number): Point => ({ x: a.x + (b.x - a.x) * at / opening.width, y: a.y + (b.y - a.y) * at / opening.width });
    return [cast(a, low), cast(b, low), ...[...head].reverse().map(({ at, z }) => cast(at === 0 ? a : at === opening.width ? b : along(at), z))];
  };
  // Light must pass both faces of the wall: the overlap of the two faces cast on the floor.
  const lit = clipConvex(face(-outerFace), face(innerFace));
  if (lit.length === 0) return [];
  const members = interior.filter((space) => space.compound === room.compound && !isHole(space));
  const pieces: Array<{ room: string; polygon: Point[] }> = [];
  for (const member of members) {
    const piece = clipConvex(lit, spaceOutline(member));
    if (piece.length === 0) continue;
    pieces.push({ room: member.compound, polygon: tidy(piece) });
  }
  return pieces;
}
