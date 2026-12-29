// The pill that says what is being done (busy.ts), with a clock and frames of the test's own.
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { Busy, BUSY_DELAY, BUSY_STAY, QUICK } from "../dist/busy.js";

let frames = [];
let clock = 0;
const real = performance.now;

/** Lets promises run on. */
const settled = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
/** Shows a frame, and lets what it wakes run. */
const frame = async () => {
  const due = frames;
  frames = [];
  for (const run of due) run();
  await settled();
};
const pass = (ms) => {
  clock += ms;
  mock.timers.tick(ms);
};

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout"] });
  clock = 1000;
  frames = [];
  performance.now = () => clock;
  globalThis.requestAnimationFrame = (run) => frames.push(run);
  globalThis.document = {
    createElement: () => ({
      children: [], attributes: {}, own: "",
      setAttribute(name, value) { this.attributes[name] = value; },
      append(child) { this.children.push(child); },
      replaceChildren() { this.children = []; },
      get firstChild() { return this.children[0] ?? null; },
      get textContent() { return this.own + this.children.map((child) => child.textContent).join(""); },
      set textContent(text) { this.own = text; }
    })
  };
});

afterEach(() => {
  mock.timers.reset();
  performance.now = real;
  delete globalThis.requestAnimationFrame;
  delete globalThis.document;
});

const says = (busy) => busy.element.textContent;

/** Work that takes `ms`, and whose picture comes when `see` is called. */
function work(ms, log = [], name = "work") {
  let see;
  const picture = new Promise((resolve) => (see = resolve));
  return { act: () => { log.push(name); pass(ms); }, drawn: () => picture, see };
}

test("the pill is a live region, painted before the work begins and gone once its picture is there", async () => {
  const busy = new Busy();
  assert.equal(busy.element.attributes.role, "status");
  const log = [];
  const { act, drawn, see } = work(1500, log);
  const ran = busy.run("style", "style modern", "Applying Modern…", act, drawn);
  assert.equal(says(busy), "Applying Modern…");
  await frame();
  assert.deepEqual(log, [], "one frame has not been painted yet when it begins");
  await frame();
  assert.deepEqual(log, ["work"]);
  await ran;
  assert.equal(says(busy), "Applying Modern…", "until its picture is there");
  see();
  await settled();
  assert.equal(says(busy), "");
});

test("work that was quick the last time is begun at once, without the pill; work that was slow has it again", async () => {
  const busy = new Busy();
  const once = async (ms) => {
    const { act, drawn, see } = work(ms);
    const ran = busy.run("look", "look top", "Updating…", act, drawn);
    const said = says(busy);
    await frame();
    await frame();
    await ran;
    see();
    await settled();
    return said;
  };
  assert.equal(await once(QUICK + 1), "Updating…", "nobody knows yet");
  assert.equal(await once(QUICK - 1), "Updating…");
  assert.equal(await once(QUICK - 1), "");
  const log = [];
  void busy.run("look", "look top", "Updating…", work(1, log).act, () => Promise.resolve());
  assert.deepEqual(log, ["work"], "without waiting for a frame");
});

test("a pill that has come in stays a moment; one that has not goes at once", () => {
  const busy = new Busy();
  const quick = busy.begin("Loading…");
  pass(BUSY_DELAY - 1);
  quick();
  assert.equal(says(busy), "");
  const slow = busy.begin("Loading…");
  pass(BUSY_DELAY + 50);
  slow();
  assert.equal(says(busy), "Loading…");
  pass(BUSY_STAY - 51);
  assert.equal(says(busy), "Loading…");
  pass(1);
  assert.equal(says(busy), "");
});

test("of several things at once it says the last begun, and an ended one takes only its own words away", () => {
  const busy = new Busy();
  const first = busy.begin("Loading…");
  const second = busy.begin("Applying Country…");
  assert.equal(says(busy), "Applying Country…");
  first();
  first();
  assert.equal(says(busy), "Applying Country…");
  second();
  assert.equal(says(busy), "");
});

test("a newer change of a kind takes the place of one still waiting; another kind is done first", async () => {
  const busy = new Busy();
  const log = [];
  const old = work(1, log, "deco"), style = work(1, log, "country"), look = work(1, log, "outside");
  const dropped = busy.run("style", "deco", "Applying Art Deco…", old.act, old.drawn);
  const kept = busy.run("style", "country", "Applying Country…", style.act, style.drawn);
  await dropped;
  assert.equal(says(busy), "Applying Country…");
  const last = busy.run("look", "look outside", "Updating…", look.act, look.drawn);
  assert.deepEqual(log, ["country"]);
  await frame();
  await frame();
  await Promise.all([kept, last]);
  assert.deepEqual(log, ["country", "outside"], "each once, in the order asked for");
  style.see();
  look.see();
  await settled();
  assert.equal(says(busy), "");
});

test("it goes when the work fails, and its caller hears of it", async () => {
  const busy = new Busy();
  const never = () => new Promise(() => {});
  for (const act of [() => { throw new Error("no"); }, () => Promise.reject(new Error("no"))]) {
    const ran = busy.run("style", "style", "Applying…", act, never);
    ran.catch(() => {});
    await frame();
    await frame();
    await assert.rejects(ran, /no/);
    await settled();
    assert.equal(says(busy), "");
  }
});

test("back to the drawing, or disposed of, it goes at once and what waited is not done", async () => {
  const busy = new Busy();
  const log = [];
  busy.begin("Loading…");
  const { act, drawn } = work(1, log);
  const ran = busy.run("model", "model", "Updating…", act, drawn);
  pass(BUSY_DELAY + 1);
  busy.clear();
  assert.equal(says(busy), "");
  await ran;
  await frame();
  await frame();
  assert.deepEqual(log, []);
});

test("a page in the background, which has no frames, does the work all the same", async () => {
  const busy = new Busy();
  const log = [];
  const { act, drawn } = work(1, log);
  void busy.run("model", "model", "Updating…", act, drawn);
  pass(1000);
  await settled();
  assert.deepEqual(log, ["work"]);
});

test("its style waits as long as busy.ts says, animates only opacity and transform, and stays still with reduced motion", () => {
  const css = readFileSync(new URL("../style/controls.css", import.meta.url), "utf8");
  assert.match(css, new RegExp(`animation: plandl-busy-in \\d+ms linear ${BUSY_DELAY}ms forwards`));
  assert.match(css, /@keyframes plandl-busy-in \{ to \{ opacity: 1; \} \}/);
  assert.match(css, /@keyframes plandl-busy-turn \{ to \{ transform: rotate\(1turn\); \} \}/);
  assert.match(css, /prefers-reduced-motion: no-preference\) \{\s*\.plandl-busy-pill::before \{[^}]*plandl-busy-turn/);
  assert.match(css, /\.plandl-over > \.plandl-busy \{[^}]*pointer-events: none/);
});
