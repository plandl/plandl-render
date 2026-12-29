// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): an attic in the styles: its plastered slopes, and
// the blinds and curtains at its gable windows.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Box3, Matrix4, Raycaster, Vector3 } from "three";
import { orientPlan } from "@plandl/core";
import { area, spaceContains, spaceOutline } from "@plandl/core/geometry";
import { buildScene } from "@plandl/3d";
import { elevations } from "../dist/styled/details.js";
import { batches } from "../dist/styled/geometry.js";
import { inhabited } from "../dist/styled/inhabited/index.js";
import { layoutLights } from "../dist/styled/lighting.js";
import { sitePlan } from "../dist/styled/site-plan.js";
import { vaultedRooms, vaultHeight } from "../dist/styled/vaults.js";
import { resolveAny } from "../../../test/plans.mjs";
import { styledSite } from "./styled-plot.mjs";
import { example } from "./styled.mjs";

const source = example("attic-stairs");

/** The area of triangles seen from above, m². */
function projectedArea(positions) {
  let sum = 0;
  for (let i = 0; i < positions.length; i += 9) {
    const [x, y, , bx, by, , cx, cy] = positions.slice(i, i + 9);
    sum += Math.abs((bx - x) * (cy - y) - (by - y) * (cx - x)) / 2;
  }
  return sum;
}

test("an attic is plastered inside and boarded under its eaves, whichever way the house is turned", () => {
  for (const mirror of [false, true])
    for (let turns = 0; turns < 4; turns++) {
      const { plan } = resolveAny(orientPlan(source, turns, mirror));
      assert.deepEqual(plan.diagnostics, []);
      const scene = buildScene(plan);
      const site = sitePlan(plan, scene);
      const model = vaultedRooms(scene, site);
      assert.ok(model.vaults.some((vault) => vault.attic));
      const { bands } = elevations(site, model);
      assert.ok(bands.length > 0, "the storey below still has its trim");
      assert.ok(bands.every((band) => band.z < scene.storeys[1].elevation / 1000), "no horizontal band across the attic slopes");
      const roof = model.solids.find((solid) => solid.displaySurfaces);
      const underside = roof.surfaces.find((face) => face.material === "soffit");
      const drawn = batches({ solids: [roof] }, "modern", new Set());
      const ceiling = drawn.find((batch) => batch.material === "ceiling");
      const eaves = drawn.find((batch) => batch.material === "soffit");
      const office = plan.rooms.find((room) => room.name === "Office");
      const indoors = projectedArea(ceiling.positions);
      const outdoors = projectedArea(eaves.positions);
      assert.ok(Math.abs(indoors - area(spaceOutline(office)) / 1e6) < 0.001);
      assert.ok(outdoors > 0);
      assert.ok(Math.abs(indoors + outdoors - projectedArea(underside.positions) / 1e6) < 0.001);
      for (let i = 0; i < ceiling.positions.length; i += 3) {
        const at = { x: Math.round(ceiling.positions[i] * 1000), y: Math.round(ceiling.positions[i + 1] * 1000) };
        assert.ok(spaceContains(office, at));
      }
      // The scene itself is left as it was.
      assert.ok(!scene.solids.some((solid) => solid.displaySurfaces));
      const windows = model.solids.filter((solid) => solid.kind === "window" && solid.surfaces);
      assert.equal(windows.length, 3);
      const rod = model.solids.find((solid) => solid.curtainTrack);
      const peak = Math.max(...windows.map(({ top }) => top));
      assert.ok(rod.top < peak && rod.top > peak - 300);
      // A lamp hangs from the slope over it, not from a ceiling the attic does not have.
      const lamp = layoutLights(site, model).find(({ room }) => room === "Office");
      const over = vaultHeight(model.vaults, "Office", { x: lamp.point.x * 1000, y: lamp.point.y * 1000 });
      assert.ok(Math.abs(lamp.ceiling * 1000 - over) < 0.01);
      assert.ok(lamp.point.z + lamp.drop <= lamp.ceiling + 1e-9 && lamp.point.z > lamp.floor + 1.5);
    }
});

/** The studio's life in a style, and a click on what is `x` metres along the attic, towards the front or the back. */
function studio(style, state) {
  const { plan, model } = styledSite(source);
  const life = inhabited(plan, model, undefined, [], state);
  life.style(style);
  life.group.updateMatrixWorld();
  const tap = (x, direction = -1) => life.pick(new Raycaster(new Vector3(x, 3, 4.5), new Vector3(0, direction, 0)));
  return { model, life, tap };
}

for (const style of ["country", "art-deco"]) {
  test(`tied curtains are drawn together along the slope in ${style}`, () => {
    const { model, life, tap } = studio(style);
    const rod = model.solids.find((solid) => solid.curtainTrack);
    const cloths = [];
    life.group.traverseVisible((object) => {
      if (object.name === "Drapery") cloths.push(object);
    });
    assert.equal(cloths.length, 6);
    const pair = cloths.slice(0, 2);
    const heads = pair.map(({ geometry }) => geometry.attributes.position.array.slice(0, 3 * (geometry.parameters.widthSegments + 1)));
    assert.equal(tap(1.85).label, "Draw curtains");
    tap(1.85).click(true);
    for (const [i, cloth] of pair.entries()) {
      assert.deepEqual(cloth.geometry.attributes.position.array.slice(0, heads[i].length), heads[i]);
      const bounds = new Box3().setFromObject(cloth, true);
      assert.ok(Math.abs(bounds.max.z - rod.top / 1000) < 0.05);
      assert.ok(bounds.min.z >= 3 && bounds.min.z < 3.04);
      // They meet under the ridge.
      assert.ok(Math.min(Math.abs(bounds.min.x - 3), Math.abs(bounds.max.x - 3)) < 0.001);
    }
    assert.equal(tap(3.5).label, "Open curtains");
    tap(3.5).click(true);
    assert.equal(tap(3.5).label, "Draw curtains");
    life.dispose();
  });
}

test("vertical blinds turn together on their own window, and what is shut stays shut in another style", () => {
  const state = new Map();
  const modern = studio("modern", state);
  const { model, life, tap } = modern;
  const rods = model.solids.filter((solid) => solid.curtainTrack);
  assert.equal(rods.length, 3);
  const slats = life.group.getObjectByName("Vertical slats");
  const matrices = () =>
    Array.from({ length: slats.count }, (_, i) => {
      const matrix = new Matrix4();
      slats.getMatrixAt(i, matrix);
      return matrix.elements;
    });
  const open = matrices();
  assert.ok(open.every((matrix) => Math.abs(matrix[0]) < 0.01));
  // The slats are longer towards the ridge.
  assert.ok(open[0][10] < open[Math.floor(open.length / 2)][10]);
  assert.equal(tap(2.5).label, "Close blinds");
  tap(2.5).click(true);
  for (const [i, matrix] of matrices().entries()) {
    assert.ok(matrix[0] > 0.98);
    assert.deepEqual(matrix.slice(10, 15), open[i].slice(10, 15));
  }
  assert.equal(tap(2.5).label, "Open blinds");
  life.style("country");
  assert.equal(tap(2.5).label, "Open curtains");
  assert.equal(tap(1.45, 1).label, "Draw curtains");
  tap(1.45, 1).click(true);
  life.style("modern");
  assert.equal(tap(1.45, 1).label, "Open blinds");
  assert.equal(tap(4.5, 1).label, "Close blinds");
  tap(2.5).click(true);
  assert.deepEqual(matrices(), open);
  life.show(0);
  assert.equal(tap(2.5), undefined);
  life.dispose();
  // The viewer builds the house again for another style, with the same state.
  const again = studio("art-deco", state);
  assert.equal(again.tap(2.5).label, "Draw curtains");
  assert.equal(again.tap(1.45, 1).label, "Open curtains");
  again.life.dispose();
});
