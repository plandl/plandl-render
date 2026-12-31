// How the drawing shows what plandl/plandl checks in modules/core/test/carport-roof.test.mjs: a plot's carport with a
// roof of its own, and carport-cars.test.mjs: one car, or two side by side.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePlan } from "@plandl/core";
import { resolvePlan } from "@plandl/core/internal";
import { renderSvg } from "@plandl/svg";

/** A plot with one carport 6m deep, 3.5m wide unless given, with this roof. */
const drawn = (roof, width = 3500, more = {}) => {
  const { document, diagnostics } = parsePlan(JSON.stringify({ version: "1.0", "plot:Lot": { points: [[0, 0], [20000, 0], [20000, 20000], [0, 20000]], "carport:Cars": { width, depth: 6000, at: [8000, 5000], ...(roof ? { roof } : {}), ...more } } }));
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

test("a carport's name and area stand on its free ground, off the car", () => {
  for (const [entrance, roof] of [["bottom"], ["bottom", { type: "gable" }], ["left"], ["top"]]) for (const depth of [5500, 6000, 7000]) for (const across of [3000, 3200, 3500, 6000]) {
    const size = entrance === "left" ? { width: depth, depth: across } : { width: across, depth };
    const svg = drawn(roof, across, { ...size, entrance });
    const texts = [...svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"[^>]*font-size="([\d.]+)"[^>]*>(Cars|[\d.]+ m²)</g)].map(([, x, y, size, value]) => ({ x: Number(x), y: Number(y), size: Number(size), half: value.length * Number(size) * 0.29 }));
    const cars = [...svg.matchAll(/data-furniture="CAR" transform="matrix\(([^)]*)\)">[^]*?<rect x="0" y="0" width="([\d.]+)" height="([\d.]+)"/g)].map(([, matrix, width, height]) => {
      const [a, b, c, d, e, f] = matrix.split(" ").map(Number);
      const [xs, ys] = [[e, e + a * width + c * height], [f, f + b * width + d * height]];
      return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    });
    assert.ok(texts.length >= 2 && cars.length >= 1);
    for (const text of texts) for (const car of cars) {
      assert.ok(text.x + text.half <= car.minX || text.x - text.half >= car.maxX || text.y <= car.minY || text.y - text.size * 0.72 >= car.maxY, `${entrance} ${across} x ${depth}: ${JSON.stringify({ text, car })}`);
    }
  }
});
