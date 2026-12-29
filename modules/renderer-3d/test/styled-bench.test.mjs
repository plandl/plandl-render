// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): benches in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { furnitureParts } from "../dist/styled/furniture.js";
import { axes, corners, laid, oneRoom, shape, STYLES, styledScene } from "./styled.mjs";

const { solids } = styledScene(oneRoom({ bench: { wall: "top", offset: 1000, width: 1200 } }));
const bench = solids.find((solid) => solid.bench);

test("a bench has a seat and legs of its own in each style", () => {
  const original = structuredClone(bench);
  const seats = [],
    feet = [];
  for (const style of STYLES) {
    const parts = furnitureParts(bench, style);
    seats.push(shape(parts.filter((part) => part.top === bench.top)));
    feet.push(shape(parts.filter((part) => part.bottom === bench.bottom)));
  }
  assert.equal(new Set(seats).size, 3);
  assert.equal(new Set(feet).size, 3);
  assert.deepEqual(bench, original);
});

test("a sauna's benches in tiers stay as they are", () => {
  const room = oneRoom({ bench: { wall: "top", offset: 1000, width: 2000, depth: 1200, tiers: 2 } }, "sauna");
  const sauna = styledScene(room).solids.find((solid) => solid.id.startsWith("furniture@"));
  assert.ok(sauna.parts.length > 0 && !sauna.bench);
  for (const style of STYLES) assert.deepEqual(furnitureParts(sauna, style), sauna.parts);
});

test("short, long and mirrored benches fill their footprint and keep the seat's height", () => {
  for (const place of [
    { width: 600, depth: 350 },
    { width: 2600, depth: 600, side: -1 }
  ]) {
    const placed = laid(bench, { x: 12000, y: 9500, angle: Math.atan2(0.6, 0.8), ...place });
    const { local } = axes(placed.footprint);
    for (const style of STYLES) {
      const drawn = corners(placed, style).map((corner) => ({ ...local(corner), z: corner.z }));
      for (const [key, low, high] of [
        ["a", 0, place.width],
        ["d", 0, place.depth],
        ["z", placed.bottom, placed.top]
      ]) {
        const values = drawn.map((corner) => corner[key]);
        assert.ok(Math.abs(Math.min(...values) - low) < 1e-5 && Math.abs(Math.max(...values) - high) < 1e-5, `${style}: ${key}`);
      }
    }
  }
});
