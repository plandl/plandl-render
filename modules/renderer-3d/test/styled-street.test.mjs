// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the streets round a styled house and who is in
// them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Group, PerspectiveCamera, Vector3 } from "three";
import { figures, softPatch } from "../dist/styled/neighbourhood/figures.js";
import { neighbourhood } from "../dist/styled/neighbourhood/index.js";
import { frontage, streets } from "../dist/styled/neighbourhood/street.js";
import { walker } from "../dist/styled/neighbourhood/walk.js";
import { emptyPlot, finite, styledSite } from "./styled-plot.mjs";
import { example } from "./styled.mjs";

test("a plot's road and footpath are its streets, and a house on its own has a road made up before it", () => {
  const plot = styledSite(example("plot-and-garden"));
  assert.deepEqual(
    streets(frontage(plot.plan, plot.model)).map(({ index, road }) => ({ index, road })),
    [
      { index: 1, road: true },
      { index: 2, road: false }
    ]
  );
  const house = styledSite(example("two-storey"));
  const [road, ...others] = streets(frontage(house.plan, house.model));
  assert.equal(others.length, 0);
  assert.ok(road.road);
  finite(road.frame.elements);
  const y = new Vector3().setFromMatrixPosition(road.frame).y;
  assert.ok(Math.abs(y - (house.model.bounds.min.y / 1000 - 7.4)) < 1e-9);
  // Neither the plan nor its scene gains a plot from it.
  assert.equal(house.plan.plot, undefined);
});

test("a street knows the gates behind its kerb, and stops at the corner with another", () => {
  const { plan, model } = styledSite(
    emptyPlot(
      [
        [0, 0],
        [16000, 0],
        [16000, 16000],
        [0, 16000]
      ],
      { "fence:2": { edge: 2, beyond: "footpath" } }
    )
  );
  const [road, path] = streets(frontage(plan, model));
  const [gate] = plan.plot.gates;
  assert.equal(road.gates.length, 1);
  const [from, to] = road.gates[0];
  assert.ok(Math.abs(to - from - gate.width / 1000) < 1e-9 && from >= -8 && to <= 8);
  assert.deepEqual(path.gates, []);
  // The edge is 16m: each street goes on past one end of it only.
  for (const { left, right, half } of [road, path]) {
    assert.equal(half, 8);
    assert.equal([-left, right].filter((reach) => reach === half).length, 1);
    assert.equal([-left, right].filter((reach) => reach > half).length, 1);
  }
});

test("walkers carry an umbrella in the free hand only in rain and storms", () => {
  const rig = figures(new Group());
  const shadow = softPatch(rig, 0.5);
  const walkers = [1, -1].map((direction) => walker(rig, shadow, { half: 10, left: -28, right: 28 }, direction));
  const pose = rig.finish();
  for (const [i, weather] of ["clear", "rain", "storm", "fog"].entries()) {
    for (const walk of walkers) walk(i, 0, weather);
    pose(true);
    for (const person of rig.root.children) {
      const grip = person.getObjectByName("Umbrella");
      assert.equal(grip.scale.x, Number(weather === "rain" || weather === "storm"));
      finite(grip.matrixWorld.elements);
      if (!grip.scale.x) continue;
      // A hand is where the umbrella is held.
      assert.ok(person.children.some((node) => node !== grip && node.position.equals(grip.position)));
      const top = grip.children[0].getWorldPosition(new Vector3());
      assert.ok(top.z > 2 && top.z < 2.4);
    }
  }
});

/** A camera high over a model that sees all of it. */
function above({ bounds: { min, max } }) {
  const camera = new PerspectiveCamera(75, 1.5, 0.05, 900);
  camera.position.set((min.x + max.x) / 2000, (min.y + max.y) / 2000, 90);
  camera.lookAt((min.x + max.x) / 2000, (min.y + max.y) / 2000, 0);
  camera.updateMatrixWorld();
  return camera;
}
const VIEW = { outside: true, playing: true, dusk: 0, sun: false, weather: "clear" };

test("a street moves while it is watched, stands still when paused and is gone in a cutaway", () => {
  const { plan, model } = styledSite(example("sauna-pool-garage"));
  const street = neighbourhood(frontage(plan, model), model, []);
  const camera = above(model);
  const figuresNow = () => street.group.children.flatMap((lane) => lane.children.map((mesh) => [...mesh.instanceMatrix.array]));
  assert.equal(street.update(camera, 0, VIEW), true);
  const start = figuresNow();
  for (const matrices of start) finite(matrices);
  assert.equal(street.update(camera, 100, VIEW), true);
  const later = figuresNow();
  assert.notDeepEqual(later, start);
  assert.equal(street.update(camera, 200, { ...VIEW, playing: false }), false);
  assert.deepEqual(figuresNow(), later);
  // The time spent paused is not caught up with.
  assert.equal(street.update(camera, 90000, VIEW), true);
  assert.deepEqual(figuresNow(), later);
  assert.equal(street.update(camera, 90100, { ...VIEW, outside: false }), false);
  assert.equal(street.group.visible, false);
  street.dispose();
});

test("a chimney smokes while a fireplace under it burns and is shown", () => {
  const { plan, model } = styledSite(example("fireplaces"));
  const fires = model.solids.filter((solid) => solid.fire?.flames.length).map((solid) => ({ solid, lit: false, shown: true }));
  assert.ok(fires.length > 0);
  const street = neighbourhood(frontage(plan, model), model, fires);
  const camera = above(model);
  const smoking = () => {
    street.update(camera, 0, VIEW);
    return street.group.children.filter((child) => child.isInstancedMesh && child.visible).length;
  };
  assert.equal(smoking(), 0);
  fires[0].lit = true;
  assert.equal(smoking(), 1);
  fires[0].shown = false;
  assert.equal(smoking(), 0);
  street.dispose();
});

test("the streets round a plot with a notch have their people and cars where the land is clear", () => {
  const u = [
    [0, 0],
    [42000, 0],
    [42000, 38000],
    [30000, 38000],
    [30000, 9000],
    [12000, 9000],
    [12000, 38000],
    [0, 38000]
  ];
  const { plan, model } = styledSite(emptyPlot(u, { beyond: "road" }));
  const plot = frontage(plan, model);
  const lanes = streets(plot);
  assert.equal(lanes.length, u.length);
  for (const { left, right, half, index } of lanes) {
    assert.ok(left <= right && left >= -half - 28 && right <= half + 28);
    // The three sides of the notch share it, so none has the whole of its edge.
    if (index >= 4 && index <= 6) assert.ok(right - left < 2 * half - 1);
  }
  const street = neighbourhood(plot, model, []);
  const camera = above(model);
  for (let now = 0; now < 1000; now += 100) street.update(camera, now, VIEW);
  assert.ok(street.group.visible);
  street.group.traverse(({ instanceMatrix }) => instanceMatrix && finite(instanceMatrix.array));
  street.dispose();
});
