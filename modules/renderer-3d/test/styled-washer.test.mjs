// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): washing machines in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { furnitureParts } from "../dist/styled/furniture.js";
import { axes, corners, oneRoom, STYLES, styledScene } from "./styled.mjs";

test("a washer's door faces the room, inside its footprint, on every wall", () => {
  const facing = new Set();
  for (const wall of ["top", "bottom", "left", "right"]) {
    const washer = styledScene(oneRoom({ washer: { wall, offset: 2000, width: 600 } }, "utility")).solids.find((solid) => solid.washer);
    const original = structuredClone(washer);
    const { width, depth, local } = axes(washer.footprint);
    const [start, , , last] = washer.footprint;
    facing.add([Math.sign(last.x - start.x), Math.sign(last.y - start.y)].join());
    const lips = new Set();
    for (const style of STYLES) {
      const lens = [];
      for (const corner of corners(washer, style)) {
        const { a, d } = local(corner);
        assert.ok(a >= -0.01 && a <= width + 0.01 && d >= -0.01 && d <= depth + 0.01, `${wall}, ${style}: ${corner.material} at ${a}, ${d}`);
        assert.ok(corner.z >= washer.bottom - 0.01 && corner.z <= washer.top + 0.01);
        if (corner.material === "smoked") lens.push(d);
      }
      // The window stands at the front, and bulges.
      assert.ok(Math.min(...lens) > 0.95 * depth && Math.max(...lens) - Math.min(...lens) > 0.01 * depth);
      const lip = furnitureParts(washer, style).find((part) => part.material === "dark" && part.form?.shape === "lathe");
      lips.add(lip.top - lip.bottom);
    }
    assert.equal(lips.size, 3);
    assert.deepEqual(washer, original);
  }
  assert.equal(facing.size, 4);
});
