// What the tests of the styles share: a plan's scene with the notes the styles draw it by, and a solid's own axes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildScene } from "@plandl/3d";
import { bathroomModel } from "../dist/styled/bathroom.js";
import { diningModel } from "../dist/styled/dining.js";
import { batches } from "../dist/styled/geometry.js";
import { siteFeatures } from "../dist/styled/site-features.js";
import { sitePlan } from "../dist/styled/site-plan.js";
import { resolveAny } from "../../../test/plans.mjs";

export const STYLES = ["modern", "art-deco", "country"];
const EXAMPLES = new URL("../../../test/plans/", import.meta.url);
export const example = (name) => readFileSync(new URL(`${name}.plandl.json`, EXAMPLES), "utf8");

/** A plan's scene as the styles draw it: its bathrooms, tables, kitchens and the rest marked. */
export function styledScene(source) {
  const { plan } = resolveAny(typeof source === "string" ? source : JSON.stringify(source));
  assert.deepEqual(
    plan.diagnostics.filter(({ severity }) => severity === "error"),
    []
  );
  const scene = buildScene(plan);
  const site = sitePlan(plan, scene);
  return { plan, scene, solids: siteFeatures(diningModel(bathroomModel(scene, site), site), site).solids };
}

/** A house of one room, 6m square, with these things in it. */
export const oneRoom = (room, type = "living") => ({
  version: "1.0",
  "plan:House": { grid: { lines_x: [6000], lines_y: [6000] }, "room:Room": { type, x: [0, 1], y: [0, 1], ...room } }
});

/** Points in a solid's own axes, mm: `a` along its first edge, `d` in from it. */
export function axes(footprint) {
  const [start, end, , last] = footprint;
  const along = (point, to) =>
    ((point.x - start.x) * (to.x - start.x) + (point.y - start.y) * (to.y - start.y)) / Math.hypot(to.x - start.x, to.y - start.y);
  return { width: along(end, end), depth: along(last, last), local: (point) => ({ a: along(point, end), d: along(point, last) }) };
}

/** The corners of the triangles a style draws for a solid, mm, each with its material. */
export function corners(solid, style) {
  return batches({ solids: [solid] }, style, new Set()).flatMap(({ material, positions, normals }) => {
    assert.ok(positions.length > 0 && positions.length === normals.length, `${solid.id}: ${material}`);
    assert.ok(positions.every(Number.isFinite) && normals.every(Number.isFinite), `${solid.id}: ${material}`);
    const mm = (index) => positions[index] * 1000;
    return Array.from({ length: positions.length / 3 }, (_, i) => ({ material, x: mm(3 * i), y: mm(3 * i + 1), z: mm(3 * i + 2) }));
  });
}

/** Parts as text without their materials, to tell whether two styles differ in shape. */
export const shape = (parts) => JSON.stringify(parts.map(({ material, ...part }) => part));

/** A solid laid on another rectangle: `width` by `depth`, turned by `angle` about its first corner, mirrored with `side` -1. */
export function laid(solid, { x, y, width, depth, angle, side = 1 }) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const at = (a, d) => ({ x: x + a * c - side * d * s, y: y + a * s + side * d * c });
  return { ...solid, footprint: [at(0, 0), at(width, 0), at(width, depth), at(0, depth)] };
}
