import assert from "node:assert/strict";
import { test } from "node:test";
import { Matrix4, Vector3 } from "three";
import { seasonAt } from "@plandl/3d";
import { FallingLeaves, leavesFall } from "../dist/styled/falling-leaves.js";

const OPEN = { minX: 0, minY: 0, sizeX: 1, sizeY: 1, width: 1, height: 1, data: new Float32Array([-1000]) };
const tree = (type, x) => ({ x, y: 0, z: 0, r: 2, h: 7, base: 2, type });
const autumn = seasonAt(295, 51.5);
const summer = seasonAt(190, 51.5);

function places(leaves) {
  const [mesh] = leaves.group.children;
  return Array.from({ length: mesh.count }, (_, i) => {
    const matrix = new Matrix4();
    mesh.getMatrixAt(i, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  });
}

test("leaves come down in autumn, not in summer, and only from trees that drop them", () => {
  assert.ok(leavesFall(autumn));
  assert.ok(!leavesFall(summer));
  const leaves = new FallingLeaves([tree("DECIDUOUS", 0), tree("CONIFER", 100)], OPEN);
  assert.equal(leaves.update(summer, 3, false), false);
  assert.equal(leaves.group.children[0].visible, false);
  leaves.update(autumn, 3, false);
  const all = places(leaves);
  assert.ok(all.length > 0);
  assert.ok(all.every(({ x, z }) => x < 50 && z > -0.1 && z < 8));
  leaves.dispose();
});

test("a moment gives the same leaves however it is reached, and reduced motion leaves them on the ground", () => {
  const trees = [tree("BIRCH", 0), tree("FRUIT", 5)];
  const [a, b] = [new FallingLeaves(trees, OPEN), new FallingLeaves(trees, OPEN)];
  for (const seconds of [1, 2, 9]) a.update(autumn, seconds, false);
  b.update(autumn, 9, false);
  assert.deepEqual(places(a), places(b));
  assert.ok(places(a).some(({ z }) => z > 0.5));
  assert.equal(b.update(autumn, 9, true), false);
  assert.ok(places(b).length > 0 && places(b).every(({ z }) => z < 0.1));
});

test("none lies under a roof", () => {
  const roofed = { minX: -50, minY: -50, sizeX: 100, sizeY: 100, width: 1, height: 1, data: new Float32Array([20]) };
  const leaves = new FallingLeaves([tree("DECIDUOUS", 0)], roofed);
  leaves.update(autumn, 5, false);
  assert.equal(leaves.group.children[0].count, 0);
});
