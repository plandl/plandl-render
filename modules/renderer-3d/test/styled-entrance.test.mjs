// node --test modules/renderer-3d/test/*.test.mjs (after npm run build) — a door marked "entrance":true is the front door
// of the styles too: the one with the trim and the paved way to it, and the one the camera walks in through.
import assert from "node:assert/strict";
import { test } from "node:test";
import { WalkWorld } from "@plandl/3d";
import { walkEntry } from "../dist/course.js";
import { elevations } from "../dist/styled/details.js";
import { sitePlan } from "../dist/styled/site-plan.js";
import { styledScene } from "./styled.mjs";

/** A hall and a living room side by side, 10 x 5m, a door to the outside at the bottom of each. */
const house = (living) => ({
  grid: { lines_x: [4000, 10000], lines_y: [5000] },
  "room:Hall": { type: "circulation", x: [0, 1], y: [0, 1] },
  "room:Living": { type: "living", x: [1, 2], y: [0, 1] },
  "door:outside-Hall": { between: ["outside", "Hall"], side: "bottom", at: "center", width: 1000 },
  "door:outside-Living": { between: ["outside", "Living"], side: "bottom", at: "center", width: 1000, ...living },
  "door:Hall-Living": { between: ["Hall", "Living"], width: 900 }
});
const plot = {
  points: [
    [0, 0],
    [30000, 0],
    [30000, 30000],
    [0, 30000]
  ],
  "gate:Front": { edge: 1, offset: 5000 },
  "building:House": { plan: "House", at: [9000, 9000] }
};

for (const [where, site, left] of [
  ["a house", {}, 0],
  ["a house on a plot", { "plot:Lot": plot }, 9350]
]) {
  test(`${where} has its marked door as the front door in the styles`, () => {
    for (const [living, x] of [
      [{}, 2000],
      [{ entrance: true }, 7000]
    ]) {
      const { plan, scene } = styledScene({ version: "1.0", ...site, "plan:House": house(living) });
      const doors = [...elevations(sitePlan(plan, scene), scene).entries.values()];
      assert.deepEqual(
        doors.map((door) => Math.round(door.point(0).x * 1000)),
        [left + x]
      );
      const { entry } = walkEntry(scene, new WalkWorld(scene));
      assert.equal(Math.round(entry.x), left + x);
    }
  });
}
