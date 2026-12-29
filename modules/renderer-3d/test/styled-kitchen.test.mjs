// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): ovens, hobs, hoods and sinks in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cooktopZones, sinkBowl } from "@plandl/core/geometry";
import { furnitureParts } from "../dist/styled/furniture.js";
import { axes, corners, example, shape, STYLES, styledScene } from "./styled.mjs";

const kitchen = styledScene(example("kitchen-furniture")).solids.filter((solid) => solid.kitchen);

test("an oven has a hob on it unless a cooktop elsewhere has the zones", () => {
  const plain = kitchen.find((solid) => solid.kitchen === "OVEN" && !solid.hob);
  const combined = kitchen.find((solid) => solid.kitchen === "OVEN" && solid.hob);
  const separate = kitchen.find((solid) => solid.kitchen === "COOKTOP");
  for (const style of STYLES) {
    const oven = furnitureParts(plain, style);
    assert.ok(oven.every((part) => part.top <= plain.top));
    assert.ok(oven.includes(plain.parts.find((part) => part.material === "stone")), "its worktop");
    for (const solid of [separate, combined]) {
      const parts = furnitureParts(solid, style);
      const { width, depth } = axes(solid.footprint);
      const zones = parts.filter((part) =>
        style === "country" ? part.material === "copper" && part.form?.shape === "round" : part.form?.shape === "rim"
      );
      assert.equal(zones.length, cooktopZones(width, depth).length * (style === "art-deco" ? 2 : 1));
      assert.equal(
        parts.some((part) => part.material === "smoked"),
        solid === combined,
        "an oven's window"
      );
    }
  }
});

test("a kitchen's taps reach over the bowl, on an island's turned sink too", () => {
  const sinks = kitchen.filter((solid) => solid.kitchen === "SINK");
  assert.equal(sinks.length, 3, "the kitchen's, not the bathroom's or the utility room's");
  assert.equal(sinks.filter((solid) => solid.reversed).length, 1);
  for (const sink of sinks) {
    const { width, depth, local } = axes(sink.footprint);
    const bowl = sinkBowl(width, depth);
    const back = (point) => (sink.reversed ? depth - local(point).d : local(point).d);
    const rims = new Set();
    for (const style of STYLES) {
      const parts = furnitureParts(sink, style);
      const { knots } = parts.find((part) => part.form?.shape === "hose").form;
      assert.ok(back(knots[0]) > 0 && back(knots[0]) < bowl.d0, "it stands behind the bowl");
      assert.ok(Math.abs(back(knots.at(-1)) - (bowl.d0 + bowl.d1) / 2) < 1e-6, "it ends over the bowl's middle");
      rims.add(parts.find((part) => part.form?.shape === "rim" && part.bottom === sink.top).top);
      const stone = (list) => list.filter((part) => part.material === "stone");
      assert.deepEqual(stone(parts), stone(sink.parts));
    }
    assert.equal(rims.size, 3);
  }
});

test("kitchen pieces differ in shape between the styles, and a hood keeps its height", () => {
  assert.deepEqual([...new Set(kitchen.map((solid) => solid.kitchen))].sort(), ["COOKTOP", "HOOD", "OVEN", "SINK"]);
  const placed = styledScene(example("sauna-pool-garage")).solids.filter((solid) => solid.kitchen);
  assert.ok(placed.length > 0 && placed.every((solid) => solid.id.startsWith("House/")), "a kitchen on a plot");
  for (const solid of [...kitchen, ...placed]) {
    const original = structuredClone(solid);
    const shapes = new Set();
    for (const style of STYLES) {
      const parts = furnitureParts(solid, style);
      shapes.add(shape(parts));
      assert.ok(corners(solid, style).length > 0);
      if (solid.kitchen !== "HOOD") continue;
      assert.equal(Math.min(...parts.map((part) => part.bottom)), solid.bottom);
      assert.equal(Math.max(...parts.map((part) => part.top)), solid.top);
    }
    assert.equal(shapes.size, 3);
    assert.deepEqual(solid, original);
  }
});
