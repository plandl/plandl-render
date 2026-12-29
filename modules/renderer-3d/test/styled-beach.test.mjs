// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the beach past a plot in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera, Vector4 } from "three";
import { sunPosition } from "@plandl/3d";
import { beach, coastField } from "../dist/styled/beach.js";
import { coastLight } from "../dist/styled/coastal-sunset.js";
import { StarrySky } from "../dist/styled/sky.js";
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

test("a clear sky lights the coast at sunset, and neither by day, at night nor in bad weather", () => {
  const evening = { latitude: 51.507, longitude: -0.128, utcOffset: 0, dayOfYear: 315, minutes: 953 };
  const { altitude } = sunPosition(evening);
  assert.ok(altitude > 0 && altitude < 4, `${altitude}`);
  assert.equal(coastLight(altitude, "clear"), 1);
  for (const weather of ["storm", "rain", "fog"]) assert.equal(coastLight(altitude, weather), 0);
  for (const other of [-12, 25]) assert.equal(coastLight(other, "clear"), 0);
  for (const other of [-6, 9]) assert.ok(coastLight(other, "clear") > 0 && coastLight(other, "clear") < 1);
});

test("the sky and the shore take the same low sun, and none until they are given it", (t) => {
  blankCanvas(t);
  const { plan, model } = coast([3]);
  const context = surroundings(plan, "modern", model);
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "#include <opaque_fragment>\n#include <fog_fragment>" };
  context.shore.material.onBeforeCompile(shader);
  const sky = new StarrySky();
  const uniforms = [shader.uniforms.coastSun, sky.material.uniforms.coastSun];
  for (const { value } of uniforms) assert.equal(value.w, 0);
  const sun = new Vector4(0.6, 0.79, 0.05, 0.7);
  sky.sunset(sun);
  context.sunset(sun);
  for (const { value } of uniforms) assert.deepEqual(value.toArray(), sun.toArray());
  for (const { fragmentShader } of [shader, sky.material]) assert.match(fragmentShader, /if \(coastSun\.w > 0\./);
  context.dispose();
  sky.dispose();
});

test("land without a beach takes no notice of a low sun", (t) => {
  blankCanvas(t);
  const { plan, model } = coast([]);
  const context = surroundings(plan, "modern", model);
  assert.equal(context.shore, undefined);
  context.sunset(new Vector4(1, 0, 0, 1));
  context.dispose();
});
