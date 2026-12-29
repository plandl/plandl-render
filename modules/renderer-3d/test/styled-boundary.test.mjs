// node --test modules/renderer-3d/test/*.test.mjs (after npm run build) — a plot's fence and gates in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildScene, WalkWorld } from "@plandl/3d";
import { boundary, gateLeaves } from "../dist/styled/boundary.js";
import { example } from "./styled.mjs";
import { resolveAny } from "../../../test/plans.mjs";

const gate = (width) => ({ start: { x: 0, y: 0 }, end: { x: width, y: 0 }, inward: { x: 0, y: 1 }, width });
const solid = { id: "gate@7", kind: "door", material: "door", storey: 0, footprint: [], bottom: 50, top: 1200 };

test("a gate for people has one leaf, a gate for cars two that open inwards together", () => {
  assert.deepEqual(
    gateLeaves(solid, gate(1200)).map(({ id }) => id),
    ["gate@7"]
  );
  const pair = gateLeaves(solid, gate(3600));
  assert.deepEqual(
    pair.map(({ id }) => id),
    ["gate@7:leaf:0", "gate@7:leaf:1"]
  );
  for (const [index, leaf] of pair.entries()) {
    const xs = leaf.parts.flatMap((part) => part.footprint.map((point) => point.x));
    assert.ok(Math.min(...xs) >= index * 1800 && Math.max(...xs) <= (index + 1) * 1800, "each keeps to its half");
    const { pivot, angle } = leaf.hinge;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    leaf.parts.forEach((part, n) =>
      part.footprint.forEach((point, k) => {
        const x = point.x - pivot.x,
          y = point.y - pivot.y;
        const open = leaf.open[n].footprint[k];
        assert.ok(Math.hypot(pivot.x + x * c - y * s - open.x, pivot.y + x * s + y * c - open.y) < 1e-6, "it swings to where it stands open");
        assert.ok(open.y > -100, "inside the fence");
      })
    );
  }
});

test("the fence is low along the road and tall elsewhere, and its gates still let one walk through", () => {
  for (const name of ["plot-and-garden", "sauna-pool-garage"]) {
    const { plan } = resolveAny(example(name));
    const scene = buildScene(plan);
    const before = JSON.stringify(scene);
    const model = boundary(scene, plan);
    assert.equal(JSON.stringify(scene), before, "the plain model is not touched");
    const edges = new Map(plan.plot.edges.map((edge) => [edge.index, edge]));
    plan.plot.fence.forEach((piece, index) => {
      const top = edges.get(piece.edge).beyond === "ROAD" ? 1200 : 1800;
      assert.equal(model.solids.find(({ id }) => id === `fence:${plan.plot.name}:${index}`).top, top);
    });
    const posts = model.solids.filter(({ id }) => id.includes(":post:"));
    assert.equal(new Set(posts.map(({ footprint }) => JSON.stringify(footprint))).size, posts.length, "one post at a corner");
    const world = new WalkWorld(model);
    for (const { start, end, inward } of plan.plot.gates) {
      const x = (start.x + end.x) / 2,
        y = (start.y + end.y) / 2;
      const from = { x: x - inward.x * 900, y: y - inward.y * 900, z: 0, heading: 0, pitch: 0 };
      const to = world.move(from, inward.x * 1800, inward.y * 1800);
      assert.ok(Math.hypot(to.x - x - inward.x * 900, to.y - y - inward.y * 900) < 50, `${name}: through the gate`);
    }
  }
});
