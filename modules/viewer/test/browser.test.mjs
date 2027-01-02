// The viewer in a real page, in Chrome (test/browser.mjs; skipped where there is none): that no English is left on it in
// another language, that its words fit from the narrowest phone up in every language, that its language changes in place,
// and which places its Sun panel offers.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { browserBundle, viewerCss } from "../../../scripts/build-viewer.mjs";
import { chromePath, openBrowser } from "../../../test/browser.mjs";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const LANGUAGES = readdirSync(at("../src/lang")).map((file) => file.replace(/\.ts$/, "")).sort();
const plan = (name) => readFileSync(at(`../../../test/plans/${name}.plandl.json`), "utf8");

let folder;
let address;

/** A page with the viewer's API in `Viewer`, every language loaded, and PSEUDO: a language of marked words, in Swedish dates. */
async function writePage() {
  folder = mkdtempSync(join(tmpdir(), "plandl-viewer-page-"));
  const contents = `
    ${LANGUAGES.map((code) => `import "./lang/${code}.js";`).join("\n")}
    import { ENGLISH } from "./words.js";
    import { DRAWING_WORDS } from "../../renderer/dist/words.js";
    import { MODEL_WORDS } from "../../renderer-3d/dist/words.js";
    import { CITIES } from "@plandl/3d";
    const mark = (value) => typeof value === "string" ? "⟦<x>" + value + "⟧" : Array.isArray(value) ? value.map(mark) : Object.fromEntries(Object.entries(value).map(([key, text]) => [key, mark(text)]));
    globalThis.PSEUDO = mark({ ...ENGLISH, ...DRAWING_WORDS, ...MODEL_WORDS, cities: Object.fromEntries(CITIES.map(({ name }) => [name, name])) });
    export * from "./index.js";
  `;
  await Promise.all([
    build({ ...browserBundle, stdin: { contents, resolveDir: at("../dist") }, globalName: "Viewer", outfile: join(folder, "viewer.js") }),
    build({ ...browserBundle, entryPoints: [at("../../renderer-3d/dist/browser.js")], globalName: "PlanDL3D", outfile: join(folder, "3d.js") })
  ]);
  writeFileSync(join(folder, "viewer.css"), viewerCss());
  writeFileSync(join(folder, "index.html"), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="viewer.css"><style>body { margin: 0; padding: 8px; font: 16px/1.5 system-ui, sans-serif; }</style>
<div id="page"></div><script src="viewer.js"></script></html>`);
  address = pathToFileURL(join(folder, "index.html")).href;
}

/** In the page: the viewer on a plan, as `viewer`, in place of the one before. */
function mount(source, options = {}) {
  window.viewer?.destroy();
  const element = document.createElement("div");
  document.querySelector("#page").replaceChildren(element);
  window.viewer = Viewer.mountViewer(element, { source, storage: "memory", three: "3d.js", ...options });
}

/** In the page: everything a reader sees or a screen reader says, with where it is. */
function said() {
  const found = [];
  const add = (where, text) => { if (text?.trim()) found.push([where, text.trim()]); };
  const root = document.querySelector("#page");
  for (const element of root.querySelectorAll("*")) {
    if (element.closest("style, script")) continue;
    const name = `${element.tagName.toLowerCase()}.${element.getAttribute("class") ?? ""}`;
    for (const attribute of ["title", "aria-label", "aria-valuetext", "aria-roledescription", "alt", "placeholder"]) add(`${name}[${attribute}]`, element.getAttribute(attribute));
    for (const node of element.childNodes) if (node.nodeType === Node.TEXT_NODE) add(name, node.data);
  }
  return found;
}

/** In the page: what does not fit, of what shows. */
function misfits() {
  const bad = [];
  const controls = document.querySelector(".plandl-controls");
  const shows = (element) => element.offsetParent !== null && getComputedStyle(element).visibility !== "hidden";
  const name = (element) => `${element.className || element.tagName} "${element.textContent.trim().slice(0, 40)}"`;
  const parts = controls.querySelectorAll("button, summary, label, .plandl-menu-row, .plandl-segmented, .plandl-menu, .plandl-sun-panel, .plandl-sun-popover, .plandl-bar-views, .plandl-bar-tools");
  for (const element of parts) {
    // The place in its chip and the storey in its button may be cut, with "…"; both keep room for a word (below).
    if (!shows(element) || element.matches(".plandl-sun-chip, .plandl-storey-button")) continue;
    if (element.scrollWidth > element.clientWidth + 1) bad.push(`${name(element)} is ${element.scrollWidth - element.clientWidth} px too wide`);
    if (element.matches(".plandl-sun-toggle, .plandl-mode button") && element.scrollHeight > element.clientHeight + 1) bad.push(`${name(element)} is ${element.scrollHeight - element.clientHeight} px too high`);
  }
  const bar = controls.querySelector(".plandl-view-bar").getBoundingClientRect();
  for (const element of controls.querySelectorAll(".plandl-view-bar .plandl-tool, .plandl-mode, .plandl-sun-toggle, .plandl-storey-button")) {
    if (!shows(element)) continue;
    const { left, right } = element.getBoundingClientRect();
    if (left < bar.left - 0.6 || right > bar.right + 0.6) bad.push(`${name(element)} stands out of the bar`);
  }
  for (const element of controls.querySelectorAll(".plandl-menu, .plandl-sun-popover")) {
    if (!shows(element)) continue;
    const { left, right } = element.getBoundingClientRect();
    if (left < -0.6 || right > innerWidth + 0.6) bad.push(`${name(element)} stands out of the window`);
  }
  const storey = controls.querySelector(".plandl-storey-name");
  if (storey.clientWidth < 20 && storey.scrollWidth > storey.clientWidth) bad.push(`the storey has ${storey.clientWidth} px`);
  const place = controls.querySelector(".plandl-sun-chip > span");
  if (shows(place) && place.clientWidth < 40) bad.push(`the place has ${place.clientWidth} px`);
  if (document.documentElement.scrollWidth > innerWidth) bad.push("the page scrolls sideways");
  return bad;
}

const frame = "new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))";
const open = (selector, value) => `document.querySelector("${selector}").open = ${value}`;

describe("in Chrome", { timeout: 120_000, skip: chromePath ? false : "no Chrome here: set CHROME_PATH", concurrency: 3 }, () => {
  const browsers = [];
  /** A page in a browser of its own: Chrome lays out only the front page of each. */
  async function openPage(width, height, options) {
    const browser = await openBrowser();
    browsers.push(browser);
    const page = await browser.page(width, height, options);
    await page.open(address, "window.Viewer");
    return Object.assign(page, { errors: browser.errors });
  }
  before(writePage);
  after(async () => {
    await Promise.all(browsers.map((browser) => browser.close()));
    if (folder) rmSync(folder, { recursive: true, force: true });
  });

  test("no English is left in another language, wherever the reader goes", async () => {
    const page = await openPage(1000, 800);
    const allowed = new Set(["2D", "3D", "Aa", ...await page.run(() => [...Array(12)].map((_, month) => new Intl.DateTimeFormat("sv", { month: "short" }).format(new Date(2026, month, 15)).replace(".", "")))]);
    let source;
    /** Fails for any word that is neither marked, a name in the plan, nor the same in every language. */
    const check = async (where) => {
      await page.run(frame);
      const names = new Set([...source.matchAll(/[\p{L}\p{N}]+/gu)].map(([word]) => word));
      const texts = await page.run(said);
      assert.ok(texts.length > 60, `${where}: ${texts.length} texts`);
      for (const [element, text] of texts) {
        let left = text;
        for (let before; before !== left;) [before, left] = [left, left.replace(/⟦[^⟦⟧]*⟧/g, " ")];
        for (const [word] of left.matchAll(/[\p{L}\p{N}]+/gu)) assert.ok(!/\p{L}/u.test(word) || names.has(word) || allowed.has(word) || word === "UTC", `${where}: ${element} says "${text}"`);
      }
      assert.equal(await page.run("document.querySelectorAll('#page x').length"), 0, `${where}: a word was read as HTML`);
    };
    const show = async (name, options = {}) => {
      source = plan(name);
      await page.run("globalThis.PlanDLWords.sv = PSEUDO");
      await page.run(mount, source, { language: "sv", ...options });
    };
    const model = () => page.until("document.querySelector('.plandl-3d canvas') && !document.querySelector('.plandl-busy-pill') && viewer.state().camera");

    await show("two-storey");
    await check("2D");
    await page.run("document.querySelector('.plandl-storey-button').click()");
    await check("the Storey menu");
    await page.run("document.querySelector('.plandl-sun-toggle').click()");
    await check("the Sun strip");
    await page.run("document.querySelector('.plandl-sun-date-pick').click()");
    await check("the date");
    await page.run("document.querySelector('[aria-pressed=false].plandl-sun-play').click()");
    await check("playing the year");
    await page.run("viewer.apply({ mode: '2d', rotate: 90, mirror: true, units: 'us', clearances: true, sun: { latitude: 69.6, longitude: 18.9, dayOfYear: 172, minutes: 0, north: 30 } })");
    await check("turned, in the light of a place without a name");
    await page.run("viewer.apply({ mode: '3d', look: 'top', style: 'modern', weather: 'rain' })");
    await model();
    await check("3D");
    await page.run("viewer.apply({ mode: '3d', look: 'outside' })");
    await check("outside");
    await page.run("[...document.querySelectorAll('.plandl-mode button')].at(-1).click()");
    await page.until("viewer.state().walk");
    await check("walking");
    await page.run("document.querySelector('.plandl-storey-button').click()");
    await check("where to walk");
    await show("options");
    await page.run("document.querySelector('.plandl-options-button').click()");
    await check("options");
    await show("plot-and-garden");
    await check("a plot");
    // The page loads the 3D view once: on another page, it is not to be had.
    await page.open(address, "window.Viewer");
    await show("two-storey", { three: "nowhere.js", state: { mode: "3d" } });
    await page.until("document.querySelector('.plandl-3d-status')?.textContent");
    await check("no 3D view");
    assert.deepEqual(page.errors, []);
  });

  const WIDTHS = [320, 360, 390, 480, 680, 740, 1000];
  const languages = ["en", ...LANGUAGES];
  for (const part of [0, 1, 2]) {
    const mine = languages.filter((_, index) => index % 3 === part);
    test(`the words fit at every width: ${mine.join(", ")}`, async () => {
      const page = await openPage(WIDTHS[0], 900);
      const wrong = [];
      for (const language of mine) {
        await page.size(WIDTHS[0], 900);
        await page.run(mount, plan("two-storey"), { language });
        const look = async (where) => {
          await page.run(frame);
          wrong.push(...(await page.run(misfits)).map((what) => `${language}, ${where}: ${what}`));
        };
        for (const width of WIDTHS) {
          await page.size(width, 900);
          await look(`${width} px`);
          await page.run(open(".plandl-more", true));
          await look(`${width} px, More`);
          // The strip with the weather, as a styled model has it, and its longest season.
          await page.run(`${open(".plandl-more", false)}; document.querySelector(".plandl-sun-toggle").click(); ${open(".plandl-sun-pop", true)}; document.querySelector(".plandl-sun-weather").hidden = false`);
          await look(`${width} px, Sun`);
          await page.run(`document.querySelector(".plandl-sun-weather").hidden = true; ${open(".plandl-sun-pop", false)}; document.querySelector(".plandl-sun-toggle").click()`);
        }
        // Full screen on a phone held sideways: the bar stands in two columns.
        await page.size(667, 375);
        await page.run("document.querySelector('.plandl-fullscreen').click()");
        await page.until("document.querySelector('.plandl-controls').dataset.layout === 'rail'");
        await look("sideways in full screen");
        await page.run("document.exitFullscreen?.().catch(() => {})");
        await page.until("document.querySelector('.plandl-controls').dataset.layout !== 'rail'");
      }
      assert.deepEqual(wrong, []);
      assert.deepEqual(page.errors, []);
    });
  }

  test("the language changes in place: as if mounted in it, with the view as it was", async () => {
    const page = await openPage(1000, 800);
    const state = { mode: "2d", rotate: 90, storey: "1", sun: { latitude: 48.86, longitude: 2.35, dayOfYear: 172, minutes: 600, north: 20 } };
    const texts = async (options) => {
      await page.run(mount, plan("two-storey"), { state, ...options });
      await page.run(frame);
      return page.run(said);
    };
    const german = await texts({ language: "de" });
    const english = await texts({});
    assert.notDeepEqual(german, english);
    const before = await page.run("viewer.state()");
    await page.run("viewer.setLanguage('de')");
    await page.run(frame);
    assert.deepEqual(await page.run(said), german);
    assert.deepEqual(await page.run("viewer.state()"), before);
    // The buttons still work, and their words follow.
    assert.equal(await page.run("(document.querySelector('.plandl-fit').click(), document.querySelector('.plandl-controls').lang)"), "de");
    await page.run("viewer.setLanguage()");
    await page.run(frame);
    assert.deepEqual(await page.run(said), english);
    // Without one asked for, the language around it.
    await page.run("document.documentElement.lang = 'de'; viewer.setLanguage()");
    await page.run(frame);
    assert.deepEqual(await page.run(said), german);
    assert.deepEqual(page.errors, []);
  });

  test("the 3D view by itself speaks the language it is given, else its page's", async () => {
    const page = await openPage(400, 300);
    const heard = await page.run(async () => {
      await new Promise((onload, onerror) => document.head.append(Object.assign(document.createElement("script"), { src: "3d.js", onload, onerror })));
      const box = document.querySelector("#page");
      const of = (options) => new PlanDL3D.PlanViewer3D(box, options);
      const says = (view) => view.speech.detail("Pet the cat");
      const view = of({ language: "de" });
      const said = [says(view), says(of()), says(of({ language: "de", words: { petCat: "Mieze" } }))];
      box.lang = "es";
      said.push(says(of()));
      view.setLanguage("ja");
      said.push(says(view));
      view.setLanguage();
      return [...said, says(view)];
    });
    const word = (code) => /petCat: "(.*)"/.exec(readFileSync(at(`../../renderer-3d/src/lang/${code}.ts`), "utf8"))[1];
    assert.deepEqual(heard, [word("de"), "Pet the cat", "Mieze", word("es"), word("ja"), word("es")]);
    assert.deepEqual(page.errors, []);
  });

  test("an apartment is not seen from outside, and is walked into from the building's corridor", async () => {
    const page = await openPage(1000, 800);
    const model = () => page.until("document.querySelector('.plandl-3d canvas') && !document.querySelector('.plandl-busy-pill') && viewer.state().camera");
    const now = () => page.run(() => ({ look: viewer.state().look, outside: document.querySelector(".plandl-mode-outside").offsetWidth > 0, storey: document.querySelector(".plandl-storey-name").textContent }));
    await page.run(mount, plan("apartment"));
    await page.run("viewer.apply({ mode: '3d', look: 'outside', style: 'off' })");
    await model();
    assert.deepEqual(await now(), { look: "top", outside: false, storey: "One storey" });
    await page.run("document.querySelector('.plandl-mode-walk').click()");
    await page.until("document.querySelector('.plandl-storey-name').textContent === 'Corridor'");
    await page.run("document.querySelector('.plandl-storey-button').click()");
    assert.deepEqual(await page.run("[...document.querySelectorAll('.plandl-storey-menu button')].map((item) => item.textContent)"), ["Indoors", "In the corridor, at the front door"]);
    // A house is seen from outside as ever.
    await page.run(mount, plan("first-plan"));
    await page.run("viewer.apply({ mode: '3d', look: 'outside', style: 'off' })");
    await model();
    assert.deepEqual(await now(), { look: "outside", outside: true, storey: "One storey" });
    assert.deepEqual(page.errors, []);
  });

  test("with Transitions off every change of view is there at once, and walking is free", async () => {
    const page = await openPage(1000, 800);
    const press = (selector) => page.run(`document.querySelector("${selector}").click()`);
    const model = () => page.until("document.querySelector('.plandl-3d canvas') && !document.querySelector('.plandl-busy-pill') && viewer.state().camera");
    /** The camera right after a press, and once anything that moves has had time to. */
    const cameras = (selector) => page.run(async (selector) => {
      const settled = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const pose = () => JSON.stringify(viewer.state().walk ?? viewer.state().camera);
      document.querySelector(selector).click();
      await settled();
      const soon = pose();
      await new Promise((done) => setTimeout(done, 600));
      return [soon, pose()];
    }, selector);
    await page.run(mount, plan("two-storey"), { style: "off" });
    await press(".plandl-mode-outside");
    await model();
    await page.run("new Promise((done) => setTimeout(done, 4000))");
    const [begun, later] = await cameras(".plandl-mode-3d");
    assert.notEqual(begun, later, "with transitions on the camera flies");

    await press(".plandl-transitions [data-transitions=off]");
    assert.equal(await page.run("document.querySelector('.plandl-transitions [data-transitions=off]').getAttribute('aria-pressed')"), "true");
    for (const mode of ["outside", "3d", "walk", "3d", "outside"]) {
      const [soon, still] = await cameras(`.plandl-mode-${mode}`);
      assert.equal(soon, still, mode);
      assert.equal(await page.run("Boolean(viewer.state().walk)"), mode === "walk");
    }
    // Down to the drawing and back up, with no picture of one over the other.
    for (const mode of ["2d", "3d"]) {
      const papers = await page.run(async (selector) => {
        document.querySelector(selector).click();
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        return [viewer.state().mode, document.querySelectorAll(".plandl-paper").length];
      }, `.plandl-mode-${mode}`);
      assert.deepEqual(papers, [mode, 0]);
    }
    assert.deepEqual(page.errors, []);
  });

  test("in full screen on a touch screen a button leaves only the plan, and brings the controls back", async () => {
    const page = await openPage(390, 844, { touch: true });
    await page.run(mount, plan("two-storey"), { state: { mode: "2d", sun: { latitude: 51.5, longitude: 0, dayOfYear: 172, minutes: 720, north: 0 } } });
    // What shows over and beside the plan, and how much of the screen the plan has.
    const shown = () => page.run(() => {
      const shows = (selector) => [...document.querySelectorAll(selector)].some((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden");
      const { width, height } = document.querySelector(".plandl-drawing").getBoundingClientRect();
      const button = document.querySelector(".plandl-bare-toggle").getBoundingClientRect();
      return { bar: shows(".plandl-view-bar"), sun: shows(".plandl-sun-panel"), zoom: shows(".plandl-zoom"), compass: shows(".plandl-north"), button: shows(".plandl-bare-toggle"), at: [button.x, button.y], all: width === innerWidth && height === innerHeight };
    });
    const full = (on) => page.until(`document.querySelector(".plandl-stage").classList.contains("plandl-stage-full") === ${on}`);
    const press = (selector) => page.run(`document.querySelector("${selector}").click()`).then(() => page.run(frame));
    assert.equal((await shown()).button, false, "not in the page");
    for (const [width, height, layout] of [[390, 844, "rows"], [844, 390, "rail"]]) {
      await page.size(width, height);
      await press(".plandl-fullscreen");
      await full(true);
      await page.until(`document.querySelector(".plandl-stage").dataset.layout === "${layout}"`);
      const before = await shown();
      assert.deepEqual({ ...before, at: 0 }, { bar: true, sun: true, zoom: true, compass: true, button: true, at: 0, all: false }, layout);
      await press(".plandl-bare-toggle");
      assert.deepEqual(await shown(), { bar: false, sun: false, zoom: false, compass: false, button: true, at: before.at, all: true }, `${layout}, only the plan`);
      assert.equal(await page.run("document.querySelector('.plandl-bare-toggle').title"), "Show the controls");
      await press(".plandl-bare-toggle");
      assert.deepEqual(await shown(), before, `${layout}, the controls again`);
      // Leaving full screen brings them back too.
      await press(".plandl-bare-toggle");
      await press(".plandl-fullscreen");
      await full(false);
      assert.equal((await shown()).bar, true);
      assert.equal((await shown()).button, false);
    }
    assert.deepEqual(page.errors, []);
  });

  test("the sun on terraces and balconies moves with the time's slider, on the drawing there is", async () => {
    const page = await openPage(1000, 800);
    for (const name of ["steps-and-railings", "sauna-pool-garage"]) {
      await page.run(mount, plan(name), { state: { mode: "2d", sun: { latitude: 48.86, longitude: 2.35, dayOfYear: 172, minutes: 600, north: 20 } } });
      await page.run(frame);
      const seen = await page.run(async () => {
        const svg = document.querySelector(".plandl-stage-drawing > svg, svg[viewBox]:has(.plandl-sunlight)");
        const lit = () => [...svg.querySelectorAll(".plandl-sunlight > path")].map((path) => path.outerHTML);
        const masked = () => [...svg.querySelectorAll(".plandl-sunlight > [mask]")].every((path) => svg.querySelector(path.getAttribute("mask").slice(4, -1)));
        const slider = document.querySelector(".plandl-sun-time");
        const at = async (minutes) => {
          slider.value = String(minutes);
          slider.dispatchEvent(new Event("input", { bubbles: true }));
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return { floors: lit(), masked: masked(), same: svg.isConnected };
        };
        return [await at(540), await at(1020), await at(Number(slider.min))];
      });
      const [morning, evening, night] = seen;
      assert.ok(morning.floors.length > 1 && evening.floors.length === morning.floors.length, name);
      assert.notDeepEqual(morning.floors, evening.floors);
      assert.deepEqual(night.floors, [], "none with the sun down");
      assert.ok(seen.every(({ masked, same }) => masked && same), "each with its own mask, on the same drawing");
    }
    assert.deepEqual(page.errors, []);
  });

  test("the drawing's sun on the floors of rooms has the shade of the building on it", async () => {
    const page = await openPage(1000, 800);
    await page.run(mount, plan("steps-and-railings"), { state: { mode: "2d", sun: { latitude: 48.86, longitude: 2.35, dayOfYear: 172, minutes: 600, north: 20 } } });
    await page.run(frame);
    const shaded = await page.run(async () => {
      const slider = document.querySelector(".plandl-sun-time");
      const counts = [];
      for (let minutes = 480; minutes <= 1140; minutes += 60) {
        slider.value = String(minutes);
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        counts.push(document.querySelectorAll(".plandl-sunlight > polygon[mask]").length);
      }
      return counts;
    });
    assert.ok(shaded.some((count) => count > 0), shaded.join());
    assert.deepEqual(page.errors, []);
  });

  test("the Sun panel offers a page's cities, and still shows a place that is not among them", async () => {
    const page = await openPage(1000, 800);
    const vienna = { name: "Vienna", latitude: 48.21, longitude: 16.37, timeZone: "Europe/Vienna" };
    const delhi = { name: "Delhi", latitude: 28.61, longitude: 77.21, utcOffset: 5.5 };
    const panel = async (options) => {
      await page.run(mount, plan("two-storey"), options);
      await page.run(frame);
      return page.run(() => {
        if (document.querySelector(".plandl-sun-panel").hidden) document.querySelector(".plandl-sun-toggle").click();
        const select = document.querySelector(".plandl-sun-popover select");
        return { cities: [...select.options].map(({ text }) => text), city: select.selectedOptions[0].text, listed: !select.closest("label").hidden, sun: viewer.state().sun, time: document.querySelector(".plandl-sun-time-pick strong").textContent };
      });
    };
    const usual = await panel({});
    assert.equal(usual.cities.length, 35);
    assert.equal(usual.city, "London");
    assert.equal((await panel({ language: "es" })).city, "Londres");

    const own = await panel({ cities: [vienna, delhi] });
    assert.deepEqual(own.cities.slice(0, 2), ["Vienna", "Delhi"]);
    assert.equal(own.cities.length, 3);
    assert.equal(own.city, "Vienna");
    assert.equal((await panel({ cities: [vienna, delhi], city: "Delhi" })).city, "Delhi");

    // In June Vienna's clock has summer time; a view's minutes are standard time.
    const june = await panel({ cities: [vienna], state: { sun: { latitude: 48.21, longitude: 16.37, dayOfYear: 172, minutes: 720, north: 0 } } });
    assert.equal(june.time, "13:00");
    assert.equal(june.sun.minutes, 720);

    // A link's place: one of the built-in cities by its name, another by its coordinates.
    const paris = await panel({ cities: [vienna], state: { sun: { latitude: 48.857, longitude: 2.352, dayOfYear: 80, minutes: 600, north: 0 } } });
    assert.equal(paris.sun.latitude, 48.857);
    const nowhere = await panel({ cities: [vienna], state: { sun: { latitude: 1.5, longitude: 2.5, dayOfYear: 80, minutes: 600, north: 0 } } });
    assert.equal(nowhere.city, nowhere.cities.at(-1));
    assert.deepEqual([nowhere.sun.latitude, nowhere.sun.longitude], [1.5, 2.5]);

    // No cities: a latitude and longitude only.
    const none = await panel({ cities: [] });
    assert.equal(none.listed, false);
    assert.equal(none.sun.latitude, 51.507);

    // A wrong list leaves the page as it was.
    const error = await page.run((source) => {
      const element = document.createElement("div");
      try {
        Viewer.mountViewer(element, { source, cities: [{ name: "Vienna", latitude: 482, longitude: 16.37, utcOffset: 1 }] });
      } catch (error) {
        return [error.message, element.outerHTML];
      }
    }, plan("two-storey"));
    assert.deepEqual(error, ["PlanDL: cities[0] (Vienna): latitude must be a number from -90 to 90, not 482", "<div></div>"]);
    assert.deepEqual(page.errors, []);
  });

  test("a place chosen on one page is there on another with other cities", async () => {
    const page = await openPage(1000, 800);
    const bergen = { name: "Bergen", latitude: 60.39, longitude: 5.32, timeZone: "Europe/Oslo" };
    const delhi = { name: "Delhi", latitude: 28.61, longitude: 77.21, utcOffset: 5.5 };
    const shown = await page.run((source, bergen, delhi) => {
      const kept = new Map();
      const storage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value), removeItem: (key) => void kept.delete(key) };
      const select = (cities) => {
        window.viewer?.destroy();
        const element = document.createElement("div");
        document.querySelector("#page").replaceChildren(element);
        window.viewer = Viewer.mountViewer(element, { source, storage, cities });
        document.querySelector(".plandl-sun-toggle").click();
        return document.querySelector(".plandl-sun-popover select");
      };
      const first = select([delhi, bergen]);
      const before = first.value;
      first.value = "Bergen";
      first.dispatchEvent(new Event("change", { bubbles: true }));
      const again = select([delhi]);
      return { before, after: again.value, options: again.options.length, latitude: viewer.state().sun?.latitude };
    }, plan("two-storey"), bergen, delhi);
    assert.deepEqual(shown, { before: "Delhi", after: "Bergen", options: 3, latitude: 60.39 });
    assert.deepEqual(page.errors, []);
  });
});
