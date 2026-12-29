import type { Turn } from "@plandl/3d/viewer";
import { planToSheet } from "./drawing-point.js";
import type { PlanPoint } from "./drawing-point.js";
import type { Sheet } from "./paper.js";

// Rotate and Mirror on the drawing: each storey's drawing turns in its place, from how it was to how it is now, and its
// words, which stay upright, come up at the end. The new drawing is on the page from the start; only what it is moved by
// changes, and that is taken off again at the end.

const DURATION: Readonly<Record<Turn, number>> = { rotate: 670, mirror: 550 };

/** The view's turn after Rotate or Mirror. The plan is mirrored before it is rotated, so to mirror what is shown its turn goes the other way. */
export function turned({ rotate, mirror }: { rotate: number; mirror: boolean }, turn: Turn): { rotate: number; mirror: boolean } {
  return turn === "rotate" ? { rotate: (rotate + 90) % 360, mirror } : { rotate: (360 - rotate) % 360, mirror: !mirror };
}

/** The transform of a drawing at `t` of its turn: from `before` to `after`, and from `size` times as large. */
export function turnTransform(turn: Turn, t: number, before: DOMPointInit, after: DOMPointInit, size: number): string {
  const between = (a = 0, b = 0): number => a + (b - a) * t;
  const zoom = between(size, 1) * (1 - (turn === "rotate" ? 0.18 : 0.05) * Math.sin(Math.PI * t));
  const across = turn === "rotate" ? zoom : -Math.cos(Math.PI * t) * zoom;
  return `translate(${between(before.x, after.x)} ${between(before.y, after.y)}) rotate(${turn === "rotate" ? -90 * (1 - t) : 0}) scale(${across} ${zoom}) translate(${-(after.x ?? 0)} ${-(after.y ?? 0)})`;
}

/** The middle of each storey's plan: in its drawing's units, and on the screen. */
function middles(sheets: readonly Sheet[], plan: PlanPoint): Array<{ group: SVGGraphicsElement; middle: PlanPoint; shown: DOMPoint; scale: number }> {
  return sheets.map(({ group, frame, scale, point }) => {
    const shown = point(plan.x, plan.y);
    return { group, middle: planToSheet(plan, frame), shown: new DOMPoint(shown.x, shown.y), scale };
  });
}

/** What of a drawing does not turn with its plan: the white behind it, and the name over a storey. */
function stays(node: Element, group: Element): boolean {
  return node.matches("title, defs, rect[width='100%']") || (group.localName === "g" && node === group.querySelector(":scope > text"));
}

/** The drawings on the page now, and the middle of the plan they are of. */
export type DrawnPlan = { sheets: readonly Sheet[]; middle: PlanPoint } | undefined;

/** Shows the turned plan's drawing with `change`, turning to it from the one on the page; `drawn` measures each. */
export async function turnDrawing(turn: Turn, change: () => void, drawn: () => DrawnPlan): Promise<void> {
  const before = drawn();
  const from = before ? middles(before.sheets, before.middle) : [];
  change();
  const after = drawn();
  const to = after ? middles(after.sheets, after.middle) : [];
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || to.length === 0 || to.length !== from.length) return;
  const duration = DURATION[turn];
  const moving = to.map(({ group, middle, scale }, index) => {
    const contents = document.createElementNS("http://www.w3.org/2000/svg", "g");
    contents.append(...[...group.children].filter((node) => !stays(node, group)));
    group.append(contents);
    for (const words of contents.querySelectorAll("text"))
      words.animate([{ opacity: 0 }, { opacity: 0, offset: 0.63 }, { opacity: 1 }], { duration });
    const before = from[index]!.shown.matrixTransform(contents.getScreenCTM()!.inverse());
    return {
      group,
      contents,
      pose: (t: number) => contents.setAttribute("transform", turnTransform(turn, t, before, middle, from[index]!.scale / scale))
    };
  });
  const start = performance.now();
  for (let t = 0; t < 1; ) {
    for (const { pose } of moving) pose(t * t * (3 - 2 * t));
    const now = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
    // Another drawing took this one's place meanwhile.
    if (!moving[0]!.group.isConnected) return;
    t = Math.min(1, Math.max(0, now - start) / duration);
  }
  for (const { contents } of moving) contents.replaceWith(...contents.childNodes);
}
