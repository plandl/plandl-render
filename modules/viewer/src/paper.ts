import type { PaperLayout } from "@plandl/3d/viewer";
import type { Scene3D } from "@plandl/3d";
import { planToSheet } from "./drawing-point.js";
import type { SheetFrame } from "./drawing-point.js";

// The drawing over the model while one becomes the other (stage.ts; PlanViewer3D.assemble moves the model): a copy of the
// SVG where it stood on the stage, and where that has each storey, for the model to rise from.

/** A rectangle on the screen, CSS px. */
export type ScreenBox = Pick<DOMRect, "left" | "top" | "width" | "height">;

/** One storey's drawing on the screen: where its plan's (x, y) is shown, and how many px a plan millimetre is. */
export interface Sheet {
  /** The storey drawn, or undefined for the drawing of all there is. */
  storey?: string;
  point(x: number, y: number): { x: number; y: number };
  scale: number;
  /** What it is drawn in. */
  group: SVGGraphicsElement;
  frame: SheetFrame;
}

/** Where the drawings of `sheets` lie in the model's view, which shows in `box`; undefined where they cannot be measured. */
export function paperLayout(
  model: Pick<Scene3D, "bounds" | "storeys">,
  sheets: ReadonlyArray<Pick<Sheet, "storey" | "point" | "scale">>,
  box: ScreenBox
): PaperLayout | undefined {
  const { min, max } = model.bounds;
  const middle = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 };
  const at = new Map<number, { x: number; y: number }>();
  let all: { x: number; y: number } | undefined;
  let span = 0;
  for (const { storey, point, scale } of sheets) {
    if (!(scale > 0) || !(box.height > 0)) return undefined;
    const drawn = point(middle.x, middle.y);
    const place = { x: (drawn.x - box.left - box.width / 2) / scale / 1000, y: -(drawn.y - box.top - box.height / 2) / scale / 1000 };
    if (!Number.isFinite(place.x) || !Number.isFinite(place.y)) return undefined;
    span ||= box.height / scale / 1000;
    const index = storey === undefined ? -1 : model.storeys.findIndex((level) => level.name === storey);
    if (index >= 0) at.set(index, place);
    else all ??= place;
  }
  return span > 0 ? { at, ...(all ? { all } : {}), span } : undefined;
}

/** The storeys' drawings in an SVG on the page; `chosen` names the storey of a drawing of one. */
export function sheetsOf(svg: SVGSVGElement, frame: SheetFrame, chosen: string | undefined): Sheet[] {
  const groups: SVGGraphicsElement[] = [...svg.querySelectorAll<SVGGElement>("g.plandl-storey")];
  if (groups.length === 0) groups.push(svg);
  return groups.flatMap((group) => {
    const matrix = group.getScreenCTM();
    if (!matrix) return [];
    const storey = group.getAttribute("data-storey") ?? chosen;
    return [
      {
        ...(storey !== undefined ? { storey } : {}),
        point: (x: number, y: number) => {
          const at = planToSheet({ x, y }, frame);
          const shown = new DOMPoint(at.x, at.y).matrixTransform(matrix);
          return { x: shown.x, y: shown.y };
        },
        scale: Math.hypot(matrix.a, matrix.b),
        group,
        frame
      }
    ];
  });
}

/** A copy of an SVG as it stands on the screen, to lay in `box`; its ids are its own, as the first may be hidden. */
export function paperCopy(svg: SVGSVGElement, box: ScreenBox): HTMLDivElement {
  const paper = document.createElement("div");
  paper.className = "plandl-paper";
  paper.setAttribute("aria-hidden", "true");
  paper.innerHTML = svg.outerHTML.replace(/(\bid="|url\(#|aria-labelledby=")([\w-]+)/g, "$1$2-paper");
  const at = svg.getBoundingClientRect();
  const copy = paper.firstElementChild as SVGSVGElement;
  Object.assign(copy.style, {
    position: "absolute",
    transform: "none",
    left: `${at.left - box.left}px`,
    top: `${at.top - box.top}px`,
    width: `${at.width}px`,
    height: `${at.height}px`,
    maxWidth: "none",
    maxHeight: "none"
  });
  return paper;
}
