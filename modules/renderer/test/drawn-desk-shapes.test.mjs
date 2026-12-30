// node --test modules/renderer/test/*.test.mjs (after npm run build): L-shaped, corner and curved desks on the drawing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { deskGeometry } from "@plandl/core/geometry";
import { resolveSource } from "@plandl/core/internal";
import { renderSvg } from "@plandl/svg";

const L = { wall: "top", offset: 0, width: 1600, corner: "start", return: 1400 };
const CORNER = { wall: "top", offset: 0, width: 1200, corner: "start" };
const CURVED = { wall: "top", offset: 1000, width: 1400, shape: "curved" };
const drawn = (desk) => {
  const { plan } = resolveSource(JSON.stringify({ version: "1.0", "plan:House": { grid: { lines_x: [4100], lines_y: [3600] }, "room:Study": { x: [0, 1], y: [0, 1], desk } } }));
  assert.deepEqual(plan.diagnostics.filter(({ severity }) => severity === "error"), []);
  const [item] = plan.furniture;
  const svg = renderSvg(plan);
  const from = svg.indexOf('<g data-furniture="DESK"');
  return { item, symbol: svg.slice(from, svg.indexOf('<g data-furniture="', from + 1) === -1 ? undefined : svg.indexOf('<g data-furniture="', from + 1)) };
};
const numbers = (text) => text.match(/-?[\d.]+/g).map(Number);
const topOf = (symbol) => numbers(/<path d="(M [\d. L-]+ Z)" fill="#e2e8f0"/.exec(symbol)[1]);

test("each desk is drawn in its own outline, over its chair, and says which it is", () => {
  for (const [desk, shape] of [[L, "L"], [CORNER, "CORNER"], [CURVED, "CURVED"], [{ ...L, shape: "curved" }, "L"], [{ ...CORNER, shape: "curved" }, "CORNER"]]) {
    const { item, symbol } = drawn(desk);
    assert.match(symbol, new RegExp(`^<g data-furniture="DESK" data-shape="${shape}" transform=`));
    const { outline } = deskGeometry(item.width, item.depth, item.desktop);
    const points = topOf(symbol);
    assert.equal(points.length, outline.length * 2);
    outline.forEach(({ a, d }, k) => assert.ok(Math.abs(points[2 * k] - a) < 0.1 && Math.abs(points[2 * k + 1] - d) < 0.1, shape));
    assert.ok(symbol.indexOf("<rect") < symbol.indexOf("<path d=\"M 0 0"), "the top hides what the chair has under it");
  }
});

test("the chair stands at the edge one sits at, and faces the corner at a corner desk", () => {
  const chairAt = (desk) => /<g transform="translate\((-?[\d.]+) (-?[\d.]+)\)(?: rotate\((-?[\d.]+)\))?">/.exec(drawn(desk).symbol).slice(1).map((value) => value === undefined ? 0 : Number(value));
  assert.deepEqual(chairAt(L), [1050, 600, 0]);
  assert.deepEqual(chairAt(CORNER), [900, 900, -45]);
  assert.deepEqual(chairAt(CURVED), [700, 520, 0]);
});

test("CORNER=END draws the same desk mirrored", () => {
  for (const desk of [L, CORNER]) {
    const start = drawn(desk).symbol, end = drawn({ ...desk, offset: 4000 - desk.width, corner: "end" }).symbol;
    assert.ok(!start.includes("matrix(-1 0 0 1"));
    assert.ok(end.includes(`<g transform="matrix(-1 0 0 1 ${desk.width} 0)">`));
    assert.deepEqual(topOf(end), topOf(start));
  }
});

test("a curved vanity desk keeps its mirror and its own chair; a plain desk is drawn as it was", () => {
  const { symbol } = drawn({ ...CURVED, width: 1000, type: "vanity" });
  assert.match(symbol, /^<g data-furniture="DESK" data-shape="CURVED" data-type="VANITY"/);
  assert.ok(symbol.includes('<g transform="translate(300 0)">'), "the mirror, in the middle of its back");
  const plain = drawn({ wall: "top", offset: 1000, width: 1400 }).symbol;
  assert.ok(!plain.includes("data-shape"));
  assert.equal(plain, drawn({ wall: "top", offset: 1000, width: 1400, shape: "rectangle" }).symbol);
});
