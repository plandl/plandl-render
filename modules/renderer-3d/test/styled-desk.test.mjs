// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): desks and vanities in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { orientPlan } from "@plandl/core";
import { furnitureParts } from "../dist/styled/furniture.js";
import { corners, example, shape, STYLES, styledScene } from "./styled.mjs";

for (const narrow of [false, true]) {
  test(`${narrow ? "a turned narrow desk" : "a desk with drawers"} and a vanity keep their size and what stands on them, but for its lamp`, () => {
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
      const things = original.parts.filter((part) => part.bottom >= desk.top);
      // The scene packs a desk's lamp last, in five parts, the light in it the last of them.
      const lit = things.at(-1)?.material === "linen";
      const kept = lit ? things.slice(0, -5) : things;
      const shapes = new Set();
      for (const style of STYLES) {
        const parts = furnitureParts(desk, style);
        const body = parts.filter((part) => part.bottom < desk.top);
        const drawn = parts.filter((part) => part.bottom >= desk.top);
        assert.deepEqual(drawn.slice(0, kept.length), kept);
        assert.equal(drawn.length > kept.length, lit);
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

test("a desk's lamp has a shape in each style and keeps the room the scene gives it, however the plan is turned", () => {
  const source = example("bedroom-furniture");
  for (let turn = 0; turn < 4; turn += 1) {
    for (const flip of [false, true]) {
      const { solids } = styledScene(orientPlan(source, turn, flip));
      const desk = solids.find((solid) => solid.desk && solid.parts.at(-1).material === "linen");
      const slot = desk.parts.slice(-5).flatMap((part) => part.footprint);
      const kept = desk.parts.filter((part) => part.bottom >= desk.top).length - 5;
      const shapes = new Set();
      for (const style of STYLES) {
        const lamp = furnitureParts(desk, style)
          .filter((part) => part.bottom >= desk.top)
          .slice(kept);
        assert.equal(lamp[0].bottom, desk.top);
        assert.ok(lamp.some((part) => part.material === "linen"));
        assert.ok(lamp.every((part) => part.top > part.bottom && part.top <= desk.top + 420));
        for (const axis of ["x", "y"]) {
          const low = Math.min(...slot.map((point) => point[axis])),
            high = Math.max(...slot.map((point) => point[axis]));
          assert.ok(lamp.every((part) => part.footprint.every((point) => point[axis] >= low - 1 && point[axis] <= high + 1)));
        }
        shapes.add(shape(lamp));
      }
      assert.equal(shapes.size, 3);
    }
  }
});
