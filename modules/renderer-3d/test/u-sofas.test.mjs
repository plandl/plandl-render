// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): U-shaped sofas in 3D, their seats and a side at each end.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildScene } from "@plandl/3d";
import { attachedParts } from "@plandl/core/geometry";
import { resolveSource } from "@plandl/core/internal";
import { furnitureParts } from "../dist/styled/furniture.js";
import { STYLES, styledScene } from "./styled.mjs";

const source = (more) => JSON.stringify({ version: "1.0", "plan:House": { grid: { lines_x: [5100], lines_y: [4600] }, "room:Living": { type: "living", x: [0, 1], y: [0, 1], sofa: { wall: "top", offset: 500, width: 3400, ...more } } } });
const box = (points) => [Math.min(...points.map(({ x }) => x)), Math.min(...points.map(({ y }) => y)), Math.max(...points.map(({ x }) => x)), Math.max(...points.map(({ y }) => y))];
const KINDS = [{ corner: "both" }, { chaise: "both", return: [1400, 2000] }, { corner: "start", chaise: "end", return: [2200, 1500] }];

test("each side is a solid of its own, as long as written, and its parts stand on its floor", () => {
  for (const more of KINDS) {
    const { plan } = resolveSource(source(more));
    const [item] = plan.furniture;
    const id = `furniture@${item.location.line}`;
    const solids = buildScene(plan).solids.filter((solid) => solid.id.startsWith(id));
    assert.deepEqual(solids.map((solid) => solid.id), [id, `${id}:wing:0`, `${id}:wing:1`]);
    const floors = attachedParts(item);
    solids.slice(1).forEach((solid, index) => {
      assert.deepEqual(box(solid.footprint), box(floors[index]));
      // A side's parts go round the corner behind it, so they reach the wall, and stay within its width and length.
      const [x0, y0, x1, y1] = box(solid.parts.flatMap((part) => part.footprint));
      const [a0, b0, a1, b1] = box([...solid.footprint, ...item.footprint.slice(0, 2)].filter(({ x }) => x >= box(solid.footprint)[0] - 1 && x <= box(solid.footprint)[2] + 1));
      assert.ok(x0 >= a0 - 1 && x1 <= a1 + 1 && y0 >= b0 - 1 && y1 <= b1 + 1, JSON.stringify(more));
      assert.ok(Math.abs((y1 - y0) - (index === 0 ? item.wing : item.otherWing).reach) < 1);
    });
    // The seats between the sides, without arms.
    const [m0, , m1] = box(solids[0].parts.flatMap((part) => part.footprint));
    assert.ok(Math.abs(m1 - m0 - (item.width - 2 * item.depth)) < 1);
  }
});

test("every style draws the seats and both sides", () => {
  for (const style of STYLES) {
    const scene = styledScene(JSON.parse(source(KINDS[2])));
    const pieces = scene.solids.filter((solid) => solid.kind === "furniture" && (solid.fitting === "SOFA" || solid.id.includes(":wing:")));
    assert.equal(pieces.length, 3);
    for (const piece of pieces) assert.ok(furnitureParts(piece, style).length > 0, `${style} ${piece.id}`);
  }
});
