import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveSource } from "@plandl/core";
import { stairDrawing } from "@plandl/core/geometry";
import { buildScene, WalkWorld } from "@plandl/3d";
import { renderSvg } from "@plandl/svg";

function studio(turn, outside = true) {
  const spiral = turn !== undefined;
  const stair = { x: [1, 2], y: outside ? [2, 3] : [1, 2], up: spiral ? "top" : "bottom", outside };
  if (spiral) Object.assign(stair, { shape: "spiral", turn });
  const ground = {
    level: 0, "room:Studio": { x: [0, 3], y: [0, 1] },
    "door:outside-Studio": { between: ["outside", "Studio"], side: "bottom", width: 1000 },
    "stair:Steps": stair
  };
  const attic = { level: 1, "room:Office": { x: [0, 3], y: [0, 1] } };
  if (outside) {
    attic.roof = { type: "gable", pitch: 38, knee_wall: 1100 };
    attic["room:Office"].window = { wall: "bottom", offset: 1850, width: 2200, curtains: true };
    attic["room:Office"]["window:2"] = { wall: "top", offset: 1040, width: 800, curtains: true };
    attic["terrace:Landing"] = { x: [1, 2], y: [1, 2] };
    attic["door:Office-Landing"] = { between: ["Office", "Landing"], width: 900 };
  } else {
    ground["opening:Studio-Steps"] = { between: ["Studio", "Steps"], at: "end", width: 980 };
    attic["opening:Office-Steps"] = { between: ["Office", "Steps"], at: "start", width: 980 };
  }
  const grid = { lines_x: [1900, 4100, 6000], lines_y: outside ? [7600, 9200, spiral ? 11400 : 13900] : [7600, 9800] };
  const { plan } = resolveSource(JSON.stringify({ version: "1.0", "plan:Studio": { grid, "storey:Ground": ground, "storey:Attic": attic } }, null, 2));
  assert.deepEqual(plan.diagnostics.filter(d => d.severity !== "advice"), []);
  return plan;
}

test("2 m headroom in plan, low eaves, raised gable and no flat ceiling in 3D", () => {
  const plan = studio("left");
  assert.match(renderSvg(plan), /plandl-attic/);
  const model = buildScene(plan);
  const attic = model.solids.filter(s => s.storey === 1);
  assert.ok(!attic.some(s => s.ceiling && !s.surfaces));
  assert.ok(attic.some(s => s.kind === "wall" && s.top < 4600));
  assert.ok(attic.some(s => s.kind === "wall" && s.top > 6500));
  assert.ok(model.lamps.find(l => l.room === "Office").z > 6000);
  for (const solid of model.solids) for (const face of solid.surfaces ?? []) assert.ok(face.positions.every(Number.isFinite));
  const world = new WalkWorld(model);
  assert.ok(world.blocked(50, 3500, 3000));
  assert.ok(world.blocked(320, 3500, 3000));
  assert.ok(!world.blocked(3000, 3500, 3000));
  const windows = attic.filter(s => s.kind === "window");
  assert.equal(windows.length, 2);
  for (const w of windows) {
    // The wall above the window follows both sides of the ridge or one pitch.
    const head = w.surfaces.find(s => s.material === "outer-wall");
    const glass = w.surfaces.find(s => s.material === "pane");
    assert.equal(head.positions.length, w.top > 6000 ? 36 : 18);
    const frame = w.surfaces.find(s => s.material === "frame");
    const highest = s => Math.max(...s.positions.filter((_, i) => i%3 === 2));
    assert.ok(Math.abs(highest(frame) - w.top + 300) < 0.1);
    assert.ok(highest(glass) < highest(frame));
    const id = w.id.replace("window", "curtains");
    const rod = attic.find(s => s.id === id+":rod");
    // Only compare over the opening. The rail extends 200 mm uphill beyond a trapezoid.
    const overGlass = rod.curtainTrack.slice(1, -1);
    const high = rod.top + Math.max(...overGlass.map(p => p.z));
    assert.ok(Math.abs(high - highest(frame) - 125) < 0.1);
    assert.equal(rod.curtainTrack.length, w.top > 6000 ? 5 : 4);
    for (const side of ["start", "end"]) {
      const panel = attic.find(s => s.id === id+":"+side);
      assert.ok(panel.top < rod.top);
      assert.equal(panel.bottom, 3015);
      assert.equal(panel.surfaces[0].material, "linen");
    }
    assert.ok(world.blocked(w.footprint[0].x, w.footprint[0].y, 3000));
  }
});

for (const [turn, outside] of [["left", true], ["right", true], [undefined, true], ["left", false]]) {
  test(`walk from the ${outside ? "yard" : "room"} to the landing, ${turn ?? "straight"}`, () => {
    const plan = studio(turn, outside);
    const model = buildScene(plan);
    const world = new WalkWorld(model);
    const path = stairDrawing(plan.stairs[0], 50).path;
    const start = { ...path[0], y: path[0].y + (turn ? -650 : 650) };
    const last = path.at(-1);
    const finish = { ...last, y: last.y - 380 };
    let walker = { ...start, z: outside ? model.ground : 0, heading: 0, pitch: 0 };
    const follow = points => {
      for (const p of points) {
        walker = world.move(walker, p.x - walker.x, p.y - walker.y);
        assert.ok(Math.hypot(walker.x-p.x, walker.y-p.y) < 1, JSON.stringify(walker));
      }
    };
    follow([...path, finish]);
    assert.equal(walker.z, 3000);
    follow([...path].reverse().concat([start]));
    assert.equal(walker.z, outside ? model.ground : 0);
    assert.ok(model.solids.some(s => s.kind === "railing" && s.id.startsWith("stair:Steps")));
  });
}
