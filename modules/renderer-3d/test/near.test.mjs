import assert from "node:assert/strict";
import { test } from "node:test";
import { NEAR, nearFrom } from "../dist/near.js";

const bounds = { min: { x: 0, y: 0, z: -200 }, max: { x: 12000, y: 9000, z: 6000 } };
/** What a 24-bit depth buffer tells apart `far` m off, mm. */
const step = (far, near) => (far * far * 1000) / (near * 2 ** 24);

test("the view begins at the walker's nose in the house and beside it", () => {
  assert.equal(nearFrom({ x: 6, y: 4, z: 1.6 }, bounds), NEAR);
  assert.equal(nearFrom({ x: -1, y: 4, z: 1.6 }, bounds), NEAR);
});

test("from outside, layers 1 mm apart are told apart all through the house", () => {
  for (const off of [2, 5, 10, 20, 40, 60]) {
    const near = nearFrom({ x: 6, y: -off, z: 3 }, bounds);
    assert.ok(near < off, `the view of a house ${off} m off begins at ${near} m`);
    const far = Math.hypot(off + 9, 6, 6);
    assert.ok(2 * step(far, near) < 1, `${off} m off, the far side needs ${(2 * step(far, near)).toFixed(2)} mm`);
  }
  // As it was, it could not.
  assert.ok(2 * step(28, NEAR) > 1);
});
