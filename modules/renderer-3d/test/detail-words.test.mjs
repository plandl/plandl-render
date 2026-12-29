// What the pointer says over the things that move (detail-words.ts): every label in the source has a word, so that none is
// left in English in another language.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { DETAIL_WORDS, detailLabel } from "../dist/detail-words.js";

const LABEL = /"((?:Open|Close|Draw|Turn|Pet|Pull|Push)(?: [a-zA-Z]+)+)"/g;

test("every label of a detail has a word", () => {
  const folder = new URL("../src/styled/", import.meta.url);
  const labels = new Set(readdirSync(folder, { recursive: true }).filter((file) => file.endsWith(".ts")).flatMap((file) => [...readFileSync(new URL(file, folder), "utf8").matchAll(LABEL)].map(([, label]) => label)));
  assert.deepEqual([...labels].sort(), Object.values(DETAIL_WORDS).sort());
});

test("a label is said in the words given, and as it is without them", () => {
  assert.equal(detailLabel("Pet the cat", { petCat: "Погладить кошку" }), "Погладить кошку");
  assert.equal(detailLabel("Pet the cat", {}), "Pet the cat");
  assert.equal(detailLabel("Pet the cat", undefined), "Pet the cat");
  assert.equal(detailLabel("Something new", { petCat: "x" }), "Something new");
});
