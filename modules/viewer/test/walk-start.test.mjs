// Exercise the viewer's Walk button without a WebGL context.
import assert from "node:assert/strict";
import { test } from "node:test";

globalThis.document = { querySelector: () => null };
const { PlanStage, setThreeSource } = await import("../dist/stage.js");
const { english } = await import("../dist/speech.js");
delete globalThis.document;

function stageForWalk() {
  const button = () => ({
    setAttribute(key, value) { this[key] = value; },
    removeAttribute(key) { delete this[key]; }
  });
  const controls = { mode2d: button(), mode3d: button(), outside: button(), walk: button(), root: { dataset: {} } };
  return Object.assign(Object.create(PlanStage.prototype), {
    speech: english, plan: {}, mode: "3d", look: "outside", pendingStart: false, press: { armed: false }, parts: { controls },
    box: { dataset: {} }, status: {}, busy: { begin: () => () => {} }, awaited: [], layout() {}, showStorey() {}, showZoom() {}
  });
}

test("Walk responds during a load, can be cancelled, and retries a failed load", async () => {
  const stage = stageForWalk();
  const { walk, outside } = stage.parts.controls;
  globalThis.window = {};
  let loads = 0;
  setThreeSource(async () => {
    loads++;
    throw new Error("Could not load 3D");
  });
  try {
    const loading = stage.show3d();
    stage.pressWalk();
    assert.equal(walk["aria-pressed"], "true");
    assert.equal(walk["aria-busy"], "true");
    assert.equal(outside["aria-pressed"], "false");
    stage.pressWalk();
    assert.equal(walk["aria-pressed"], "false");
    assert.equal(walk["aria-busy"], undefined);
    assert.equal(outside["aria-pressed"], "true");
    stage.pressWalk();
    await loading;
    assert.equal(loads, 1);
    assert.equal(stage.status.textContent, "Could not load 3D");
    assert.equal(walk["aria-pressed"], "false");
    assert.equal(walk["aria-busy"], undefined);
    stage.pressWalk();
    assert.equal(loads, 2);
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    delete globalThis.window;
  }
});

test("Walk explains when the model has no clear floor and leaves the previous view selected", () => {
  const stage = stageForWalk();
  stage.viewer = { startWalk: () => false };
  let hint;
  stage.showHint = (message) => { hint = message; };
  stage.pressWalk();
  assert.match(english.t(hint.mouse), /No clear floor/);
  assert.equal(hint.touch, hint.mouse);
  assert.equal(stage.parts.controls.walk["aria-pressed"], "false");
  assert.equal(stage.parts.controls.outside["aria-pressed"], "true");
});
