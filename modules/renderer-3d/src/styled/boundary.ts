// A plot's fence and gates in the styles: low along a road, tall enough to be private elsewhere, and gates with leaves
// that open, a wide one in the middle.
import type { ResolvedGate } from "@plandl/core";
import type { Point, ResolvedPlan, StyledModel, StyledPart, StyledSolid } from "./types.js";

/** How high the fence is along a road, and along whatever else is beyond it, mm; a post stands a little over it. */
const LOW = 1200;
const TALL = 1800;
const POST_OVER = 100;
/** A gate this wide or wider is for cars, and has two leaves, mm. */
const TWO_LEAVES = 3000;

/** A gate's leaf, shut across from its hinge at `start` to `end`, opening inwards. */
function gateLeaf(solid: StyledSolid, { start, end, inward }: { start: Point; end: Point; inward: Point }): StyledSolid {
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  const dx = (end.x - start.x) / length,
    dy = (end.y - start.y) / length;
  const turn = Math.sign(dx * inward.y - dy * inward.x);
  const at = (u: number, v: number): Point => ({ x: start.x + u * dx + v * inward.x, y: start.y + u * dy + v * inward.y });
  const bar = (material: StyledPart["material"], from: number, to: number, depth: number, bottom: number, top: number): StyledPart => ({
    material,
    footprint: [at(from, -depth), at(to, -depth), at(to, depth), at(from, depth)],
    bottom,
    top
  });
  const parts = [
    bar("door", 16, length - 16, 23, solid.bottom, solid.top - 4),
    bar("post", 12, length - 12, 31, solid.top - 62, solid.top),
    bar("metal", length - 174, length - 65, 63, 780, 832)
  ];
  const opened = (part: StyledPart): StyledPart => ({
    ...part,
    footprint: part.footprint.map((p) => ({ x: start.x - turn * (p.y - start.y), y: start.y + turn * (p.x - start.x) }))
  });
  return {
    ...solid,
    footprint: parts[0]!.footprint,
    hinge: { pivot: start, angle: (turn * Math.PI) / 2 },
    parts,
    open: parts.map(opened),
    grip: bar("metal", 0, length, 85, solid.bottom, solid.top)
  } as StyledSolid;
}

/** A gate's leaves: one, or a pair that open together, hung at either side. */
export function gateLeaves(solid: StyledSolid, gate: Pick<ResolvedGate, "start" | "end" | "inward" | "width">): StyledSolid[] {
  const { start, end, inward, width } = gate;
  if (width < TWO_LEAVES) return [gateLeaf(solid, gate)];
  const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  return [start, end].map((hinge, index) => gateLeaf({ ...solid, id: `${solid.id}:leaf:${index}` }, { start: hinge, end: middle, inward }));
}

/** The model with its plot's fence at the styles' heights and its gates hung. */
export function boundary(model: StyledModel, plan: Pick<ResolvedPlan, "plot">): StyledModel {
  if (!plan.plot) return model;
  const { edges, fence, gates, name } = plan.plot;
  const heights = new Map(edges.map((edge) => [edge.index, edge.beyond === "ROAD" ? LOW : TALL]));
  const byId = new Map(gates.map((gate) => [`gate@${gate.location.line}`, gate]));
  const tops = new Map(gates.map((gate) => [`gate@${gate.location.line}`, heights.get(gate.edge)]));
  fence.forEach((piece, index) => tops.set(`fence:${name}:${index}`, heights.get(piece.edge)));
  const solids: StyledSolid[] = [];
  // Two pieces share the post at their corner: the taller one stands.
  const posts = new Map<string, StyledSolid>();
  let highest = model.bounds.max.z;
  for (const solid of model.solids) {
    const height = tops.get(solid.id.split(":post:")[0]!);
    if (!height) {
      solids.push(solid);
      continue;
    }
    const top = height + (solid.kind === "post" ? POST_OVER : 0);
    highest = Math.max(highest, top);
    const gate = byId.get(solid.id);
    if (solid.kind === "post") {
      const key = JSON.stringify(solid.footprint);
      if ((posts.get(key)?.top ?? 0) < top) posts.set(key, { ...solid, top });
    } else if (gate) solids.push(...gateLeaves({ ...solid, top }, gate));
    else solids.push({ ...solid, top });
  }
  const { min, max } = model.bounds;
  return { ...model, bounds: { min, max: { ...max, z: highest } }, solids: [...solids, ...posts.values()] };
}
