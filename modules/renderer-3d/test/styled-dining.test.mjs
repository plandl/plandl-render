// node --test modules/renderer-3d/test/styled-dining.test.mjs (after npm run build): the rugs, flowers and pictures the
// styles add round a dining table.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { orientPlan } from "@plandl/core";
import { buildScene } from "@plandl/3d";
import { Vector3 } from "three";
import { diningModel } from "../dist/styled/dining.js";
import { sitePlan } from "../dist/styled/site-plan.js";
import { resolveAny } from "../../../test/plans.mjs";

/** A dining table in the middle of a room, off its walls. */
const house = (table) =>
  JSON.stringify({
    version: "1.0",
    "plan:House": {
      grid: { lines_x: [6000], lines_y: [5000] },
      "room:Living": {
        type: "living",
        x: [0, 1],
        y: [0, 1],
        door: { wall: "bottom", offset: 200, width: 900 },
        table: { wall: "left", offset: 1600, padding: 2100, width: 1600, depth: 900, ...table }
      }
    }
  });

function dressed(source) {
  const { plan: raw } = resolveAny(source);
  const scene = buildScene(raw);
  const plan = sitePlan(raw, scene);
  return { plan, scene, model: diningModel(scene, plan) };
}

test("the flowers stand where the plan's vase does, in place of it", () => {
  for (let turn = 0; turn < 4; turn += 1) {
    const { scene, model } = dressed(orientPlan(house({ flowers: true }), turn, true));
    const bouquets = model.decor.filter((item) => item.type === "bouquet");
    assert.equal(bouquets.length, 1);
    const table = scene.solids.find((solid) => solid.parts?.some((part) => part.material === "pot"));
    const pot = table.parts.find((part) => part.material === "pot");
    const centre = pot.footprint
      .reduce((sum, p) => sum.add(new Vector3(p.x, p.y, pot.bottom)), new Vector3())
      .multiplyScalar(0.001 / pot.footprint.length);
    assert.ok(bouquets[0].position.distanceTo(centre) < 1e-6);
    const rug = model.decor.find((item) => item.type === "rug");
    assert.ok(Math.hypot(rug.position.x - centre.x, rug.position.y - centre.y) < 1e-6, "the rug is under the middle of the table");
    const styled = model.solids.find((solid) => solid.id === table.id);
    assert.equal(styled.table, true);
    assert.ok(styled.parts.length > 0 && styled.parts.length < table.parts.length);
    assert.deepEqual(styled.parts, table.parts.slice(0, styled.parts.length));
    assert.ok(styled.parts.every((part) => part.material !== "pot"));
  }
});

test("a table without flowers has a rug alone, and a coffee table neither", () => {
  const plain = dressed(house({}));
  assert.deepEqual(
    plain.model.decor.map((item) => item.type),
    ["rug"]
  );
  assert.ok(plain.model.artwork.length > 0);
  const coffee = dressed(house({ type: "coffee", width: 1200, depth: 700 }));
  assert.deepEqual(coffee.model.decor, []);
  assert.deepEqual(coffee.model.artwork, []);
});

test("pictures hang clear of what stands against the wall", () => {
  let pictures = 0;
  for (const file of readdirSync("test/plans").filter((name) => name.endsWith(".plandl.json"))) {
    const text = readFileSync(`test/plans/${file}`, "utf8");
    if (resolveAny(text).plan.diagnostics.some((d) => d.severity === "error")) continue;
    const { plan, model } = dressed(text);
    pictures += model.artwork.length;
    const stands = new Set(
      plan.furniture.filter((item) => item.type === "TV_STAND").map((item) => `${item.prefix ?? ""}furniture@${item.location.line}`)
    );
    for (const stand of model.solids.filter((solid) => stands.has(solid.id))) {
      const xs = stand.footprint.map((p) => p.x / 1000),
        ys = stand.footprint.map((p) => p.y / 1000);
      for (const art of model.artwork.filter((item) => item.storey === stand.storey)) {
        const dx = Math.abs(Math.cos(art.angle)) * 0.37,
          dy = Math.abs(Math.sin(art.angle)) * 0.37;
        const clear = art.x + dx < Math.min(...xs) || art.x - dx > Math.max(...xs) || art.y + dy < Math.min(...ys) || art.y - dy > Math.max(...ys);
        assert.ok(clear, `${file}: a picture behind ${stand.id}`);
      }
    }
  }
  assert.ok(pictures > 20);
});
