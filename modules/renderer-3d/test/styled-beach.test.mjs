// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the beach past a plot in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera } from "three";
import { beach, coastField } from "../dist/styled/beach.js";
import { surroundings } from "../dist/styled/surroundings.js";
import { disposeScenery } from "../dist/styled/trees.js";
import { blankCanvas, emptyPlot, finite, styledSite } from "./styled-plot.mjs";

const GROUND = -250;
const RECTANGLE = [
  [0, 0],
  [24000, 0],
  [24000, 32000],
  [0, 32000]
];
/** A plot with a street in front and a beach past the edges given. */
const coast = (edges, points = RECTANGLE) =>
  styledSite(emptyPlot(points, Object.fromEntries(edges.map((edge) => [`fence:${edge}`, { edge, beyond: "beach" }]))));

test("a plot without a beach has no shore", () => {
  const { plan } = coast([]);
  assert.equal(coastField(plan.plot), undefined);
  assert.equal(beach(plan.plot, GROUND), undefined);
});

test("the shore bends round two beaches in one curve, and leaves the plot and the road as they were", () => {
  const { plan } = coast([2, 3]);
  const depth = coastField(plan.plot);
  assert.ok(depth(12, 16) <= 0);
  assert.ok(depth(29, -3) <= 0);
  assert.ok(depth(-6, 16) <= 0);
  for (let i = 0; i <= 16; i += 1) {
    const a = (i * Math.PI) / 32;
    assert.ok(Math.abs(depth(24 + 8 * Math.cos(a), 32 + 8 * Math.sin(a)) - 8) < 0.001);
  }
  assert.ok(depth(12, 192) > 100, "the sea goes on to the horizon");
  const { mesh, season } = beach(plan.plot, GROUND);
  assert.deepEqual(
    mesh.children.map(({ name }) => name),
    ["Shore stones", "Dune grass"]
  );
  assert.ok(mesh.geometry.attributes.position.count < 30000);
  finite(mesh.geometry.attributes.position.array);
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
  mesh.material.onBeforeCompile(shader);
  season({ snow: 1 });
  assert.equal(shader.uniforms.shoreSnow.value, 1);
  disposeScenery(mesh);
});

test("a beach set back in the plot stays in its bay, whichever way the plot is drawn", () => {
  const bay = [
    [0, 0],
    [42000, 0],
    [42000, 38000],
    [30000, 38000],
    [30000, 9000],
    [12000, 9000],
    [12000, 38000],
    [0, 38000]
  ];
  for (const ring of [bay, bay.toReversed()]) {
    const edge = ring.findIndex(([x], i) => x === 30000 && ring[(i + 1) % ring.length][0] === 30000) + 1;
    const { plan } = styledSite({ version: "1.0", "plot:Bay": { points: ring, beyond: "field", "fence:1": { edge, beyond: "beach" } } });
    const depth = coastField(plan.plot);
    assert.ok(depth(26, 23) > 0);
    for (const x of [-2, 6, 15, 34]) assert.ok(depth(x, 23) <= 0, `${x}`);
    assert.ok(depth(26, 5) <= 0);
    const { mesh } = beach(plan.plot, GROUND);
    for (const { array } of Object.values(mesh.geometry.attributes)) finite(array);
    disposeScenery(mesh);
  }
});

test("the surf moves with the water's clock, and rests while the reader looks inland", (t) => {
  blankCanvas(t);
  const { plan, model } = coast([3]);
  const waves = { value: 1 };
  const context = surroundings(plan, "country", model, "temperate", waves);
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
  context.shore.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.surfTime, waves);
  const camera = new PerspectiveCamera(55, 1, 0.1, 500);
  camera.up.set(0, 0, 1);
  camera.position.set(12, 24, 6);
  for (const [y, seen] of [
    [46, true],
    [1, false]
  ]) {
    camera.lookAt(12, y, 0);
    camera.updateMatrixWorld();
    assert.equal(context.surfSeen(camera), seen);
  }
  context.dispose();
});
