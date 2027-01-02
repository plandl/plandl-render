import { allSpaces } from "@plandl/core";
import type { Point, ResolvedPlan, ResolvedRoom, WallSide } from "@plandl/core";
import { apartmentCorridors, corridorDoors, openingInward, SLAB_THICKNESS } from "@plandl/core/geometry";
import type { Corridor } from "@plandl/core/geometry";
import { anticlockwise, area, rectangle, subtractConvex } from "./geometry.js";
import type { Part, Solid } from "./scene.js";

// What the 3D model of an apartment has in place of a roof and land (core ResolvedPlan.apartment): the piece of the
// building's corridor outside its front door, closed in, with the doors of the homes across it; the balcony above over
// each of its own, which shades it; and what the viewer lays the building and the city out by (styled/city.ts).

/** A rectangle of ground, plan millimetres. */
export interface GroundBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** An apartment's place in its building and in the city. */
export interface SceneApartment {
  /** How many storeys above the street its front door is. */
  level: number;
  /** Its own ground, the rooms of every storey, out to its walls' outer faces: plan millimetres. */
  bounds: GroundBox;
  /** The rooms and stairs of each storey, each out to its walls' outer faces: the homes under and over it have the same walls. */
  rooms: GroundBox[];
  /** The height of the slab over it, mm. */
  top: number;
  /** The pieces of corridor outside its doors, to their walls' outer faces: nothing of the building stands in them. */
  corridors: GroundBox[];
  /** The sides it has daylight from, a window, a glass door or the open edge of a balcony: the one with the most first. */
  open: WallSide[];
  /** The corridor's lamps, on its ceiling, always lit. */
  lamps: Array<{ x: number; y: number; z: number }>;
}

/** The corridor's own walls and the slab over it, mm. */
const WALL = 200;
/** A neighbour's door, and the lift's: how wide and high, mm. */
const DOOR = { width: 900, height: 2090, frame: 60, leaf: 50, set: 40 } as const;
/** How far from the corridor's ends its first and last doors are, mm. */
const DOOR_FROM_END = 350;

/** A corridor's own axes, `along` it and `across` it from the apartment's wall, as plan points. */
function axes({ side, near, far }: Corridor): (a0: number, a1: number, d0: number, d1: number) => Point[] {
  const out = Math.sign(far - near);
  return (a0, a1, d0, d1) => anticlockwise(side === "TOP" || side === "BOTTOM"
    ? rectangle(Math.min(a0, a1), Math.min(near + out * d0, near + out * d1), Math.max(a0, a1), Math.max(near + out * d0, near + out * d1))
    : rectangle(Math.min(near + out * d0, near + out * d1), Math.min(a0, a1), Math.max(near + out * d0, near + out * d1), Math.max(a0, a1)));
}

/** A solid of the corridor: what every one of them has, and the rest. */
type Piece = Pick<Solid, "id" | "footprint" | "bottom" | "top"> & Partial<Solid>;

/**
 * The corridor outside an apartment's front door, for the storey (`storey`, its floor at `L`, its ceiling at `top`) it is
 * on: its floor and its ceiling, a wall all round but where the apartment's own stands, and in the far one the doors of
 * the homes across it, which do not open.
 */
export function corridorSolids(plan: ResolvedPlan, storey: number, L: number, top: number): Solid[] {
  const solids: Solid[] = [];
  const add = (piece: Piece): void => void solids.push({ kind: "wall", material: "wall-top", sides: "inner-wall", storey, ...piece });
  const beyond = plan.defaults.outerThickness - plan.defaults.innerThickness / 2;
  apartmentCorridors(plan).forEach((corridor, n) => {
    const id = `corridor:${n}`;
    const at = axes(corridor);
    const { from, to, side } = corridor;
    const depth = Math.abs(corridor.far - corridor.near);
    const flat = side === "TOP" || side === "BOTTOM";
    add({ id: `${id}:floor`, kind: "slab", material: "tile", sides: "outer-wall", under: "ceiling", footprint: at(from, to, 0, depth), bottom: L - SLAB_THICKNESS, top: L });
    add({ id: `${id}:ceiling`, kind: "roof", material: "roof", sides: "outer-wall", under: "ceiling", ceiling: true, footprint: at(from - WALL, to + WALL, 0, depth + WALL), bottom: top, top: top + SLAB_THICKNESS });
    add({ id: `${id}:end:0`, footprint: at(from - WALL, from, 0, depth), bottom: L, top });
    add({ id: `${id}:end:1`, footprint: at(to, to + WALL, 0, depth), bottom: L, top });
    // The apartment's wall along it, and past the apartment a wall of the building's.
    const line = corridor.near - Math.sign(corridor.far - corridor.near) * beyond;
    const own = allSpaces(plan).filter((space) => space.storey === corridor.storey && space.type !== "TERRACE")
      .filter(({ bounds: { minX, maxX, minY, maxY } }) => Math.abs({ TOP: maxY, BOTTOM: minY, LEFT: minX, RIGHT: maxX }[side as WallSide] - line) < 1)
      .map(({ bounds: { minX, maxX, minY, maxY } }) => (flat ? [minX - beyond, maxX + beyond] : [minY - beyond, maxY + beyond]) as [number, number])
      .sort((a, b) => a[0] - b[0]);
    let cursor = from;
    for (const [start, end] of [...own, [to, to] as [number, number]]) {
      if (start > cursor + 1) add({ id: `${id}:near:${Math.round(cursor)}`, footprint: at(cursor, Math.min(start, to), -WALL, 0), bottom: L, top });
      cursor = Math.max(cursor, end);
      if (cursor >= to) break;
    }
    // The far wall, with a door near each end where there is room for two, else one across from the apartment's.
    const half = DOOR.width / 2;
    const first = from + DOOR_FROM_END + half;
    const last = to - DOOR_FROM_END - half;
    const doors = last - first >= DOOR.width + 400 ? [first, last] : to - from >= DOOR.width + 200 ? [(from + to) / 2] : [];
    let wall = from - WALL;
    doors.forEach((middle, k) => {
      const [a, b] = [middle - half, middle + half];
      add({ id: `${id}:far:${k}`, footprint: at(wall, a, depth, depth + WALL), bottom: L, top });
      add({ id: `${id}:over:${k}`, footprint: at(a, b, depth, depth + WALL), under: "inner-wall", bottom: L + DOOR.height, top });
      const part = (material: Part["material"], a0: number, a1: number, d0: number, d1: number, z0: number, z1: number, radius?: number): Part =>
        ({ material, footprint: at(a0, a1, depth + d0, depth + d1), bottom: L + z0, top: L + z1, ...(radius ? { form: { shape: "rounded" as const, radius } } : {}) });
      const head = DOOR.height - DOOR.frame;
      // The handle is on the side nearer the apartment's door.
      const [handle, toward] = k === 0 && doors.length > 1 ? [b - DOOR.frame - 80, -1] : [a + DOOR.frame + 80, 1];
      add({
        id: `${id}:door:${k}`, material: "door", sides: "door", footprint: at(a, b, depth, depth + DOOR.set + DOOR.leaf), bottom: L, top: L + DOOR.height,
        parts: [
          part("frame", a, a + DOOR.frame, -12, DOOR.set + DOOR.leaf, 0, DOOR.height),
          part("frame", b - DOOR.frame, b, -12, DOOR.set + DOOR.leaf, 0, DOOR.height),
          part("frame", a + DOOR.frame, b - DOOR.frame, -12, DOOR.set + DOOR.leaf, head, DOOR.height),
          part("door", a + DOOR.frame, b - DOOR.frame, DOOR.set, DOOR.set + DOOR.leaf, 0, head, 4),
          part("metal", handle - 28, handle + 28, DOOR.set - 10, DOOR.set, 972, 1028, 5),
          part("metal", Math.min(handle, handle + toward * 130), Math.max(handle, handle + toward * 130), DOOR.set - 50, DOOR.set - 30, 990, 1010, 8),
          part("metal", handle - 10, handle + 10, DOOR.set - 50, DOOR.set - 10, 990, 1010),
          // The spyhole.
          part("dark", middle - 12, middle + 12, DOOR.set - 4, DOOR.set, 1500, 1524)
        ]
      });
      add({ id: `${id}:behind:${k}`, footprint: at(a, b, depth + WALL - 20, depth + WALL), bottom: L, top: L + DOOR.height });
      wall = b;
    });
    add({ id: `${id}:far:${doors.length}`, footprint: at(wall, to + WALL, depth, depth + WALL), bottom: L, top });
  });
  return solids;
}

/** The middle of each face of the apartment's own walls that looks into the corridor: painted as indoors, not rendered. */
export function corridorFaces(plan: ResolvedPlan): (point: Point) => boolean {
  const corridors = apartmentCorridors(plan);
  return ({ x, y }) => corridors.some(({ side, near }) => Math.abs((side === "TOP" || side === "BOTTOM" ? y : x) - near) < 1);
}

/** Whether a terrace has a balcony over it: an apartment's has, above street level. */
export const underBalcony = (plan: ResolvedPlan): boolean => plan.apartment !== undefined && plan.apartment.level > 0;

/**
 * The balcony above each of an apartment's: a slab over it, where no room of the apartment's own storey above is, for the
 * terraces of one storey, its ceiling at `top`. It hides with the roof and shades the balcony either way.
 */
export function balconiesAbove(plan: ResolvedPlan, terraces: readonly ResolvedRoom[], above: ResolvedPlan | undefined, storey: number, top: number): Solid[] {
  if (!underBalcony(plan)) return [];
  const reach = plan.defaults.outerThickness - plan.defaults.innerThickness / 2;
  const upstairs = above ? allSpaces(above).map(({ bounds }) => anticlockwise(rectangle(bounds.minX - reach, bounds.minY - reach, bounds.maxX + reach, bounds.maxY + reach))) : [];
  return terraces.flatMap((terrace) => {
    const { minX, minY, maxX, maxY } = terrace.bounds;
    return (terrace.outline?.polygons ?? [rectangle(minX, minY, maxX, maxY)])
      .flatMap((polygon) => upstairs.reduce((left, space) => left.flatMap((piece) => subtractConvex(piece, space)), [anticlockwise(polygon)]))
      .filter((piece) => area(piece) > 100)
      .map((footprint, n): Solid => ({
        id: `balcony:${terrace.name}:${n}`, kind: "roof", material: "roof", sides: "outer-wall", under: "ceiling", storey, ceiling: true, footprint, bottom: top, top: top + SLAB_THICKNESS
      }));
  });
}

/** An apartment's place in its building and the city; undefined for a house. */
export function apartmentPlace(plan: ResolvedPlan, ceiling: number, top: number): SceneApartment | undefined {
  if (!plan.apartment) return undefined;
  const beyond = plan.defaults.outerThickness - plan.defaults.innerThickness / 2;
  const rooms = allSpaces(plan).filter((space) => space.type !== "TERRACE");
  const ground = rooms.length > 0 ? rooms : allSpaces(plan);
  const boxes = ground.map(({ bounds: { minX, minY, maxX, maxY } }): GroundBox => ({ minX: minX - beyond, minY: minY - beyond, maxX: maxX + beyond, maxY: maxY + beyond }));
  const bounds = {
    minX: Math.min(...boxes.map((box) => box.minX)), minY: Math.min(...boxes.map((box) => box.minY)),
    maxX: Math.max(...boxes.map((box) => box.maxX)), maxY: Math.max(...boxes.map((box) => box.maxY))
  };
  const daylight = new Map<WallSide, number>();
  const count = (out: Point, width: number): void => {
    const sides: WallSide[] = [...(out.x > 0.5 ? ["RIGHT" as const] : out.x < -0.5 ? ["LEFT" as const] : []), ...(out.y > 0.5 ? ["TOP" as const] : out.y < -0.5 ? ["BOTTOM" as const] : [])];
    for (const side of sides) daylight.set(side, (daylight.get(side) ?? 0) + width);
  };
  const doors = new Set(corridorDoors(plan));
  const inRoom = (storey: string | undefined, x: number, y: number): boolean => rooms.some((room) => room.storey === storey && x > room.bounds.minX && x < room.bounds.maxX && y > room.bounds.minY && y < room.bounds.maxY);
  for (const opening of plan.openings) {
    if (opening.inferred || doors.has(opening) || (opening.type !== "WINDOW" && !opening.glass)) continue;
    const inward = openingInward(opening);
    const [x, y] = [(opening.start.x + opening.end.x) / 2, (opening.start.y + opening.end.y) / 2];
    // Out of the apartment whichever side it is written on, and nothing of the apartment's own in front of it.
    const way = inRoom(opening.storey, x + inward.x * 300, y + inward.y * 300) ? -1 : 1;
    const out = { x: way * inward.x, y: way * inward.y };
    if ([600, 2000, 4000, 8000].some((ahead) => inRoom(opening.storey, x + out.x * ahead, y + out.y * ahead))) continue;
    count(out, opening.width);
  }
  for (const terrace of plan.terraces) {
    for (const { start, end, beyond: past } of terrace.outline?.edges ?? []) {
      if (past === "TERRACE" || past === "BUILDING" || past === "MEMBER") continue;
      const [x, y] = [(start.x + end.x) / 2, (start.y + end.y) / 2];
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      const across = { x: -(end.y - start.y) / length, y: (end.x - start.x) / length };
      const way = x + across.x * 200 > terrace.bounds.minX && x + across.x * 200 < terrace.bounds.maxX && y + across.y * 200 > terrace.bounds.minY && y + across.y * 200 < terrace.bounds.maxY ? -1 : 1;
      const out = { x: across.x * way, y: across.y * way };
      if ([600, 2000, 4000, 8000].some((ahead) => inRoom(terrace.storey, x + out.x * ahead, y + out.y * ahead))) continue;
      count(out, length / 4);
    }
  }
  const pieces = apartmentCorridors(plan);
  return {
    level: plan.apartment.level,
    bounds,
    rooms: boxes,
    top,
    corridors: pieces.map((corridor) => {
      const points = axes(corridor)(corridor.from - WALL, corridor.to + WALL, 0, Math.abs(corridor.far - corridor.near) + WALL);
      return { minX: Math.min(...points.map(({ x }) => x)), minY: Math.min(...points.map(({ y }) => y)), maxX: Math.max(...points.map(({ x }) => x)), maxY: Math.max(...points.map(({ y }) => y)) };
    }),
    open: [...daylight].sort((a, b) => b[1] - a[1]).map(([side]) => side),
    lamps: pieces.map(({ outline }) => ({
      x: outline.reduce((sum, { x }) => sum + x, 0) / outline.length, y: outline.reduce((sum, { y }) => sum + y, 0) / outline.length, z: ceiling
    }))
  };
}
