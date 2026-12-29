// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the wide print over a bed in the styles.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { buildScene } from "@plandl/3d";
import { orientPlan } from "@plandl/core";
import { diningDecor, diningModel } from "../dist/styled/dining.js";
import { furnitureParts } from "../dist/styled/furniture.js";
import { lightingUniforms } from "../dist/styled/lighting.js";
import { sitePlan } from "../dist/styled/site-plan.js";
import { resolveAny } from "../../../test/plans.mjs";
import { blankCanvas } from "./styled-plot.mjs";
import { example, STYLES } from "./styled.mjs";

/** A bedroom with a bed against a wall without windows; `items` may put one there. */
const bedroom = (items = {}) => ({
  grid: { lines_x: [5000], lines_y: [4000] },
  "room:Bedroom": {
    type: "bedroom",
    x: [0, 1],
    y: [0, 1],
    door: { wall: "bottom", offset: 200, width: 800 },
    bed: { wall: "left", offset: 1100, width: 1800 },
    ...items
  }
});
const house = (items) => ({ version: "1.0", "plan:House": bedroom(items) });
const placed = (turn, flip) => ({
  version: "1.0",
  "plot:Lot": {
    points: [
      [0, 0],
      [24000, 0],
      [24000, 24000],
      [0, 24000]
    ],
    "gate:Front": { edge: 1, offset: 5000 },
    "building:House": { plan: "House", at: [9000, 9000], rotate: turn * 90, mirror: flip }
  },
  "plan:House": bedroom()
});

function dressed(source) {
  const { plan: raw } = resolveAny(typeof source === "string" ? source : JSON.stringify(source));
  assert.deepEqual(
    raw.diagnostics.filter(({ severity }) => severity === "error"),
    []
  );
  const scene = buildScene(raw);
  const plan = sitePlan(raw, scene);
  return { plan, scene, model: diningModel(scene, plan) };
}
const printsOf = (model) => model.artwork.filter((art) => art.bed !== undefined);

/** Checks that a print hangs in the middle of its bed's head, clear of the tallest headboard. */
function hangs(art, scene) {
  const bed = scene.solids.find((solid) => solid.id === art.bed);
  const [a, b] = bed.footprint;
  const along = a.x === b.x ? "y" : "x";
  assert.equal(art.storey, bed.storey);
  assert.ok(Math.abs(art[along] * 1000 - (a[along] + b[along]) / 2) < 0.01);
  for (const style of STYLES) {
    const top = Math.max(...furnitureParts({ ...bed, fitting: "BED" }, style).map((part) => part.top));
    assert.ok((art.z - art.w / 4) * 1000 - 30 - top >= 100, `${style}: ${art.bed}`);
  }
}

test("a print hangs over a bed, in a house alone and on a plot, however it is turned", () => {
  for (let turn = 0; turn < 4; turn += 1) {
    for (const flip of [false, true]) {
      for (const source of [orientPlan(JSON.stringify(house()), turn, flip), placed(turn, flip)]) {
        const { scene, model } = dressed(source);
        const prints = printsOf(model);
        assert.equal(prints.length, 1);
        hangs(prints[0], scene);
      }
    }
  }
});

test("in the test plans too, one over a bed at most", () => {
  let count = 0;
  for (const file of readdirSync(new URL("../../../test/plans/", import.meta.url))) {
    if (!file.endsWith(".plandl.json")) continue;
    const { plan } = resolveAny(example(file.replace(".plandl.json", "")));
    if (plan.diagnostics.some(({ severity }) => severity === "error")) continue;
    const scene = buildScene(plan);
    const prints = printsOf(diningModel(scene, sitePlan(plan, scene)));
    assert.equal(new Set(prints.map((art) => art.bed)).size, prints.length);
    for (const art of prints) hangs(art, scene);
    count += prints.length;
  }
  assert.ok(count > 20);
});

test("a window over the bed, tall furniture or a low ceiling leaves no room for one, rather than moving it", () => {
  assert.equal(printsOf(dressed(house({ window: { wall: "left", offset: 1500, width: 1000 } })).model).length, 0);
  const { plan, scene } = dressed(house());
  const [room] = plan.rooms;
  assert.equal(printsOf(diningModel(scene, { ...plan, rooms: [{ ...room, roomHeight: 2200 }] })).length, 0);
  const [bed] = scene.solids.filter((solid) => solid.id === printsOf(diningModel(scene, plan))[0].bed);
  const shelf = { ...bed, id: "furniture@999", bottom: bed.bottom + 1400, top: bed.bottom + 1700, parts: undefined };
  assert.equal(printsOf(diningModel({ ...scene, solids: [...scene.solids, shelf] }, plan)).length, 0);
});

test("it is drawn twice as wide as high, and a picture by a table upright", (t) => {
  blankCanvas(t);
  const art = { x: 0, y: 0, z: 1.8, angle: 0, storey: 0 };
  for (const style of STYLES) {
    const group = diningDecor(
      style,
      lightingUniforms([]),
      [],
      [
        { ...art, w: 1.2, bed: "furniture@1" },
        { ...art, w: 0.68 }
      ]
    );
    const canvases = group.children.map((frame) => frame.children.find((mesh) => mesh.geometry.type === "PlaneGeometry").geometry.parameters);
    assert.deepEqual(
      canvases.map(({ width, height }) => [width, height]),
      [
        [1.2, 0.6],
        [0.68, 0.68 * 1.375]
      ]
    );
    group.dispose();
  }
});
