// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): chairs that pull out and cupboards that open.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { chairTravel, furnitureMotion } from "../dist/styled/furniture-motion.js";
import { batches, meshFor } from "../dist/styled/geometry.js";
import { example, STYLES, styledScene } from "./styled.mjs";

const box = (x, y, w, d) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + d },
  { x, y: y + d }
];
const piece = (id, footprint, bottom = 0, top = 880) => ({
  id,
  footprint,
  storey: 0,
  kind: "furniture",
  material: "wood",
  bottom,
  top,
  parts: [{ material: "wood", footprint, bottom, top }]
});
const chair = () => piece("furniture@1:chair:0", box(0, 0, 450, 450));

/** What furniture-motion sees of the look: the meshes, as they are merged for it. */
function drawn(solids, style = "modern", previous) {
  const ghost = new MeshBasicMaterial();
  const library = { get: () => new MeshBasicMaterial() };
  const buckets = batches({ solids }, style, new Set()).map((batch) => ({ ...batch, mesh: meshFor(library, batch.material, batch) }));
  const view = { model: { solids }, buckets, ghost };
  const motion = furnitureMotion(view, previous);
  const pick = (origin, direction) => motion.pick(new Raycaster(new Vector3(...origin), new Vector3(...direction).normalize()));
  return { buckets, ghost, motion, pick, settle: () => motion.animate(performance.now() + 1000) };
}
const positions = (view) => view.buckets.map(({ mesh }) => mesh.geometry.getAttribute("position").array.slice());

test("a chair goes straight back from its table, and stops short of what stands behind it", () => {
  const s = chair();
  const table = piece("furniture@1", box(-500, -800, 1600, 900));
  const wall = { ...piece("wall", box(-100, 675, 800, 100)), kind: "wall" };
  const upstairs = piece("furniture@9", box(-100, 490, 800, 110), 3100, 3900);
  const clear = chairTravel(s, [table, s, upstairs]);
  assert.deepEqual(clear, { dx: 0, dy: 1, distance: 400, aim: 400 });
  const blocked = chairTravel(s, [table, s, wall]);
  assert.ok(blocked.distance > 210 && blocked.distance < 225);
  const turned = (solid) => ({ ...solid, footprint: solid.footprint.map(({ x, y }) => ({ x: 7000 - y, y: 1900 + x })) });
  const across = chairTravel(turned(s), [table, s, wall].map(turned));
  assert.deepEqual([across.dx, across.dy, across.distance], [-1, 0, blocked.distance]);
  assert.equal(chairTravel(s, [piece("furniture@2:chair:0", box(0, 450, 450, 450))]).distance, 0);
});

test("a chair pulled out and pushed in again is exactly where it was", () => {
  const s = chair();
  const view = drawn([s]);
  const rest = positions(view);
  const down = (y) => view.pick([0.23, y, 1.4], [0, 0, -1]);
  const hit = down(0.1);
  assert.equal(hit.label, "Pull chair out");
  hit.click(true);
  assert.equal(view.settle(), false);
  assert.equal(down(0.1), undefined);
  assert.equal(view.motion.transform(s, s.parts[0]).footprint[0].y, 400);
  assert.equal(s.parts[0].footprint[0].y, 0, "the scene is not changed");
  const open = down(0.7);
  assert.equal(open.label, "Push chair in");
  open.click(true);
  view.settle();
  assert.deepEqual(positions(view), rest);
  assert.equal(view.motion.transform(s, s.parts[0]), s.parts[0]);
});

test("each front of a cupboard swings on its own, and stays open in another style", () => {
  const s = { ...piece("furniture@21", box(0, 0, 1200, 600), 0, 900), fitting: "CABINET" };
  s.parts[0] = { ...s.parts[0], material: "stone", bottom: 860 };
  for (const style of STYLES) {
    const view = drawn([s], style);
    const front = ({ pick }, x) => pick([x, 1.5, 0.5], [0, -1, 0]);
    assert.equal(view.motion.items.size, 2);
    const left = front(view, 0.3);
    assert.equal(left.label, "Open cabinet");
    left.click(false);
    const moving = [...view.motion.items.values()].find((item) => item.target);
    const { start } = moving;
    assert.equal(view.motion.animate(start + 235), true);
    assert.ok(moving.amount > 0 && moving.amount < 1);
    assert.equal(view.motion.animate(start + 1000), false);
    assert.equal(front(view, 0.3), undefined);
    assert.equal(front(view, 0.9).label, "Open cabinet");
    const next = drawn([s], style === "country" ? "modern" : "country", view.motion);
    const side = next.pick([-1, 0.9, 0.5], [1, 0, 0]);
    assert.equal(side.label, "Close cabinet");
    side.click(true);
    next.settle();
    assert.equal(front(next, 0.3).label, "Open cabinet");
  }
});

test("furniture that is hidden or cut away cannot be clicked", () => {
  const view = drawn([chair()]);
  const front = () => view.pick([0.24, 1, 0.4], [0, -1, 0]);
  const meshes = view.buckets.map(({ mesh }) => mesh);
  assert.ok(front());
  for (const mesh of meshes) mesh.visible = false;
  assert.equal(front(), undefined);
  for (const mesh of meshes) Object.assign(mesh, { visible: true, material: view.ghost });
  assert.equal(front(), undefined);
});

test("in a whole house the chair that is clicked moves, and nothing else", () => {
  const { solids } = styledScene(example("three-bedroom-house"));
  const view = drawn(solids);
  const items = [...view.motion.items.values()];
  assert.ok(items.some((item) => item.door));
  const rest = positions(view);
  let moved = 0;
  for (const item of items.filter(({ door }) => !door)) {
    const press = () => {
      const { x, y } = item.bounds.getCenter(new Vector3());
      view.pick([x + 0.05, y + 0.05, item.bounds.max.z + 0.2], [0, 0, -1])?.click(true);
      view.settle();
    };
    press();
    if (!item.target) continue;
    moved += 1;
    const now = positions(view);
    view.buckets.forEach(({ mesh }, k) => {
      const own = item.ranges.filter((range) => range.mesh === mesh);
      assert.ok(
        now[k].every((value, i) => value === rest[k][i] || own.some(({ start, end }) => i >= start && i < end)),
        item.key
      );
    });
    press();
  }
  assert.ok(moved > 3);
  assert.deepEqual(positions(view), rest);
});
