// PNGs in the languages (png.ts): Roboto has the letters of the words a drawing writes, but Chinese and Japanese ones,
// which come from the system's fonts or from ones that are given.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parsePlan, resolvePlan } from "@plandl/core";
import { renderSvg } from "../dist/index.js";
import { renderPng } from "../dist/png.js";

const languages = await Promise.all(readdirSync(new URL("../src/lang", import.meta.url)).map(async (file) => [file.slice(0, -3), (await import(`../dist/lang/${file.slice(0, -3)}.js`)).default]));
const font = (name) => fileURLToPath(new URL(`../fonts/${name}`, import.meta.url));

/** The characters a TrueType font has, from its cmap's table of the basic plane (format 4). */
function characters(path) {
  const data = readFileSync(path);
  const tables = Array.from({ length: data.readUInt16BE(4) }, (_, index) => 12 + index * 16);
  const cmap = data.readUInt32BE(tables.find((at) => data.toString("latin1", at, at + 4) === "cmap") + 8);
  const found = new Set();
  for (let index = 0; index < data.readUInt16BE(cmap + 2); index += 1) {
    const table = cmap + data.readUInt32BE(cmap + 8 + index * 8);
    if (data.readUInt16BE(table) !== 4) continue;
    const segments = data.readUInt16BE(table + 6) / 2;
    for (let segment = 0; segment < segments; segment += 1) {
      const last = data.readUInt16BE(table + 14 + segment * 2);
      for (let code = data.readUInt16BE(table + 16 + (segments + segment) * 2); code <= last && code < 0xffff; code += 1) found.add(code);
    }
  }
  return found;
}

test("the bundled fonts have every letter of eight of the languages", () => {
  const fonts = ["Roboto-Regular.ttf", "Roboto-Bold.ttf"].map((name) => characters(font(name)));
  const lacking = languages.filter(([, words]) => [...JSON.stringify(Object.values(words))].some((letter) => fonts.some((has) => !has.has(letter.codePointAt(0)))));
  assert.deepEqual(lacking.map(([code]) => code).sort(), ["ja", "zh"]);
});

const { document, diagnostics } = parsePlan(readFileSync(new URL("../../../test/plans/two-storey.plandl.json", import.meta.url), "utf8"));
const plan = resolvePlan(document, diagnostics);
const png = (svg, options) => Buffer.from(renderPng(svg, { width: 500, ...options }).png);

test("a drawing in another language is a PNG in it, without the system's fonts", () => {
  const drawn = ["en", "ru", "pl", "tr"].map((language) => {
    const svg = renderSvg(plan, { language });
    const picture = png(svg, { systemFonts: false });
    assert.ok(picture.equals(png(svg)), language);
    return picture.toString("base64");
  });
  assert.equal(new Set(drawn).size, 4);
});

test("fonts that are given are used for what the others lack", () => {
  const svg = renderSvg(plan);
  // With no fonts of the package's own there is no text, until one is given.
  const none = { fontDirectory: "/nowhere", systemFonts: false };
  assert.ok(!png(svg, none).equals(png(svg, { ...none, fontFiles: [font("Roboto-Regular.ttf")] })));
});
