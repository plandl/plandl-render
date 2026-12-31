// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the furniture without a file of its own for its
// tests has a shape in each style, not only a colour: cupboards, coats and shoes, televisions, chairs, beds.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LOOKS } from "../dist/styled/catalog.js";
import { furnitureParts } from "../dist/styled/furniture.js";
import { axes, corners, example, shape, STYLES, styledScene } from "./styled.mjs";

const solidsOf = (name) => styledScene(example(name)).solids;
const kitchen = solidsOf("kitchen-furniture");

// A table's outline and legs are the scene's; a wardrobe's fronts are solids of their own (styled-wardrobe.test.mjs), a
// sauna's benches keep their tiers, and what is outdoors is not furniture of the styles.
const SAME = new Set(["TREE", "BUSH", "FLOWERS", "BARBECUE", "POOL", "CAR", "trunk", "TABLE", "WARDROBE"]);

test("a piece of furniture has a shape of its own in each style, and what belongs to another piece too", () => {
  const seen = new Set();
  const plans = [
    "bedroom-furniture",
    "hall-furniture",
    "living-room-furniture",
    "bathroom-furniture",
    "basement-garage",
    "sauna-pool-garage",
    "indoor-plants"
  ];
  for (const solid of [...kitchen, ...plans.flatMap(solidsOf)]) {
    if (solid.kind !== "furniture" || !solid.parts?.length) continue;
    const type = solid.fitting ?? solid.id.split(":")[1];
    if (!type || SAME.has(type) || (type === "BENCH" && !solid.bench)) continue;
    seen.add(type);
    const original = structuredClone(solid);
    const shapes = STYLES.map((style) => {
      const parts = furnitureParts(solid, style);
      for (const part of parts) {
        assert.ok(part.top > part.bottom && Object.hasOwn(LOOKS, part.material), `${type}: ${part.material}`);
        assert.ok(part.footprint.length >= 3 && part.footprint.every(({ x, y }) => Number.isFinite(x + y)), type);
      }
      // A door is drawn on its own, by the viewer: here as it stands shut.
      assert.ok(corners({ ...solid, open: undefined }, style).length > 0);
      return shape(parts);
    });
    assert.equal(new Set(shapes).size, 3, `${type} ${solid.id}`);
    assert.deepEqual(solid, original);
  }
  const expected = ["CABINET", "WALL_CABINET", "ISLAND", "DISHWASHER", "FRIDGE", "HEATER", "PLANTER", "TV_STAND", "SHOE_BENCH", "HOOKS", "MIRROR"];
  for (const type of [...expected, "COT", "BIDET", "BED", "SOFA", "ARMCHAIR", "chair", "nightstand", "bench", "wing"])
    assert.ok(seen.has(type), type);
});

test("a cupboard's fronts open into the room, and its worktop stays", () => {
  const cabinets = [...kitchen, ...solidsOf("sauna-pool-garage"), ...solidsOf("diagonal-walls"), ...solidsOf("townhouse")].filter((solid) =>
    ["CABINET", "WALL_CABINET"].includes(solid.fitting)
  );
  assert.ok(cabinets.some((solid) => solid.underSink));
  assert.ok(cabinets.some((solid) => solid.id.includes("/")));
  for (const solid of cabinets) {
    const [a, , , d] = solid.footprint;
    let hinges;
    for (const style of STYLES) {
      const parts = furnitureParts(solid, style);
      assert.deepEqual(
        parts.filter((part) => part.material === "stone" && part.top === solid.top),
        solid.parts.filter((part) => part.material === "stone")
      );
      const doors = [...new Set(parts.map((part) => part.cabinetDoor).filter(Boolean))];
      assert.ok(doors.length > 0);
      // The same in every style, so one left open stays open from one style to the next.
      if (hinges) assert.deepEqual(doors, hinges);
      hinges = doors;
      for (const door of doors) {
        const front = parts.filter((part) => part.cabinetDoor === door);
        assert.ok(front.length > 1);
        const { hinge, angle } = door;
        const [p, , q] = front[0].footprint;
        const x = (p.x + q.x) / 2 - hinge.x,
          y = (p.y + q.y) / 2 - hinge.y;
        const open = { x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) };
        assert.ok(open.x * (d.x - a.x) + open.y * (d.y - a.y) > 0, solid.id);
      }
    }
  }
});

test("coats, hangers and shoes keep inside the hooks and the bench", () => {
  const pieces = solidsOf("hall-furniture").filter((solid) => ["SHOE_BENCH", "HOOKS"].includes(solid.fitting));
  assert.equal(new Set(pieces.map((solid) => solid.fitting)).size, 2);
  for (const solid of pieces) {
    const { width, depth, local } = axes(solid.footprint);
    for (const style of STYLES) {
      const parts = furnitureParts(solid, style);
      const lofts = parts.filter((part) => part.form?.shape === "loft").length;
      if (solid.fitting === "HOOKS") assert.ok(lofts > 0 && parts.some((part) => part.form?.shape === "hose"));
      // A sole, a welt and an upper to each shoe.
      else assert.equal(lofts, solid.parts.filter((part) => part.form?.radius === 30).length * 3);
      for (const part of parts) {
        assert.ok(part.top <= solid.top && part.bottom >= solid.bottom);
        for (const { a, d } of part.footprint.map(local)) {
          assert.ok(a >= -0.01 && a <= width + 0.01 && d >= -0.01 && d <= depth + 0.01, `${solid.fitting} ${style} ${part.material}`);
        }
      }
    }
  }
});

test("the same television stands on a cabinet of each style", () => {
  const stand = solidsOf("living-room-furniture").find((solid) => solid.fitting === "TV_STAND");
  const drawn = STYLES.map((style) => furnitureParts(stand, style));
  const [first, ...others] = drawn.map((parts) => parts.filter((part) => part.bottom >= stand.top));
  assert.ok(first.length > 10);
  for (const set of others) assert.deepEqual(set, first);
  assert.equal(new Set(drawn.map((parts) => shape(parts.filter((part) => part.bottom < stand.top)))).size, 3);
});
