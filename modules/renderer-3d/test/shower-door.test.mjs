// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): a shower's doors, which a click opens.
import assert from "node:assert/strict";
import { test } from "node:test";
import { doorGroup, opensForWalkers } from "@plandl/3d";
import { furnitureParts as plainParts } from "../dist/furniture.js";
import { furnitureParts } from "../dist/styled/furniture.js";
import { axes, corners, example, oneRoom, STYLES, styledScene } from "./styled.mjs";

const bathroom = (shower, more = {}) => oneRoom({ shower: { wall: "top", offset: 2000, width: 900, ...shower }, "door:Entry": { wall: "bottom", offset: 200, width: 800 }, ...more }, "bathroom");
const built = (shower, more) => {
  const { plan, scene, solids } = styledScene(bathroom(shower, more));
  const item = plan.furniture.find(({ type }) => type === "SHOWER");
  const id = `furniture@${item.location.line}`;
  const own = (list) => list.filter((solid) => solid.id.startsWith(`${id}:door:`));
  return { item, scene, body: scene.solids.find((solid) => solid.id === id), doors: own(scene.solids), styled: own(solids), styledBody: solids.find((solid) => solid.id === id) };
};
const degrees = (radians) => Math.round((radians * 180) / Math.PI);
const glass = (parts) => parts.filter(({ material }) => material === "glass" || material === "shower-glass");
const middle = (points, key) => points.reduce((sum, point) => sum + point[key], 0) / points.length;

test("every shape's doors open on a click, and stand shut until then", () => {
  for (const [shape, count] of [[undefined, 1], ["pentagon", 1], ["quadrant", 2], ["corner_entry", 2], ["walk_in", 0]]) {
    for (const corner of shape && shape !== "walk_in" ? ["start", "end"] : [undefined]) {
      const { doors } = built({ width: 900, depth: 900, ...(shape ? { shape } : {}), ...(corner ? { corner, offset: corner === "start" ? 0 : 5000 } : {}), ...(shape === "walk_in" ? { width: 1400, entry: "end" } : {}) });
      assert.equal(doors.length, count, `${shape} ${corner}`);
      for (const door of doors) {
        assert.ok(door.open && door.grip && (door.hinge || door.slide), shape);
        assert.ok(!door.id.includes("~"));
        assert.equal(opensForWalkers(door), false);
        assert.match(doorGroup(door), /^furniture@\d+$/, "its doors open together");
        const [shut, open] = [door.parts, door.open].map((parts) => glass(parts).map(({ footprint }) => ({ x: middle(footprint, "x"), y: middle(footprint, "y") }))[0]);
        assert.ok(Math.hypot(shut.x - open.x, shut.y - open.y) > 150, `${shape} moves`);
      }
    }
  }
});

test("a hinged door hangs on the wall beside it, or else where it opens furthest", () => {
  // In a corner: on the side wall, whose face stops its handle a little short of square.
  for (const [offset, x] of [[0, 50], [5000, 5950]]) {
    const [door] = built({ offset }).doors;
    assert.ok(Math.abs(door.hinge.pivot.x - x) < 60, `${offset}: ${door.hinge.pivot.x}`);
    const angle = Math.abs(degrees(door.hinge.angle));
    assert.ok(angle >= 75 && angle < 90, `${angle}`);
  }
  // In the middle of a wall nothing stops it.
  assert.equal(Math.abs(degrees(built({}).doors[0].hinge.angle)), 90);
  // A basin beside one end: it hangs at the other.
  const beside = built({}, { sink: { wall: "top", offset: 1300, width: 600, depth: 500 }, washer: { wall: "top", offset: 3000, width: 600 } });
  assert.ok(Math.abs(degrees(beside.doors[0].hinge.angle)) >= 75);
});

test("a door with no room outside turns in over the tray", () => {
  const { item, doors: [door] } = built({ offset: 0 }, { "bathtub": { wall: "left", offset: 3280, width: 1700, depth: 900 } });
  const { local } = axes(item.footprint);
  const depths = glass(door.open)[0].footprint.map(local).map(({ d }) => d);
  assert.ok(Math.max(...depths) < item.depth && Math.min(...depths) < item.depth - 300, `${depths}`);
});

test("a wide front has a fixed pane beside its door, and one with a partition along it no glass there", () => {
  assert.equal(glass(built({ width: 1500 }).body.parts).length, 2, "the fixed pane and the side");
  assert.equal(glass(built({}).body.parts).length, 1, "the side");
  const [door] = built({ width: 1500 }).doors;
  const pane = axes(glass(door.parts)[0].footprint);
  assert.ok(Math.abs(pane.width - 892) < 1, `${pane.width}`);
});

test("sliding doors stay over their tray, shut and open, and leave a way in", () => {
  for (const shape of ["quadrant", "corner_entry"]) {
    for (const size of [800, 900, 1000]) {
      const { item, doors } = built({ width: size, depth: size, shape, corner: "start", offset: 0 });
      const { local } = axes(item.footprint);
      for (const parts of doors.flatMap((door) => [door.parts, door.open])) {
        for (const { a, d } of parts.flatMap(({ footprint }) => footprint).map(local)) assert.ok(a > -1 && a < size + 1 && d > -1 && d < size + 1, `${shape} ${size}: ${a}, ${d}`);
      }
      // The gap between the two open doors' nearest panes.
      const [one, other] = doors.map((door) => glass(door.open).flatMap(({ footprint }) => footprint));
      const gap = Math.min(...one.flatMap((p) => other.map((q) => Math.hypot(p.x - q.x, p.y - q.y))));
      assert.ok(gap > (shape === "quadrant" ? 300 : 480), `${shape} ${size}: ${gap}`);
    }
  }
});

test("each style draws the doors with their handles, and none on the glass that is fixed", () => {
  for (const [shower, facets] of [[{ width: 1500 }, 1], [{ shape: "pentagon", corner: "start", offset: 0, depth: 900 }, 1], [{ shape: "quadrant", corner: "end", offset: 5000, depth: 900 }, 1], [{ shape: "corner_entry", corner: "start", offset: 0, depth: 900 }, 1]]) {
    const { styled, styledBody } = built(shower);
    assert.ok(styled.length > 0);
    const atHand = ({ bottom, top }) => bottom > 850 && top < 1260;
    for (const style of STYLES) {
      for (const door of styled) {
        const parts = furnitureParts(door, style);
        assert.equal(glass(parts).length, facets, `${shower.shape} ${style}`);
        assert.ok(parts.some(atHand), `${shower.shape} ${style}: a handle`);
        assert.ok(corners({ ...door, open: undefined }, style).length > 0);
      }
      // The fittings at that height are on the supply wall, not on the glass.
      const { local } = axes(styledBody.parts[0].footprint.length > 4 ? [0, 1, 2, styledBody.parts[0].footprint.length - 1].map((k) => styledBody.parts[0].footprint[k]) : styledBody.parts[0].footprint);
      const onGlass = furnitureParts(styledBody, style).filter((part) => atHand(part) && part.footprint.every((point) => local(point).d > 500));
      assert.deepEqual(onGlass, [], `${shower.shape} ${style}`);
    }
  }
});

test("a hinge the plan names is where the door hangs", () => {
  // As PlanDL 1.1's compiler gives it; the one these tests run with has no such word yet.
  const { item } = built({ width: 1500 });
  const [start, end, , last] = item.footprint;
  const inward = { x: (last.x - start.x) / item.depth, y: (last.y - start.y) / item.depth };
  const along = { x: (end.x - start.x) / item.width, y: (end.y - start.y) / item.width };
  const door = { at: "END", hinge: { x: end.x + inward.x * item.depth, y: end.y + inward.y * item.depth }, closed: { x: -along.x, y: -along.y }, open: { x: -inward.x, y: -inward.y }, width: 900 };
  const { main, doors } = plainParts({ ...item, door }, 0);
  assert.equal(doors.length, 1);
  assert.equal(doors[0].instead, undefined);
  assert.deepEqual(doors[0].hinge.pivot, door.hinge);
  assert.equal(glass(main).length, 3, "both its sides and the fixed pane");
});

test("the example with every shape has doors on all but the walk-in", () => {
  const { plan, scene } = styledScene(example("shower-shapes"));
  for (const item of plan.furniture.filter(({ type }) => type === "SHOWER")) {
    const doors = scene.solids.filter(({ id, open }) => open && id.startsWith(`furniture@${item.location.line}:door:`));
    assert.equal(doors.length, { WALK_IN: 0, QUADRANT: 2, CORNER_ENTRY: 2 }[item.enclosure?.shape] ?? 1, item.enclosure?.shape);
  }
});
