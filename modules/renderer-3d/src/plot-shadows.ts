import type { Point } from "@plandl/core";
import type { Scene3D } from "./scene.js";
import { fenceParts } from "./styled/garden.js";
import type { StyledSolid } from "./styled/types.js";

// The shadows a plot's buildings, trees and fences throw on its ground, for the drawing: the 3D model's solids projected
// along the light. No three.js here.

/** What of a building throws a shadow; its furniture stands inside, and its floors under it. */
const CASTERS: ReadonlySet<string> = new Set(["roof", "carport-roof", "wall", "post", "railing", "window", "door"]);

/** A ring as an SVG path, always wound the same way, so that overlapping ones fill as one shadow without seams. */
function ring(points: readonly Point[]): string {
  let area = 0;
  points.forEach((point, index) => {
    const before = points.at(index - 1)!;
    area += before.x * point.y - point.x * before.y;
  });
  if (points.length < 3 || Math.abs(area) < 1) return "";
  return `M${(area > 0 ? points : [...points].reverse()).map((point) => `${Math.round(point.x)},${Math.round(point.y)}`).join(" ")}Z`;
}

/**
 * The shadows on a plot's ground of a model lit from `sun`, a unit vector towards it (sunVector): an SVG path in plan
 * millimetres, Y up, to fill as one. Empty with the sun down.
 */
export function plotShadows(model: Scene3D, sun: { x: number; y: number; z: number }): string {
  if (sun.z <= 0) return "";
  const grade = model.solids.find((solid) => solid.material === "lawn")?.top ?? 0;
  const thrown = ({ x, y }: Point, z: number): Point => {
    const drop = Math.max(0, z - grade) / Math.max(0.001, sun.z);
    return { x: x - sun.x * drop, y: y - sun.y * drop };
  };
  let path = "";
  const cast = (footprint: readonly Point[], bottom: number, top: number, narrowing = 1): void => {
    const low = footprint.map((point) => thrown(point, bottom));
    let high = footprint.map((point) => thrown(point, top));
    if (narrowing !== 1) {
      const x = high.reduce((sum, point) => sum + point.x, 0) / high.length;
      const y = high.reduce((sum, point) => sum + point.y, 0) / high.length;
      high = high.map((point) => ({ x: x + (point.x - x) * narrowing, y: y + (point.y - y) * narrowing }));
    }
    path += ring(low) + ring(high);
    low.forEach((point, index) => {
      const next = (index + 1) % low.length;
      path += ring([point, low[next]!, high[next]!, high[index]!]);
    });
  };
  for (const solid of model.solids) {
    if (solid.top <= grade) continue;
    if (solid.material === "railing" && solid.id.startsWith("fence:")) {
      // An open fence is one see-through sheet in the model: its rails let stripes of light by.
      for (const rail of fenceParts(solid as StyledSolid, "modern")) cast(rail.footprint, rail.bottom, rail.top);
    } else if (solid.kind === "roof" && solid.surfaces?.length) {
      for (const { positions: p } of solid.surfaces) {
        for (let i = 0; i + 8 < p.length; i += 9) path += ring([i, i + 3, i + 6].map((j) => thrown({ x: p[j]!, y: p[j + 1]! }, p[j + 2]!)));
      }
    } else if (solid.material === "foliage") {
      // A crown narrows to its top, and lets light in under it.
      cast(solid.footprint, (solid.top + solid.bottom) / 2, solid.top, 0.46);
    } else if (CASTERS.has(solid.kind) || solid.id.endsWith(":trunk")) cast(solid.footprint, solid.bottom, solid.top);
  }
  return path;
}
