// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): showers in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildScene } from "@plandl/3d";
import { bathroomModel } from "../dist/styled/bathroom.js";
import { furnitureParts } from "../dist/styled/furniture.js";
import { sitePlan } from "../dist/styled/site-plan.js";
import { resolveAny } from "../../../test/plans.mjs";
import { axes, corners, example, oneRoom, shape, STYLES, styledScene } from "./styled.mjs";

const showers = (source) => styledScene(source).solids.filter((solid) => solid.bathFixture === "SHOWER");
const glass = (parts) => parts.filter((part) => part.material === "shower-glass");

/** Everything drawn stands over the tray, the bent hose and the rolled fittings too, and inside a curved door. */
function overTray(shower, style) {
  const tray = shower.parts[0].footprint;
  const sides = tray.map((p, index) => {
    const q = tray[(index + 1) % tray.length];
    const off = (point) => ((q.x - p.x) * (point.y - p.y) - (q.y - p.y) * (point.x - p.x)) / Math.hypot(q.x - p.x, q.y - p.y);
    const inside = Math.sign(tray.reduce((sum, point) => sum + off(point), 0));
    return (point) => off(point) * inside >= -0.01;
  });
  for (const corner of corners(shower, style)) {
    const inside = corner.z >= shower.parts[0].bottom - 0.01 && corner.z <= shower.top + 0.01 && sides.every((side) => side(corner));
    assert.ok(inside, `${shower.id}, ${style}: ${corner.material} at ${corner.x}, ${corner.y}, ${corner.z}`);
  }
}

test("marking the bathrooms leaves the scene as it was", () => {
  const { plan } = resolveAny(example("shower-shapes"));
  const scene = buildScene(plan);
  const original = structuredClone(scene.solids);
  assert.ok(bathroomModel(scene, sitePlan(plan, scene)).solids.some((solid) => solid.shower));
  assert.deepEqual(scene.solids, original);
});

test("showers of every shape keep their fittings over the tray", () => {
  const all = showers(example("shower-shapes"));
  assert.deepEqual(
    all.map((solid) => solid.shower.shape),
    [undefined, "QUADRANT", "QUADRANT", "PENTAGON", "CORNER_ENTRY", "WALK_IN"]
  );
  for (const shower of all) {
    const original = structuredClone(shower);
    const shapes = new Set();
    for (const style of STYLES) {
      const parts = furnitureParts(shower, style);
      assert.ok(parts.some((part) => part.form?.shape === "hose"));
      assert.equal(parts.filter((part) => part.material === "shower-tile").length, 2, "tiles on the two walls of its corner");
      if (shower.shower.shape === "QUADRANT") {
        assert.equal(glass(parts).length, 4, "its sides, and the curve's two ends");
        assert.ok(glass(parts).slice(1, 3).every(({ footprint }) => footprint.length > 4), "each one bent pane");
      }
      shapes.add(shape(parts));
      overTray(shower, style);
    }
    assert.equal(shapes.size, 3);
    assert.deepEqual(shower, original);
  }
});

test("a walk-in shower keeps its one fixed screen, entered from either end", () => {
  const openings = ["start", "end"].map((entry) => {
    // In a corner of the room, with the entry on its free side.
    const [shower] = showers(
      oneRoom(
        {
          shower: { wall: "top", offset: entry === "start" ? 4400 : 0, width: 1500, shape: "walk_in", entry },
          "door:Entry": { wall: "bottom", offset: 2000, width: 800 }
        },
        "bathroom"
      )
    );
    const screens = shower.parts.filter((part) => part.material === "glass");
    assert.equal(screens.length, 1);
    for (const style of STYLES) {
      assert.deepEqual(
        glass(furnitureParts(shower, style)).map((part) => part.footprint.map(({ x, y }) => [Math.round(x), Math.round(y)])),
        // Its ends are 2 mm inside its frame.
        screens.map(({ footprint }) => {
          const xs = footprint.map(({ x }) => x);
          return footprint.map(({ x, y }) => [x + (x === Math.min(...xs) ? 2 : -2), y]);
        })
      );
      overTray(shower, style);
    }
    // Along the plan, as a shower's own axes turn round with its entry.
    const middle = ({ footprint }) => footprint.reduce((sum, point) => sum + point.x / footprint.length, 0);
    return middle(screens[0]) - middle(shower.parts[0]);
  });
  assert.ok(openings[0] * openings[1] < 0, "the screen stands at the other end");
});

test("a shower in a house on a plot is drawn over its tray too", () => {
  const [shower] = showers(example("sauna-pool-garage"));
  assert.ok(shower.id.startsWith("House/") && shower.shower);
  for (const style of STYLES) overTray(shower, style);
});

test("a plain shower has no glass along a partition beside it", () => {
  const [shower] = showers(example("partitions"));
  assert.equal(shower.shower.panes.length, 0, "its front is its door, a solid of its own");
  assert.ok(shower.shower.doored);
  for (const style of STYLES) overTray(shower, style);
});

test("a plain shower's screen turns in before a window's sill, on to solid wall", () => {
  const [shower] = showers(
    oneRoom(
      {
        window: { wall: "bottom", offset: 750, width: 1500 },
        shower: { wall: "bottom", offset: 2200, width: 800, depth: 800 },
        "door:Entry": { wall: "top", offset: 2000, width: 800 }
      },
      "bathroom"
    )
  );
  assert.equal(shower.shower.back.length, 1);
  const [[from, to]] = shower.shower.back;
  assert.ok(Math.min(from, 800 - to) === 0 && to - from === 750, "the window reaches 50mm into it");
  const { local } = axes(shower.parts[0].footprint);
  const points = shower.shower.panes
    .flatMap((pane) => pane.footprint)
    .map(local)
    .map(({ a, d }) => ({ a: from > 0 ? a : 800 - a, d }));
  // The sill stands out 68mm under the window and its frame.
  assert.ok(points.every(({ a, d }) => a > 128 || d > 68));
  assert.ok(
    points.some(({ a, d }) => a < 15 && d < 100),
    "the screen still closes the side"
  );
  for (const style of STYLES) overTray(shower, style);
});
