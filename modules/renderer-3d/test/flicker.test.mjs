import assert from "node:assert/strict";
import test from "node:test";
import { apart, Faces, flicker, INDOORS, OUTDOORS } from "./flicker.mjs";
import { furnished } from "./flicker-furniture.mjs";
import { steady } from "./flicker-plans.mjs";
import { styledPieces } from "./flicker-scenes.mjs";
import { styledScene } from "./styled.mjs";

steady("off");

/** The faces of boxes, mm: `[look, x0, y0, z0, x1, y1, z1, rest of its owner]`. */
function boxes(...list) {
  const faces = new Faces();
  for (const [k, [look, x0, y0, z0, x1, y1, z1, rest]] of list.entries()) {
    const corner = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0].map((v) => v / 1000);
    const quads = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
    const positions = quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]).flatMap(corner);
    faces.add(positions, { id: `box ${k}`, look, paint: look, storey: 0, ceiling: false, body: k, ...rest });
  }
  return faces;
}
const slab = ["wood", 0, 0, 0, 1000, 1000, 100];
const pairs = (found) => found.map(({ a, b }) => `${a.look} ${b.look}`);

test("two faces in one plane flicker, and those a little apart, up to what the depth buffer tells apart", () => {
  assert.deepEqual(pairs(flicker(boxes(slab, ["metal", 200, 200, 50, 600, 600, 100]))), ["wood metal"]);
  assert.deepEqual(pairs(flicker(boxes(slab, ["metal", 200, 200, 50, 600, 600, 100.5]))), ["wood metal"]);
  assert.deepEqual(flicker(boxes(slab, ["metal", 200, 200, 50, 600, 600, 101])), []);
  assert.ok(INDOORS > 0.9 && INDOORS < 1 && OUTDOORS > 2.1 && OUTDOORS < 2.2);
});

test("an upright face out of doors is seen from farther away than one in a room", () => {
  const upright = ["metal", 200, -1.5, 20, 600, 500, 80];
  assert.deepEqual(pairs(flicker(boxes(slab, upright))), ["wood metal"]);
  const room = [["wall", -600, -900, -100, 1600, -800, 2600], ["wall", -600, 1200, -100, 1600, 1300, 2600], ["wall", -700, -900, -100, -600, 1300, 2600], ["wall", 1600, -900, -100, 1700, 1300, 2600], ["roof", -700, -900, 2600, 1700, 1300, 2700]];
  assert.deepEqual(flicker(boxes(slab, upright, ...room)), []);
});

test("faces that nobody sees, that look the same or that face each other do not flicker", () => {
  assert.deepEqual(flicker(boxes(slab, ["wood", 200, 200, 50, 600, 600, 100])), [], "one material");
  assert.deepEqual(flicker(boxes(slab, ["metal", 200, 200, 100, 600, 600, 200])), [], "back to back");
  assert.deepEqual(flicker(boxes(slab, ["metal", 200, 200, 50, 600, 600, 100], ["stone", 100, 100, 90, 700, 700, 150])), [], "covered");
  assert.deepEqual(flicker(boxes(slab, ["metal", 200, 200, 50, 214, 214, 100])), [], "tiny");
  assert.deepEqual(flicker(boxes(slab, ["metal", 200, 200, 50, 600, 600, 100, { offset: true }])), [], "a polygon offset");
  assert.deepEqual(flicker(boxes(["glass", 0, 0, 0, 1000, 1000, 100, { clear: true }], ["pane", 200, 200, 50, 600, 600, 100, { clear: true }])), [], "neither writes depth");
});

test("a door's faces are looked at with it shut and with it open", () => {
  const shut = { state: "shut" }, open = { state: "open" };
  assert.deepEqual(flicker(boxes(["wood", 0, 0, 0, 1000, 1000, 100, shut], ["metal", 200, 200, 50, 600, 600, 100, open])), []);
  const [found] = flicker(boxes(slab, ["metal", 200, 200, 50, 600, 600, 100, open]));
  assert.equal(found.view.doors, "open");
});

// Art Deco's desk tops were three whole plates, brass 1 mm over walnut and lacquer 1 mm over brass. With the camera's near
// plane where it was then, the brass came through from 21 m on.
test("the desk top that flickered is found, and no desk has one like it", () => {
  const old = boxes(["walnut", 0, 0, 711, 1600, 700, 748], ["brass", 35, 35, 748, 1565, 665, 749], ["lacquer", 39, 39, 749, 1561, 661, 750]);
  assert.deepEqual(pairs(flicker(old, { indoors: apart(21) })), ["brass lacquer"]);
  let desks = 0;
  for (const house of furnished()) {
    const solids = styledScene(house).solids.filter((solid) => solid.desk);
    desks += solids.length;
    for (const style of ["modern", "art-deco", "country"]) assert.deepEqual(pairs(flicker(styledPieces(solids, style), { indoors: apart(21), area: 40_000 })), [], style);
  }
  assert.ok(desks > 12, `${desks} desks`);
});
