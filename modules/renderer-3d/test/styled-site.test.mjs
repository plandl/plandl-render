// node --test modules/renderer-3d/test/styled-site.test.mjs (after npm run build): a plot's plan laid out as one, and
// the notes the styles draw by.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { area, SLAB_THICKNESS } from "@plandl/core/geometry";
import { buildScene } from "@plandl/3d";
import { fenceParts } from "../dist/styled/garden.js";
import { siteFeatures } from "../dist/styled/site-features.js";
import { sitePlan } from "../dist/styled/site-plan.js";
import { resolveAny } from "../../../test/plans.mjs";

function example(name) {
  const { plan: raw } = resolveAny(readFileSync(`test/plans/${name}.plandl.json`, "utf8"));
  const scene = buildScene(raw);
  const plan = sitePlan(raw, scene);
  return { raw, scene, plan, model: siteFeatures(scene, plan) };
}

test("a plot's plan has its buildings' rooms and furniture, named as the scene names them, where they stand", () => {
  const { raw, scene, plan } = example("sauna-pool-garage");
  assert.equal(raw.rooms.length, 0);
  assert.ok(plan.rooms.length > 0);
  assert.ok(plan.rooms.every((room) => room.name.startsWith(room.prefix) && plan.walls.some((wall) => wall.rooms.includes(room.name))));
  const solids = new Map(scene.solids.map((solid) => [solid.id, solid]));
  let found = 0;
  for (const item of plan.furniture.filter((f) => f.prefix)) {
    const solid = solids.get(`${item.prefix}furniture@${item.location.line}`);
    if (!solid) continue;
    assert.equal(solid.storey, item.levelIndex);
    const room = plan.rooms.find((r) => r.name === item.room);
    if (!room) continue;
    const x = solid.footprint.reduce((sum, p) => sum + p.x, 0) / solid.footprint.length,
      y = solid.footprint.reduce((sum, p) => sum + p.y, 0) / solid.footprint.length;
    assert.ok(x > room.bounds.minX && x < room.bounds.maxX && y > room.bounds.minY && y < room.bounds.maxY, solid.id);
    found += 1;
  }
  assert.ok(found > 5);
  const { raw: lone, plan: same } = example("two-storey");
  assert.equal(same, lone, "a plan that is no plot is left alone");
});

test("the faces of a building's outer walls that look outdoors are found on a plot too", () => {
  const { model } = example("sauna-pool-garage");
  const walls = model.solids.filter((solid) => solid.id.includes("/") && solid.outdoors?.length);
  assert.ok(walls.length > 0);
  for (const wall of walls) {
    const middles = wall.footprint.map((a, i) => {
      const b = wall.footprint[(i + 1) % wall.footprint.length];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    });
    assert.ok(
      wall.outdoors.every((p) => middles.some((mid) => Math.hypot(p.x - mid.x, p.y - mid.y) < 1)),
      wall.id
    );
  }
});

test("furniture is marked for the style's own shape of it, and the scene is not changed", () => {
  const { scene, model } = example("outdoor-furniture");
  assert.ok(model.solids.some((solid) => solid.lounger));
  assert.ok(model.solids.some((solid) => solid.bench));
  assert.ok(scene.solids.every((solid) => solid.lounger === undefined && solid.bench === undefined));
  const kitchen = example("kitchen-furniture")
    .model.solids.map((solid) => solid.kitchen)
    .filter(Boolean);
  for (const type of ["OVEN", "COOKTOP", "HOOD", "SINK"]) assert.ok(kitchen.includes(type), type);
});

test("a floor under a kitchen and another room is tiled in the kitchen alone, with none of it lost", () => {
  const { model } = example("open-plan");
  const floors = model.solids.filter((solid) => solid.regions);
  assert.ok(floors.length > 0);
  const total = (pieces) => pieces.reduce((sum, piece) => sum + area(piece), 0);
  for (const { id, footprint, regions } of floors) {
    assert.ok(regions.tiles.length > 0);
    assert.ok(Math.abs(total(regions.wood) + total(regions.tiles) - area(footprint)) < 1, id);
  }
});

test("a chimney goes on down through a floor that is open under it", () => {
  const { scene, model } = example("three-storey-house");
  const before = new Map(scene.solids.map((solid) => [solid.id, solid]));
  const lowered = model.solids.filter((solid) => solid.bottom < before.get(solid.id)?.bottom);
  assert.ok(lowered.length > 0);
  for (const solid of lowered) {
    assert.equal(before.get(solid.id).bottom - solid.bottom, SLAB_THICKNESS);
    assert.ok(
      model.solids.some((under) => under.storey === solid.storey - 1 && under.top === solid.bottom && under.kind === solid.kind),
      solid.id
    );
  }
});

test("a fence's rails and pickets keep to its piece, so its gates stay clear", () => {
  const { model } = example("plot-and-garden");
  const pieces = model.solids.filter((solid) => solid.id.startsWith("fence:") && !solid.id.includes(":post:") && solid.footprint.length === 4);
  assert.ok(pieces.length > 0);
  for (const piece of pieces) {
    const [a, b, c] = piece.footprint;
    const [from, to] = Math.hypot(b.x - a.x, b.y - a.y) > Math.hypot(c.x - b.x, c.y - b.y) ? [a, b] : [b, c];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    for (const style of ["modern", "art-deco", "country"]) {
      const parts = fenceParts(piece, style);
      assert.ok(parts.length > 1);
      for (const part of parts) {
        assert.ok(part.top <= piece.top && part.top > part.bottom);
        for (const p of part.footprint) {
          const along = ((p.x - from.x) * (to.x - from.x) + (p.y - from.y) * (to.y - from.y)) / length;
          assert.ok(along > -0.01 && along < length + 0.01, `${style} ${piece.id}: ${along} of ${length}`);
        }
      }
    }
  }
});
