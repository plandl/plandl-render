// When the stage says that it is busy (stage.ts, busy.ts), with a 3D view of the test's own in WebGL's place.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

const element = () => ({
  children: [], hidden: false, dataset: {}, style: {},
  setAttribute() {}, removeAttribute() {}, toggleAttribute() {}, remove() {},
  append(child) { this.children.push(child); },
  replaceChildren(...children) { this.children = children; },
  querySelector: () => ({ textContent: "" }),
  get firstChild() { return this.children[0] ?? null; },
  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(""); },
  set textContent(text) { this.text = text; }
});
const page = { querySelector: () => null, createElement: element };
globalThis.document = page;
const { PlanStage, setThreeSource } = await import("../dist/stage.js");
const { Busy } = await import("../dist/busy.js");
const { english } = await import("../dist/speech.js");

let made;
/** A 3D view that draws a frame after it is asked for one. */
class View {
  style = "off";
  log = [];
  isWalking = false;
  atRest = true;
  constructor() { made.push(this); }
  setTransitions() {}
  render() { setImmediate(() => this.onRender?.()); }
  async setStyle(style) { this.log.push(`style ${style}`); this.style = style; this.render(); }
  show(scene) { this.log.push(`show ${scene}`); this.render(); }
  set() { this.log.push("set"); this.render(); }
  topView() {}
  resetView() {}
  dispose() { this.log.push("dispose"); }
}

/** Resolves after a few frames and what they wake. */
const frames = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve)); };

beforeEach(() => {
  made = [];
  globalThis.window = {};
  globalThis.document = page;
  globalThis.requestAnimationFrame = (run) => setImmediate(run);
});
afterEach(() => {
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.requestAnimationFrame;
});

function stageIn3D(more = {}) {
  const stage = Object.assign(Object.create(PlanStage.prototype), {
    speech: english, plan: "one", mode: "3d", look: "outside", askedStyle: "modern", pendingStart: false, busy: new Busy(), awaited: [], disposed: false, press: { armed: false, arm() {} },
    parts: { redraw() {}, controls: { style: [], storeyMenu: { hidden: true } } }, box: element(), drawing: element(), status: element(),
    toggle: { active: false }, panel: { state: () => ({ weather: "clear" }) }, layout() {}, showModes() {}, showWeather() {}, rendered: PlanStage.prototype.rendered, turnCompass() {}, showZoom() {}, closeStoreyMenu() {},
    sceneOf: (plan) => plan, viewOptions: () => ({}), ...more
  });
  return stage;
}
const says = (stage) => stage.busy.element.textContent;

/** A stage whose model is shown. */
async function shown() {
  setThreeSource(async () => ({ PlanViewer3D: View }));
  const stage = stageIn3D();
  await stage.show3d();
  await frames();
  assert.equal(says(stage), "");
  return stage;
}

test("a load that fails says why, without the pill", async () => {
  setThreeSource(async () => { throw new Error("Could not load 3D"); });
  const stage = stageIn3D();
  const loading = stage.show3d();
  assert.equal(says(stage), "Loading the 3D view…");
  await loading;
  await frames();
  assert.equal(says(stage), "");
  assert.equal(stage.status.textContent, "Could not load 3D");
});

test("disposed of while it loads, it leaves no pill and makes no 3D view", async () => {
  let loaded;
  setThreeSource(() => new Promise((resolve) => (loaded = resolve)));
  const stage = stageIn3D();
  const loading = stage.show3d();
  await frames();
  assert.equal(says(stage), "Loading the 3D view…");
  stage.dispose();
  assert.equal(says(stage), "");
  loaded({ PlanViewer3D: View });
  await loading;
  assert.equal(made.length, 0);
  assert.equal(says(stage), "");
});

test("the 3D view is loading until its first picture", async () => {
  await shown();
  assert.deepEqual(made[0].log, ["style modern", "show one"]);
});

test("styles chosen one after another: the pill names the last, which is the one put on", async () => {
  const stage = await shown();
  const [view] = made;
  view.log = [];
  stage.askedStyle = "art-deco";
  const first = stage.dress();
  assert.equal(says(stage), "Applying Art Deco…");
  stage.askedStyle = "country";
  const second = stage.dress();
  assert.equal(says(stage), "Applying Country…");
  assert.deepEqual(view.log, [], "painted first");
  await Promise.all([first, second]);
  await frames();
  assert.deepEqual(view.log, ["style country"]);
  assert.equal(says(stage), "");
});

test("back to 2D while a style waits: no pill, and nothing done for a model that is not shown", async () => {
  const stage = await shown();
  const [view] = made;
  view.stopWalk = () => {};
  view.log = [];
  stage.askedStyle = "country";
  const dressing = stage.dress();
  stage.setMode("2d");
  assert.equal(says(stage), "");
  await dressing;
  await frames();
  assert.deepEqual(view.log, []);
});

test("a changed plan has the pill when its reader chose the change, and none as it is typed", async () => {
  const stage = await shown();
  const [view] = made;
  view.log = [];
  stage.plan = "two";
  await Promise.all([stage.show3d(), assert.equal(says(stage), "")]);
  assert.deepEqual(view.log, ["show two"]);
  stage.plan = "three";
  const chosen = stage.show3d("Updating the 3D view…");
  assert.equal(says(stage), "Updating the 3D view…");
  assert.deepEqual(view.log, ["show two"]);
  // Typed on before it began: that one is shown at once, and the older not at all.
  stage.plan = "four";
  void stage.show3d();
  await chosen;
  await frames();
  assert.deepEqual(view.log.filter((line) => line.startsWith("show")), ["show two", "show four"]);
  assert.equal(says(stage), "");
});

test("a turn is not lost to another plan, or to 2D, while it waits for the pill", async () => {
  for (const meanwhile of [(stage) => { stage.plan = "two"; void stage.show3d("Updating the 3D view…"); }, (stage) => stage.setMode("2d")]) {
    const stage = await shown();
    const view = made.at(-1);
    view.turn = async () => undefined;
    view.stopWalk = () => {};
    let turns = 0;
    const turning = stage.turn("rotate", () => turns++);
    await new Promise((resolve) => queueMicrotask(resolve));
    for (let i = 0; i < 8 && says(stage) === ""; i++) await Promise.resolve();
    assert.equal(says(stage), "Updating the 3D view…");
    assert.equal(turns, 0);
    meanwhile(stage);
    await turning;
    await frames();
    assert.equal(turns, 1);
    assert.equal(says(stage), "");
  }
});
