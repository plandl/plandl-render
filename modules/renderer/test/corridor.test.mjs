// node --test modules/renderer/test/corridor.test.mjs (after npm run build): the piece of the building's corridor drawn
// outside an apartment's front door.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { orientPlan, resolvePlan, parsePlan } from "@plandl/core";
import { renderSvg } from "@plandl/svg";

const JSON_PLAN = JSON.parse(readFileSync(new URL("../../../test/plans/apartment.plandl.json", import.meta.url), "utf8"));
const planOf = (json) => {
  const { document, diagnostics } = parsePlan(typeof json === "string" ? json : JSON.stringify(json));
  const plan = resolvePlan(document, diagnostics);
  assert.deepEqual(plan.diagnostics.filter(({ severity }) => severity === "error"), []);
  return plan;
};
const asHouse = () => {
  const { apartment, ...flat } = JSON_PLAN["plan:Flat"];
  return { version: "1.0", "plan:Flat": flat };
};
const box = (svg) => /viewBox="([^"]*)"/.exec(svg)[1].split(" ").map(Number);

test("an apartment has the corridor outside its front door, named and fading, and no size on it", () => {
  const svg = renderSvg(planOf(JSON_PLAN));
  const [, drawn] = /<g class="plandl-corridor">(.*?)<\/g>/s.exec(svg);
  assert.match(drawn, /linearGradient/);
  assert.match(drawn, />Corridor<\/text>/);
  assert.equal(svg.match(/class="plandl-corridor"/g).length, 1);
  assert.doesNotMatch(drawn, /m²|\d m</);
});

test("the sheet has room for it, and the same house without \"apartment\" is drawn without it", () => {
  const flat = renderSvg(planOf(JSON_PLAN));
  const house = renderSvg(planOf(asHouse()));
  assert.doesNotMatch(house, /plandl-corridor/);
  assert.ok(box(flat)[3] >= box(house)[3] + 1500, `${box(flat)} ${box(house)}`);
  assert.equal(box(flat)[2], box(house)[2]);
});

test("without labels it has no name, in another language that language's, and it turns with the plan", async () => {
  const plan = planOf(JSON_PLAN);
  assert.doesNotMatch(renderSvg(plan, { labels: false }), /Corridor/);
  assert.match(renderSvg(plan, { labels: false }), /plandl-corridor/);
  const { default: words } = await import("../dist/lang/de.js");
  assert.match(renderSvg(plan, { language: "de", words }), />Hausflur</);
  const turned = renderSvg(planOf(orientPlan(JSON.stringify(JSON_PLAN), 1)));
  assert.match(turned, /plandl-corridor-floor-y/);
  assert.match(turned, />Corridor</);
});

test("the drawing is the same each time", () => {
  assert.equal(renderSvg(planOf(JSON_PLAN)), renderSvg(planOf(JSON_PLAN)));
});
