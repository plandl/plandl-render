// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the mat inside an entrance in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LOOKS } from "../dist/styled/catalog.js";
import { furnitureParts } from "../dist/styled/furniture.js";
import { axes, corners, laid, oneRoom, STYLES, styledScene } from "./styled.mjs";

const mat = styledScene(oneRoom({ "door:Entry": { wall: "bottom", offset: 2000, width: 900 } })).solids.find((solid) => solid.kind === "mat");

test("each style's mat has an outline of its own, in materials the styles have", () => {
  const original = structuredClone(mat);
  const outlines = STYLES.map((style) => {
    const parts = furnitureParts(mat, style);
    assert.deepEqual(parts, furnitureParts(mat, style));
    assert.ok(parts.every((part) => LOOKS[part.material] && part.top > part.bottom));
    return JSON.stringify(parts.find((part) => part.bottom === mat.bottom).footprint);
  });
  assert.equal(new Set(outlines).size, 3);
  assert.deepEqual(mat, original);
});

test("a turned, mirrored or small mat stays in its place and its thickness", () => {
  for (const place of [
    { width: 900, depth: 450, angle: Math.PI / 2 },
    { width: 450, depth: 350, angle: 0.4, side: -1 }
  ]) {
    const placed = laid(mat, { x: 5000, y: 7500, ...place });
    const { local } = axes(placed.footprint);
    for (const style of STYLES) {
      const drawn = corners(placed, style);
      for (const { a, d } of drawn.map(local)) {
        assert.ok(a >= -1e-6 && a <= place.width + 1e-6 && d >= -1e-6 && d <= place.depth + 1e-6, `${style}: ${a}, ${d}`);
      }
      const heights = drawn.map((corner) => corner.z);
      assert.equal(Math.min(...heights), placed.bottom);
      assert.equal(Math.max(...heights), placed.top);
    }
  }
});
