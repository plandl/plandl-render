// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the building's shade on the sunlight the drawing
// shows on the floors of rooms.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { orientPlan, parsePlan, resolvePlan } from "@plandl/core";
import { buildScene, sunPatches } from "@plandl/3d";
import { renderSvg } from "@plandl/svg";

const planOf = (json) => {
  const { document, diagnostics } = parsePlan(typeof json === "string" ? json : JSON.stringify({ version: "1.0", ...json }));
  const plan = resolvePlan(document, diagnostics);
  assert.deepEqual(plan.diagnostics.filter(({ severity }) => severity === "error"), []);
  return plan;
};
const example = (name) => readFileSync(new URL(`../../../test/plans/${name}.plandl.json`, import.meta.url), "utf8");

/** Whether a point lies in a ring. */
const within = ([x, y], ring) => {
  let inside = false;
  ring.forEach((a, index) => {
    const b = ring.at(index - 1);
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  });
  return inside;
};
/** The floor the sun is on, m², counted on a grid 50 mm wide, and that without the building's shade. */
const lit = (plan, azimuth, altitude, { north = 0, room, storey } = {}) => {
  const count = (patches) => {
    const mine = patches.filter((patch) => (!room || patch.room === room) && (!storey || patch.storey === storey));
    const points = new Set();
    for (const { polygon, shade = [] } of mine) {
      const xs = polygon.map(({ x }) => x);
      const ys = polygon.map(({ y }) => y);
      for (let x = Math.ceil(Math.min(...xs) / 50) * 50 + 7; x < Math.max(...xs); x += 50) {
        for (let y = Math.ceil(Math.min(...ys) / 50) * 50 + 7; y < Math.max(...ys); y += 50) {
          if (within([x, y], polygon) && !shade.some((ring) => within([x, y], ring))) points.add(`${x},${y}`);
        }
      }
    }
    return points.size * 0.0025;
  };
  const position = { azimuth, altitude };
  return { sun: count(sunPatches(plan, position, north, buildScene(plan))), bare: count(sunPatches(plan, position, north)) };
};
const near = (a, b, by = 0.03) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

/** A living room with a window in its south wall, north up, 3 m from the plan's edge. */
const LIVING = { type: "living", x: [0, 1], y: [1, 2], window: { wall: "bottom", offset: 1700, width: 2600, tall: true } };
const HOUSE = {
  grid: { lines_x: [6000], lines_y: [3000, 8000] },
  "room:Living": LIVING,
  "door:outside-Living": { between: ["outside", "Living"], side: "top", width: 1000 }
};
const house = (more = {}) => planOf({ "plan:House": { ...HOUSE, ...more } });
/** The same house with a storey over it, and what else is on each. */
const twoStoreys = (ground = {}, upper = {}) => planOf({
  "plan:House": {
    grid: HOUSE.grid,
    "storey:Ground": { level: 0, height: 3000, "room:Living": LIVING, "door:outside-Living": HOUSE["door:outside-Living"], ...ground },
    "storey:Upper": { level: 1, height: 2800, "room:Bedroom": { type: "bedroom", x: [0, 1], y: [1, 2] }, ...upper }
  }
});

test("a window with nothing before it lights the floor as before: its own wall, frame and roof take nothing off", () => {
  const plan = house({ roof: { type: "flat" } });
  for (const [azimuth, altitude] of [[180, 28], [180, 45], [140, 30], [230, 28]]) {
    const { sun, bare } = lit(plan, azimuth, altitude);
    assert.ok(bare > 0.5);
    // A patch runs 50 mm in under the side walls, which are drawn over it.
    near(sun, bare, 0.06);
  }
});

test("without the model the patches are as they were, with no shade", () => {
  const plan = planOf(example("veranda"));
  const patches = sunPatches(plan, { azimuth: 200, altitude: 40 }, 0);
  assert.ok(patches.length > 0);
  assert.ok(patches.every((patch) => !("shade" in patch)));
  assert.deepEqual(sunPatches(plan, { azimuth: 200, altitude: 0 }, 0, buildScene(plan)), []);
});

test("a covered terrace's roof keeps the high sun out of the room behind it, and lets the low sun in under it", () => {
  const open = { "terrace:Veranda": { x: [0, 1], y: [0, 1] } };
  const covered = { ...open, "roof:1": { over: "Veranda" } };
  near(lit(house(open), 180, 55).sun, lit(house(open), 180, 55).bare, 0.1);
  const high = lit(house(covered), 180, 55);
  assert.ok(high.bare > 1);
  assert.equal(high.sun, 0);
  const low = lit(house(covered), 180, 12);
  assert.ok(low.sun > low.bare * 0.7, `${low.sun} of ${low.bare}`);
});

test("deep eaves shade more of the floor than short ones, from the top of the window down", () => {
  const areas = [0, 400, 1000].map((overhang) => lit(house({ roof: { type: "hip", overhang } }), 180, 55).sun);
  assert.ok(areas[0] > areas[1] - 0.001 && areas[1] > areas[2] + 0.3, areas.join());
  // What is left is by the window: the light from over it, which reaches furthest in, is what the eaves take.
  const plan = house({ roof: { type: "hip", overhang: 1000 } });
  const [{ polygon, shade }] = sunPatches(plan, { azimuth: 180, altitude: 55 }, 0, buildScene(plan));
  const x = 3000;
  const ys = polygon.map((point) => point.y);
  const on = (y) => !shade.some((ring) => within([x, y], ring));
  assert.equal(on(Math.min(...ys) + 20), true);
  assert.equal(on(Math.max(...ys) - 20), false);
});

test("a balcony shades the window under it, and not the room it belongs to", () => {
  const plain = lit(twoStoreys(), 180, 50, { room: "Living" });
  const under = twoStoreys({}, { "terrace:Balcony": { x: [0, 1], y: [0, 1] }, "door:Balcony-Bedroom": { between: ["Balcony", "Bedroom"], width: 1600, glass: true } });
  const shaded = lit(under, 180, 50, { room: "Living" });
  near(shaded.bare, plain.bare);
  near(plain.sun, plain.bare, 0.1);
  assert.equal(shaded.sun, 0);
  // Its glass door lights the bedroom behind it.
  const above = lit(under, 180, 30, { room: "Bedroom" });
  assert.ok(above.bare > 1);
  near(above.sun, above.bare, 0.4);
});

test("a wing beside a window shades it from its own side alone", () => {
  const plan = planOf({
    "plan:House": {
      grid: { lines_x: [5000, 9000], lines_y: [5000, 10000] },
      "room:Living": { type: "living", x: [0, 1], y: [1, 2], window: { wall: "bottom", offset: 1500, width: 2400, tall: true } },
      "room:Bedroom": { type: "bedroom", x: [1, 2], y: [0, 2] },
      "door:outside-Living": { between: ["outside", "Living"], side: "top", width: 1000 },
      "door:Bedroom-Living": { between: ["Bedroom", "Living"], width: 800 }
    }
  });
  const morning = lit(plan, 130, 20, { room: "Living" });
  const evening = lit(plan, 230, 20, { room: "Living" });
  assert.ok(morning.bare > 1 && morning.sun < morning.bare / 4, `${morning.sun} of ${morning.bare}`);
  assert.ok(evening.sun > evening.bare * 0.95, `${evening.sun} of ${evening.bare}`);
});

test("on a plot a tree and another building shade the rooms, and leave the ones they are not before", () => {
  const plot = (more) => planOf({
    "plot:Lot": { points: [[0, 0], [30000, 0], [30000, 26000], [0, 26000]], "building:House": { plan: "House", at: [5000, 12000] }, ...more },
    "plan:House": { ...HOUSE, roof: { type: "flat" } }
  });
  const open = lit(plot({}), 180, 25);
  near(open.sun, open.bare, 0.1);
  const tree = lit(plot({ "tree:1": { at: [8000, 8000], width: 5000 } }), 180, 25);
  near(tree.bare, open.bare);
  assert.ok(tree.sun < open.sun / 2, `${tree.sun} of ${open.sun}`);
  near(lit(plot({ "tree:1": { at: [20000, 8000], width: 5000 } }), 180, 25).sun, open.sun);
  const second = plot({ "building:Second": { plan: "House", at: [5000, 2000] } });
  const model = buildScene(second);
  const patches = sunPatches(second, { azimuth: 180, altitude: 12 }, 0, model);
  assert.ok(patches.some(({ plan }) => plan === "Second"));
  assert.ok(!patches.some(({ plan }) => plan === "House"), "wholly in the shade of the house south of it");
});

test("a window under a gable lights the floor in the shape of the gable", () => {
  const plan = planOf(example("attic-stairs"));
  const model = buildScene(plan);
  const patches = sunPatches(plan, { azimuth: 180, altitude: 20 }, 0, model).filter(({ storey }) => storey === "Attic");
  const biggest = patches.sort((a, b) => b.polygon.length - a.polygon.length)[0];
  assert.ok(biggest.polygon.length > 4, "the head follows the slopes");
  // Its middle, under the ridge, reaches further in than its sides.
  const xs = biggest.polygon.map(({ x }) => x);
  const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
  const far = Math.max(...biggest.polygon.map(({ y }) => y));
  assert.ok(biggest.polygon.filter(({ y }) => y > far - 1).every(({ x }) => Math.abs(x - middle) < (Math.max(...xs) - Math.min(...xs)) / 2 - 100));
});

test("glass doors, tall windows and doors set into windows keep their light", () => {
  for (const name of ["glass-doors", "windows"]) {
    const plan = planOf(example(name));
    for (const north of [0, 90, 180, 270]) {
      const { sun, bare } = lit(plan, 180, 20, { north });
      if (bare < 0.5) continue;
      assert.ok(sun > bare * 0.6, `${name}, north ${north}: ${sun} of ${bare}`);
    }
  }
});

test("furniture casts no shade on the drawing", () => {
  const plan = house({ roof: { type: "flat" }, "room:Living": { ...LIVING, table: { wall: "bottom", offset: 2200, padding: 1200, width: 1600, depth: 900 } } });
  const { sun, bare } = lit(plan, 180, 30);
  assert.ok(bare > 1);
  near(sun, bare);
});

test("the shade turns with a turned and mirrored plan, and is the same each time", () => {
  const text = example("veranda");
  const plan = planOf(text);
  const turned = planOf(orientPlan(text, 1, false));
  for (const altitude of [15, 35, 55]) {
    const a = lit(plan, 190, altitude);
    const bearings = [90, 270].map((north) => lit(turned, 190, altitude, { north }));
    assert.ok(bearings.some(({ sun, bare }) => Math.abs(sun - a.sun) < 0.1 && Math.abs(bare - a.bare) < 0.1), JSON.stringify([a, bearings]));
    const position = { azimuth: 190, altitude };
    assert.deepEqual(sunPatches(plan, position, 0, buildScene(plan)), sunPatches(planOf(text), position, 0, buildScene(planOf(text))));
  }
});

test("the drawing takes a patch's shade off it with a mask, and draws one without as it was", () => {
  const plan = house({ roof: { type: "hip", overhang: 1000 } });
  const position = { azimuth: 180, altitude: 55 };
  const shaded = sunPatches(plan, position, 0, buildScene(plan));
  assert.equal(shaded.length, 1);
  assert.ok(shaded[0].shade.length > 0);
  const sunlight = (patches) => /<g class="plandl-sunlight">.*?<\/g>/.exec(renderSvg(plan, { sunlight: patches }))[0];
  const id = /<mask id="(plandl-shade-[^"]+)"/.exec(sunlight(shaded))?.[1];
  assert.ok(id);
  assert.ok(sunlight(shaded).includes(`mask="url(#${id})"`));
  assert.equal(sunlight(shaded), sunlight(shaded));
  assert.doesNotMatch(sunlight(sunPatches(plan, position, 0)), /mask/);
});
