// node --test modules/renderer-3d/test/styled-vaults.test.mjs (after npm run build): living rooms open to a gabled roof.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { orientPlan } from "@plandl/core";
import { spaceContains } from "@plandl/core/geometry";
import { buildScene, coverGrid, underCover } from "@plandl/3d";
import { sitePlan } from "../dist/styled/site-plan.js";
import { shelterVaults, vaultedRooms, vaultHeight } from "../dist/styled/vaults.js";
import { resolveAny } from "../../../test/plans.mjs";

/** A living room merged with a kitchen under one roof, its gables at the short ends, and a bedroom behind a wall. */
const HOUSE = {
  version: "1.0",
  "plan:House": {
    grid: { lines_x: [5500, 11000], lines_y: [5000, 8000] },
    roof: { type: "gable", pitch: 40 },
    "room:Living": {
      type: "living",
      merge: ["Kitchen"],
      x: [0, 1],
      y: [0, 1],
      door: { wall: "bottom", offset: 500, width: 1000 },
      window: { wall: "left", offset: 700, width: 3600 }
    },
    "room:Kitchen": { type: "kitchen", x: [1, 2], y: [0, 1], window: { wall: "right", offset: 1500, width: 2000 } },
    "room:Bedroom": {
      type: "bedroom",
      x: [0, 2],
      y: [1, 2],
      door: { wall: "bottom", offset: 500, width: 900 },
      window: { wall: "top", offset: 1500, width: 1500 }
    }
  }
};
const SOURCE = JSON.stringify(HOUSE);

function vaulted(source) {
  const { plan } = resolveAny(source);
  const scene = buildScene(plan);
  const site = sitePlan(plan, scene);
  return { scene, site, model: vaultedRooms(scene, site) };
}

const middleOf = ({ bounds }) => ({ x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 });

/** What must hold of every vaulted model: whole triangles, and every gable window over a window of its room. */
function checkVaults(scene, site, model) {
  assert.equal(scene.vaults, undefined, "the scene is left as it was");
  const faces = model.solids.flatMap((solid) => solid.surfaces ?? []).filter((surface) => surface.vault);
  assert.ok(faces.every((face) => face.positions.length % 9 === 0 && face.positions.every(Number.isFinite)));
  assert.ok(faces.some((face) => face.material === "ceiling"));
  assert.ok(faces.some((face) => face.material === "pane"));
  assert.ok(
    model.solids.some((solid) => solid.ceiling && solid.id.includes(":over:") && solid.lining === "inner-wall"),
    "the strips over the walls are plastered"
  );
  for (const window of model.gableWindows) {
    assert.ok(window.top > window.base + 300);
    assert.ok(
      site.openings.some(
        (o) =>
          o.type === "WINDOW" &&
          o.room === window.room &&
          ["x", "y"].every(
            (axis) => window.centre[axis] >= Math.min(o.start[axis], o.end[axis]) && window.centre[axis] <= Math.max(o.start[axis], o.end[axis])
          )
      )
    );
  }
  assert.deepEqual(structuredClone(model.vaults), model.vaults, "plain data, which a worker can take");
}

test("a living room follows its gabled roof whichever way the house is turned", () => {
  const counts = new Set();
  for (const mirror of [false, true]) {
    for (let turn = 0; turn < 4; turn += 1) {
      const { scene, site, model } = vaulted(orientPlan(SOURCE, turn, mirror));
      checkVaults(scene, site, model);
      counts.add(model.gableWindows.length);
      const flat = model.solids.filter((solid) => solid.ceiling && solid.kind === "roof" && !solid.surfaces);
      const ceiling = scene.storeys[0].height;
      const cover = coverGrid(
        model.solids.filter((solid) => ["slab", "roof", "carport-roof"].includes(solid.kind)),
        model.bounds
      );
      const before = { ...cover, data: cover.data.slice() };
      shelterVaults(cover, model.vaults);
      for (const room of site.rooms) {
        const middle = middleOf(room);
        const covered = flat.some(({ footprint }) => {
          const xs = footprint.map((p) => p.x),
            ys = footprint.map((p) => p.y);
          return spaceContains({ bounds: { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) } }, middle);
        });
        const height = vaultHeight(model.vaults, room.name, middle);
        if (room.name === "Bedroom") {
          assert.ok(covered, "the bedroom keeps its flat ceiling");
          assert.equal(height, undefined);
          continue;
        }
        assert.ok(!covered, `${room.name} has no flat ceiling left`);
        assert.ok(height > ceiling + 300, `${room.name}'s ceiling at ${height}`);
        // Under the sloped ceiling is under cover, up to the roof itself; the roof's lowest height said otherwise.
        const [x, y, z] = [middle.x / 1000, middle.y / 1000, height / 1000];
        assert.equal(underCover(before, x, y, z - 0.1), false);
        assert.equal(underCover(cover, x, y, z - 0.1), true);
        assert.equal(underCover(cover, x, y, z + 0.25), false);
      }
    }
  }
  assert.equal(counts.size, 1, "as many gable windows in every turn");
  assert.ok([...counts][0] >= 2);
});

test("a gabled house on a plot is opened at its own place there", () => {
  const { scene, site, model } = vaulted(readFileSync("test/plans/site-roofs.plandl.json", "utf8"));
  checkVaults(scene, site, model);
  const rooms = new Set(model.vaults.map((vault) => vault.room));
  assert.ok(rooms.size > 0);
  for (const name of rooms) {
    const { bounds } = site.rooms.find((room) => room.name === name);
    const points = model.vaults.filter((vault) => vault.room === name).flatMap((vault) => vault.outline);
    assert.ok(
      points.every((p) => p.x >= bounds.minX - 1 && p.x <= bounds.maxX + 1 && p.y >= bounds.minY - 1 && p.y <= bounds.maxY + 1),
      name
    );
  }
});

test("a hip roof and a house of two storeys keep their flat ceilings", () => {
  const hip = structuredClone(HOUSE);
  hip["plan:House"].roof = { type: "hip" };
  const { scene, model } = vaulted(JSON.stringify(hip));
  assert.equal(model, scene);
  const { plan } = resolveAny(readFileSync("test/plans/two-storey.plandl.json", "utf8"));
  const two = buildScene(plan);
  assert.equal(vaultedRooms(two, { ...sitePlan(plan, two), roofs: [{ type: "GABLE" }] }), two);
});
