// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): desks and vanities in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { furnitureParts } from "../dist/styled/furniture.js";
import { corners, example, shape, STYLES, styledScene } from "./styled.mjs";

for (const narrow of [false, true]) {
  test(`${narrow ? "a turned narrow desk" : "a desk with drawers"} and a vanity keep their size and what stands on them`, () => {
    const source = JSON.parse(example("bedroom-furniture"));
    if (narrow) Object.assign(source["plan:House"]["room:Single"].desk, { width: 800, rotate: 5, padding: 40 });
    const { solids } = styledScene(source);
    const desks = solids.filter((solid) => solid.desk);
    assert.equal(desks.length, 2);
    assert.ok(
      desks.some((desk) => solids.some((other) => other.id === `${desk.id}:mirror`)),
      "a vanity"
    );
    assert.ok(
      desks.some((desk) => desk.parts.some((part) => part.bottom >= desk.top)),
      "things on a desk"
    );
    for (const desk of desks) {
      const original = structuredClone(desk);
      const shapes = new Set();
      for (const style of STYLES) {
        const parts = furnitureParts(desk, style);
        const body = parts.filter((part) => part.bottom < desk.top);
        assert.deepEqual(
          parts.filter((part) => part.bottom >= desk.top),
          original.parts.filter((part) => part.bottom >= desk.top)
        );
        assert.equal(Math.min(...body.map((part) => part.bottom)), desk.bottom);
        assert.equal(Math.max(...body.map((part) => part.top)), desk.top);
        shapes.add(shape(body));
        assert.ok(corners(desk, style).length > 0);
      }
      assert.equal(shapes.size, 3);
      assert.deepEqual(desk, original);
    }
  });
}
