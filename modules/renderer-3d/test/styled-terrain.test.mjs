// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the fields, woods and ravines past a plot in the
// styles, and the ground of its corners.
import assert from "node:assert/strict";
import { test } from "node:test";
import { plotTrees } from "../dist/styled/plot-trees.js";
import { surroundings } from "../dist/styled/surroundings.js";
import { cornerLandscape, ravines, terrain } from "../dist/styled/terrain.js";
import { blankCanvas, emptyPlot, finite, styledSite } from "./styled-plot.mjs";

const rectangle = (w, d) => [
  [0, 0],
  [w, 0],
  [w, d],
  [0, d]
];
/** A plot with `beyond` past every edge but those in `edges`, by number. */
const land = (points, beyond, edges = {}) => {
  const fences = Object.entries(edges).map(([edge, there]) => [`fence:${edge}`, { edge: Number(edge), beyond: there }]);
  return styledSite({ version: "1.0", "plot:Site": { points, beyond, ...Object.fromEntries(fences) } });
};
/** How far out past an edge a point is, metres. */
const out = ({ start, inward }, x, y) => (start.x / 1000 - x) * inward.x + (start.y / 1000 - y) * inward.y;

function checked(mesh) {
  const { position, normal, color } = mesh.geometry.attributes;
  for (const attribute of [position, normal, color]) {
    assert.equal(attribute.count, position.count);
    finite(attribute.array);
  }
  assert.ok(mesh.geometry.index.array.every((i) => i < position.count));
  return { position, color };
}

test("a cliff has a shallow ravine past the fence and mountains behind it, however the plot is wound", () => {
  const points = [
    [15000, 17000],
    [27000, 26000],
    [39000, 10000],
    [27000, 1000]
  ];
  for (const ring of [points, points.toReversed()]) {
    const { plan, model } = land(ring, "cliff", { 2: "field" });
    const [edge] = plan.plot.edges;
    assert.equal(edge.beyond, "CLIFF");
    const { mesh } = terrain(edge, model.ground, plan.plot);
    const { position } = checked(mesh);
    // Sight lines from 12 m inside the fence towards the three summits and the two passes between them, as slopes.
    const rays = [-0.47, -0.22, 0.016, 0.266, 0.45];
    const skyline = rays.map(() => 0);
    const x0 = (edge.start.x + edge.end.x) / 2000;
    const y0 = (edge.start.y + edge.end.y) / 2000;
    let depth = 0;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      const d = out(edge, x, y);
      if (d > 3 && d < 30) depth = Math.min(depth, z);
      if (d < 50) continue;
      const across = ((y - y0) * edge.inward.x - (x - x0) * edge.inward.y) / (d + 12);
      for (const [j, ray] of rays.entries()) if (Math.abs(ray - across) < 0.01) skyline[j] = Math.max(skyline[j], (z - 1.6) / (d + 12));
    }
    assert.ok(depth < -2.4 && depth > -4.4, `${depth}`);
    const [west, basin, central, pass, east] = skyline;
    assert.ok(west > central && central > east && east > 0.32, "the summits, highest on the left");
    assert.ok(basin < central - 0.045 && pass < basin - 0.05, "the deep pass on the right");
    const holes = ravines(plan.plot);
    assert.equal(holes.length, 3);
    assert.ok(holes[0].every((p) => out(edge, p.x / 1000, p.y / 1000) >= 2.999));
  }
});

test("a cliff takes nothing from the plot or from the strip a walker stops at", () => {
  const { plan, model } = land(rectangle(30000, 26000), "neighbour", { 1: "road", 3: "cliff" });
  assert.equal(ravines(plan.plot).length, 1);
  assert.deepEqual(ravines(undefined), []);
  const strip = model.solids.find((solid) => solid.id === "beyond:Site:3");
  assert.equal(strip.material, "stone");
  assert.ok(strip.footprint.length >= 4);
  assert.deepEqual(strip.parts, []);
  assert.ok(model.solids.filter((solid) => solid.id.startsWith("plot:")).every((solid) => solid.top === 0));
});

test("a planted corner joins two edges, and none is made beside a street", () => {
  for (const turned of [false, true]) {
    const points = rectangle(30000, 26000);
    // The road stays along the same side when the ring is turned round.
    const { plan, model } = land(turned ? points.toReversed() : points, "neighbour", turned ? { 3: "road", 1: "cliff" } : { 1: "road", 3: "cliff" });
    const { edges } = plan.plot;
    let planted = 0;
    for (const [i, edge] of edges.entries()) {
      const next = edges[(i + 1) % edges.length];
      const corner = cornerLandscape(edge, next, plan.plot, model.ground);
      if (edge.beyond === "ROAD" || next.beyond === "ROAD") {
        assert.equal(corner, undefined);
        continue;
      }
      checked(corner.mesh);
      assert.ok(corner.trees.length > 0);
      for (const tree of corner.trees) for (const side of [edge, next]) assert.ok(out(side, tree.x, tree.y) > 0);
      planted += 1;
    }
    assert.equal(planted, 2);
  }
});

test("a field's rows sink into the ground at their far end, and its colours come back after the winter", () => {
  const { plan, model } = land(rectangle(20000, 16000), "neighbour", { 2: "field" });
  const field = terrain(plan.plot.edges[1], model.ground, plan.plot);
  const { position, color } = checked(field.mesh);
  const ground = model.ground / 1000;
  const xs = Array.from({ length: position.count }, (_, i) => position.getX(i));
  const zs = Array.from({ length: position.count }, (_, i) => position.getZ(i));
  assert.ok(Math.max(...zs) > ground && Math.min(...zs) < ground);
  const far = Math.max(...xs);
  for (const [i, x] of xs.entries()) if (x === far) assert.ok(zs[i] < ground);
  const summer = color.array.slice();
  field.season({ turn: 1, snow: 0 });
  const autumn = color.array.slice();
  assert.notDeepEqual(autumn, summer);
  field.season({ turn: 0, snow: 1 });
  assert.notDeepEqual(color.array, autumn);
  field.season({ turn: 0, snow: 0 });
  assert.deepEqual(color.array, summer);
});

test("a wood's floor is dark under its crowns, clear in its glades and fades out at its far edge", () => {
  for (const points of [rectangle(32000, 28000), rectangle(32000, 28000).toReversed()]) {
    const { plan, model } = land(points, "forest");
    const [{ edge, trees }] = plotTrees(plan, model);
    assert.ok(trees.some((tree) => out(edge, tree.x, tree.y) > 10));
    assert.ok(trees.every((tree) => tree.z <= model.ground / 1000 && out(edge, tree.x, tree.y) >= tree.r));
    const { position, color } = checked(terrain(edge, model.ground, plan.plot, trees).mesh);
    assert.equal(color.itemSize, 4);
    const seen = { shade: 0, glade: 0, fringe: 0 };
    for (let i = 0; i < position.count; i++) {
      const d = out(edge, position.getX(i), position.getY(i));
      const alpha = color.getW(i);
      if (d > 27.999) {
        assert.ok(alpha < 0.001);
        seen.fringe += 1;
      }
      if (d < 10 && alpha < 0.01) seen.glade += 1;
      if (d > 10 && alpha > 0.5) seen.shade += 1;
    }
    assert.ok(seen.shade && seen.glade && seen.fringe);
  }
});

test("any plot has land without a gap in its numbers, past notches and narrow edges too", (t) => {
  blankCanvas(t);
  const notched = [
    [0, 0],
    [36000, 0],
    [36000, 23000],
    [25000, 23000],
    [25000, 8000],
    [18000, 10000],
    [18000, 22000],
    [0, 22000]
  ];
  const narrow = [
    [0, 0],
    [9000, 0],
    [11000, 40000],
    [0, 38000]
  ];
  for (const points of [notched, narrow]) {
    for (const beyond of ["cliff", "forest", "field"]) {
      const { plan, model } = styledSite(emptyPlot(points, { beyond }));
      const context = surroundings(plan, "modern", model);
      let meshes = 0;
      context.group.traverse((mesh) => {
        if (!mesh.isMesh) return;
        meshes += 1;
        finite(mesh.geometry.attributes.position.array);
        if (mesh.instanceMatrix) finite(mesh.instanceMatrix.array);
      });
      assert.ok(meshes > 4, beyond);
      context.dispose();
    }
  }
});
