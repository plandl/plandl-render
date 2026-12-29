// A plot's plan with its buildings' rooms, walls, openings and furniture brought up into it, named as the scene names
// their solids, so a style reads a plot and a lone building the same way.
import type { Placed, PlacedRoom, Point, ResolvedPlan, SitePlan, StyledModel } from "./types.js";

export function sitePlan(plan: ResolvedPlan, model: StyledModel): SitePlan {
  if (!plan.plans?.length) return plan;
  const rooms: PlacedRoom[] = [...plan.rooms],
    terraces: PlacedRoom[] = [...(plan.terraces ?? [])],
    voids: PlacedRoom[] = [...(plan.voids ?? [])],
    stairs: PlacedRoom[] = [...(plan.stairs ?? [])];
  const out: SitePlan = { ...plan, rooms, terraces, voids, stairs, walls: [...plan.walls], openings: [...plan.openings], furniture: [...plan.furniture] };
  for (const { name, offset, plan: p } of plan.plans) {
    const prefix = `${name}/`;
    const move = ({ x, y }: Point): Point => ({ x: x + offset.x, y: y + offset.y });
    const basements = p.storeys?.filter((s) => s.elevation < 0).length ?? 0;
    // The storeys of a building count from its ground storey, which stands on the site's.
    const located = <T extends { storey?: string }>(item: T): T & Placed & { levelIndex: number } => {
      const level = p.storeys?.findIndex((s) => s.name === item.storey) ?? -1;
      const storey = (model.groundStorey ?? 0) + (level < 0 ? 0 : level - basements);
      // The site's own storeys start at the ground, unnamed: a basement under it must not pass for it.
      return { ...item, prefix, storey: storey < 0 ? `basement:${-storey}` : model.storeys[storey]?.name, levelIndex: storey };
    };
    for (const r of [...p.rooms, ...(p.terraces ?? []), ...(p.voids ?? []), ...(p.stairs ?? [])]) {
      const { minX, minY, maxX, maxY } = r.bounds;
      const room = located(r);
      // A building's floors may lie above the site's or below them.
      const finish = r.type === "TERRACE" ? "terrace" : "floor";
      const slab = model.solids.find((s) => s.id.startsWith(prefix) && s.kind === "slab" && s.storey === room.levelIndex && s.material === finish);
      const spaces = r.type === "VOID" ? voids : r.type === "STAIR" ? stairs : r.type === "TERRACE" ? terraces : rooms;
      spaces.push({
        ...room,
        name: prefix + r.name,
        label: `${name} · ${r.label || r.name}`,
        floor: slab?.top,
        roomHeight: p.storeys?.find((s) => s.name === r.storey)?.height,
        bounds: { minX: minX + offset.x, maxX: maxX + offset.x, minY: minY + offset.y, maxY: maxY + offset.y }
      });
    }
    for (const w of p.walls) out.walls.push({ ...located(w), rooms: w.rooms.map((r) => prefix + r), start: move(w.start), end: move(w.end) });
    for (const o of p.openings) out.openings.push({ ...located(o), room: prefix + o.room, start: move(o.start), end: move(o.end) });
    for (const f of p.furniture) out.furniture.push({ ...located(f), room: prefix + f.room });
  }
  return out;
}
