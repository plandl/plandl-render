// How the drawing shows what plandl/plandl checks in modules/core/test/carport-roof.test.mjs: a plot's carport with a
// roof of its own, and carport-cars.test.mjs: one car, or two side by side.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePlan } from "@plandl/core";
import { resolvePlan } from "@plandl/core/internal";
import { renderSvg } from "@plandl/svg";

/** A plot with one carport 6m deep, 3.5m wide unless given, with this roof. */
const drawn = (roof, width = 3500) => {
  const { document, diagnostics } = parsePlan(JSON.stringify({ version: "1.0", "plot:Lot": { points: [[0, 0], [20000, 0], [20000, 20000], [0, 20000]], "carport:Cars": { width, depth: 6000, at: [8000, 5000], ...(roof ? { roof } : {}) } } }));
  const plan = resolvePlan(document, diagnostics);
  assert.deepEqual(plan.diagnostics.filter(({ severity }) => severity === "error"), []);
  return renderSvg(plan);
};
const dashed = (svg) => (svg.match(/stroke-dasharray="120 70"/g) ?? []).length;

test("a carport's roof is drawn by its edge, dashed, out past the ground where it overhangs", () => {
  const flat = drawn();
  assert.equal(dashed(flat), 4);
  assert.equal(drawn({ type: "flat" }), flat);
  // With no overhang the roof's edge is the ground's, as a flat roof's is.
  assert.equal(drawn({ type: "hip", overhang: 0 }), flat);
  const plain = 'stroke="#718096" stroke-width="18"';
  for (const type of ["hip", "gable", "shed"]) {
    const svg = drawn({ type });
    assert.equal(dashed(svg), 4, type);
    assert.ok(svg.includes(plain) && !flat.includes(plain), `${type}: the ground's edge is drawn plain`);
    assert.equal(drawn({ type, overhang: 300 }), svg, `${type}: 300mm is the default`);
    assert.notEqual(drawn({ type, overhang: 600 }), svg);
  }
});

test("a carport wide enough for two cars draws both", () => {
  const cars = (width) => (drawn(undefined, width).match(/data-furniture="CAR"/g) ?? []).length;
  assert.deepEqual([cars(5400), cars(5500), cars(9000)], [1, 2, 2]);
});
