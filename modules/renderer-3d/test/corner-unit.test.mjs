// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): a cabinet, a sink and a small basin across a corner in 3D, plain and in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cornerBasin, cornerUnit } from "@plandl/core/geometry";
import { corners, example, shape, STYLES, styledScene } from "./styled.mjs";
import { furnitureParts } from "../dist/styled/furniture.js";

/** The corner units of a plan of ../../../test/plans, each with what it is measured by. */
const unitsOf = ({ plan, scene, solids }) => plan.furniture.filter((item) => item.unitCorner).map((item) => {
  const id = `furniture@${item.location.line}`;
  // From the plan to the piece's own frame, its corner at (0, 0).
  const [corner, end, , , far] = item.outline;
  const local = ({ x, y }) => ({
    a: ((x - corner.x) * (end.x - corner.x) + (y - corner.y) * (end.y - corner.y)) / item.width,
    d: ((x - corner.x) * (far.x - corner.x) + (y - corner.y) * (far.y - corner.y)) / item.depth
  });
  const geometry = cornerUnit(item.width, item.depth, "START");
  // How far in front of the front a point is; behind it is less than 0.
  const ahead = (point) => {
    const { a, d } = local(point);
    return (a - geometry.front[0].a) * geometry.facing.a + (d - geometry.front[0].d) * geometry.facing.d;
  };
  return { item, local, ahead, geometry, plain: scene.solids.find((solid) => solid.id === id), styled: solids.find((solid) => solid.id === id) };
});
const sinks = unitsOf(styledScene(example("corner-sink")));
const house = styledScene(example("corner-units"));
const cabinets = unitsOf(house);
const area = (points) => Math.abs(points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p.x * q.y - q.x * p.y; }, 0) / 2);
const middle = (points) => ({ x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length });

test("there is one at each end of a wall", () => {
  assert.deepEqual(sinks.map(({ item }) => item.unitCorner), ["START", "END"]);
});

test("its worktop is the outline less the bowl, its plinth and carcass set back as those of the units beside it", () => {
  // The scene is in tenths of a millimetre.
  for (const { item, plain, local, ahead, geometry } of sinks) {
    assert.deepEqual(plain.footprint, item.outline, "the solid is the unit's outline, so the floor before it can be walked on");
    const of = (material) => plain.parts.filter((part) => part.material === material);
    const bowl = area(geometry.bowl.map(({ a, d }) => ({ x: a, y: d })));
    assert.ok(Math.abs(of("stone").reduce((sum, part) => sum + area(part.footprint), 0) - (area(item.outline) - bowl)) < 200);
    const [plinth] = of("dark");
    for (const [parts, back, gap] of [[[plinth], 60, 0], [of("lacquer"), 20, 2], [of("stone"), 0, 0]]) {
      const points = parts.flatMap((part) => part.footprint);
      const reach = points.map(local);
      // Its front turns short of its ends, but on the front's own line.
      const between = back === 0 ? points : points.filter((point) => local(point).a < item.width - gap - 1 && local(point).d < item.depth - gap - 1);
      assert.ok(Math.abs(Math.max(...between.map(ahead)) + back) < 0.15, "its front");
      // At its ends it is as deep as the unit there, 600 mm less the same setback.
      const at = (axis, other, size) => Math.max(...reach.filter((point) => Math.abs(point[axis] - size + gap) < 0.15).map((point) => point[other]));
      assert.ok(Math.abs(at("a", "d", item.width) - 600 + back) < 0.15);
      assert.ok(Math.abs(at("d", "a", item.depth) - 600 + back) < 0.15);
    }
  }
});

test("the tap stands in the corner behind the bowl, and reaches over it", () => {
  for (const { plain, ahead, geometry } of sinks) {
    const [column, spout] = plain.parts.slice(-2);
    const front = geometry.bowl.map(({ a, d }) => (a - geometry.front[0].a) * geometry.facing.a + (d - geometry.front[0].d) * geometry.facing.d);
    const back = Math.min(...front);
    assert.ok(Math.max(...column.footprint.map(ahead)) < back);
    const reach = Math.max(...spout.footprint.map(ahead));
    assert.ok(reach > back + 50 && reach < Math.max(...front));
  }
});

test("each style gives it one door across its front and its own tap, over the bowl's middle", () => {
  const shapes = [new Set(), new Set()];
  for (const style of STYLES) {
    sinks.forEach(({ item, styled, plain, local, ahead, geometry }, index) => {
      const parts = furnitureParts(styled, style);
      shapes[index].add(shape(parts));
      assert.ok(corners(styled, style).length > 0);
      const door = parts.filter((part) => part.cabinetDoor);
      assert.equal(new Set(door.map((part) => part.cabinetDoor.hinge)).size, 1);
      for (const part of door) for (const point of part.footprint) assert.ok(ahead(point) > -25 && ahead(point) < 40, `${style}: on the front`);
      // It opens into the room: a point at its free edge comes out in front.
      const { hinge, angle } = door[0].cabinetDoor;
      const free = door[0].footprint.reduce((best, point) => (Math.hypot(point.x - hinge.x, point.y - hinge.y) > Math.hypot(best.x - hinge.x, best.y - hinge.y) ? point : best));
      const [dx, dy] = [free.x - hinge.x, free.y - hinge.y];
      assert.ok(ahead({ x: hinge.x + dx * Math.cos(angle) - dy * Math.sin(angle), y: hinge.y + dx * Math.sin(angle) + dy * Math.cos(angle) }) > 150);
      const end = parts.find((part) => part.form?.shape === "hose").form.knots.at(-1);
      const over = middle(geometry.bowl.map(({ a, d }) => ({ x: a, y: d })));
      assert.ok(Math.hypot(local(end).a - over.x, local(end).d - over.y) < 1e-6);
      const stone = (list) => list.filter((part) => part.material === "stone" && part.top === styled.top);
      assert.deepEqual(stone(parts), stone(plain.parts), "the worktop is the scene's");
      // Nothing but the door's handle stands out of the unit.
      for (const part of parts.filter((other) => !other.cabinetDoor)) {
        for (const point of part.footprint) {
          const { a, d } = local(point);
          assert.ok(a > -1e-6 && d > -1e-6 && a < item.width + 1e-6 && d < item.depth + 1e-6 && ahead(point) < 1e-6, `${style}: ${part.material}`);
        }
      }
    });
  }
  assert.deepEqual(shapes.map((set) => set.size), [3, 3]);
});

test("a corner cabinet is that unit with a whole worktop, and one door on a shelf with dishes", () => {
  assert.deepEqual(cabinets.map(({ item }) => [item.type, item.unitCorner]), [["CABINET", "START"], ["CABINET", "END"]]);
  for (const { item, plain, styled, ahead, local } of cabinets) {
    assert.deepEqual(plain.footprint, item.outline);
    const [stone, ...others] = plain.parts.filter((part) => part.material === "stone");
    assert.equal(others.length, 0);
    assert.ok(Math.abs(area(stone.footprint) - area(item.outline)) < 1);
    const shapes = new Set();
    for (const style of STYLES) {
      const parts = furnitureParts(styled, style);
      shapes.add(shape(parts));
      assert.ok(corners(styled, style).length > 0);
      assert.equal(new Set(parts.filter((part) => part.cabinetDoor).map((part) => part.cabinetDoor.hinge)).size, 1);
      assert.ok(!parts.some((part) => part.form?.shape === "hose"), "no tap");
      for (const part of parts.filter((other) => !other.cabinetDoor)) {
        for (const point of part.footprint) {
          const { a, d } = local(point);
          assert.ok(a > -1e-6 && d > -1e-6 && a < item.width + 1e-6 && d < item.depth + 1e-6 && ahead(point) < 1e-6, `${style}: ${part.material}`);
        }
      }
      // The dishes stand behind the door, not in it.
      const dishes = parts.filter((part) => part.material === "sanitary" && !part.cabinetDoor);
      assert.ok(dishes.length >= 5);
      for (const part of dishes) for (const point of part.footprint) assert.ok(ahead(point) < -40);
    }
    assert.equal(shapes.size, 3);
  }
});

test("a corner basin hangs in its corner: a rim round an oval bowl, nothing past its outline and nothing on the floor", () => {
  const basins = house.plan.furniture.filter((item) => item.type === "SINK" && item.corner);
  assert.deepEqual(basins.map(({ corner }) => corner), [{ shape: "QUADRANT", at: "START" }, { shape: "PENTAGON", at: "END" }]);
  for (const item of basins) {
    const id = `furniture@${item.location.line}`;
    const plain = house.scene.solids.find((solid) => solid.id === id);
    const { bowl, tap } = cornerBasin(item.width, item.depth, item.corner.shape, item.corner.at);
    const rim = plain.parts.filter((part) => part.material === "sanitary" && part.top === plain.top);
    const round = Math.PI * bowl.rx * bowl.ry;
    assert.ok(Math.abs(rim.reduce((sum, part) => sum + area(part.footprint), 0) - (area(item.outline) - round)) < round * 0.05);
    assert.ok(Math.min(...plain.parts.map((part) => part.bottom)) > plain.bottom + 400, "the floor under it is free");
    // The bowl keeps a rim on every side, and the tap stands on it.
    const [corner, end, ...rest] = item.outline;
    const far = rest.at(-1);
    const local = ({ x, y }) => ({ a: ((x - corner.x) * (end.x - corner.x) + (y - corner.y) * (end.y - corner.y)) / item.width, d: ((x - corner.x) * (far.x - corner.x) + (y - corner.y) * (far.y - corner.y)) / item.depth });
    const outline = item.outline.map(local);
    const inside = ({ a, d }, by) => outline.every((p, i) => { const q = outline[(i + 1) % outline.length]; return ((q.a - p.a) * (d - p.d) - (q.d - p.d) * (a - p.a)) / Math.hypot(q.a - p.a, q.d - p.d) > by; });
    const edge = rim.map((part) => local(part.footprint[2]));
    for (const point of edge) assert.ok(inside(point, 20), JSON.stringify(point));
    assert.ok(inside(tap, 20) && Math.min(...edge.map((point) => Math.hypot(point.a - tap.a, point.d - tap.d))) > 25);
    for (const part of plain.parts) for (const point of part.footprint) if (part.form?.shape !== "loft") assert.ok(inside(local(point), -0.2), part.material);
    const styled = house.solids.find((solid) => solid.id === id);
    const taps = STYLES.map((style) => { assert.ok(corners(styled, style).length > 0); return shape(furnitureParts(styled, style)); });
    assert.equal(new Set(taps).size, 3, "each style has a tap of its own");
  }
});
