// The drawing's own words in another language (words.ts): English is the default, and names in the plan stay as they are.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parsePlan, resolvePlan } from "@plandl/core";
import { renderSvg } from "../dist/index.js";
import german from "../dist/lang/de.js";
import { DRAWING_WORDS, speaking } from "../dist/words.js";

const planOf = (name) => {
  const { document, diagnostics } = parsePlan(readFileSync(new URL(`../../../test/plans/${name}.plandl.json`, import.meta.url), "utf8"));
  return resolvePlan(document, diagnostics);
};
const PSEUDO = Object.fromEntries(Object.entries(DRAWING_WORDS).map(([id, text]) => [id, typeof text === "string" ? `⟦${text}⟧` : Object.fromEntries(Object.entries(text).map(([form, words]) => [form, `⟦${words}⟧`]))]));
const texts = (svg) => [...svg.matchAll(/>([^<>]*\p{L}[^<>]*)</gu)].map(([, text]) => text);

test("no English is left on a drawing in another language", () => {
  for (const name of ["two-storey", "plot-and-garden", "house-and-shed", "steps-and-railings", "stair-shapes", "terrace-under-roof", "uneven-stair", "basement"]) {
    const plan = planOf(name);
    const names = readFileSync(new URL(`../../../test/plans/${name}.plandl.json`, import.meta.url), "utf8");
    for (const options of [{}, { units: "us" }, { gridLabels: "numbers" }]) {
      const svg = renderSvg(plan, { grid: true, clearances: true, keepGridSpace: true, words: PSEUDO, ...options });
      for (const text of texts(svg)) {
        const left = text.replace(/⟦[^⟦⟧]*(⟦[^⟦⟧]*⟧[^⟦⟧]*)*⟧/g, "").replace(/[\s·,():]+/g, " ").trim();
        assert.ok(left.split(" ").every((word) => !/\p{L}/u.test(word) || names.includes(word)), `${name}: "${text}"`);
      }
    }
  }
});

test("numbers have the language's decimal mark, and counts its plural", () => {
  const polish = speaking({ language: "pl", words: { storeyCount: { one: "{n} a", few: "{n} b", many: "{n} c", other: "{n} d" } } });
  assert.deepEqual([1, 2, 5].map((n) => polish.storeys(n)), ["1 a", "2 b", "5 c"]);
  assert.equal(polish.dimension(3600), "3,6 m");
  assert.equal(speaking({}).dimension(3600), "3.6 m");
  assert.equal(speaking({ language: "de-AT", units: "us" }).dimension(3600), speaking({ units: "us" }).dimension(3600));
  // The words a language leaves out are English, with English plurals.
  assert.equal(speaking({ language: "ja", words: {} }).storeys(1), "1 storey");
});

test("a loaded language is asked for by its tag, and one that is not is English, told once", (t) => {
  const plan = planOf("two-storey");
  const drawn = renderSvg(plan, { language: "de-AT" });
  assert.match(drawn, /PlanDL-Grundriss/);
  assert.match(drawn, /\d,\d+ m²/);
  assert.equal(renderSvg(plan, { language: "de", words: german }), drawn);
  assert.match(renderSvg(plan, { language: "de", words: { stairUp: "HOCH" } }), />HOCH</);
  const warn = t.mock.method(console, "warn", () => {});
  assert.equal(renderSvg(plan, { language: "sv" }), renderSvg(plan));
  assert.equal(renderSvg(plan, { language: "sv" }), renderSvg(plan));
  assert.equal(warn.mock.callCount(), 1);
  assert.throws(() => renderSvg(plan, { language: "deutsch!" }), /is not a language tag/);
});
