import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveSource } from "@plandl/core";
import { buildScene } from "@plandl/3d";
import { renderSvg } from "@plandl/svg";

test("the beach is one selectable band with the sand next to the fence and water beyond", () => {
  const { plan } = resolveSource(JSON.stringify({
    version: "1.0",
    "plot:Coast": { points: [[0, 0], [15000, 0], [16000, 20000], [0, 18000]], "fence:2": { edge: 2, beyond: "beach" } }
  }));
  const svg = renderSvg(plan);
  assert.match(svg, /data-beyond="BEACH"[^>]*>.*?#78cbd4.*?#f3d594/s);
  const solid = buildScene(plan).solids.find(s => s.id === "beyond:Coast:2");
  assert.deepEqual(solid.parts.map(p => p.material), ["sand", "water"]);
  const edge = plan.plot.edges[1];
  const distance = p => (edge.start.x - p.x) * edge.inward.x + (edge.start.y - p.y) * edge.inward.y;
  const [sand, water] = solid.parts.map(p => p.footprint.map(distance));
  assert.ok(Math.abs(Math.min(...sand)) < 0.01);
  assert.ok(Math.abs(Math.max(...sand) - Math.min(...water)) < 0.01);
  // The scene rounds plan coordinates to tenths of a millimetre.
  assert.ok(Math.abs(Math.max(...water) - 3000) < 0.1);
});
