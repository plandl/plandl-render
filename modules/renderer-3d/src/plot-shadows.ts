import type { Point } from "@plandl/core";
import type { Scene3D } from "./scene.js";
import { thrownShadows } from "./shadows.js";

/** A ring as an SVG path. */
const ring = (points: readonly Point[]): string => `M${points.map((point) => `${Math.round(point.x)},${Math.round(point.y)}`).join(" ")}Z`;

/**
 * The shadows a plot's buildings, trees and fences throw on its ground, lit from `sun`, a unit vector towards it
 * (sunVector), for the drawing: an SVG path in plan millimetres, Y up, to fill as one. Empty with the sun down. Those on
 * floors at another `height` with it: a raised terrace's.
 */
export function plotShadows(model: Scene3D, sun: { x: number; y: number; z: number }, height = plotGrade(model)): string {
  return thrownShadows(model, sun, height).map((shadow) => ring(shadow.ring)).join("");
}

/** How high a plot's land lies in its model, mm. */
export function plotGrade(model: Scene3D): number {
  return model.solids.find((solid) => solid.material === "lawn")?.top ?? 0;
}
