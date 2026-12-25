// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the roof a plot's carport takes in its "roof",
// alone, beside another carport and beside a house.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePlan } from "@plandl/core";
import { resolvePlan } from "@plandl/core/internal";
import { buildScene, coverGrid, underCover } from "@plandl/3d";

const HOUSE = {
  grid: { lines_x: [9000], lines_y: [8000] },
  "room:Living": { type: "living", x: [0, 1], y: [0, 1] },
  "door:outside-Living": { between: ["outside", "Living"], side: "bottom", width: 1000 }
};
const carport = (x, roof, width = 3500) => ({ width, depth: 6000, at: [x, 5000], ...(roof ? { roof } : {}) });
const scene = (members, house = false) => {
  const json = { version: "1.0", "plot:Lot": { points: [[0, 0], [30000, 0], [30000, 20000], [0, 20000]], ...(house ? { "building:House": { plan: "House", at: [14000, 5000] } } : {}), ...members }, ...(house ? { "plan:House": HOUSE } : {}) };
  const { document, diagnostics } = parsePlan(JSON.stringify(json));
  const plan = resolvePlan(document, diagnostics);
  assert.deepEqual(plan.diagnostics.filter(({ severity }) => severity === "error"), []);
  return buildScene(plan);
};
const of = (model, name, ...kinds) => model.solids.filter((solid) => solid.id.startsWith(`${name}/`) && kinds.includes(solid.kind));
/** The corners of a pitched roof's triangles. */
const corners = (solids) => solids.flatMap((solid) => (solid.surfaces ?? []).flatMap(({ positions }) => Array.from({ length: positions.length / 3 }, (_, k) => ({ x: positions[3 * k], y: positions[3 * k + 1], z: positions[3 * k + 2] }))));
/** How high these triangles reach over a point. */
const highest = (points, x, y) => {
  const heights = [];
  for (let k = 0; k < points.length; k += 3) {
    const [a, b, c] = points.slice(k, k + 3);
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    if (Math.abs(area) < 1) continue;
    const v = ((x - a.x) * (c.y - a.y) - (c.x - a.x) * (y - a.y)) / area;
    const w = ((b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y)) / area;
    if (v >= -1e-9 && w >= -1e-9 && v + w <= 1 + 1e-9) heights.push(a.z + v * (b.z - a.z) + w * (c.z - a.z));
  }
  assert.ok(heights.length > 0, `the roof is over ${x}, ${y}`);
  return Math.max(...heights);
};
const span = (points, key) => [Math.min(...points.map((point) => point[key])), Math.max(...points.map((point) => point[key]))].map(Math.round);

test("a carport's hip, gable or lean-to stands on its posts, out past its ground, in place of the flat roof", () => {
  const flat = scene({ "carport:Cars": carport(2000) });
  assert.equal(of(flat, "Cars", "carport-roof").length > 0, true);
  assert.equal(of(flat, "Cars", "roof").length, 0);
  assert.deepEqual(scene({ "carport:Cars": carport(2000, { type: "flat" }) }).solids, flat.solids);
  const posts = (model) => model.solids.filter(({ id }) => /^Cars\/carport:Cars:post:/.test(id)).map(({ footprint, bottom, top }) => ({ footprint, bottom, top }));
  assert.equal(posts(flat).length, 4);
  for (const type of ["hip", "gable", "shed"]) {
    const model = scene({ "carport:Cars": carport(2000, { type }) });
    const roof = of(model, "Cars", "roof");
    assert.deepEqual([roof.length, of(model, "Cars", "carport-roof").length], [1, 0], type);
    assert.equal(roof[0].ceiling, true, "shown and hidden with the roof");
    const points = corners(roof);
    assert.deepEqual([span(points, "x"), span(points, "y")], [[1700, 5800], [4700, 11300]], type);
    assert.ok(span(points, "z")[0] >= 2100, `${type}: a car drives in under its lowest edge, ${span(points, "z")[0]}`);
    assert.equal(roof[0].surfaces.some(({ material }) => material === "roof-tile"), type !== "shed", `${type}: tiles from 15 degrees`);
    // The posts stand where they stood, up to the roof at the least.
    assert.deepEqual(posts(model).map(({ footprint }) => footprint), posts(flat).map(({ footprint }) => footprint));
    assert.ok(posts(model).every(({ top }) => top >= 2300));
    // No snow falls on the car.
    const grid = coverGrid(model.solids.filter(({ kind }) => ["roof", "carport-roof", "slab"].includes(kind)), model.bounds);
    assert.deepEqual([underCover(grid, 3.75, 8, 0.5), underCover(grid, 1.8, 8, 0), underCover(grid, 7, 8, 0)], [true, true, false], type);
  }
});

test("two carports' roofs side by side meet at their edges and never cross", () => {
  for (const type of ["hip", "gable", "shed"]) {
    const model = scene({ "carport:West": carport(2000, { type }), "carport:East": carport(5500, { type }) });
    assert.deepEqual([span(corners(of(model, "West", "roof")), "x"), span(corners(of(model, "East", "roof")), "x")], [[2000, 5500], [5500, 9000]], type);
  }
});

test("a carport's roof beside a house stays out of its walls and under its eaves", () => {
  for (const type of ["hip", "gable", "shed"]) {
    const model = scene({ "carport:Cars": carport(10500, { type }) }, true);
    const roof = corners(of(model, "Cars", "roof"));
    assert.equal(span(roof, "x")[1], 14000, `${type}: it ends at the wall's face`);
    // The house's roof reaches 400mm out over the carport: there the carport's roof is below its lowest point.
    const house = corners(of(model, "House", "roof"));
    const edge = span(house, "x")[0];
    assert.equal(edge, 13600);
    for (const x of [edge, 13800, 13990]) assert.ok(highest(roof, x, 8000) < Math.min(...house.map(({ z }) => z)), `${type} at x ${x}`);
  }
});

test("two cars stand side by side under a wide carport's roof, clear of its posts and lower than it", () => {
  for (const type of ["flat", "hip", "gable", "shed"]) {
    const model = scene({ "carport:Cars": carport(2000, { type }, 6500) });
    const parts = model.solids.filter(({ id }) => id.startsWith("Cars/furniture@"));
    assert.equal(new Set(parts.map(({ id }) => /@\d+/.exec(id)[0])).size, 2, type);
    const posts = model.solids.filter(({ id }) => /^Cars\/carport:Cars:post:/.test(id));
    assert.equal(posts.length, 6, type);
    assert.ok(Math.max(...parts.map(({ top }) => top)) < 2100, type);
  }
});
