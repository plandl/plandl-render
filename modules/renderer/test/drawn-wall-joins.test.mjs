// Where walls meet, the drawing fills the corner between them in their own colour.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePlan, resolvePlan } from "@plandl/core";
import { renderSvg } from "@plandl/svg";

test("a corner of inner walls only is as light as they are, and one at an outside wall as dark as that", () => {
  // Four rooms round a crossing of inner walls at 4000, 3000.
  const rooms = Object.fromEntries([[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [`room:R${x}${y}`, { x: [x, x + 1], y: [y, y + 1] }]));
  const parsed = parsePlan(JSON.stringify({ version: "1.0", "plan:House": { grid: { lines_x: [4000, 8000], lines_y: [3000, 6000] }, ...rooms } }));
  const plan = resolvePlan(parsed.document, parsed.diagnostics);
  const svg = renderSvg(plan, { labels: false });
  const boxes = [...svg.matchAll(/<polygon points="([^"]*)" fill="(#2d3748|#4a5568)" stroke="none"\/>/g)].map(([, points, fill]) => {
    const all = points.split(" ").map((point) => point.split(",").map(Number));
    const [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => y)];
    return { fill, minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  });
  const [left, right, top, bottom] = [Math.min(...boxes.map((b) => b.minX)), Math.max(...boxes.map((b) => b.maxX)), Math.min(...boxes.map((b) => b.minY)), Math.max(...boxes.map((b) => b.maxY))];
  /** The colour on top at a point of the sheet. */
  const at = (x, y) => boxes.findLast((b) => b.minX <= x && x <= b.maxX && b.minY <= y && y <= b.maxY)?.fill;
  const [x, y] = [(left + right) / 2, (top + bottom) / 2];
  assert.equal(at(x, y), "#4a5568", "the crossing of the inner walls");
  assert.equal(at(x, y - 1000), "#4a5568", "the inner wall beside it");
  for (const [px, py] of [[x, top + 5], [x, bottom - 5], [left + 5, y], [right - 5, y], [left + 5, top + 5]]) assert.equal(at(px, py), "#2d3748", `the outside wall at ${px}, ${py}`);
});
