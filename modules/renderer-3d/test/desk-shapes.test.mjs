// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): L-shaped, corner and curved desks in 3D: the top's own outline,
// the chair at the edge one sits at, and what lies on a desk to work at, in the plain model and in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildScene } from "@plandl/3d";
import { area, clipConvex, convexPieces } from "@plandl/core/geometry";
import { deskChair, orientPlan, resolveSource } from "@plandl/core/internal";
import { furnitureParts } from "../dist/styled/furniture.js";
import { shape, STYLES, styledScene } from "./styled.mjs";

const ROOM = 4000;
const plan = (desk) => JSON.stringify({ version: "1.0", "plan:House": { grid: { lines_x: [ROOM + 100], lines_y: [ROOM + 100] }, "room:Study": { x: [0, 1], y: [0, 1], desk } } });
const ends = (desk) => [desk, { ...desk, offset: ROOM - desk.width, corner: "end" }];
const L = [[1100, 700], [1600, 1400], [2200, 1800]].flatMap(([width, reach]) => ends({ wall: "top", offset: 0, width, corner: "start", return: reach }));
const CORNER = [[800, 800], [1200, 1200], [1500, 1000], [1000, 1600]].flatMap(([width, depth]) => ends({ wall: "top", offset: 0, width, depth, corner: "start" }));
const CURVED = [[1000, 600], [1400, 600], [2000, 800]].map(([width, depth]) => ({ wall: "top", offset: 500, width, depth, shape: "curved" }));
const DESKS = [...L, ...CORNER, ...[...L, ...CORNER].map((desk) => ({ ...desk, shape: "curved" })), ...CURVED];

const load = (source) => {
  const { plan } = resolveSource(source);
  assert.deepEqual(plan.diagnostics.filter(({ severity }) => severity === "error"), []);
  const { solids } = buildScene(plan);
  const [item] = plan.furniture;
  const id = `furniture@${item.location.line}`;
  const desk = solids.find((solid) => solid.id === id);
  return { item, solids, desk, chair: solids.find((solid) => solid.id === `${id}:chair:0`), things: desk.parts.filter((part) => part.bottom >= desk.top - 1), frame: desk.parts.filter((part) => part.bottom < desk.top - 1) };
};
const shared = (p, q) => convexPieces(p).flatMap((a) => convexPieces(q).map((b) => area(clipConvex(a, b)))).reduce((sum, value) => sum + (value || 0), 0);
/** The model's points are to 0.1mm: a long edge moved by that much is this much area, mm². */
const ROUNDED = 300;
const sameOutline = (footprint, outline, name) => {
  assert.equal(footprint.length, outline.length, name);
  footprint.forEach(({ x, y }, k) => assert.ok(Math.hypot(x - outline[k].x, y - outline[k].y) < 0.1, name));
};
const rises = (p, q) => p.bottom < q.top - 0.5 && p.top > q.bottom + 0.5;

test("the top is the desk's own outline, and so is the solid one walks round", () => {
  for (const desk of DESKS) {
    const { item, desk: solid } = load(plan(desk));
    sameOutline(solid.footprint, item.outline, JSON.stringify(desk));
    const top = solid.parts.find((part) => part.top === solid.top);
    assert.ok(Math.abs(shared(top.footprint, item.outline) - area(item.outline)) < ROUNDED, JSON.stringify(desk));
    // Everything under it stands on the floor inside that outline: the handles of its drawers may stand out a little.
    for (const part of solid.parts.slice(1).filter((part) => part.bottom === solid.bottom)) assert.ok(area(part.footprint) - shared(part.footprint, item.outline) < ROUNDED, `${JSON.stringify(desk)} ${part.material}`);
  }
});

test("the office chair stands where the check keeps its floor, square to the edge, clear of the desk's legs and drawers", () => {
  for (const desk of DESKS) {
    const { item, chair, frame } = load(plan(desk));
    const name = JSON.stringify(desk);
    // The check's square is what sticks out from the edge; the chair's is tucked 100mm under it.
    assert.ok(Math.abs(shared(chair.footprint, deskChair(item)) - area(deskChair(item))) < ROUNDED, `${name}: ${shared(chair.footprint, deskChair(item))} of ${area(deskChair(item))}`);
    assert.ok(Math.abs(area(chair.footprint) - 450 * 450) < ROUNDED, name);
    for (const part of chair.parts) for (const other of frame) assert.ok(!(rises(part, other) && shared(part.footprint, other.footprint) > 1), `${name}: the chair's ${part.material} runs into the desk's ${other.material}`);
  }
});

test("a laptop and stationery lie on it, inside its edges and apart, before the chair", () => {
  for (const desk of DESKS) {
    const { item, chair, things } = load(plan(desk));
    const name = JSON.stringify(desk);
    const screens = things.filter((part) => part.material === "tint");
    assert.equal(screens.length, 1, `${name}: a laptop`);
    for (const part of things) assert.ok(area(part.footprint) - shared(part.footprint, item.outline) < ROUNDED / 10, `${name}: ${part.material} hangs over the edge`);
    // It is straight in front of the chair: the chair's back edge, its middle and the screen's are in line.
    const middle = (points) => ({ x: points.reduce((sum, { x }) => sum + x, 0) / points.length, y: points.reduce((sum, { y }) => sum + y, 0) / points.length });
    const [p, q] = chair.footprint, seat = middle(chair.footprint), screen = middle(screens[0].footprint);
    assert.ok(Math.abs((screen.x - seat.x) * (q.x - p.x) + (screen.y - seat.y) * (q.y - p.y)) / 450 < 1, name);
  }
  const { things } = load(plan(L[2]));
  assert.ok(things.some((part) => part.material === "flower-eye") && things.some((part) => part.material === "linen"), "a pen pot, and books or a lamp too");
});

test("a turned and mirrored plan has the same desk", () => {
  for (const desk of [L[2], { ...CORNER[2], shape: "curved" }, CURVED[1]]) {
    const first = load(plan(desk));
    for (const [turns, mirror] of [[1, false], [2, true], [3, true]]) {
      const turned = load(orientPlan(plan(desk), turns, mirror));
      assert.equal(turned.frame.length, first.frame.length);
      assert.ok(Math.abs(area(turned.desk.footprint) - area(first.desk.footprint)) < ROUNDED);
      assert.ok(Math.abs(shared(turned.chair.footprint, turned.item.outline) - shared(first.chair.footprint, first.item.outline)) < ROUNDED);
    }
  }
});

test("a curved vanity desk has its curved top, its drawers behind the curve and its mirror, with nothing to work with on it", () => {
  const { item, solids, desk, things } = load(plan({ wall: "top", offset: 500, width: 1000, type: "vanity", shape: "curved" }));
  assert.deepEqual(things, []);
  sameOutline(desk.footprint, item.outline, "vanity");
  assert.ok(solids.some((solid) => solid.id === `${desk.id}:mirror`));
  for (const part of desk.parts.filter((part) => part.material === "lacquer")) assert.ok(area(part.footprint) - shared(part.footprint, item.outline) < 1);
});

test("each style draws them in its own way, in the same outline and height", () => {
  for (const desk of [L[2], L[3], CORNER[2], { ...CORNER[3], shape: "curved" }, CURVED[1]]) {
    const solid = styledScene(JSON.parse(plan(desk))).solids.find((entry) => entry.desk);
    const shapes = new Set();
    for (const style of STYLES) {
      const body = furnitureParts(solid, style).filter((part) => part.bottom < solid.top);
      assert.equal(Math.min(...body.map((part) => part.bottom)), solid.bottom);
      assert.equal(Math.max(...body.map((part) => part.top)), solid.top);
      const tops = body.filter((part) => part.footprint.length === solid.parts[0].footprint.length && part.top > solid.top - 30);
      assert.ok(tops.length >= 2, `${style}: a top in layers`);
      shapes.add(shape(body));
    }
    assert.equal(shapes.size, STYLES.length);
  }
});
