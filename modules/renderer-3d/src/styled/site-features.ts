// Notes on the model for the styles to draw by: which solids are kitchen units, desks, loungers and so on, floors tiled
// where the kitchen is, plaster on edges that show indoors, pool surrounds, and land drawn on past the plot.
import type { ResolvedFurniture } from "@plandl/core";
import { FURNITURE_HEIGHTS, anticlockwise, area, clipConvex, rectangle, spaceContains, subtractConvex } from "@plandl/core/geometry";
import { shaftBases } from "./chimney.js";
import { doorLinings } from "./door-panels.js";
import { neighbourhoodLayout } from "./neighbourhood/layout.js";
import type { Zone } from "./neighbourhood/layout.js";
import { treeSpecs } from "./trees.js";
import type { PlacedRoom, Point, SitePlan, StyledModel, StyledSolid } from "./types.js";
import { vanities } from "./vanity.js";
import { vaultedRooms } from "./vaults.js";

interface Kitchen {
  level: number;
  polygon: Point[];
}

// Only the floor's top is split: one slab often runs under the kitchen, the hall and the living room, and its underside
// may be another room's ceiling.
function floorRegions(s: StyledSolid, kitchens: readonly Kitchen[]): { wood: Point[][]; tiles: Point[][] } | undefined {
  let wood = [anticlockwise(s.footprint)];
  const tiles: Point[][] = [];
  for (const k of kitchens) {
    if (k.level !== s.storey) continue;
    const next: Point[][] = [];
    for (const part of wood) {
      const overlap = clipConvex(part, k.polygon);
      if (area(overlap) < 0.01) {
        next.push(part);
        continue;
      }
      tiles.push(overlap);
      next.push(...subtractConvex(part, k.polygon).filter((r) => area(r) > 0.01));
    }
    wood = next;
  }
  return tiles.length ? { wood, tiles } : undefined;
}

/** The kitchens' floors, a half room's as its triangle. */
function kitchenFloors(rooms: readonly PlacedRoom[], levelOf: (room: PlacedRoom) => number): Kitchen[] {
  return rooms.map((r) => {
    const { minX, minY, maxX, maxY } = r.bounds;
    const polygon = rectangle(minX, minY, maxX, maxY);
    if (r.half) {
      const x = r.half.includes("LEFT") ? maxX : minX,
        y = r.half.includes("TOP") ? minY : maxY;
      polygon.splice(
        polygon.findIndex((p) => p.x === x && p.y === y),
        1
      );
    }
    return { level: levelOf(r), polygon: anticlockwise(polygon) };
  });
}

/** The land past the plot's edges (neighbourhood/layout.ts) by the ids of the scene's strips there, which are not walked on. */
function landBeyond(plan: SitePlan): Map<string, Zone> {
  const { plot } = plan;
  if (!plot) return new Map();
  return new Map([...neighbourhoodLayout(plot).values()].map((zone) => [`beyond:${plot.name}:${zone.edge.index}`, zone]));
}

/**
 * A strip past the plot as the styles show it. A neighbour's is lawn as far as their garden goes, in pieces where it meets
 * other land; streets, fields, woods and ravines are drawn by modules of their own (surroundings.ts), so nothing here is.
 */
function beyondPlot(s: StyledSolid, { edge, clipped, outline, pieces }: Zone): StyledSolid {
  if (edge.beyond !== "NEIGHBOUR") return { ...s, parts: [] };
  if (!clipped) return { ...s, visualFootprint: outline };
  return { ...s, visualFootprint: outline, parts: pieces.map((footprint) => ({ footprint, bottom: s.bottom, top: s.top, material: s.material })) };
}

/** A piece of furniture with what the styles' own shapes of it need of the plan. */
function fitted(s: StyledSolid, item: ResolvedFurniture): StyledSolid {
  const fitting: StyledSolid = { ...s, fitting: item.type };
  // The stalks of flowers rise above the plain look's 400 mm bedding plants.
  if (item.type === "FLOWERS") fitting.top = s.bottom + 660;
  if (item.type === "BUSH") fitting.plantType = item.plantType ?? "DECIDUOUS";
  if (item.type === "CABINET") fitting.underSink = item.insets?.some((inset) => inset.type === "SINK");
  if (item.cutEnds) fitting.cutEnds = item.cutEnds;
  if (item.type === "ISLAND") fitting.reverseBase = item.stools?.side === "FRONT";
  return fitting;
}

/** How far the top of a wall's slab edge lies under one finished in plaster where the two cross, mm. */
const UNDER_PLASTER = 1.5;
const sideMiddles = (footprint: readonly Point[]): Point[] =>
  footprint.map((a, i) => {
    const b = footprint[(i + 1) % footprint.length]!;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  });

/**
 * The middles of a slab edge's sides that look into one of `spaces`, and its footprint. A joint of two walls can stand
 * where a void begins, with half a side in it: that side is drawn in behind the walls', which are finished each its own way.
 */
function voidSides(footprint: readonly Point[], spaces: readonly PlacedRoom[]): { lined: Point[]; footprint: Point[] } {
  const middle = { x: footprint.reduce((sum, p) => sum + p.x, 0) / footprint.length, y: footprint.reduce((sum, p) => sum + p.y, 0) / footprint.length };
  const drawn = footprint.map((p) => ({ ...p }));
  const mids = sideMiddles(footprint);
  const looks = mids.map((mid, i) => {
    const a = footprint[i]!,
      b = footprint[(i + 1) % footprint.length]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const inside = (from: number, space: PlacedRoom): boolean => spaceContains(space, { x: mid.x + ((b.x - a.x) * from) / length, y: mid.y + ((b.y - a.y) * from) / length });
    const half = Math.min(45, length * 0.4);
    if (spaces.some((space) => [0, -half, half].every((from) => inside(from, space)))) return true;
    if (!spaces.some((space) => [0, 10 - length / 2, length / 2 - 10].some((from) => inside(from, space)))) return false;
    const across = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
    const inward = Math.sign((middle.x - mid.x) * across.x + (middle.y - mid.y) * across.y) * UNDER_PLASTER;
    for (const p of [drawn[i]!, drawn[(i + 1) % footprint.length]!]) {
      p.x += across.x * inward;
      p.y += across.y * inward;
    }
    return false;
  });
  return { lined: sideMiddles(drawn).filter((_, i) => looks[i]), footprint: drawn };
}

const COOKING: ReadonlySet<string | undefined> = new Set(["OVEN", "COOKTOP", "HOOD"]);

export function siteFeatures(scene: StyledModel, plan: SitePlan): StyledModel {
  const model = vaultedRooms(scene, plan);
  const levelOf = (room: PlacedRoom): number => room.levelIndex ?? model.storeys.findIndex((l) => l.name === room.storey);
  // A building's solids move to its place on the plot, but the middles of their faces outdoors and lined ones may still
  // be where the building's own plan has them.
  const placements = new Map(plan.plans?.map(({ name, offset }) => [name, offset]));
  // The edges of floors over and under walls are rendered as outer walls. Those that look into a void or a stairwell
  // are plastered instead.
  // The lowest storey, a basement if there is one, has none under it to look down into.
  const ground = model.groundStorey ?? 0;
  const lowest = Math.min(...plan.rooms.map(levelOf));
  const voids = new Map<number, PlacedRoom[]>();
  for (const v of [...(plan.voids ?? []), ...(plan.stairs ?? [])]) {
    const level = levelOf(v);
    if (level <= lowest) continue;
    const spaces = voids.get(level);
    if (spaces) spaces.push(v);
    else voids.set(level, [v]);
  }
  // A stairwell may be on the other side of a beam from a void, so the rooms of the floor below count as indoors too.
  for (const [level, spaces] of voids) {
    for (const room of plan.rooms) if (levelOf(room) === level - 1) spaces.push(room);
  }
  const kitchenRooms = plan.rooms.filter(
    (r) =>
      r.roomType === "KITCHEN" || (!r.roomType && plan.rooms.some((q) => q.name === r.compound && q.roomType === "KITCHEN" && q.storey === r.storey))
  );
  // A room with something to cook on has a kitchen in it, whatever its type.
  const roomKey = (f: { storey?: string; room: string }): string => JSON.stringify([f.storey, f.room]);
  const kitchenIds = new Set([
    ...kitchenRooms.map((r) => roomKey({ room: r.name, storey: r.storey })),
    ...plan.furniture.filter((f) => COOKING.has(f.type)).map(roomKey)
  ]);
  const kitchens = kitchenFloors(kitchenRooms, levelOf);
  const furniture = new Map<string, ResolvedFurniture>(plan.furniture.map((f) => [`${f.prefix ?? ""}furniture@${f.location.line}`, f]));
  const vanity = vanities(model, plan, (item) => kitchenIds.has(roomKey(item)));
  const land = landBeyond(plan);
  const lining = doorLinings(model);
  // The scene lays the paving round the buildings before the paths. Only paths and steps are swept of snow.
  const aprons = (plan.sockets ?? []).reduce((n, socket) => n + (socket.surround?.polygons.length ?? 0), 0);
  const trees = treeSpecs(plan, model);
  const bases = shaftBases(model.solids);
  const treeIds = new Set(trees.flatMap((t) => [t.id, `${t.id}:trunk`]));
  const pools = new Set(model.solids.filter((s) => s.material === "water" && s.id.includes("/")).map((s) => s.id.split("/")[0]!));

  function noted(solid: StyledSolid): StyledSolid {
    let s = solid;
    if (s.kind === "door" && s.material === "frame") return lining(s);
    const zone = land.get(s.id);
    if (zone) return beyondPlot(s, zone);
    const base = bases.get(s);
    if (base !== undefined) return { ...s, bottom: base };
    const swept = (s.id.startsWith("path:") && Number(s.id.split(":").at(-2)) >= aprons) || /(^|\/)steps:/.test(s.id);
    if (s.material === "terrace" && swept) return { ...s, finish: "path" };
    if (voids.size && s.sides === "outer-wall" && (s.kind === "slab" || s.kind === "roof")) {
      const spaces = voids.get(s.storey + (s.ceiling ? 1 : 0));
      const { lined, footprint } = voidSides(s.footprint, spaces ?? []);
      // On the ground storey its top shows in the doors out of the house too: plastered only where it is a stairwell's edge.
      const plastered = lined.length > 0 && s.material === "roof" && (s.storey + (s.ceiling ? 1 : 0) > ground || lined.some((mid) => spaces!.some((v) => v.type !== "ROOM" && spaceContains(v, mid))));
      s = { ...s, footprint };
      if (lined.length) s = { ...s, lined, lining: "inner-wall", ...(plastered ? { finish: "inner-wall" } : {}) };
      if (!plastered && /(^|\/)slab:[^:]*:(over|under):/.test(s.id)) s = { ...s, top: s.top - UNDER_PLASTER };
    }
    if (placements.size && (s.outdoors || s.lined) && s.kind !== "roof" && s.kind !== "slab") {
      const delta = placements.get(s.id.split("/")[0]!);
      if (delta) {
        const middles = sideMiddles(s.footprint);
        const located = (p: Point): Point =>
          middles.some((mid) => Math.hypot(p.x - mid.x, p.y - mid.y) < 1) ? p : { x: p.x + delta.x, y: p.y + delta.y };
        return { ...s, outdoors: s.outdoors?.map(located), lined: s.lined?.map(located) };
      }
    }
    // A wardrobe's and a shower's doors are solids of their own, named after it.
    const item = furniture.get(s.id.split(":door:")[0]!);
    const square = s.footprint.length === 4;
    if (item && s.kind === "furniture") s = fitted(s, item);
    const drawnAs = s.kind === "furniture" ? vanity.get(s.id) : undefined;
    if (drawnAs) return { ...s, vanity: drawnAs, ...(item?.unitCorner ? { cornerUnit: true } : {}) };
    if (item?.type === "SHOWER" && s.id.includes(":door:")) return { ...s, showerDoor: true };
    if (item?.type === "WARDROBE") return { ...s, wardrobe: true };
    if (item?.type === "BENCH" && !item.tiers && square) return { ...s, bench: true };
    if (item?.type === "DESK") return { ...s, desk: true };
    if (item?.type === "WASHER" && square) return { ...s, washer: true };
    if (item?.unitCorner && s.parts) return { ...s, cornerUnit: true, ...(item.type === "SINK" ? { kitchen: "SINK" } : {}) };
    if (item && square && s.parts && !s.bathFixture && (COOKING.has(item.type) || (item.type === "SINK" && kitchenIds.has(roomKey(item))))) {
      return { ...s, kitchen: item.type, hob: item.hob !== false, reversed: item.setInto?.facing === "BACK" };
    }
    if (item?.type === "DISHWASHER" && s.parts) {
      // The worktop goes on over it, 40 mm thick as on the units beside it.
      const top = s.bottom + FURNITURE_HEIGHTS.CABINET;
      if (s.top <= top - 40) return { ...s, parts: [...s.parts, { material: "stone", footprint: s.footprint, bottom: top - 40, top }] };
    }
    if (item?.type === "LOUNGER" && s.parts?.length === 7) return { ...s, lounger: true };
    // The styles grow their own trunks and crowns.
    if (treeIds.has(s.id)) return { ...s, parts: s.parts!.filter((p) => p.material === "litter" || p.material === "blossom") };
    if (s.material === "water" && s.parts) return { ...s, parts: s.parts.map((p) => (p.material === "stone" ? { ...p, material: "coping" } : p)) };
    if (s.kind === "slab" && s.material === "terrace" && pools.has(s.id.split("/")[0]!)) return { ...s, material: "deck", sides: "coping" };
    if (s.kind === "slab" && s.material === "floor" && !s.finish && kitchens.length) {
      const regions = floorRegions(s, kitchens);
      if (regions) return { ...s, regions };
    }
    return s;
  }
  return { ...model, trees, solids: model.solids.map(noted) };
}
