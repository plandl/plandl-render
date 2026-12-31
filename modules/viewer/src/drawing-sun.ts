import type { Point, ResolvedPlan } from "@plandl/core";
import { openGround, plotGrade, plotShadows, sunVector } from "@plandl/3d";
import type { Scene3D } from "@plandl/3d";
import type { SheetFrame } from "./drawing-point.js";

// The sun on the drawing (stage.ts). The sunlit floors are renderSvg's; while the time or the date slides they alone are
// taken from a fresh drawing into the one on the page, which is quicker than showing a new one. On a plot the land has
// the light too: warm by day, blue by night, with the shadows of its buildings, trees and fences, which go on over the
// terraces.

const SUNLIGHT = /<g class="plandl-sunlight">(.*?)<\/g>/gs;

/** What is in each group of sunlit floors in a drawing's markup, in order. */
export function sunlitFloors(markup: string): string[] {
  return [...markup.matchAll(SUNLIGHT)].map((match) => match[1]!);
}

/** Puts the sunlit floors of `markup` into the drawing on the page. False where it is not the same drawing. */
export function moveSunlight(svg: SVGSVGElement, markup: string): boolean {
  const groups = svg.querySelectorAll<SVGGElement>("g.plandl-sunlight");
  const floors = sunlitFloors(markup);
  if (groups.length === 0 || groups.length !== floors.length) return false;
  groups.forEach((group, index) => (group.innerHTML = floors[index]!));
  return true;
}

/** How strongly the land shows the day, the night and the shadows on it, 0 to 1, with the sun's height as a unit vector's Z. */
export function landLight(height: number): { warmth: number; night: number; shade: number } {
  const day = Math.min(1, Math.max(0, height * 8));
  return { warmth: 0.24 * day, night: 0.34 * (1 - day), shade: 0.31 * day };
}

const ring = (points: readonly Point[]): string => `M${points.map(({ x, y }) => `${Math.round(x)},${Math.round(y)}`).join(" ")}Z`;
let masks = 0;

/** Lights a plot's land on its drawing from `sun` (compass degrees), over what is drawn of it and beside the houses' floors. */
export function lightLand(
  svg: SVGSVGElement,
  plan: ResolvedPlan,
  model: Scene3D,
  frame: SheetFrame,
  sun: { azimuth: number; altitude: number },
  north: number
): void {
  if (!plan.plot) return;
  let group = svg.querySelector<SVGGElement>("g.plandl-land-light");
  if (!group) {
    const { points, bounds: b } = plan.plot;
    const land = ring(points);
    const floors = model.solids.filter((solid) => solid.kind === "slab" && solid.material === "floor" && solid.storey === (model.groundStorey ?? 0));
    // Floors in the open have the rooms' orange where the sun is on them (sunlitGround), not the land's warmth as well.
    // One raised over the land, at the top of steps, has the shade that falls on it there.
    const open = openGround(plan, model).map(({ ground, height, offset }) => ({
      height,
      path: ground.map((points) => ring(points.map(({ x, y }) => ({ x: x + offset.x, y: y + offset.y })))).join("")
    }));
    const raised = open.filter(({ height }) => height > plotGrade(model) + 1);
    const over = raised.map(({ path }) => path).join("");
    const mask = `plandl-land-${masks++}`;
    const box = `maskUnits="userSpaceOnUse" x="${b.minX}" y="${b.minY}" width="${b.maxX - b.minX}" height="${b.maxY - b.minY}"`;
    group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    group.setAttribute("class", "plandl-land-light");
    group.setAttribute("pointer-events", "none");
    group.setAttribute("transform", `translate(${frame.x} ${frame.y}) scale(1 -1)`);
    group.innerHTML =
      `<mask id="${mask}" ${box}><path fill="white" d="${land}"/><path fill="black" d="${floors.map((floor) => ring(floor.footprint)).join("")}"/></mask>` +
      `<g mask="url(#${mask})"><path fill="#ffcc55" fill-rule="evenodd" d="${land}${open.map(({ path }) => path).join("")}"/><path fill="#263967" d="${land}"/>` +
      (over ? `<mask id="${mask}-low" ${box}><path fill="white" d="${land}"/><path fill="black" d="${over}"/></mask><mask id="${mask}-high" ${box}><path fill="white" d="${over}"/></mask>` : "") +
      `<path fill="#203560"${over ? ` mask="url(#${mask}-low)"` : ""}/>${over ? `<path fill="#203560" mask="url(#${mask}-high)" data-height="${raised[0]!.height}"/>` : ""}</g>`;
    svg.append(group);
  }
  const towards = sunVector(sun, north);
  const { warmth, night, shade } = landLight(towards.z);
  const [day, dark, ...shadows] = group.querySelectorAll<SVGPathElement>(":scope > g > path");
  day!.setAttribute("opacity", warmth.toFixed(3));
  dark!.setAttribute("opacity", night.toFixed(3));
  // On the land, and on the raised floors, all as high: every house with steps stands as far over the land (scene.ts).
  for (const path of shadows) {
    path.setAttribute("opacity", shade.toFixed(3));
    path.setAttribute("d", path.dataset.height ? plotShadows(model, towards, Number(path.dataset.height)) : plotShadows(model, towards));
  }
}
