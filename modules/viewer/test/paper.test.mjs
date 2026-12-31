// node --test modules/viewer/test/*.test.mjs (after npm run build) — going between the drawing and the model, turning the
// drawing, and the sun on it: the arithmetic, without a browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { orientPlan, parsePlan, resolvePlan } from "@plandl/core";
import { buildScene, plotShadows, sunlitGround, sunPatches } from "@plandl/3d";
import { renderSvg } from "@plandl/svg";
import { landLight, sunlitFloors } from "../dist/drawing-sun.js";
import { paperLayout } from "../dist/paper.js";
import { turned, turnTransform } from "../dist/turn-drawing.js";

const written = (name) => readFileSync(new URL(`../../../test/plans/${name}.plandl.json`, import.meta.url), "utf8");
const planOf = (source) => {
  const { document, diagnostics } = parsePlan(source);
  return resolvePlan(document, diagnostics);
};

test("the storeys of a drawing lie in the model's view where they are drawn", () => {
  const model = { bounds: { min: { x: 0, y: 0, z: 0 }, max: { x: 10000, y: 8000, z: 6000 } }, storeys: [{ name: "Ground" }, { name: "First" }] };
  // Two drawings side by side, 0.04 px to the millimetre, in a view of 1000 x 600 px.
  const sheet = (storey, left) => ({ storey, scale: 0.04, point: (x, y) => ({ x: left + x * 0.04, y: 420 - y * 0.04 }) });
  const { at, all, span } = paperLayout(model, [sheet("Ground", 100), sheet("First", 600)], { left: 50, top: 20, width: 1000, height: 600 });
  assert.equal(all, undefined);
  assert.equal(span, 15);
  // The middle of the ground floor is drawn at (300, 260): 250 px left of the view's middle, 60 px over it.
  assert.deepEqual(
    [...at],
    [
      [0, { x: -6.25, y: 1.5 }],
      [1, { x: 6.25, y: 1.5 }]
    ]
  );
  assert.deepEqual(paperLayout(model, [{ ...sheet("Ground", 100), storey: undefined }], { left: 50, top: 20, width: 1000, height: 600 }).all, {
    x: -6.25,
    y: 1.5
  });
  assert.equal(paperLayout(model, [], { left: 0, top: 0, width: 10, height: 10 }), undefined);
  assert.equal(paperLayout(model, [{ ...sheet("Ground", 0), scale: 0 }], { left: 0, top: 0, width: 10, height: 10 }), undefined);
});

test("Rotate and Mirror turn the plan as it is shown", () => {
  const source = written("three-bedroom-house");
  let view = { rotate: 0, mirror: false };
  const shown = () => planOf(view.rotate || view.mirror ? orientPlan(source, view.rotate / 90, view.mirror) : source);
  const middles = (plan) => plan.rooms.map(({ name, bounds: b }) => [name, (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]);
  const near = (a, b) => assert.ok(Math.abs(a - b) <= 1, `${a} is not ${b}`);
  for (const turn of ["rotate", "mirror", "rotate", "rotate", "mirror", "rotate"]) {
    const before = shown();
    view = turned(view, turn);
    const after = new Map(middles(shown()).map(([name, ...at]) => [name, at]));
    const right = Math.max(...before.grid.x),
      left = Math.min(...before.grid.x);
    for (const [name, x, y] of middles(before)) {
      const [nx, ny] = after.get(name);
      // From one room to another, so that where the plan's corner is does not matter.
      const [first, fx, fy] = middles(before)[0];
      const [gx, gy] = after.get(first);
      if (turn === "mirror") (near(nx - gx, -(x - fx)), near(ny - gy, y - fy));
      else (near(nx - gx, y - fy), near(ny - gy, -(x - fx)));
    }
    assert.ok(right > left);
  }
  assert.deepEqual(turned({ rotate: 270, mirror: false }, "rotate"), { rotate: 0, mirror: false });
});

test("a turning drawing begins where the old one was and ends where the new one is", () => {
  const before = { x: 500, y: 300 },
    after = { x: 400, y: 350 };
  const at = (turn, t) =>
    turnTransform(turn, t, before, after, 1.5)
      .match(/-?[\d.]+(?:e-\d+)?/g)
      .map(Number);
  assert.deepEqual(at("rotate", 0), [500, 300, -90, 1.5, 1.5, -400, -350]);
  assert.deepEqual(at("mirror", 0), [500, 300, 0, -1.5, 1.5, -400, -350]);
  for (const turn of ["rotate", "mirror"])
    at(turn, 1).forEach((value, i) => assert.ok(Math.abs(value - [400, 350, 0, 1, 1, -400, -350][i]) < 1e-9, `${turn} ${i}`));
});

test("a drawing's sunlit floors are found storey by storey, as they are drawn", () => {
  for (const name of ["two-storey", "sauna-pool-garage", "three-bedroom-house"]) {
    const plan = planOf(written(name));
    const morning = sunPatches(plan, { azimuth: 120, altitude: 30 });
    const evening = sunPatches(plan, { azimuth: 250, altitude: 15 });
    const draw = (sunlight, labels) => renderSvg(plan, { grid: true, keepGridSpace: true, labels, sunlight });
    const floors = sunlitFloors(draw(evening, true));
    assert.ok(
      floors.some((floor) => floor.includes("<polygon")),
      name
    );
    // The full drawing with its floors taken from the plain one is the full drawing of that time.
    let index = 0;
    const plain = sunlitFloors(draw(evening, false));
    assert.equal(
      draw(morning, true).replace(/(<g class="plandl-sunlight">).*?(<\/g>)/gs, (_, open, shut) => open + plain[index++] + shut),
      draw(evening, true),
      name
    );
    assert.equal(index, plain.length);
  }
});

test("floors in the open are drawn sunlit less their shade, storey by storey, and move with the time", () => {
  const evening = { azimuth: 250, altitude: 15 };
  const morning = { azimuth: 120, altitude: 30 };
  for (const [name, floors] of [
    ["three-storey-house", 2],
    ["steps-and-railings", 2],
    ["sauna-pool-garage", 2]
  ]) {
    const plan = planOf(written(name));
    const model = buildScene(plan);
    const draw = (sun, labels = true) =>
      renderSvg(plan, { grid: true, keepGridSpace: true, labels, sunlight: sunPatches(plan, sun, 0, model), sunlitGround: sunlitGround(plan, model, sun) });
    const markup = draw(evening);
    assert.equal(markup, draw(evening), `${name}: the same each time`);
    const masks = [...markup.matchAll(/<mask id="(plandl-shade-\w+)"/g)].map((match) => match[1]);
    assert.equal(markup.match(/<path d="[^"]+" fill="#f6ad55" fill-opacity="0.5"/g).length, floors, name);
    assert.ok(masks.length > 0, name);
    assert.equal(new Set(masks).size, masks.length, "a name each");
    for (const id of masks) assert.match(markup, new RegExp(`fill="#f6ad55" fill-opacity="0.5"[^>]* mask="url\\(#${id}\\)"`), "the rooms' orange");
    // Taken from a plain drawing into another time's, as moveSunlight does, they are that time's drawing.
    let index = 0;
    const plain = sunlitFloors(draw(evening, false));
    assert.equal(
      draw(morning).replace(/(<g class="plandl-sunlight">).*?(<\/g>)/gs, (_, open, shut) => open + plain[index++] + shut),
      markup,
      name
    );
    assert.ok(sunlitFloors(draw({ azimuth: 250, altitude: -5 })).every((floor) => floor === ""), "none by night");
  }
  // Without them the drawing is as it was.
  const plan = planOf(written("steps-and-railings"));
  assert.ok(!renderSvg(plan, { sunlight: sunPatches(plan, evening) }).includes("<mask"));
  assert.ok(!renderSvg(plan).includes("plandl-sunlight"));
});

test("a plot's land is warm by day and dark by night, with shadows away from the sun", () => {
  assert.deepEqual(landLight(0.9), { warmth: 0.24, night: 0, shade: 0.31 });
  assert.deepEqual(landLight(-0.2), { warmth: 0, night: 0.34, shade: 0 });
  const plan = planOf(written("sauna-pool-garage"));
  const model = buildScene(plan);
  assert.equal(plotShadows(model, { x: 0.6, y: 0, z: -0.8 }), "", "none by night");
  const reach = (sun) => {
    const xs = [...plotShadows(model, sun).matchAll(/(-?\d+),(-?\d+)/g)].map((match) => Number(match[1]));
    return [xs.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b))];
  };
  const [eastLeft, eastRight] = reach({ x: 0.6, y: 0, z: 0.8 });
  const [westLeft, westRight] = reach({ x: -0.6, y: 0, z: 0.8 });
  assert.ok(eastLeft < westLeft && eastRight < westRight);
  assert.equal(plotShadows(model, { x: 0.6, y: 0, z: 0.8 }), plotShadows(buildScene(plan), { x: 0.6, y: 0, z: 0.8 }));
});
