// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): an apartment's model, which has the building's
// corridor outside its door and a balcony over its own in place of a roof and land, the walk in from that corridor, and
// where the city round it stands.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { orientPlan, parsePlan, resolvePlan } from "@plandl/core";
import { buildScene, sunlitGround, sunPatches, WalkWorld } from "@plandl/3d";
import { CITY_STOREY, cityPlan, STREET } from "../dist/city-plan.js";
import { walkEntry } from "../dist/course.js";

const FLAT = JSON.parse(readFileSync(new URL("../../../test/plans/apartment.plandl.json", import.meta.url), "utf8"));
const planOf = (json) => {
  const { document, diagnostics } = parsePlan(typeof json === "string" ? json : JSON.stringify(json));
  const plan = resolvePlan(document, diagnostics);
  assert.deepEqual(plan.diagnostics.filter(({ severity }) => severity === "error"), []);
  return plan;
};
const flat = (more = {}) => planOf({ version: "1.1", "plan:Flat": { ...FLAT["plan:Flat"], ...more } });
const house = () => {
  const { apartment, ...rest } = FLAT["plan:Flat"];
  return planOf({ version: "1.0", "plan:Flat": rest });
};
const turned = (turns, mirror = false) => planOf(orientPlan(JSON.stringify(FLAT), turns, mirror));
const named = (scene, pattern) => scene.solids.filter(({ id }) => pattern.test(id));
const within = ({ x, y }, b) => x > b.minX && x < b.maxX && y > b.minY && y < b.maxY;

test("an apartment has a closed-in corridor outside its door, and no roof", () => {
  const scene = buildScene(flat());
  assert.equal(named(scene, /^corridor:0:floor$/)[0].top, 0);
  assert.equal(named(scene, /^corridor:0:ceiling$/)[0].ceiling, true);
  assert.equal(named(scene, /^corridor:0:end:/).length, 2);
  assert.equal(named(scene, /^corridor:0:door:\d$/).length, 2);
  // Nothing but ceilings is a roof.
  assert.deepEqual(scene.solids.filter(({ kind, ceiling }) => kind === "roof" && !ceiling).map(({ id }) => id), []);
  assert.deepEqual(scene.chimneys ?? [], []);
  // The neighbours' doors are no doors of the apartment: they do not open.
  assert.ok(named(scene, /^corridor:/).every((solid) => !solid.open));
  assert.equal(scene.entrances.length, 1);
  assert.equal(buildScene(house()).apartment, undefined);
  assert.equal(named(buildScene(house()), /^(corridor|balcony):/).length, 0);
});

test("the wall on the corridor is painted as indoors, and the others keep their render", () => {
  const faces = (scene, y) => scene.solids.filter(({ kind, outdoors }) => kind === "wall" && outdoors).flatMap(({ outdoors }) => outdoors).filter((point) => point.y === y);
  const [inside, outside] = [buildScene(flat()), buildScene(house())];
  const { corridors: [corridor] } = inside.apartment;
  assert.ok(faces(outside, corridor.minY).length > 0);
  assert.deepEqual(faces(inside, corridor.minY), []);
  assert.ok(faces(inside, inside.apartment.bounds.minY).length > 0);
});

test("there is a balcony above each balcony, except at street level", () => {
  const above = named(buildScene(flat()), /^balcony:Loggia:/);
  assert.equal(above.length, 1);
  assert.equal(above[0].bottom, 2750);
  assert.equal(named(buildScene(flat({ apartment: { level: 0 } })), /^balcony:/).length, 0);
});

test("the balcony above shades the one below it, in the model and on the drawing", () => {
  const sunny = (plan, altitude) => {
    const [floor] = sunlitGround(plan, buildScene(plan), { azimuth: 180, altitude });
    const point = { x: 5400, y: 700 };
    const inRing = (ring) => ring.reduce((inside, a, i) => { const b = ring.at(i - 1); return (a.y > point.y) !== (b.y > point.y) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x ? !inside : inside; }, false);
    return !floor.shade.some(inRing);
  };
  assert.equal(sunny(house(), 75), true);
  assert.equal(sunny(flat(), 75), false);
  // A low sun comes in under it.
  assert.equal(sunny(flat(), 30), true);
});

test("the sun comes in at an apartment's windows as at a house's", () => {
  const lit = (plan) => sunPatches(plan, { azimuth: 180, altitude: 35 }).length;
  assert.ok(lit(flat()) > 0);
  assert.equal(lit(flat()), lit(house()));
});

test("a walk starts in the corridor, facing the front door, and goes in through it", () => {
  const scene = buildScene(flat());
  const world = new WalkWorld(scene);
  const start = world.entrance();
  assert.ok(world.inCorridor(start.x, start.y));
  assert.equal(start.x, 5550);
  assert.ok(Math.abs(start.heading + Math.PI / 2) < 1e-9);
  assert.equal(world.standAt(start.x, start.y, 0), 0);
  // All the way in, the walker is in the corridor or in the apartment, never out of doors.
  for (let y = start.y; y > 7000; y -= 25) assert.ok(world.inCorridor(start.x, y) !== !world.outdoors(start.x, y, 0), `at ${y}`);
  const entry = walkEntry(scene, world);
  assert.ok(entry.entry.y < scene.entrances[0].y - 500, JSON.stringify(entry));
  const walked = world.move(start, 0, entry.entry.y - start.y);
  assert.ok(Math.abs(walked.y - entry.entry.y) < 1, JSON.stringify(walked));
});

test("turned or mirrored, the walk starts in the corridor still", () => {
  for (const turn of [[1], [2], [3], [0, true]]) {
    const world = new WalkWorld(buildScene(turned(...turn)));
    const start = world.entrance();
    assert.ok(start && world.inCorridor(start.x, start.y), JSON.stringify(turn));
  }
});

test("nobody walks out of an apartment: the corridor's ends and the balcony's edge stop you, however you walk", () => {
  const world = new WalkWorld(buildScene(flat()));
  const start = world.entrance();
  for (const walking of ["solid", "free"]) {
    world.walking = walking;
    for (const [dx, dy] of [[9000, 0], [-9000, 0], [0, 9000]]) {
      const end = world.move(start, dx, dy);
      assert.ok(world.inCorridor(end.x, end.y), `${walking} ${dx},${dy}: ${end.x},${end.y}`);
    }
    const edge = world.move({ x: 5400, y: 700, z: 0, heading: 0, pitch: 0 }, 0, -9000);
    assert.ok(edge.y > -350 && edge.z === 0, `${walking}: ${edge.x},${edge.y},${edge.z}`);
  }
  assert.equal(world.openGround, undefined);
  assert.equal(world.standAt(5400, -4000, 0), undefined);
});

test("the sides with daylight come first, the widest windows before the others", () => {
  assert.deepEqual(buildScene(flat()).apartment.open, ["BOTTOM"]);
  const corner = flat({ "room:Bedroom": { ...FLAT["plan:Flat"]["room:Bedroom"], "window:Side": { wall: "left", offset: 200, width: 600 } } });
  assert.deepEqual(buildScene(corner).apartment.open, ["BOTTOM", "LEFT"]);
});

const inFrame = (plan, { x, y }) => {
  const [dx, dy] = [x / 1000 - plan.at.x, y / 1000 - plan.at.y];
  const [c, s] = [Math.cos(plan.turn), Math.sin(plan.turn)];
  return { x: dx * c - dy * s, y: dx * s + dy * c };
};

for (const style of ["modern", "art-deco", "country"]) {
  test(`${style}: the city stands clear of the apartment, its corridor and the view from its windows`, () => {
    const levels = [0, 4, 30].map((level) => [`level ${level}`, flat({ apartment: { level } })]);
    const about = [1, 2, 3].map((turns) => [`turned ${turns} times`, turned(turns)]);
    for (const [what, plan] of [...levels, ...about]) {
      const scene = buildScene(plan);
      const { level, bounds, corridors } = scene.apartment;
      const city = cityPlan(scene.apartment, style);
      assert.ok(Math.abs(city.base + level * CITY_STOREY) < 0.2);
      assert.ok(city.buildings.length > 300, `${what}: ${city.buildings.length}`);
      const middle = inFrame(city, { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 });
      assert.ok(Math.hypot(middle.x, middle.y) < 1e-6);
      // No building passes through the flat's rooms or its corridor between its floor and its ceiling.
      const spots = [...scene.apartment.rooms, ...corridors].map((box) => inFrame(city, { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }));
      const eye = 1.6 - city.base;
      const around = (b) => ({ minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minY: b.y - b.d / 2, maxY: b.y + b.d / 2 });
      for (const b of city.buildings) {
        if (b.z < eye && b.z + b.h > eye) for (const spot of spots) assert.ok(!within(spot, around(b)), `${what}: ${JSON.stringify(b)}`);
      }
      // The street runs along the front, and nothing stands in it or before it.
      const front = inFrame(city, { x: plan.terraces[0].bounds.minX / 2 + plan.terraces[0].bounds.maxX / 2, y: (plan.terraces[0].bounds.minY + plan.terraces[0].bounds.maxY) / 2 });
      assert.ok(front.y < 0, `${what}: the loggia is at the front`);
      for (let y = front.y - 2; y > city.street.y - STREET.wide + 0.1; y -= 1) assert.ok(!city.buildings.some((b) => b.seed !== 0 && within({ x: front.x, y }, around(b))), `${what} at ${y}`);
    }
  });
}

test("the city is the same each time, and goes further the higher the apartment is", () => {
  const of = (level) => cityPlan(buildScene(flat({ apartment: { level } })).apartment, "modern");
  assert.deepEqual(of(6), of(6));
  assert.ok(of(60).reach > of(6).reach);
  assert.ok(of(200).buildings.length < 7500, String(of(200).buildings.length));
});
