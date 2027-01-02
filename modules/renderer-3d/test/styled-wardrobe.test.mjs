// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): wardrobes and their doors in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { lowCeilings, lowestOver } from "@plandl/core/geometry";
import { storeyPlan } from "@plandl/core";
import { furnitureParts } from "../dist/styled/furniture.js";
import { partSinks } from "../dist/styled/geometry.js";
import { along, inside, topOf } from "../dist/styled/slope-top.js";
import { StyledFrame } from "../dist/styled/frame.js";
import { flicker } from "./flicker.mjs";
import { styledPieces } from "./flicker-scenes.mjs";
import { axes, example, shape, STYLES, styledScene } from "./styled.mjs";

const wardrobes = styledScene(example("bedroom-furniture")).solids.filter((solid) => solid.wardrobe);

test("a wardrobe's case keeps its shape, and its doors have panels and pulls of each style's own", () => {
  assert.ok(wardrobes.some((solid) => solid.id.includes(":door:")) && wardrobes.some((solid) => !solid.id.includes(":door:")));
  const original = structuredClone(wardrobes);
  for (const solid of wardrobes) {
    const versions = STYLES.map((style) => furnitureParts(solid, style));
    if (!solid.id.includes(":door:")) {
      for (const parts of versions) assert.ok(parts.every((part, index) => part.footprint === solid.parts[index].footprint));
      continue;
    }
    const { width, depth, local } = axes(solid.footprint);
    for (const parts of versions) {
      for (const part of parts) {
        assert.ok(part.top > part.bottom && part.bottom >= solid.bottom && part.top <= solid.top);
        for (const { a, d } of part.footprint.map(local)) {
          assert.ok(a >= -0.001 && a <= width + 0.001 && d >= -0.001 && d <= depth + 25.001, `${solid.id}: ${part.material} at ${a}, ${d}`);
        }
      }
      assert.ok(
        parts.some((part) => part.footprint.some((point) => local(point).d > depth + 20)),
        `${solid.id}: a pull`
      );
    }
    assert.equal(new Set(versions.map(shape)).size, 3);
  }
  assert.deepEqual(wardrobes, original);
});

/** The plan of a wardrobe under a stair, changed: its stair and its wardrobe. */
function underStair(stair = {}, wardrobe = {}) {
  const plan = JSON.parse(example("wardrobe-under-stairs"));
  const ground = plan["plan:House"]["storey:Ground"];
  Object.assign(ground["stair:Stair"], stair);
  Object.assign(ground["room:Alcove"].wardrobe, wardrobe);
  return JSON.stringify(plan);
}
const LOWER = { up: "top", shape: "l", turn: "right" };
/** A wardrobe half under a landing and half under the flight that goes on up from it. */
function underLanding() {
  const plan = JSON.parse(example("wc-under-stairs"));
  const ground = plan["plan:House"]["storey:Ground"];
  delete ground["room:Utility"].merge;
  delete ground["room:Utility"].cabinet;
  delete ground["room:Utility"].sink;
  const store = ground["room:LowStore"];
  store.type = "storage";
  delete store.washer;
  store.wardrobe = { wall: "left", offset: 0, width: 1000 };
  ground["door:Utility-LowStore"] = { between: ["LowStore", "Utility"], width: 700, at: "center", opening: "outward" };
  return JSON.stringify(plan);
}
const PLANS = {
  "under the last flight": underStair(),
  "under a lower one": underStair(LOWER),
  "with its low end cut off at an angle": underStair(LOWER, { angled: "start" }),
  "with its high end cut off at an angle": underStair(LOWER, { angled: "end", width: 2000 }),
  "half under a landing": underLanding()
};
const isLeaf = (solid) => solid.wardrobe && solid.id.includes(":door:");
/** Cut down by the stair, to its slope or level under a landing: a whole leaf is 2024 mm high. */
const isCut = (door) => door.parts.length !== 2 || door.parts[0].form !== undefined || door.top - door.bottom < 2023;

/** A door's own axes, as `axes` has them, for a turned one too, whose rounded corners are not quite square. */
function doorAxes(footprint) {
  const [start, end, , last] = footprint;
  const [u, v] = [end, last].map((point) => ({ x: point.x - start.x, y: point.y - start.y }));
  const [width, depth, across] = [Math.hypot(u.x, u.y), Math.hypot(v.x, v.y), u.x * v.y - u.y * v.x];
  const local = ({ x, y }) => ({ a: (((x - start.x) * v.y - (y - start.y) * v.x) * width) / across, d: ((u.x * (y - start.y) - u.y * (x - start.x)) * depth) / across });
  return { width, depth, local };
}

/** The triangles of parts, mm, each three corners. */
const trianglesOf = (parts) =>
  [...partSinks(parts, 0, 0, 0, 0).values()].flatMap(({ positions }) =>
    Array.from({ length: positions.length / 9 }, (_, t) => [0, 1, 2].map((k) => ({ x: positions[9 * t + 3 * k] * 1000, y: positions[9 * t + 3 * k + 1] * 1000, z: positions[9 * t + 3 * k + 2] * 1000 })))
  );
/** How much of a door's front parts cover, seen from before it, mm²: the faces at their front, added up. */
function frontArea(parts, { local }) {
  return trianglesOf(parts).reduce((sum, corners) => {
    const [p, q, r] = corners.map((point) => ({ ...local(point), z: point.z }));
    if (Math.abs(p.d - q.d) > 0.01 || Math.abs(p.d - r.d) > 0.01 || p.d < 5) return sum;
    return sum + Math.abs((q.a - p.a) * (r.z - p.z) - (r.a - p.a) * (q.z - p.z)) / 2;
  }, 0);
}

for (const [where, source] of Object.entries(PLANS)) {
  const { plan, solids } = styledScene(source);
  const leaves = solids.filter((solid) => isLeaf(solid) && solid.storey === 0);
  const cut = leaves.filter(isCut);
  const ceilings = lowCeilings(storeyPlan(plan, "Ground"));

  test(`a wardrobe ${where}: the doors it cuts have each style's own front, inside the panel's outline and under the stair`, () => {
    assert.ok(cut.length > 0);
    const original = structuredClone(cut);
    const whole = wardrobes.find(isLeaf);
    for (const door of cut) {
      const own = doorAxes(door.footprint);
      const panel = door.parts.slice(0, -1);
      const top = topOf(panel, StyledFrame.of(door.footprint, door.bottom), door.bottom);
      for (const style of STYLES) {
        const parts = furnitureParts(door, style);
        assert.notEqual(parts, door.parts);
        assert.deepEqual(new Set(parts.map(({ material }) => material)), new Set(furnitureParts(whole, style).map(({ material }) => material)), `${door.id}, ${style}: its materials`);
        for (const { x, y, z } of trianglesOf(parts).flat()) {
          const { a, d } = own.local({ x, y });
          assert.ok(a >= -0.1 && a <= own.width + 0.1 && d >= -0.1 && d <= own.depth + 25.1 && z >= door.bottom - 0.01, `${door.id}, ${style}: ${a}, ${d}, ${z}`);
          const high = Math.max(...along(top, Math.max(0, a - 0.2), Math.min(own.width, a + 0.2)).map((point) => point.z));
          assert.ok(z <= door.bottom + high + 0.2, `${door.id}, ${style}: ${z - door.bottom} up at ${a}, where the panel is ${high}`);
          const over = lowestOver(ceilings, [{ x: x - 1, y: y - 1 }, { x: x + 1, y: y - 1 }, { x: x + 1, y: y + 1 }, { x: x - 1, y: y + 1 }]);
          assert.ok(!over || z < over.height, `${door.id}, ${style}: ${z} under a stair ${over?.height} up`);
        }
        // Its back board closes all of the panel.
        const [back] = parts;
        assert.ok(Math.abs(frontArea([back], own) / frontArea(panel, own) - 1) < 0.01, `${door.id}, ${style}: no gap`);
        // The pull is where the handle is.
        const handle = door.parts.at(-1);
        const pull = parts.filter((part) => part.footprint.some((point) => own.local(point).d > own.depth + 15));
        const middle = (Math.min(...pull.map((part) => part.bottom)) + Math.max(...pull.map((part) => part.top))) / 2;
        assert.ok(Math.abs(middle - (handle.top + handle.bottom) / 2) < 0.01, `${door.id}, ${style}: its pull`);
      }
      assert.equal(new Set(STYLES.map((style) => shape(furnitureParts(door, style)))).size, 3);
    }
    // The hinge, the swing and what a click takes hold of are the scene's.
    assert.deepEqual(cut, original);
  });

  test(`a wardrobe ${where}: nothing of it flickers`, () => {
    const own = solids.filter((solid) => solid.wardrobe && solid.storey === 0);
    for (const style of STYLES) assert.deepEqual(flicker(styledPieces(own, style)), [], style);
  });
}

test("beside doors that are cut the whole ones are as any wardrobe's, and the rails of all of them are level", () => {
  const { solids } = styledScene(PLANS["under a lower one"]);
  const leaves = solids.filter(isLeaf);
  const under = leaves.filter(({ storey }) => storey === 0);
  const whole = under.filter((door) => !isCut(door));
  const elsewhere = leaves.find(({ storey }) => storey === 1);
  assert.ok(whole.length > 0);
  const heights = (door, style) => furnitureParts(door, style).map(({ material, bottom, top, form }) => [material, Math.round(10 * (bottom - door.bottom)), Math.round(10 * (top - door.bottom)), form?.shape]);
  for (const door of whole) for (const style of ["modern", "art-deco"]) assert.deepEqual(heights(door, style), heights(elsewhere, style));
  const rails = (door) => furnitureParts(door, "country").filter(({ material, form }) => material === "wood" && !form).map(({ bottom, top }) => [Math.round(bottom - door.bottom), Math.round(top - door.bottom)]);
  const middle = rails(whole[0]).find(([bottom, top]) => bottom > 100 && top < 1000);
  assert.ok(middle);
  for (const door of under) assert.ok(rails(door).some(([bottom, top]) => bottom === middle[0] && top === middle[1]), `${door.id}: ${JSON.stringify(rails(door))}`);
});

test("a line inside a top runs as far from each of its slopes, round its corners and steps", () => {
  const near = (line, points) => {
    assert.equal(line.length, points.length, JSON.stringify(line));
    line.forEach(({ a, z }, k) => assert.ok(Math.abs(a - points[k][0]) < 1e-6 && Math.abs(z - points[k][1]) < 1e-6, JSON.stringify(line)));
  };
  const of = (...points) => points.map(([a, z]) => ({ a, z }));
  near(along(inside(of([0, 1000], [500, 1000]), 50), 50, 450), [[50, 950], [450, 950]]);
  // A slope of 3 in 4 is 50 mm off square to itself, 62.5 mm straight down.
  near(along(inside(of([0, 1000], [400, 1300]), 50), 0, 400), [[0, 937.5], [400, 1237.5]]);
  // Up to a level stretch, and up from one.
  near(along(inside(of([0, 700], [400, 1000], [800, 1000]), 50), 0, 800), [[0, 637.5], [400 + 50 / 3, 950], [800, 950]]);
  near(along(inside(of([0, 700], [400, 700], [800, 1000]), 50), 0, 800), [[0, 650], [400 + 50 / 3, 650], [800, 937.5]]);
  // A step, and a stretch too short to be left any of.
  near(along(inside(of([0, 700], [400, 700], [400, 1000], [800, 1000]), 50), 0, 800), [[0, 650], [450, 650], [450, 950], [800, 950]]);
  near(along(inside(of([0, 1000], [20, 1000], [420, 700]), 50), 50, 400), [[50, 1000 - 30 * 0.75 - 62.5], [400, 652.5]]);
});
