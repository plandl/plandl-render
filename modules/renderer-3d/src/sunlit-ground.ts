import { groundStorey, storeyPlan } from "@plandl/core";
import type { Point, ResolvedPlan } from "@plandl/core";
import { spaceOutline } from "@plandl/core/geometry";
import type { Scene3D } from "./scene.js";
import { boxOf, thrownShadows } from "./shadows.js";
import { sunVector } from "./sun.js";

// Where direct sunlight reaches the floors in the open, terraces, porches, balconies, carports and courtyards, drawn on
// the 2D plan beside the light in the rooms (insolation.ts): all of their ground, less the shadows thrown on it.

/** The open-air floors of one storey, and the shade on them. */
export interface SunlitGround {
  /** The storey they are on, or undefined for a plan without STOREY. */
  storey?: string;
  /** For a site, the placed plan they are part of, in that plan's own coordinates; undefined on the site itself. */
  plan?: string;
  /** Their ground, plan millimetres. */
  ground: Point[][];
  /** The shadows that reach it, and past it: polygons that overlap, all wound the same way. What they leave is sunlit. */
  shade: Point[][];
}

/** The open-air floors of one storey, where they are in the model. */
export interface OpenGround extends Omit<SunlitGround, "shade"> {
  /** How high they lie in the model, mm. */
  height: number;
  /** Where the placed plan's own (0, 0) is on the site; (0, 0) for the site itself. */
  offset: Point;
}

/** A plan's open-air floors, storey by storey, then those of a site's placed plans. `model` is the plan's (buildScene). */
export function openGround(plan: ResolvedPlan, model: Scene3D): OpenGround[] {
  const found: OpenGround[] = [];
  const add = (part: ResolvedPlan, height: number, of: { storey?: string; plan?: string }, offset: Point = { x: 0, y: 0 }): void => {
    const ground = part.terraces.flatMap((terrace) => terrace.outline?.polygons ?? [spaceOutline(terrace)]);
    if (ground.length > 0) found.push({ ...of, ground, height, offset });
  };
  if (plan.storeys) {
    plan.storeys.forEach(({ name }) => add(storeyPlan(plan, name), model.storeys.find((level) => level.name === name)?.elevation ?? 0, { storey: name }));
  } else add(plan, 0, {});
  // A site's placed plans are drawn by their ground storeys, which stand on the land or, with steps, over it.
  for (const { name, plan: child, offset } of plan.plans ?? []) {
    const storey = groundStorey(child);
    const floor = model.solids.find(({ id, kind, storey }) => kind === "slab" && storey === 0 && id.startsWith(`${name}/slab:`) && !/:(over|under):/.test(id));
    add(storey ? storeyPlan(child, storey.name) : child, floor?.top ?? 0, { plan: name, ...(storey ? { storey: storey.name } : {}) }, offset);
  }
  return found;
}

/**
 * The open-air floors of a plan and the shade on them, for the sun at `position` (azimuth and altitude, degrees), with
 * north `north` degrees clockwise from the top of the drawing. `model` is the plan's (buildScene). Empty when the sun is
 * at or below the horizon.
 */
export function sunlitGround(plan: ResolvedPlan, model: Scene3D, position: { azimuth: number; altitude: number }, north = 0): SunlitGround[] {
  if (position.altitude <= 0) return [];
  const sun = sunVector(position, north);
  return openGround(plan, model).map(({ height, offset, ...floor }) => {
    const move = (points: readonly Point[], sign: number): Point[] => points.map(({ x, y }) => ({ x: x + sign * offset.x, y: y + sign * offset.y }));
    const shade = thrownShadows(model, sun, height, floor.ground.map((polygon) => boxOf(move(polygon, 1))));
    return { ...floor, shade: shade.map((polygon) => move(polygon, -1)) };
  });
}

/** Whether a plan has a floor in the open, and so whether its model is needed to light it. */
export function hasOpenGround(plan: ResolvedPlan): boolean {
  return plan.terraces.length > 0 || (plan.plans ?? []).some(({ plan: child }) => child.terraces.length > 0);
}
