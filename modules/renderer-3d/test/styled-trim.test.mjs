// node --test modules/renderer-3d/test/styled-trim.test.mjs (after npm run build): the styles' trim inside the rooms and
// round the windows outside.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { openingHeights, windowGlass } from "@plandl/core/geometry";
import { Box2, Box3, Matrix4, MeshBasicMaterial, Vector3 } from "three";
import { buildScene } from "@plandl/3d";
import { STYLES } from "../dist/styles.js";
import { bathroomModel } from "../dist/styled/bathroom.js";
import { diningModel } from "../dist/styled/dining.js";
import { elevations, exteriorWindows, reveals } from "../dist/styled/details.js";
import { furnitureParts } from "../dist/styled/furniture.js";
import { inhabited } from "../dist/styled/inhabited/index.js";
import { interior, wallRuns } from "../dist/styled/interior.js";
import { lightingUniforms } from "../dist/styled/lighting.js";
import { ornaments } from "../dist/styled/ornaments.js";
import { siteFeatures } from "../dist/styled/site-features.js";
import { sitePlan } from "../dist/styled/site-plan.js";
import { uncovered } from "../dist/styled/wall-backs.js";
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

/** Every piece of the trim in the rooms, mm, with its storey. */
function trimBoxes(plan, model, style) {
  const trim = interior(plan, model, style, lightingUniforms());
  const placed = new Matrix4();
  const boxes = trim.children
    .filter((mesh) => mesh.isInstancedMesh)
    .flatMap((mesh) => {
      mesh.geometry.computeBoundingBox();
      return Array.from({ length: mesh.count }, (_, i) => {
        mesh.getMatrixAt(i, placed);
        const box = mesh.geometry.boundingBox.clone().applyMatrix4(placed);
        box.min.multiplyScalar(1000);
        box.max.multiplyScalar(1000);
        return Object.assign(box, { storey: mesh.userData.storey });
      });
    });
  trim.dispose();
  return boxes;
}

/** The box round a part or a solid, mm. */
const around = ({ footprint, bottom, top }) => new Box3().setFromPoints(footprint.flatMap(({ x, y }) => [new Vector3(x, y, bottom), new Vector3(x, y, top)]));

/** Whether two boxes share more than a face, or a rounding error of one. */
function overlaps(a, b) {
  const { min, max } = a.clone().intersect(b);
  return max.x - min.x > 0.05 && max.y - min.y > 0.05 && max.z - min.z > 0.05;
}

/** A hall and a living room, panelled in the styles that panel, with mirrors on their walls: one 30 mm from a door. */
const mirrored = {
  version: "1.0",
  "plan:House": {
    grid: { lines_x: [4000, 9000], lines_y: [4000] },
    "room:Hall": {
      type: "circulation",
      x: [0, 1],
      y: [0, 1],
      mirror: { wall: "right", offset: 970, width: 500, tall: true },
      "mirror:2": { wall: "left", offset: 700, width: 500, tall: true },
      shoe_bench: { wall: "left", offset: 1350, width: 1000 },
      hooks: { wall: "left", offset: 1350, width: 1000 }
    },
    "room:Living": {
      type: "living",
      x: [1, 2],
      y: [0, 1],
      window: { wall: "right", offset: 1200, width: 1500 },
      "mirror:1": { wall: "bottom", offset: 600, width: 500, tall: true },
      "mirror:2": { wall: "top", offset: 3000, width: 600 }
    },
    "door:outside-Hall": { between: ["outside", "Hall"], side: "bottom", width: 1000 },
    "door:Hall-Living": { between: ["Hall", "Living"], width: 900, at: "center" }
  }
};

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
        const curtained = o.curtains ? { curtained: true } : {};
        assert.deepEqual(hole, { a, b, ...windowGlass(o, openingHeights(room.roomHeight ?? level.height, level.basement)), ...curtained }, `${file} ${room.name}`);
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

test("a band runs along the whole of a straight wall or none of it, whichever room its high window is in", () => {
  const house = (high) => ({
    version: "1.0",
    "plan:House": {
      grid: { lines_x: [4000, 7000], lines_y: [5000] },
      "room:Living": { type: "living", x: [0, 1], y: [0, 1], window: { wall: "top", offset: 1000, width: 2000, ...(high ? { tall: "ceiling" } : {}) } },
      "room:Study": { x: [1, 2], y: [0, 1] },
      "door:outside-Living": { between: ["outside", "Living"], side: "bottom", width: 1000 },
      "door:Living-Study": { between: ["Living", "Study"], width: 800 }
    }
  });
  const back = (high) => {
    const { plan, model } = styled(JSON.stringify(house(high)));
    return elevations(plan, model).bands.filter((band) => band.y > 5 && Math.abs(Math.sin(band.angle)) < 0.01).length;
  };
  assert.equal(back(false), 2, "over both rooms");
  assert.equal(back(true), 0, "over neither");
});

test("no trim runs over a mirror, in any style", () => {
  let checked = 0;
  for (const [file, { plan, model }] of [...examples(), ["mirrors", styled(JSON.stringify(mirrored))]]) {
    const mirrors = model.solids.filter((solid) => solid.kind === "furniture" && solid.material === "mirror");
    if (!mirrors.length) continue;
    checked += mirrors.length;
    for (const style of NAMES) {
      const boxes = trimBoxes(plan, model, style);
      for (const mirror of mirrors) {
        const area = around(mirror);
        const over = boxes.filter((box) => box.storey === mirror.storey && overlaps(box, area));
        assert.deepEqual(over, [], `${file} ${mirror.id}, ${style}`);
      }
    }
  }
  assert.ok(checked > 8, `${checked} mirrors`);
});

test("the rail ends at a mirror's frame on both sides, and the panels and the skirting go on under it", () => {
  const { plan, model } = styled(JSON.stringify(mirrored));
  // The full-length mirrors on the hall's left wall and on the living room's bottom one, and the axis along each wall.
  const tall = model.solids.filter((solid) => solid.material === "mirror" && solid.bottom === 300).map((mirror) => around(mirror));
  const hall = tall.find(({ min }) => min.x < 100),
    living = tall.find(({ min }) => min.y < 100);
  for (const [style, mirror, along, across] of [
    ["country", hall, "y", "x"],
    ["country", living, "x", "y"],
    ["art-deco", living, "x", "y"]
  ]) {
    // A strip's back is in the wall, by 3 mm at the most.
    const beside = trimBoxes(plan, model, style).filter((box) => Math.abs(box.min[across] - mirror.min[across]) < 3.1 && box.max[across] - box.min[across] < 60);
    const rail = beside.filter(({ min, max }) => Math.abs(min.z - 830) < 0.1 && Math.abs(max.z - 846) < 0.1);
    for (const [end, side] of [["max", "min"], ["min", "max"]])
      assert.ok(rail.some((box) => Math.abs(box[end][along] - mirror[side][along]) < 0.05), `${style}: the rail meets the frame's ${side}`);
    const middle = (mirror.min[along] + mirror.max[along]) / 2;
    const under = beside.filter(({ min, max }) => min[along] < middle && max[along] > middle && min.z < 300);
    assert.ok(under.some(({ max }) => Math.abs(max.z - 300) < 0.05), `${style}: panelled up to the mirror`);
    assert.ok(under.some(({ min }) => min.z < 2), `${style}: skirting under it`);
    // The panel's pieces beside the mirror and below it meet: between them there would be a slit.
    const panel = beside.filter(({ min, max }) => min[along] < mirror.max[along] + 5 && max[along] > mirror.min[along] - 5 && min.z < 200 && max.z > 290 && max[along] - min[along] > 10).sort((p, q) => p.min[along] - q.min[along]);
    assert.ok(panel.length > 2, `${style}: ${panel.length} pieces of panel`);
    for (const [i, { min }] of panel.entries()) if (i) assert.ok(Math.abs(min[along] - panel[i - 1].max[along]) < 0.05, `${style}: a slit in the panel at ${min[along]}`);
  }
});

test("no trim comes through what is flat on a wall: the back of a shoe bench or a wardrobe, a shower's tiles", () => {
  const seen = new Set();
  for (const name of ["hall-furniture", "three-bedroom-house", "bedroom-furniture", "shower-shapes", "wardrobe-under-stairs"]) {
    const { plan: raw } = resolveAny(readFileSync(`test/plans/${name}.plandl.json`, "utf8"));
    const scene = buildScene(raw);
    const plan = sitePlan(raw, scene);
    const model = siteFeatures(diningModel(bathroomModel(scene, plan), plan), plan);
    for (const style of NAMES) {
      const boxes = trimBoxes(plan, model, style);
      for (const solid of model.solids) {
        if (!["SHOE_BENCH", "WARDROBE", "SHOWER"].includes(solid.fitting) || solid.id.includes(":door:")) continue;
        for (const part of furnitureParts(solid, style)) {
          // Only boxes as thin as a board, along the wall.
          if (part.form || part.footprint.length !== 4 || !["wood", "lacquer", "shower-tile"].includes(part.material)) continue;
          const area = around(part);
          const [w, d, h] = area.getSize(new Vector3()).toArray();
          if (Math.min(w, d) > 12.5 || Math.max(w, d) < 300 || h < 300) continue;
          const through = boxes.filter((box) => box.storey === solid.storey && overlaps(box, area));
          assert.deepEqual(through, [], `${name} ${solid.id}, ${style}`);
          seen.add(solid.fitting);
        }
      }
    }
  }
  assert.deepEqual([...seen].sort(), ["SHOE_BENCH", "SHOWER", "WARDROBE"]);
});

test("a window's sill stays behind the headboard in front of it", () => {
  const { plan, model } = styled(
    JSON.stringify({
      version: "1.0",
      "plan:House": {
        grid: { lines_x: [5000], lines_y: [4000] },
        "room:Bedroom": { type: "bedroom", x: [0, 1], y: [0, 1], window: { wall: "top", offset: 1200, width: 2400 }, bed: { wall: "top", offset: 1600, width: 1600 } },
        "door:outside-Bedroom": { between: ["outside", "Bedroom"], side: "bottom", width: 900 }
      }
    })
  );
  const bed = around(model.solids.find((solid) => solid.fitting === "BED"));
  const middle = (bed.min.x + bed.max.x) / 2;
  for (const style of NAMES) {
    const sill = trimBoxes(plan, model, style).filter(({ min, max }) => Math.abs(max.z - min.z - 65) < 0.05);
    const reach = (at) => Math.round(Math.max(...sill.filter(({ min, max }) => min.x < at && max.x > at).map(({ min }) => bed.max.y - min.y)));
    assert.equal(reach(bed.min.x - 20), 68, style);
    assert.equal(reach(middle), style === "modern" ? 68 : 35, `${style}: Modern's headboard ends below the sill`);
  }
});

test("curtains hang in front of the trim, open and drawn", () => {
  let checked = 0;
  for (const [file, { plan, model }] of examples()) {
    const stacks = new Map(model.solids.filter((solid) => solid.kind === "curtain").map((solid) => [solid.id.replace(/:\w+$/, ":rod"), 0]));
    if (!stacks.size) continue;
    const trim = NAMES.map((style) => trimBoxes(plan, model, style));
    for (const amount of [0, 1]) {
      const state = new Map([...stacks.keys()].map((id) => [`Curtain ${id}`, { target: amount, amount }]));
      const life = inhabited(plan, model, undefined, [], state);
      for (const cloth of life.group.children) {
        if (cloth.name !== "Curtain" || !cloth.isMesh) continue;
        cloth.updateMatrixWorld();
        const { position } = cloth.geometry.attributes;
        const corners = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(cloth.matrixWorld).multiplyScalar(1000));
        for (const [i, style] of NAMES.entries()) {
          const near = trim[i].filter((box) => box.storey === cloth.userData.storey && box.intersectsBox(new Box3().setFromPoints(corners)));
          assert.ok(!near.some((box) => corners.some((corner) => box.containsPoint(corner))), `${file}, ${style}, ${amount ? "drawn" : "open"}`);
        }
        checked += 1;
      }
      life.dispose();
    }
  }
  assert.ok(checked > 20, `${checked} curtains`);
});

test("the pictures hang clear of the trim", () => {
  let checked = 0;
  for (const [file, { plan, model: plain }] of examples()) {
    const model = diningModel(plain, plan);
    if (!model.artwork?.length) continue;
    const pictures = model.artwork.map(({ x, y, z, w, angle, storey, bed }) => {
      const [half, high] = [(w + 0.06) * 500, ((bed ? w / 2 : w * 1.375) + 0.06) * 500];
      const across = Math.abs(Math.sin(angle)) > 0.5;
      const reach = new Vector3(across ? 50 : half, across ? half : 50, high);
      const middle = new Vector3(x, y, z).multiplyScalar(1000);
      return Object.assign(new Box3(middle.clone().sub(reach), middle.clone().add(reach)), { storey });
    });
    for (const style of NAMES) {
      const boxes = trimBoxes(plan, model, style);
      for (const picture of pictures) {
        assert.ok(!boxes.some((box) => box.storey === picture.storey && overlaps(box, picture)), `${file}, ${style}`);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 10);
});

test("what is left of a strip beside, below and above what covers it", () => {
  const strip = { a: 0, b: 100, low: 0, high: 50 };
  assert.deepEqual(uncovered(strip, []), [strip]);
  assert.deepEqual(uncovered(strip, [{ a: 100, b: 200, low: 0, high: 50 }]), [strip], "one that only touches it");
  assert.deepEqual(uncovered(strip, [{ a: 40, b: 60, low: -10, high: 90 }]), [
    { a: 0, b: 40, low: 0, high: 50 },
    { a: 60, b: 100, low: 0, high: 50 }
  ]);
  // Below it a strip ends a little lower, in no plane of the underside.
  assert.deepEqual(uncovered(strip, [{ a: 40, b: 200, low: 20, high: 90 }]), [
    { a: 0, b: 40, low: 0, high: 50 },
    { a: 40, b: 100, low: 0, high: 17 }
  ]);
  assert.deepEqual(uncovered(strip, [{ a: -1, b: 101, low: -1, high: 51 }]), []);
});
