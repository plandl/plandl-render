// node --test modules/renderer-3d/test/*.test.mjs (after npm run build) — the choice of style and of weather, and that Off,
// the plain look, stays light: nothing the styles are drawn with is loaded until one is chosen.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import * as plandl3d from "@plandl/3d";

const { DEFAULT_STYLE, parseStyle, parseWeather, STYLE_NAMES, STYLES, WEATHERS } = plandl3d;

test("the styles and what they are called", () => {
  assert.deepEqual(STYLES, ["off", "modern", "art-deco", "country"]);
  assert.deepEqual(
    STYLES.map((style) => STYLE_NAMES[style]),
    ["Off", "Modern", "Art Deco", "Country"]
  );
  assert.ok(STYLES.includes(DEFAULT_STYLE));
  assert.throws(() => STYLES.push("baroque"));
});

test("reads a written style and weather, and nothing else", () => {
  for (const style of STYLES) assert.equal(parseStyle(style), style);
  for (const weather of WEATHERS) assert.equal(parseWeather(weather), weather);
  for (const value of [null, undefined, "", "on", "auto", "Art Deco", "constructor"]) {
    assert.equal(parseStyle(value), undefined);
    assert.equal(parseWeather(value), undefined);
  }
});

test("Shading is gone: the style says whether corners are shaded", () => {
  for (const name of Object.keys(plandl3d)) assert.doesNotMatch(name, /shading|occlusion/i);
});

/** Every module a built one loads as it starts: its imports, and theirs, but not what it loads later with import(). */
function loadedWith(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  for (const [, from] of readFileSync(entry, "utf8").matchAll(/^(?:import|export)\s(?:[^;"]*?\sfrom\s)?"([^"]+)";/gm)) {
    if (from.startsWith(".")) loadedWith(fileURLToPath(new URL(from, `file://${entry}`)), seen);
    else seen.add(from);
  }
  return seen;
}

test("the plain look has no ambient occlusion, and loads none of what the styles are drawn with", () => {
  const dist = fileURLToPath(new URL("../dist/", import.meta.url));
  const viewer = [...loadedWith(`${dist}viewer.js`)].map((path) => path.replace(dist, ""));
  assert.ok(viewer.includes("walk.js") && viewer.includes("sky.js"), "the walk over the imports works");
  assert.deepEqual(
    viewer.filter((path) => path.includes("postprocessing") || path.startsWith("styled/")),
    []
  );
  const styled = [...loadedWith(`${dist}styled/look.js`)];
  assert.ok(
    styled.some((path) => path.includes("GTAOPass")),
    "a style has it"
  );
  // What works without three.js still does.
  assert.deepEqual(
    [...loadedWith(`${dist}index.js`)].filter((path) => path === "three" || path.startsWith("three/")),
    []
  );
});
