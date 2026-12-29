// What the tests of the styles' gardens and streets share: a plan laid out as one site, and a canvas for Node.js.
import assert from "node:assert/strict";
import { buildScene } from "@plandl/3d";
import { bathroomModel } from "../dist/styled/bathroom.js";
import { diningModel } from "../dist/styled/dining.js";
import { siteFeatures } from "../dist/styled/site-features.js";
import { sitePlan } from "../dist/styled/site-plan.js";
import { resolveAny } from "../../../test/plans.mjs";

/** A plan with its buildings' rooms brought up into it, and its scene with the styles' notes: what the modules here take. */
export function styledSite(source) {
  const { plan: resolved } = resolveAny(typeof source === "string" ? source : JSON.stringify(source));
  assert.deepEqual(
    resolved.diagnostics.filter(({ severity }) => severity === "error"),
    []
  );
  const scene = buildScene(resolved);
  const plan = sitePlan(resolved, scene);
  return { plan, model: siteFeatures(diningModel(bathroomModel(scene, plan), plan), plan) };
}

/** A plot with neighbours on every side but the road along its first edge. */
export const emptyPlot = (points, items = {}) => ({
  version: "1.0",
  "plot:Site": { points, beyond: "neighbour", "fence:1": { edge: 1, beyond: "road" }, "gate:Gate": { edge: 1, offset: 3000 }, ...items }
});

export function finite(values) {
  for (const value of values) assert.ok(Number.isFinite(value), `${value}`);
}

/** Gives a test a canvas that draws nothing, and the names of what was called on every one it made. */
export function blankCanvas(t) {
  const before = globalThis.document;
  const calls = [];
  const context = new Proxy(
    {},
    {
      get: (_, name) => () => {
        calls.push(name);
        return { addColorStop() {} };
      },
      set: () => true
    }
  );
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  t.after(() => {
    if (before === undefined) delete globalThis.document;
    else globalThis.document = before;
  });
  return calls;
}
