// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the doors in the styles, their leaves and the
// side of their frames that shows indoors.
import assert from "node:assert/strict";
import { test } from "node:test";
import { area, clipConvex } from "@plandl/core/geometry";
import { roomDoorParts } from "../dist/styled/door-panels.js";
import { example, shape, STYLES, styledScene } from "./styled.mjs";

const isLeaf = (solid) => solid.open && /(^|\/)door@/.test(solid.id) && (solid.hinge || solid.slide);

for (const name of ["doors-and-openings", "glass-doors", "house-and-shed"]) {
  const { solids, scene } = styledScene(example(name));
  const leaves = solids.filter(isLeaf);

  test(`${name}: a door has a face in each style, cut into its leaf`, () => {
    assert.ok(leaves.length > 0);
    assert.ok(name === "house-and-shed" || (leaves.some((leaf) => leaf.slide) && leaves.some((leaf) => leaf.hinge)));
    for (const leaf of leaves) {
      const original = structuredClone(leaf);
      const shapes = new Set();
      for (const style of STYLES) {
        const parts = roomDoorParts(leaf, style, scene.entrances);
        shapes.add(shape(parts));
        for (const part of parts) {
          if (leaf.parts.some((other) => other.footprint === part.footprint)) continue;
          assert.ok(part.bottom >= leaf.bottom && part.top <= leaf.top && part.bottom < part.top);
          const size = area(part.footprint);
          assert.ok(size > 0 && Math.abs(area(clipConvex(part.footprint, leaf.footprint)) - size) < 0.01, `${leaf.id} ${style}`);
        }
        // The glass, the lock and the handles are the scene's.
        for (const part of leaf.parts) if (part.material === "pane" || part.material === "metal") assert.ok(parts.includes(part));
      }
      assert.equal(shapes.size, 3);
      assert.deepEqual(leaf, original);
    }
  });

  test(`${name}: in Modern a door is one colour indoors, and the front door keeps its own outside`, () => {
    let front = 0;
    for (const leaf of leaves) {
      if (!leaf.hinge) continue;
      const id = leaf.id.split(":")[0];
      const out = scene.entrances.some((entrance) => entrance.id === id);
      const glazed = leaf.parts[0].material === "pane";
      if (out) front += 1;
      if (!glazed) {
        const parts = roomDoorParts(leaf, "modern", scene.entrances);
        assert.ok(parts.some((part) => part.material === "lacquer"));
        assert.equal(
          parts.some((part) => part.material === "door"),
          out
        );
      }
      const frame = solids.filter((solid) => solid.kind === "door" && new RegExp(`^${id}:(head|jamb:\\d+)$`).test(solid.id));
      assert.ok(frame.length > 0);
      for (const side of frame) {
        assert.ok(side.parts.some((part) => part.material === "door-lining"));
        assert.equal(
          side.parts.some((part) => part.material === "frame"),
          out,
          side.id
        );
      }
    }
    assert.ok(front > 0);
  });
}

test("a garage's door, a car's and a wardrobe's are not room doors", () => {
  const { solids, scene } = styledScene(example("garages"));
  const others = solids.filter((solid) => solid.open && !isLeaf(solid));
  assert.ok(others.length > 0);
  for (const door of others) assert.equal(roomDoorParts(door, "country", scene.entrances), door.parts);
});
