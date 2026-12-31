// Looks for flicker in every test plan and in a house of every kind of furniture, for flicker.test.mjs (the plain look)
// and flicker-<style>-<n>.test.mjs. A style takes the most time, so its plans are shared out to files that run side by side.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { describe, flicker } from "./flicker.mjs";
import { furnished } from "./flicker-furniture.mjs";
import { plainFaces, resolved, styledFaces } from "./flicker-scenes.mjs";

const PLANS = new URL("../../../test/plans/", import.meta.url);

/** What flickers and stays, each with the reason. */
const KNOWN = [
  {
    // The compiler ends the stair's railing in line with the end of a wall that is cut off under the flight: 43 cm², at the
    // foot of the railing. Each step's piece is cut to its step, so that it cannot be drawn a little longer or shorter.
    plan: "wardrobe-under-stairs",
    pair: [/^stair:Stair:railing~/, /^wall:Ground:join:/]
  }
];
const known = (plan, { a, b }) => KNOWN.some(({ plan: name, pair: [p, q] }) => name === plan && ((p.test(a.id) && q.test(b.id)) || (p.test(b.id) && q.test(a.id))));

/** Tests that nothing flickers in a style ("off" for the plain look), in the plans of share `part` of `parts`. */
export function steady(style, part = 1, parts = 1) {
  const plans = readdirSync(PLANS)
    .filter((file) => file.endsWith(".plandl.json"))
    .sort()
    .map((file) => [file.replace(".plandl.json", ""), fileURLToPath(new URL(file, PLANS))]);
  const houses = furnished().map((house, i) => [`furniture ${i + 1}`, house]);
  for (const [name, source] of [...plans, ...houses].filter((_, i) => i % parts === part - 1)) {
    test(`${name}: nothing flickers, ${style}`, async () => {
      const made = await resolved(source);
      const faces = style === "off" ? plainFaces(made.scene) : styledFaces(made, style);
      const found = flicker(faces).filter((pair) => !known(name, pair));
      assert.ok(found.length === 0, `${found.length} pairs of faces flicker: move one of each, or cut it away where it is hidden\n${found.slice(0, 20).map(describe).join("\n")}`);
    });
  }
}
