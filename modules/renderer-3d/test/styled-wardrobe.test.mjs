// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): wardrobes and their doors in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { furnitureParts } from "../dist/styled/furniture.js";
import { axes, example, shape, STYLES, styledScene } from "./styled.mjs";

const wardrobes = styledScene(example("bedroom-furniture")).solids.filter((solid) => solid.wardrobe);

test("a wardrobe's case keeps its shape, and its doors have panels and pulls of each style's own", () => {
  assert.ok(wardrobes.some((solid) => solid.id.includes(":door:")) && wardrobes.some((solid) => !solid.id.includes(":door:")));
  const original = structuredClone(wardrobes);
  for (const solid of wardrobes) {
    const versions = STYLES.map((style) => furnitureParts(solid, style));
    if (!solid.id.includes(":door:")) {
      for (const parts of versions) assert.ok(parts.every((part, index) => part.footprint === solid.parts[index].footprint));
      continue;
    }
    const { width, depth, local } = axes(solid.footprint);
    for (const parts of versions) {
      for (const part of parts) {
        assert.ok(part.top > part.bottom && part.bottom >= solid.bottom && part.top <= solid.top);
        for (const { a, d } of part.footprint.map(local)) {
          assert.ok(a >= -0.001 && a <= width + 0.001 && d >= -0.001 && d <= depth + 25.001, `${solid.id}: ${part.material} at ${a}, ${d}`);
        }
      }
      assert.ok(
        parts.some((part) => part.footprint.some((point) => local(point).d > depth + 20)),
        `${solid.id}: a pull`
      );
    }
    assert.equal(new Set(versions.map(shape)).size, 3);
  }
  assert.deepEqual(wardrobes, original);
});

test("a wardrobe under a stair keeps doors cut to the slope", () => {
  const doors = styledScene(example("wardrobe-under-stairs")).solids.filter((solid) => solid.wardrobe && solid.open);
  const cut = doors.filter((door) => door.parts.length !== 2 || door.parts[0].form);
  assert.ok(cut.length > 0);
  for (const door of cut) for (const style of STYLES) assert.equal(furnitureParts(door, style), door.parts);
});
