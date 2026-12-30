// node --test modules/renderer/test/*.test.mjs (after npm run build): U-shaped sofas on the drawing, a side at each end as long as written.
import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveSource } from "@plandl/core/internal";
import { renderSvg } from "@plandl/svg";

const drawn = (more) => {
  const { plan } = resolveSource(JSON.stringify({ version: "1.0", "plan:House": { grid: { lines_x: [5100], lines_y: [4600] }, "room:Room": { x: [0, 1], y: [0, 1], sofa: { wall: "top", offset: 500, width: 3400, ...more } } } }));
  assert.deepEqual(plan.diagnostics.filter(({ severity }) => severity === "error"), []);
  return renderSvg(plan).split('<g data-furniture="')[1];
};
/** How deep the outline is at each end: the lengths of its sides. */
const sides = (symbol) => {
  const points = [.../<path d="(M [^"]+ Z)"/.exec(symbol)[1].matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)]);
  assert.ok(points.every(([x, y]) => x >= 0 && x <= 3400 && y >= 0));
  return [(x) => x < 900 - 1, (x) => x > 2500 + 1].map((at) => Math.max(...points.filter(([x]) => at(x)).map(([, y]) => y)));
};

test("each end has its side, and the drawing says what they are", () => {
  for (const [more, shape, start, end] of [
    [{ corner: "both" }, "U CORNER", 1700, 1700],
    [{ chaise: "both", return: 1500 }, "U CHAISE", 1500, 1500],
    [{ corner: "start", chaise: "end", return: [2200, 1500] }, "U CORNER CHAISE", 2200, 1500],
    [{ chaise: "start", corner: "end" }, "U CHAISE CORNER", 1600, 1700]
  ]) {
    const symbol = drawn(more);
    assert.ok(symbol.startsWith(`SOFA" data-shape="${shape}"`), symbol.slice(0, 60));
    assert.deepEqual(sides(symbol), [start, end], shape);
  }
});

test("a sofa with one side says so as before", () => {
  assert.ok(drawn({ corner: "end" }).startsWith('SOFA" data-shape="CORNER"'));
  assert.ok(drawn({ chaise: "start" }).startsWith('SOFA" data-shape="CHAISE"'));
});
