// Where the trees round a plot stand: behind its fence among the neighbours or as a wood, and a few along the fence in
// its own garden, clear of everything the plan has there.
import type { BeyondType, Point, ResolvedPlotEdge } from "@plandl/core";
import { band, rectangle } from "@plandl/core/geometry";
import type { SitePlan, StyledModel, TreeSpec } from "./types.js";

/** An edge of the plot with what is planted along it, metres. */
export interface PlotSide {
  edge: ResolvedPlotEdge;
  /** The edge's length and the way it runs. */
  l: number;
  dx: number;
  dy: number;
  /** The point `u` along the edge and `d` past it, on the far side of the fence. */
  at(u: number, d: number): Point;
  /** Where along it the neighbours' houses stand. */
  houses: number[];
  /** How many trees it would have if there were no limit over the whole plot. */
  target: number;
  /** The trees past the fence, and those inside it. */
  trees: TreeSpec[];
  garden: TreeSpec[];
}

/** How deep the ground past an edge is that no tree may stand on, metres. */
const OPEN_DEPTH: Partial<Record<BeyondType, number>> = { ROAD: 6.2, FOOTPATH: 3, FIELD: 9.6 };

// Site geometry is in millimetres. The edge frames and tree specs below are
// in metres, with positive depth on the far side of the fence.
function frame(edge: ResolvedPlotEdge): PlotSide {
  const { start, end, length, inward, beyond } = edge;
  const l = length / 1000;
  const dx = (end.x - start.x) / length;
  const dy = (end.y - start.y) / length;
  const at = (u: number, d: number): Point => ({ x: start.x / 1000 + dx * u - inward.x * d, y: start.y / 1000 + dy * u - inward.y * d });
  const count = beyond === "NEIGHBOUR" ? Math.floor(l / 10) : 0;
  const houses = Array.from({ length: count }, (_, i) => ((i + 0.5) * l) / count);
  const density = beyond === "FOREST" ? 1 : beyond === "NEIGHBOUR" ? 0.5 : 0;
  return { edge, l, dx, dy, at, houses, target: Math.ceil(l * density), trees: [], garden: [] };
}

// Signed distance to a simple polygon, positive inside. Checking the whole
// outline matters at oblique corners and across the notch in a concave plot.
function distance({ x, y }: Point, ring: readonly Point[]): number {
  let inside = false;
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const crosses = a.y > y !== b.y > y;
    if (crosses && x < a.x + (dx * (y - a.y)) / dy) inside = !inside;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, (x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2);
  }
  return (inside ? 1 : -1) * Math.sqrt(best);
}

const metres = (ring: readonly Point[]): Point[] => ring.map(({ x, y }) => ({ x: x / 1000, y: y / 1000 }));

/** The ground no tree may stand on, as rings in metres. */
function reservedGround(plan: SitePlan, model: StyledModel, sides: readonly PlotSide[]): Point[][] {
  const reserved: Point[][] = [];
  for (const { edge, l, houses, at } of sides) {
    const strip = (a: number, b: number, near: number, far: number): number => reserved.push([at(a, near), at(b, near), at(b, far), at(a, far)]);
    const depth = edge.beyond && OPEN_DEPTH[edge.beyond];
    if (depth) strip(0, l, 0, depth);
    // Allow for the widest eaves of all three styles.
    for (const a of houses) strip(a - 3.8, a + 3.8, 4.95, 11.05);
  }
  // Include empty building pads, carports and pool decks as well as houses.
  for (const { bounds } of plan.sockets ?? []) reserved.push(metres(rectangle(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY)));
  for (const s of model.solids) if (s.id.startsWith("path:") || s.kind === "roof" || s.kind === "carport-roof") reserved.push(metres(s.footprint));
  for (const hole of model.groundHoles ?? []) reserved.push(metres(hole));
  for (const f of plan.furniture) {
    if (f.prefix) continue;
    reserved.push(metres(f.footprint));
    for (const c of f.clearance) reserved.push(metres(c.area));
  }
  // Leave room to approach each entrance and swing the gate inwards.
  for (const { x, y, width, out, id } of model.entrances) {
    const back = id.startsWith("gate@") ? -Math.max(3000, width / 2) : 0;
    const along = (d: number): Point => ({ x: x + d * out.x, y: y + d * out.y });
    reserved.push(metres(band(along(back), along(4500), width / 2 + 600)));
  }
  return reserved;
}

/** The plot's edges with the trees along each: none for a plan without a plot. */
export function plotTrees(plan: SitePlan, model: StyledModel): PlotSide[] {
  const { plot } = plan;
  if (!plot) return [];
  const sides = plot.edges.map(frame);
  const boundary = metres(plot.points);
  const reserved = reservedGround(plan, model, sides);
  const lawn = model.solids.filter((s) => s.id.startsWith("plot:")).map((s) => metres(s.footprint));
  const planted: TreeSpec[] = [];
  // Divide the detail budget by frontage so a long first edge cannot
  // consume it all. A woodland edge gets twice the density of a garden.
  const demand = sides.reduce((sum, side) => sum + side.target, 0);
  const scale = demand > 56 ? 56 / demand : 1;
  let quota = 0;
  // Aim for one tree per 50 m² of garden, counting the plan's own trees first.
  let remaining = Math.min(10, Math.ceil(plot.gardenArea / 50_000_000) - (model.trees?.length ?? 0));
  for (const { edge, l, at, target, trees, garden } of sides) {
    const forest = edge.beyond === "FOREST";
    let seed = 203 + edge.index * 12347;
    const rand = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    function plant(u: number, d: number, h: number, r: number, type: TreeSpec["type"]): void {
      const p = at(u, d);
      // The leaf cards extend beyond the tips of the branches.
      const margin = 1.35 * r + 0.12;
      if ((d < 0 ? 1 : -1) * distance(p, boundary) < margin) return;
      if (d < 0 && !lawn.some((piece) => distance(p, piece) >= 0)) return;
      if (reserved.some((ring) => distance(p, ring) > -margin)) return;
      // A wood's crowns run into each other; a garden's stand apart.
      const apart = (t: TreeSpec): number => (forest && d > 0 ? 0.72 * (t.r + r) : t.r + r + 0.35);
      if (planted.some((t) => Math.hypot(t.x - p.x, t.y - p.y) < apart(t))) return;
      const z = d < 0 ? 0 : d > 12 ? model.ground / 1000 : -0.02;
      const tree: TreeSpec = { ...p, z, h, r, base: h * 0.31, type };
      planted.push(tree);
      (d < 0 ? garden : trees).push(tree);
    }
    if (target) {
      const count = Math.round(quota + target * scale) - Math.round(quota);
      quota += target * scale;
      for (let i = 0; i < count * 10 && trees.length < count; i++) {
        const u = rand() * l;
        // Scatter small trees by the fence, taller crowns between and
        // behind the roofs. Keep the field and road frontages open.
        const d = forest ? 2 + rand() * 7 : i % 5 === 0 ? 14 + rand() * 5 : i % 3 ? 1.8 + rand() * 1.3 : 4 + rand() * 6.5;
        const h = 3.5 + d * 0.3 + rand() * 3.5;
        const r = Math.min(2.6, h * (0.21 + rand() * 0.05));
        plant(u, d, h, r, rand() < (forest ? 0.62 : 0.4) ? "CONIFER" : "DECIDUOUS");
      }
    }
    if (remaining <= 0 || edge.beyond === "ROAD" || edge.beyond === "FOOTPATH") continue;
    const count = Math.min(remaining, 4, Math.ceil(l / 10));
    for (let i = 0; i < 36 * count && garden.length < count; i++) {
      const h = 2.9 + rand() * 2.5;
      const r = h * (0.22 + rand() * 0.05);
      const u = rand() * l;
      plant(u, -(1.4 * r + 0.25 + rand() * 1.8), h, r, rand() < 0.42 ? "CONIFER" : "DECIDUOUS");
    }
    remaining -= garden.length;
  }
  return sides;
}
