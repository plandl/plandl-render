// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the sun on the drawing's floors in the open,
// terraces, balconies and courtyards, less the shade of what stands round and over them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { orientPlan, parsePlan, resolvePlan } from "@plandl/core";
import { buildScene, hasOpenGround, openGround, plotGrade, plotShadows, sunlitGround, sunVector } from "@plandl/3d";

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
/** Asks of a plan at a time whether the sun is on a point of its open ground; undefined where there is none. */
const sunOn = (plan, azimuth, altitude, north = 0) => {
  const floors = sunlitGround(plan, buildScene(plan), { azimuth, altitude }, north);
  return (x, y, { storey, plan: of } = {}) => {
    const floor = floors.find((one) => one.storey === storey && one.plan === of);
    if (!floor?.ground.some((ring) => within([x, y], ring))) return undefined;
    return !floor.shade.some((ring) => within([x, y], ring));
  };
};
/** How much of the ground of a 6 m by 3 m terrace at (0, 0) the sun is on, 0 to 1. */
const share = (lit) => {
  const points = [];
  for (let i = 0; i < 60; i += 1) for (let j = 0; j < 30; j += 1) points.push(lit(i * 100 + 50, j * 100 + 50));
  const ground = points.filter((on) => on !== undefined);
  return ground.filter(Boolean).length / ground.length;
};

/** A room 6 m square with a terrace 3 m deep along its bottom side: with north up, the south. */
const HOUSE = {
  grid: { lines_x: [6000], lines_y: [3000, 6000] },
  "room:Living": { type: "living", x: [0, 1], y: [1, 2] },
  "terrace:Deck": { x: [0, 1], y: [0, 1] },
  "door:Deck-Living": { between: ["Deck", "Living"], width: 1000 }
};
const house = (more = {}) => planOf({ "plan:House": { ...HOUSE, ...more } });

test("a terrace south of its house is all in the sun at noon, and none is with the sun down", () => {
  const plan = house();
  assert.ok(share(sunOn(plan, 180, 50)) > 0.99);
  assert.deepEqual(sunlitGround(plan, buildScene(plan), { azimuth: 180, altitude: 0 }), []);
  assert.deepEqual(sunlitGround(plan, buildScene(plan), { azimuth: 180, altitude: -10 }), []);
  assert.equal(hasOpenGround(plan), true);
  assert.equal(hasOpenGround(planOf(example("first-plan"))), false);
});

test("a terrace north of its house lies in the house's shade as far as the roof throws it", () => {
  const plan = house();
  const model = buildScene(plan, { roof: false });
  const wall = Math.min(...model.solids.filter(({ kind }) => kind === "wall").flatMap(({ footprint }) => footprint.map(({ y }) => y)));
  const top = Math.max(...model.solids.map((solid) => solid.top));
  for (const altitude of [55, 70]) {
    // North at the bottom of the drawing: the sun at noon comes over the house.
    const [{ shade }] = sunlitGround(plan, model, { azimuth: 180, altitude }, 180);
    const edge = wall - top / Math.tan((altitude * Math.PI) / 180);
    assert.ok(edge > 0, "part of the terrace is past the shade");
    const lit = (y) => !shade.some((ring) => within([3000, y], ring));
    assert.equal(lit(edge + 20), false, `shade up to ${edge}`);
    assert.equal(lit(edge - 20), true, `sun past ${edge}`);
  }
  // Lower, the shade is over all of it.
  assert.equal(share(sunOn(plan, 180, 20, 180)), 0);
});

test("a covered terrace is shaded by its roof with the sun high, and by its posts alone with it low", () => {
  const plan = house({ roof: { over: "Deck", type: "flat" } });
  const high = share(sunOn(plan, 180, 75));
  const low = share(sunOn(plan, 180, 15));
  assert.ok(high < 0.35, `${high} at 75°`);
  assert.ok(low > 0.85 && low < 1, `${low} at 15°`);
  // The sun comes in under the front edge, not at the back.
  const lit = sunOn(plan, 180, 75);
  assert.equal(lit(3300, 200), true);
  assert.equal(lit(3300, 2500), false);
});

test("a balcony is lit at its own height, and shades the one under it", () => {
  const { grid, ...rooms } = HOUSE;
  // Names are unique across the storeys.
  const storey = (level) => JSON.parse(JSON.stringify({ level, height: 3000, ...rooms }).replaceAll("Living", `Living${level}`).replaceAll("Deck", `Deck${level}`));
  const plan = planOf({ "plan:House": { grid, "storey:Ground": storey(0), "storey:First": storey(1), "storey:Second": storey(2) } });
  const lit = sunOn(plan, 180, 70);
  assert.equal(lit(3000, 1500, { storey: "Second" }), true, "nothing over the top one");
  for (const name of ["Ground", "First"]) {
    assert.equal(lit(3000, 2500, { storey: name }), false, `${name}: under the balcony above`);
    assert.equal(lit(3000, 300, { storey: name }), true, `${name}: at the edge, where the sun comes in`);
  }
});

test("a solid parapet shades a balcony, a glass one only by its handrail", () => {
  const { grid, ...rooms } = HOUSE;
  const lit = (type) => {
    const up = { level: 1, height: 3000, ...rooms, "terrace:Deck": { ...rooms["terrace:Deck"], "railing:Edge": { wall: "bottom", type } } };
    const ground = { level: 0, height: 3000, "room:Hall": { x: [0, 1], y: [0, 2] }, "door:outside-Hall": { between: ["outside", "Hall"], side: "bottom", width: 1000 } };
    const plan = planOf({ "plan:House": { grid, "storey:Ground": ground, "storey:Upper": up } });
    const on = sunOn(plan, 180, 30);
    return share((x, y) => on(x, y, { storey: "Upper" }));
  };
  const [solid, glass] = [lit("solid"), lit("glass")];
  assert.ok(solid < 0.6 && glass > 0.9 && glass < 1, `${solid} behind a parapet, ${glass} behind glass`);
});

test("a courtyard has the sun on its north side when it is high, and none when it is low", () => {
  const plan = planOf(example("courtyard-house"));
  const { minX, maxX, minY, maxY } = plan.terraces.map(({ bounds }) => bounds).reduce((a, b) => ({
    minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX), minY: Math.min(a.minY, b.minY), maxY: Math.max(a.maxY, b.maxY)
  }));
  const rows = (altitude) => {
    const lit = sunOn(plan, 180, altitude);
    return [0.12, 0.88].map((v) => {
      const row = Array.from({ length: 40 }, (_, k) => lit(minX + ((maxX - minX) * (k + 0.5)) / 40, minY + (maxY - minY) * v));
      return row.filter(Boolean).length;
    });
  };
  const [south, north] = rows(50);
  assert.ok(north > 10 && south === 0, `${north} north, ${south} south`);
  assert.deepEqual(rows(12), [0, 0]);
});

test("on a plot a tree shades the terrace, in line with its shadow on the land", () => {
  const lot = (more) => planOf({
    "plot:Lot": { points: [[0, 0], [20000, 0], [20000, 20000], [0, 20000]], "building:House": { plan: "House", at: [7000, 9000] }, ...more },
    "plan:House": HOUSE
  });
  const bare = lot({});
  const [{ offset }] = bare.plans;
  const planted = lot({ "tree:1": { at: [offset.x + 3000, offset.y - 2500], width: 3000 } });
  const of = { plan: "House" };
  const open = sunOn(bare, 180, 45);
  const shaded = sunOn(planted, 180, 45);
  assert.equal(share((x, y) => open(x, y, of)) > 0.99, true);
  const lost = share((x, y) => shaded(x, y, of));
  assert.ok(lost > 0.3 && lost < 0.95, `${lost} of it lit behind the tree`);
  // The land's shadows are the same ones, in the plot's coordinates.
  const model = buildScene(planted);
  const land = [...plotShadows(model, sunVector({ azimuth: 180, altitude: 45 }, 0)).matchAll(/M([^Z]+)Z/g)].map(([, ring]) => ring.split(" ").map((pair) => {
    const [x, y] = pair.split(",").map(Number);
    return { x, y };
  }));
  for (let x = 130; x < 6000; x += 290) for (let y = 130; y < 2700; y += 290) {
    const [here, there] = [!shaded(x, y, of), land.some((ring) => within([x + offset.x, y + offset.y], ring))];
    const near = [[7, 0], [-7, 0], [0, 7], [0, -7]].some(([dx, dy]) => !shaded(x + dx, y + dy, of) !== here);
    if (!near) assert.equal(here, there, `${x}, ${y}`);
  }
});

test("a terrace at the top of steps is shaded at its own height over the plot's land", () => {
  const { version, ...house } = JSON.parse(example("steps-and-railings"));
  const [key] = Object.keys(house).filter((name) => name.startsWith("plan:"));
  const plan = planOf({ version, "plot:Lot": { points: [[0, 0], [24000, 0], [24000, 24000], [0, 24000]], "building:House": { plan: key.slice(5), at: [6000, 7000], rotate: 90, mirror: true } }, ...house });
  const model = buildScene(plan);
  const [{ height, storey, offset }] = openGround(plan, model);
  assert.equal(storey, "Ground");
  assert.ok(height > plotGrade(model) + 100, `${height} over ${plotGrade(model)}`);
  assert.deepEqual(offset, plan.plans[0].offset);
  const sun = { azimuth: 215, altitude: 38 };
  const lit = sunOn(plan, sun.azimuth, sun.altitude);
  const seen = new Set();
  for (const [ring] of openGround(plan, model).map(({ ground }) => ground)) for (const { x, y } of ring) for (const [dx, dy] of [[400, 400], [-400, 400], [400, -400], [-400, -400]]) seen.add(lit(x + dx, y + dy, { plan: "House", storey }));
  assert.ok(seen.has(true) && seen.has(false), "part of it is in the sun, though the land's own shade lies all over it");
  assert.notEqual(plotShadows(model, sunVector(sun, 0), height), plotShadows(model, sunVector(sun, 0)));
});

test("a balcony's shadow falls on a plot's land too", () => {
  const upper = { level: 1, height: 3000, "room:Bed": { type: "bedroom", x: [0, 1], y: [1, 2] }, "terrace:Balcony": { x: [0, 1], y: [0, 1] }, "door:Balcony-Bed": { between: ["Balcony", "Bed"], width: 1000 } };
  const ground = { level: 0, height: 3000, "room:Hall": { x: [0, 1], y: [1, 2] }, "door:outside-Hall": { between: ["outside", "Hall"], side: "bottom", width: 1000 } };
  const plan = planOf({
    "plot:Lot": { points: [[0, 0], [20000, 0], [20000, 20000], [0, 20000]], "building:House": { plan: "House", at: [7000, 7000] } },
    "plan:House": { grid: HOUSE.grid, "storey:Ground": ground, "storey:Upper": upper }
  });
  const [{ offset }] = plan.plans;
  const rings = [...plotShadows(buildScene(plan), { x: 0, y: 0, z: 1 }).matchAll(/M([^Z]+)Z/g)].map(([, ring]) => ring.split(" ").map((pair) => ({ x: Number(pair.split(",")[0]), y: Number(pair.split(",")[1]) })));
  assert.ok(rings.some((ring) => within([offset.x + 3000, offset.y + 1000], ring)), "straight under it with the sun overhead");
});

test("the light turns with a turned and mirrored plan, and is the same each time", () => {
  const source = JSON.stringify({ version: "1.0", "plan:House": { ...HOUSE, roof: { over: "Deck", type: "flat" } } });
  const sun = [200, 40];
  const straight = share(sunOn(planOf(source), ...sun));
  // A quarter turn clockwise, and north with it: the same house in the same sun.
  const turned = planOf(orientPlan(source, 1, false));
  const lit = sunOn(turned, ...sun, 90);
  const { bounds } = turned.terraces[0];
  const across = share((x, y) => lit(bounds.minX + y, bounds.minY + x));
  assert.ok(Math.abs(across - straight) < 0.03, `${across} turned, ${straight} not`);
  const mirrored = planOf(orientPlan(source, 0, true));
  assert.ok(Math.abs(share(sunOn(mirrored, 360 - sun[0], sun[1])) - straight) < 0.03);
  const plan = planOf(source);
  const once = () => JSON.stringify(sunlitGround(plan, buildScene(plan), { azimuth: 200, altitude: 40 }));
  assert.equal(once(), once());
});
