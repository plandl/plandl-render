// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): a sink across a corner in 3D, plain and in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cornerSink } from "@plandl/core/geometry";
import { corners, example, shape, STYLES, styledScene } from "./styled.mjs";
import { furnitureParts } from "../dist/styled/furniture.js";

const { plan, scene, solids } = styledScene(example("corner-sink"));
const sinks = plan.furniture.filter((item) => item.sinkCorner).map((item) => {
  const id = `furniture@${item.location.line}`;
  // From the plan to the piece's own frame, its corner at (0, 0).
  const [corner, end, , , far] = item.outline;
  const local = ({ x, y }) => ({
    a: ((x - corner.x) * (end.x - corner.x) + (y - corner.y) * (end.y - corner.y)) / item.width,
    d: ((x - corner.x) * (far.x - corner.x) + (y - corner.y) * (far.y - corner.y)) / item.depth
  });
  const geometry = cornerSink(item.width, item.depth, "START");
  // How far in front of the front a point is; behind it is less than 0.
  const ahead = (point) => {
    const { a, d } = local(point);
    return (a - geometry.front[0].a) * geometry.facing.a + (d - geometry.front[0].d) * geometry.facing.d;
  };
  return { item, local, ahead, geometry, plain: scene.solids.find((solid) => solid.id === id), styled: solids.find((solid) => solid.id === id) };
});
const area = (points) => Math.abs(points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p.x * q.y - q.x * p.y; }, 0) / 2);
const middle = (points) => ({ x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length });

test("there is one at each end of a wall", () => {
  assert.deepEqual(sinks.map(({ item }) => item.sinkCorner), ["START", "END"]);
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
