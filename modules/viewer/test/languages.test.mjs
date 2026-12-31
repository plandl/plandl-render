// The viewer's languages (src/lang, src/words.ts, src/speech.ts): each has every word, and says it with the same blanks,
// and which one a viewer speaks. What a page looks like in them is in browser.test.mjs.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { parsePlan, resolvePlan } from "@plandl/core";
import { renderSvg } from "@plandl/svg";
import { CITIES, modelSpeech } from "@plandl/3d";
import { build } from "esbuild";
import { browserBundle } from "../../../scripts/build-viewer.mjs";
import { loadedWords as loadedFor } from "../../renderer/dist/language.js";
import { MODEL_WORDS } from "../../renderer-3d/dist/words.js";
import { DRAWING_WORDS } from "../../renderer/dist/words.js";
import { controlsMarkup } from "../dist/controls-template.js";
import { Speech } from "../dist/speech.js";
import { ENGLISH } from "../dist/words.js";

const LANGUAGES = readdirSync(new URL("../src/lang", import.meta.url)).map((file) => file.replace(/\.ts$/, "")).sort();
const all = { ...ENGLISH, ...DRAWING_WORDS, ...MODEL_WORDS };
const loadedWords = (tag) => loadedFor(tag, "view");
const words = Object.fromEntries(await Promise.all(LANGUAGES.map(async (code) => [code, (await import(`../dist/lang/${code}.js`)).default])));

/** Every text in a language's words, by where it is: "storeyCount.one". */
const texts = (from) => Object.entries(from).flatMap(([id, value]) => (typeof value === "string" ? [[id, value]] : Object.entries(value).map(([key, text]) => [`${id}.${key}`, text])));
const blanks = (text) => [...text.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).sort();

test("there are the ten languages of plandl.com besides English, in each package", () => {
  assert.deepEqual(LANGUAGES, ["de", "es", "fr", "it", "ja", "pl", "pt", "ru", "tr", "zh"]);
  for (const other of ["renderer", "renderer-3d"]) assert.deepEqual(readdirSync(new URL(`../../${other}/src/lang`, import.meta.url)).sort(), LANGUAGES.map((code) => `${code}.ts`));
});

test("each word is in one package, the one that says it", () => {
  assert.equal(Object.keys(all).length, Object.keys(ENGLISH).length + Object.keys(DRAWING_WORDS).length + Object.keys(MODEL_WORDS).length);
});

test("a package by itself speaks a language of which only its own words are loaded, and the others do not", async () => {
  const before = globalThis.PlanDLWords;
  const { default: drawing } = await import("../../renderer/dist/lang/de.js");
  try {
    globalThis.PlanDLWords = { de: drawing };
    assert.equal(renderSvg(plan, { language: "de" }), renderSvg(plan, { language: "de", words: words.de }));
    assert.equal(modelSpeech({ around: "de" }).language, "en");
    const viewer = new Speech({ around: "de" });
    assert.deepEqual([viewer.language, viewer.t("walk"), viewer.model.weather("rain")], ["en", "Walk", "Rain"]);
  } finally {
    globalThis.PlanDLWords = before;
  }
});

for (const code of LANGUAGES) {
  test(`${code} has every word, and none left over`, () => {
    assert.deepEqual(Object.keys(words[code]).sort(), Object.keys(all).sort());
    assert.deepEqual(Object.keys(words[code].cities).sort(), CITIES.map(({ name }) => name).sort());
    assert.equal(words[code].storeyNames.length, ENGLISH.storeyNames.length);
    assert.equal(words[code].compassPoints.length, 8);
    assert.equal(new Set(words[code].compassPoints).size, 8);
    for (const [id, text] of texts(words[code])) {
      assert.equal(typeof text, "string", id);
      assert.ok(text.trim() === text && text !== "", `${id}: "${text}"`);
    }
  });

  test(`${code} fills the same blanks as English`, () => {
    for (const [id, text] of Object.entries(all)) {
      if (typeof text !== "string") continue;
      // A storey's number may be counted from the ground, {n}, or as people there count it, {nth}.
      if (id === "storeyNumber") assert.match(words[code][id], /^[^{}]*\{(n|nth)\}[^{}]*$/, id);
      else assert.deepEqual(blanks(words[code][id]), blanks(text), id);
    }
    const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
    // Spanish, French, Italian and Portuguese say "many" only for millions.
    const needed = forms.filter((form) => form !== "many" || ["ru", "pl"].includes(code));
    for (const form of needed) if (form !== "one" || code !== "tr") assert.ok(words[code].storeyCount[form], `storeyCount.${form}`);
    for (const form of Object.values(words[code].storeyCount)) assert.deepEqual(blanks(form), ["n"]);
  });
}

test("no text is still the English one, but for names and words that are the same", () => {
  // Words of more than one letter that a language shares with English, by hand: anything else is one left untranslated.
  const shared = {
    de: ["styleModern", "zoom", "winter", "pause", "sunset"],
    es: ["zoom", "tropical"],
    fr: ["options", "source", "style", "zoom", "latitude", "longitude", "pause", "tropical", "transitions"],
    it: ["zoom", "styleCountry"],
    ja: ["stairUp", "stairDown"],
    pl: [],
    pt: ["zoom", "latitude", "longitude", "tropical"],
    ru: [],
    tr: ["styleModern", "styleArtDeco"],
    zh: []
  };
  const units = ["unitMetric", "unitUs", "metres", "squareMetres", "squareFeet", "northLetter"];
  for (const code of LANGUAGES) {
    const same = Object.keys(all).filter((id) => typeof all[id] === "string" && words[code][id] === all[id] && !units.includes(id));
    assert.deepEqual(same.filter((id) => !shared[code].includes(id)), [], code);
  }
});

const bundled = (entry) => build({ ...browserBundle, entryPoints: [fileURLToPath(new URL(entry, import.meta.url))], write: false, metafile: true });

test("a language file puts its words where a script tag's viewer looks, under its code", async () => {
  await Promise.all(LANGUAGES.map(async (code) => {
    assert.deepEqual(globalThis.PlanDLWords[code], words[code]);
    const { outputFiles, metafile } = await bundled(`../dist/lang/${code}.js`);
    const page = {};
    new Function("globalThis", outputFiles[0].text)(page);
    assert.deepEqual(page.PlanDLWords, { [code]: words[code] });
    // And brings nothing else with it.
    assert.deepEqual(Object.keys(metafile.inputs).filter((file) => !/dist\/(lang\/..|language|internal)\.js$/.test(file)), []);
  }));
});

test("the viewer carries no language but English", async () => {
  const { metafile } = await bundled("../dist/auto.js");
  assert.deepEqual(Object.keys(metafile.inputs).filter((file) => file.includes("/lang/")), []);
});

const said = [];
const { warn } = console;
afterEach(() => {
  console.warn = warn;
  said.length = 0;
});
const listen = () => { console.warn = (text) => said.push(text); };

test("a tag finds its words by the whole of it, then by what it begins with", () => {
  assert.deepEqual(loadedWords("de"), words.de);
  assert.deepEqual(loadedWords("de-AT"), words.de);
  assert.deepEqual(loadedWords("pt-BR"), words.pt);
  assert.deepEqual(loadedWords("zh-Hans-CN"), words.zh);
  assert.equal(loadedWords("nl"), undefined);
  const own = { view: "Aasicht", walk: "Loufe" };
  globalThis.PlanDLWords["de-CH"] = own;
  try {
    assert.equal(loadedWords("de-CH"), own);
    assert.deepEqual(loadedWords("de"), words.de);
  } finally {
    delete globalThis.PlanDLWords["de-CH"];
  }
});

test("a viewer speaks the language asked for, else its page's, else English", () => {
  listen();
  assert.equal(new Speech().t("walk"), "Walk");
  assert.equal(new Speech({ around: "es" }).t("walk"), "Recorrer");
  assert.equal(new Speech({ around: "es", language: "ja" }).t("walk"), "ウォーク");
  assert.equal(new Speech({ language: "pt_BR" }).language, "pt-BR");
  // A page in a language that is not loaded has the English viewer, without a word about it: it did not ask.
  const dutch = new Speech({ around: "nl" });
  assert.equal(dutch.t("walk"), "Walk");
  assert.equal(dutch.language, "en");
  assert.equal(dutch.day(80), "21 Mar");
  // A page's lang can be anything.
  assert.equal(new Speech({ around: "not a language" }).language, "en");
  assert.deepEqual(said, []);
});

test("a language asked for that is not loaded is told, and is English; one that is no tag is an error", () => {
  listen();
  const speech = new Speech({ language: "nl" });
  assert.equal(speech.t("walk"), "Walk");
  assert.equal(speech.language, "en");
  assert.equal(said.length, 1);
  assert.match(said[0], /"nl"/);
  assert.throws(() => new Speech({ language: "deutsch!" }), /language "deutsch!" is not a language tag/);
});

test("a page's own words go over the viewer's, and English stands in for what they leave out", () => {
  listen();
  const german = new Speech({ language: "de", words: { walk: "Loslaufen" } });
  assert.equal(german.t("walk"), "Loslaufen");
  assert.equal(german.t("sun"), "Sonne");
  // A language of the page's own.
  const dutch = new Speech({ language: "nl", words: { walk: "Lopen", cities: { London: "Londen" } } });
  assert.equal(dutch.t("walk"), "Lopen");
  assert.equal(dutch.t("sun"), "Sun");
  assert.equal(dutch.language, "nl");
  assert.equal(dutch.model.city("London"), "Londen");
  assert.equal(dutch.model.city("Paris"), "Paris");
  assert.equal(new Speech({ words: { walk: "Stroll" } }).language, "en");
  assert.deepEqual(said, []);
});

test("dates, times and degrees are the language's", () => {
  const at = (language) => { const speech = new Speech({ language }); return [speech.day(80), speech.time(14 * 60 + 5), speech.coordinate(-0.13), speech.list(["A", "B", "C"])]; };
  assert.deepEqual(at("en"), ["21 Mar", "14:05", "-0.13°", "A, B and C"]);
  assert.deepEqual(at("de"), ["21. März", "14:05", "-0,13°", "A, B und C"]);
  assert.deepEqual(at("ja").slice(0, 2), ["3月21日", "14:05"]);
  assert.equal(new Speech({ language: "en-US" }).time(14 * 60 + 5).replace(/\s/, " "), "2:05 PM");
});

test("storeys are named as people there count them", () => {
  const storeys = (language) => { const speech = new Speech({ language }); return [0, 1, 11].map((level) => speech.storeyName(level)); };
  assert.deepEqual(storeys("en"), ["Ground floor", "First floor", ENGLISH.storeyNumber.replace(/\{(n|nth)\}/, (_, id) => (id === "n" ? 11 : 12))]);
  assert.deepEqual(storeys("ru"), ["Первый этаж", "Второй этаж", "12-й этаж"]);
  assert.deepEqual(storeys("de"), ["Erdgeschoss", "1. Obergeschoss", "11. Obergeschoss"]);
  assert.deepEqual(storeys("ja"), ["1階", "2階", "12階"]);
});

const plan = resolvePlan(parsePlan(readFileSync(new URL("../../../test/plans/two-storey.plandl.json", import.meta.url), "utf8")).document, []);

test("a language's words draw the plan too, and only its words change", () => {
  const spanish = renderSvg(plan, { language: "es", words: words.es });
  assert.match(spanish, /Plano de PlanDL/);
  assert.match(spanish, />SUBE</);
  assert.match(spanish, /\d,\d+ m²/);
  assert.equal(renderSvg(plan, { language: "en", words: {} }), renderSvg(plan));
  assert.equal(renderSvg(plan, { language: "es", words: words.es }), spanish);
});

test("words are text, whatever they hold", () => {
  const speech = new Speech({ words: Object.fromEntries(Object.entries(ENGLISH).filter(([, text]) => typeof text === "string").map(([id]) => [id, `<b>"&${id}`])) });
  const markup = controlsMarkup({}, "dimensions", speech);
  assert.doesNotMatch(markup, /<b>/);
  assert.doesNotMatch(renderSvg(plan, { words: { stairUp: "<b>", openBelow: "<b>", floorPlan: "<b>" } }), /<b>/);
});
