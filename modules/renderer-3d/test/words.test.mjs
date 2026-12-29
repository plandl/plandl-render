// What the 3D view says (words.ts): every text it has in English has a word, so that none is left in English in another
// language, and modelSpeech says it for a page without the viewer.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { CITIES, modelSpeech, seasonAt, STYLE_NAMES, STYLES, WEATHERS } from "../dist/index.js";
import german from "../dist/lang/de.js";
import { MODEL_WORDS } from "../dist/words.js";

const LABEL = /"((?:Open|Close|Draw|Turn|Pet|Pull|Push)(?: [a-zA-Z]+)+)"/g;
const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const de = modelSpeech({ language: "de" });

test("every label of a detail has a word", () => {
  const folder = new URL("../src/styled/", import.meta.url);
  const labels = new Set(readdirSync(folder, { recursive: true }).filter((file) => file.endsWith(".ts")).flatMap((file) => [...source(`styled/${file}`).matchAll(LABEL)].map(([, label]) => label)));
  assert.deepEqual([...labels].sort(), Object.values(MODEL_WORDS).filter((text) => typeof text === "string" && [...`"${text}"`.matchAll(LABEL)].length > 0).sort());
  for (const label of labels) assert.notEqual(de.detail(label), label);
});

test("every season, weather, style and city has a name", () => {
  const seasons = new Set([0, 20, 51, -34].flatMap((latitude) => Array.from({ length: 365 }, (_, day) => seasonAt(day + 1, latitude).name)));
  assert.equal(seasons.size, 7);
  const ids = ["winter", "spring", "summer", "autumn", "drySeason", "wetSeason", "tropical"];
  assert.deepEqual([...seasons].map((name) => de.season(name)).sort(), ids.map((id) => german[id]).sort());
  assert.deepEqual(WEATHERS.map(de.weather), ["Klar", "Nebel", "Regen", "Gewitter"].map((name, index) => german[["weatherClear", "weatherFog", "weatherRain", "weatherStorm"][index]] ?? name));
  assert.deepEqual(STYLES.map(de.style), [german.styleOff, german.styleModern, german.styleArtDeco, german.styleCountry]);
  assert.equal(de.city("Rome"), "Rom");
  for (const { name } of CITIES) assert.ok(german.cities[name], name);
  const english = modelSpeech();
  assert.deepEqual([...seasons].map((name) => english.season(name)), [...seasons]);
  assert.deepEqual(STYLES.map(english.style), Object.values(STYLE_NAMES));
  assert.deepEqual([english.weather("storm"), english.city("Rome"), english.language], ["Storm", "Rome", "en"]);
});

test("a failure is told in the language, the package's own errors by what they say", () => {
  const errors = [...source("scene.ts").matchAll(/throw new Error\("([^"]+)"\)/g)].map(([, text]) => text);
  assert.deepEqual(errors.map((text) => de.failure(new Error(text))), [german.planErrors, german.planNoGrid]);
  assert.equal(de.failure(new Error("THREE.WebGLRenderer: Error creating WebGL context.")), german.noWebgl);
  assert.equal(de.failure(new Error("Failed to fetch")), german.threeFailed);
  assert.equal(de.failure(), german.threeFailed);
  const english = modelSpeech();
  assert.deepEqual(errors.map((text) => english.failure(new Error(text))), errors);
  assert.equal(english.failure(new Error("Failed to fetch")), "Failed to fetch");
  assert.equal(english.failure("Error creating WebGL context"), MODEL_WORDS.noWebgl);
});

test("words of one's own go over the language's; what is none of them is as it is", () => {
  const own = modelSpeech({ language: "de", words: { petCat: "Mieze kraulen", cities: { Vienna: "Wien" } } });
  assert.equal(own.detail("Pet the cat"), "Mieze kraulen");
  assert.equal(own.detail("Open cabinet"), german.openCabinet);
  assert.equal(own.city("Vienna"), "Wien");
  assert.equal(own.detail("Something new"), "Something new");
  assert.equal(own.city("toString"), "toString");
  assert.throws(() => modelSpeech({ language: "deutsch!" }), /is not a language tag/);
});
