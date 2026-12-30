// node --test modules/renderer-3d/test/styled-trim.test.mjs (after npm run build): the styles' trim inside the rooms and
// round the windows outside.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { openingHeights, windowGlass } from "@plandl/core/geometry";
import { Box2, Matrix4, MeshBasicMaterial, Vector3 } from "three";
import { buildScene } from "@plandl/3d";
import { STYLES } from "../dist/styles.js";
import { elevations, exteriorWindows, reveals } from "../dist/styled/details.js";
import { interior, wallRuns } from "../dist/styled/interior.js";
import { lightingUniforms } from "../dist/styled/lighting.js";
import { ornaments } from "../dist/styled/ornaments.js";
import { siteFeatures } from "../dist/styled/site-features.js";
import { sitePlan } from "../dist/styled/site-plan.js";
import { resolveAny } from "../../../test/plans.mjs";

const NAMES = STYLES.filter((style) => style !== "off");

function styled(source) {
  const { plan: raw } = resolveAny(source);
  const scene = buildScene(raw);
  const plan = sitePlan(raw, scene);
  return { plan, model: siteFeatures(scene, plan) };
}
const example = (name) => styled(readFileSync(`test/plans/${name}.plandl.json`, "utf8"));

/** Every test plan that is whole in its own file. */
function* examples() {
  for (const file of readdirSync("test/plans").filter((name) => name.endsWith(".plandl.json"))) {
    const text = readFileSync(`test/plans/${file}`, "utf8");
    if (resolveAny(text).plan.diagnostics.some((d) => d.severity === "error")) continue;
    yield [file, styled(text)];
  }
}

test("a window's casing stands on the wall's outer face, with a sill unless it reaches the floor", () => {
  let checked = 0;
  for (const [file, { plan, model }] of examples()) {
    const windows = exteriorWindows(plan, model).filter((window) => !window.combined);
    const casing = reveals(windows, new MeshBasicMaterial());
    const placed = new Matrix4();
    let index = 0;
    for (const window of windows) {
      const where = `${file} ${window.id}`;
      const opening = plan.openings.find((o) => `${o.prefix ?? ""}window@${o.location.line}` === window.id.replace(/~\d+$/, ""));
      assert.equal(window.tall, !!opening.tall, where);
      const face = window.point(0, window.face),
        out = window.point(0, window.face + 1);
      for (let bar = 0; bar < (opening.tall ? 3 : 4); bar += 1) {
        casing.getMatrixAt(index, placed);
        index += 1;
        assert.equal(new Vector3(0, 0, -0.5).applyMatrix4(placed).z < window.z - 0.00001, bar === 3, `${where}: only a sill is under the glass`);
        // The bar's own +Y points into the building.
        const back = new Vector3(0, 0.5, 0).applyMatrix4(placed);
        const offset = (back.x - face.x) * (out.x - face.x) + (back.y - face.y) * (out.y - face.y);
        assert.ok(Math.abs(offset) < 0.00001, `${where}: its back is ${offset} m off the face`);
      }
      checked += 1;
    }
    assert.equal(casing.count, index, file);
  }
  assert.ok(checked > 100);
});

test("the trim inside leaves each window's glass clear, at the height the plan gives it", () => {
  let checked = 0;
  for (const [file, { plan, model }] of examples()) {
    // The scene of a plot has no storey for its buildings' basements, whose openings are then taken for the floor above's.
    if (plan.rooms.some((room) => room.levelIndex < 0)) continue;
    const runs = wallRuns(plan, model);
    for (const o of plan.openings) {
      if (o.type !== "WINDOW" || o.doors) continue;
      const [axis, across] = o.start.x === o.end.x ? ["y", "x"] : ["x", "y"];
      const a = Math.min(o.start[axis], o.end[axis]),
        b = Math.max(o.start[axis], o.end[axis]);
      for (const { room, storey, vertical, face, holes } of runs) {
        const hole = holes.find((h) => h.a === a && h.b === b);
        if (!hole || o.room !== room.name || vertical !== (axis === "y") || Math.abs(face - o.start[across]) > 500) continue;
        const level = model.storeys[storey];
        checked += 1;
        if (hole.raked) {
          // The head of an attic's gable window slopes with the roof: only its sill is the plan's.
          assert.ok(hole.head > hole.sill + 300, `${file} ${room.name}`);
          continue;
        }
        assert.deepEqual(hole, { a, b, ...windowGlass(o, openingHeights(room.roomHeight ?? level.height, level.basement)) }, `${file} ${room.name}`);
        assert.equal(holes.filter((h) => h.a < b && h.b > a).length, 1, `${file} ${room.name}: one casing an opening`);
      }
    }
  }
  assert.ok(checked > 100);
});

test("wall runs join the cells of a wall, stop at the walls across them and leave the way between merged rooms open", () => {
  const { plan, model } = styled(
    JSON.stringify({
      version: "1.0",
      "plan:House": {
        grid: { lines_x: [4000, 8000], lines_y: [3000, 6000] },
        "room:Living": { type: "living", merge: ["Dining"], x: [0, 1], y: [0, 2], window: { wall: "left", offset: 1000, width: 1500 } },
        "room:Dining": { type: "dining", x: [1, 2], y: [0, 1] },
        "room:Hall": { type: "circulation", x: [1, 2], y: [1, 2], door: { wall: "left", offset: 1000, width: 900 } }
      }
    })
  );
  const living = wallRuns(plan, model).filter((run) => run.room.name === "Living");
  assert.equal(living.length, 4);
  const left = living.find((run) => run.vertical && run.sign === 1);
  const right = living.find((run) => run.vertical && run.sign === -1);
  assert.ok(left.start > 0 && left.end < 6000, "inside the outer walls");
  assert.ok(left.end - left.start > 5000, "one run over two cells");
  assert.equal(left.holes.length, 1);
  assert.ok(left.holes[0].sill > 0);
  assert.ok(right.start >= 3000, "none along the open side to the dining room");
  assert.equal(right.holes.length, 1);
  assert.equal(right.holes[0].b - right.holes[0].a, 900);
  assert.deepEqual([right.holes[0].sill, right.holes[0].head], [0, 2100]);
});

test("window sills are cut away over worktops level with them", () => {
  for (const name of ["kitchen-furniture", "corner-sink"]) {
    const { plan, model } = example(name);
    const tops = model.solids
      .filter((solid) => solid.kind === "furniture")
      .flatMap((solid) => solid.parts ?? [])
      .filter((part) => part.material === "stone")
      .map((part) => ({ z: part.top, bounds: new Box2().setFromPoints(part.footprint) }));
    assert.ok(tops.length > 0);
    for (const style of NAMES) {
      const trim = interior(plan, model, style, lightingUniforms());
      const placed = new Matrix4();
      let sills = 0;
      for (const mesh of trim.children) {
        if (!mesh.isInstancedMesh) continue;
        mesh.geometry.computeBoundingBox();
        for (let i = 0; i < mesh.count; i += 1) {
          mesh.getMatrixAt(i, placed);
          const { min, max } = mesh.geometry.boundingBox.clone().applyMatrix4(placed);
          min.multiplyScalar(1000);
          max.multiplyScalar(1000);
          if (Math.abs(max.z - min.z - 65) < 0.05) sills += 1;
          for (const { z, bounds } of tops) {
            if (Math.abs(z - max.z) > 0.05) continue;
            const overlap = bounds.clone().intersect({ min, max });
            assert.ok(overlap.max.x - overlap.min.x < 0.05 || overlap.max.y - overlap.min.y < 0.05, `${name}, ${style}: a sill in the plane of a worktop`);
          }
        }
      }
      assert.ok(sills > 0, `${name}, ${style}: sills clear of the worktops stay`);
      trim.dispose();
    }
  }
});

test("the trim is kept apart by storey, and what goes with the ceiling from what stays when it is cut away", () => {
  const { plan, model } = example("two-storey");
  for (const style of NAMES) {
    const trim = interior(plan, model, style, lightingUniforms());
    for (const storey of [0, 1]) {
      for (const ceiling of [true, false])
        assert.ok(
          trim.children.some((mesh) => mesh.userData.storey === storey && mesh.userData.ceiling === ceiling),
          `${style} ${storey} ${ceiling}`
        );
    }
    for (const mesh of trim.children) if (mesh.isInstancedMesh) assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    trim.dispose();
  }
});

test("each style has details of its own outside, over the front door too", () => {
  const { plan, model } = example("two-storey");
  const windows = exteriorWindows(plan, model),
    elevation = elevations(plan, model);
  assert.equal(elevation.entries.length, 1);
  assert.ok(elevation.bands.length > 0);
  const count = (group) => group.children.reduce((sum, mesh) => sum + mesh.count, 0);
  const counts = NAMES.map((style) => count(ornaments(windows, style)));
  assert.equal(new Set(counts).size, 3);
  assert.ok(counts.every((n) => n > 0));
  NAMES.forEach((style, i) => assert.ok(count(ornaments(windows, style, elevation)) > counts[i], style));
});
