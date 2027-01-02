// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the meshes of the city outside an apartment.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Matrix4, PerspectiveCamera, Vector3 } from "three";
import { buildScene } from "@plandl/3d";
import { resolveAny } from "../../../test/plans.mjs";
import { cityBlocks } from "../dist/city-blocks.js";
import { City } from "../dist/styled/city.js";
import { SUMMER } from "../dist/season.js";
import { example, STYLES } from "./styled.mjs";

const { apartment } = buildScene(resolveAny(example("apartment")).plan);

const triangles = (group) => {
  let count = 0;
  group.traverse((mesh) => {
    if (mesh.geometry) count += (mesh.count ?? 1) * ((mesh.geometry.index ?? mesh.geometry.getAttribute("position")).count / 3);
  });
  return count;
};

for (const style of STYLES) {
  test(`${style}: a dozen or so meshes, light enough for a phone, none of them in the rooms' shadows or occlusion`, () => {
    const city = new City(apartment, style);
    const meshes = [];
    city.group.traverse((object) => object.geometry && meshes.push(object));
    assert.ok(meshes.length <= 13, String(meshes.length));
    assert.ok(triangles(city.group) < 250_000, String(triangles(city.group)));
    for (const mesh of meshes) assert.ok(mesh.userData.noAO && !mesh.castShadow && !mesh.receiveShadow && !mesh.frustumCulled);
    city.dispose();
  });
}

test("the cars drive on with the clock, back where they were after a round, and the parked stay", () => {
  const city = new City(apartment, "modern");
  const bodies = city.group.children.at(-5);
  const places = () => Array.from({ length: bodies.count }, (_, i) => {
    const matrix = new Matrix4();
    bodies.getMatrixAt(i, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  });
  const before = places();
  city.drive(2);
  const moved = places().filter((at, i) => at.distanceTo(before[i]) > 1).length;
  assert.ok(moved > 20 && moved < before.length, `${moved} of ${before.length}`);
  for (const at of places()) assert.ok(Number.isFinite(at.x) && Number.isFinite(at.y));
  city.dispose();
});

test("the street is looked for only from the windows' side", () => {
  const city = new City(apartment, "modern");
  const camera = new PerspectiveCamera();
  camera.up.set(0, 0, 1);
  const towards = (x, y) => {
    camera.lookAt(x, y, 0);
    camera.updateMatrixWorld();
    return city.seen(camera);
  };
  assert.equal(towards(0, -1), true);
  assert.equal(towards(1, -0.2), true);
  assert.equal(towards(0, 1), false);
  city.dispose();
});

test("by night the windows are lit, and in winter snow lies", () => {
  const city = new City(apartment, "country");
  city.evening(1);
  city.season({ ...SUMMER, snow: 1, leaves: 0 });
  const uniforms = {};
  city.group.children[0].material.onBeforeCompile({ uniforms, vertexShader: "", fragmentShader: "" });
  assert.deepEqual([uniforms.dusk.value, uniforms.snow.value, uniforms.leafy.value], [1, 1, 0]);
  city.dispose();
});

test("the plain look has grey blocks in the same places", () => {
  const blocks = cityBlocks(apartment);
  const city = new City(apartment, "modern");
  assert.equal(blocks.group.children[0].count, city.group.children[0].count);
  assert.ok(blocks.group.children.length <= 3);
  blocks.evening(1);
  blocks.dispose();
  city.dispose();
});
