import type { Point } from "@plandl/core";
import type { Corridor } from "@plandl/core/geometry";
import { project } from "./frame.js";
import type { Frame } from "./frame.js";
import type { LabelBox } from "./issues.js";
import { AREA_SIZE, textWidth } from "./labels.js";

// The piece of the building's corridor outside an apartment's front door (core apartmentCorridors): a pale floor and its
// far wall, both fading out along the corridor, as it goes on past the drawing. It has no size or area written on it: the
// plan does not say how large it is.

/** How thick its far wall is drawn, mm. */
const WALL = 150;
/** How much of each end fades out. */
const FADE = 0.3;
const FLOOR_COLOUR = "#e2e8f0";
const WALL_COLOUR = "#a0aec0";

const level = ({ side }: Corridor): boolean => side === "TOP" || side === "BOTTOM";

/** Its far wall, past its floor. */
function farWall(corridor: Corridor): Point[] {
  const { from, to, near, far } = corridor;
  const out = far + Math.sign(far - near) * WALL;
  return level(corridor)
    ? [{ x: from, y: far }, { x: to, y: far }, { x: to, y: out }, { x: from, y: out }]
    : [{ x: far, y: from }, { x: far, y: to }, { x: out, y: to }, { x: out, y: from }];
}

/** The points it reaches, for the size of the sheet. */
export const corridorPoints = (corridor: Corridor): Point[] => [...corridor.outline, ...farWall(corridor)];

const number = (value: number): string => Number(value.toFixed(2)).toString();

/** The corridor drawn, with its name where there is one and room for it, and where that is. */
export function corridorSymbol(corridor: Corridor, frame: Frame, name?: string): { svg: string; label?: LabelBox } {
  const axis = level(corridor) ? "x" : "y";
  // The same for every corridor along an axis, so two drawings on a page may both define them.
  const fade = (part: string, colour: string): string => {
    const stop = (offset: number, opacity: number): string => `<stop offset="${offset}" stop-color="${colour}" stop-opacity="${opacity}"/>`;
    return `<linearGradient id="plandl-corridor-${part}-${axis}" x1="0" y1="0" x2="${axis === "x" ? 1 : 0}" y2="${axis === "x" ? 0 : 1}">${stop(0, 0)}${stop(FADE, 1)}${stop(1 - FADE, 1)}${stop(1, 0)}</linearGradient>`;
  };
  const filled = (points: readonly Point[], part: string): string => {
    const at = points.map((point) => project(point, frame)).map(({ x, y }) => `${number(x)},${number(y)}`).join(" ");
    return `<polygon points="${at}" fill="url(#plandl-corridor-${part}-${axis})" stroke="none"/>`;
  };
  const parts = [`<defs>${fade("floor", FLOOR_COLOUR)}${fade("wall", WALL_COLOUR)}</defs>`, filled(corridor.outline, "floor"), filled(farWall(corridor), "wall")];
  let label: LabelBox | undefined;
  const along = corridor.to - corridor.from;
  const across = Math.abs(corridor.far - corridor.near);
  if (name) {
    const size = Math.min(AREA_SIZE, ((axis === "x" ? along : across) * 0.9 * AREA_SIZE) / textWidth(name, AREA_SIZE));
    // Past the middle, clear of a door that opens out into the corridor.
    const middle = (corridor.from + corridor.to) / 2;
    const deep = corridor.near + (corridor.far - corridor.near) * (axis === "x" ? 0.72 : 0.5);
    const at = axis === "x" ? { x: middle, y: deep } : { x: deep, y: middle };
    const { x, y } = project(at, frame);
    parts.push(`<text x="${number(x)}" y="${number(y)}" dominant-baseline="central" text-anchor="middle" font-family="system-ui, sans-serif" font-size="${number(size)}" font-weight="400" fill="#4a5568">${name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</text>`);
    const half = textWidth(name, size) / 2;
    label = { minX: at.x - half, maxX: at.x + half, minY: at.y - size / 2, maxY: at.y + size / 2 };
  }
  return { svg: `<g class="plandl-corridor">${parts.join("")}</g>`, ...(label ? { label } : {}) };
}
