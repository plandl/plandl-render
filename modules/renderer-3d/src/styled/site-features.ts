// Notes on the model for the styles to draw by: which solids are kitchen units, desks, loungers and so on, floors tiled
// where the kitchen is, plaster on edges that show indoors, pool surrounds, and land drawn on past the plot.
import type { ResolvedFurniture } from "@plandl/core";
import { FURNITURE_HEIGHTS, anticlockwise, area, clipConvex, rectangle, spaceContains, subtractConvex } from "@plandl/core/geometry";
import { shaftBases } from "./chimney.js";
import { treeSpecs } from "./trees.js";
import type { PlacedRoom, Point, SitePlan, StyledModel, StyledSolid } from "./types.js";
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

/** Past each edge with a neighbour or a forest beyond it, the lawn or wood drawn out to them, by its solid's id. It is not walked on. */
function backdropsOf(plan: SitePlan): Map<string, Point[]> {
  const backdrops = new Map<string, Point[]>();
  if (!plan.plot) return backdrops;
  for (const edge of plan.plot.edges) {
    const depth = edge.beyond === "NEIGHBOUR" ? 12000 : edge.beyond === "FOREST" ? 10000 : 0;
    if (!depth) continue;
    const offset = (p: Point): Point => ({ x: p.x - edge.inward.x * depth, y: p.y - edge.inward.y * depth });
    backdrops.set(`beyond:${plan.plot.name}:${edge.index}`, anticlockwise([edge.start, edge.end, offset(edge.end), offset(edge.start)]));
  }
  return backdrops;
}

const sideMiddles = (footprint: readonly Point[]): Point[] =>
  footprint.map((a, i) => {
    const b = footprint[(i + 1) % footprint.length]!;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  });

const COOKING: ReadonlySet<string | undefined> = new Set(["OVEN", "COOKTOP", "HOOD"]);

export function siteFeatures(scene: StyledModel, plan: SitePlan): StyledModel {
  const model = vaultedRooms(scene, plan);
  const levelOf = (room: PlacedRoom): number => room.levelIndex ?? model.storeys.findIndex((l) => l.name === room.storey);
  // A building's solids move to its place on the plot, but the middles of their faces outdoors and lined ones may still
  // be where the building's own plan has them.
  const placements = new Map(plan.plans?.map(({ name, offset }) => [name, offset]));
  // The edges of floors over and under walls are rendered as outer walls. Those that look into a void or a stairwell
  // are plastered instead.
  const voids = new Map<number, PlacedRoom[]>();
  for (const v of [...(plan.voids ?? []), ...(plan.stairs ?? [])]) {
    const level = levelOf(v);
    if (level <= (model.groundStorey ?? 0)) continue;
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
  const backdrops = backdropsOf(plan);
  // The scene lays the paving round the buildings before the paths. Only paths and steps are swept of snow.
  const aprons = (plan.sockets ?? []).reduce((n, socket) => n + (socket.surround?.polygons.length ?? 0), 0);
  const trees = treeSpecs(plan, model);
  const bases = shaftBases(model.solids);
  const treeIds = new Set(trees.flatMap((t) => [t.id, `${t.id}:trunk`]));
  const pools = new Set(model.solids.filter((s) => s.material === "water" && s.id.includes("/")).map((s) => s.id.split("/")[0]!));

  function noted(solid: StyledSolid): StyledSolid {
    let s = solid;
    const base = bases.get(s);
    if (base !== undefined) return { ...s, bottom: base };
    const swept = (s.id.startsWith("path:") && Number(s.id.split(":").at(-2)) >= aprons) || /(^|\/)steps:/.test(s.id);
    if (s.material === "terrace" && swept) return { ...s, finish: "path" };
    if (voids.size && s.sides === "outer-wall" && (s.kind === "slab" || s.kind === "roof")) {
      const spaces = voids.get(s.storey + (s.ceiling ? 1 : 0));
      const lined = spaces ? sideMiddles(s.footprint).filter((mid) => spaces.some((v) => spaceContains(v, mid))) : [];
      if (lined.length) s = { ...s, lined, lining: "inner-wall", ...(s.material === "roof" ? { finish: "inner-wall" } : {}) };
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
    // A wardrobe's doors are solids of their own, named after it.
    const item = furniture.get(s.id.split(":door:")[0]!);
    const square = s.footprint.length === 4;
    if (item?.type === "WARDROBE") return { ...s, wardrobe: true };
    if (item?.type === "BENCH" && !item.tiers && square) return { ...s, bench: true };
    if (item?.type === "DESK") return { ...s, desk: true };
    if (item?.type === "WASHER" && square) return { ...s, washer: true };
    if (item && square && s.parts && !s.bathFixture && (COOKING.has(item.type) || (item.type === "SINK" && kitchenIds.has(roomKey(item))))) {
      return { ...s, kitchen: item.type, hob: item.hob !== false, reversed: item.setInto?.facing === "BACK" };
    }
    if (item?.type === "DISHWASHER" && s.parts) {
      // The worktop goes on over it, 40 mm thick as on the units beside it.
      const top = s.bottom + FURNITURE_HEIGHTS.CABINET;
      if (s.top <= top - 40) return { ...s, parts: [...s.parts, { material: "stone", footprint: s.footprint, bottom: top - 40, top }] };
    }
    const backdrop = backdrops.get(s.id);
    if (backdrop) return { ...s, visualFootprint: backdrop };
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
