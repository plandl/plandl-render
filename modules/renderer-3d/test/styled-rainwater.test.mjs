// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the gutters, rain pipes and ridges of the
// styles' roofs, and the frames of their carports.
import assert from "node:assert/strict";
import { test } from "node:test";
import { batches } from "../dist/styled/geometry.js";
import { outlet, rainwater, roofRuns } from "../dist/styled/rainwater.js";
import { carportFrame, isCarport } from "../dist/styled/roof-joinery.js";
import { finite } from "./styled-plot.mjs";
import { example, STYLES, styledScene } from "./styled.mjs";

const pitched = (solids) => solids.filter((solid) => solid.kind === "roof" && solid.surfaces);

test("roofs of every shape collect their water at the eaves and bring it down a wall or a post", () => {
  for (const name of ["first-plan", "two-storey", "courtyard-house", "townhouse", "veranda", "site-roofs", "house-and-shed", "three-storey-house"]) {
    const { solids } = styledScene(example(name));
    const roofs = pitched(solids);
    const pipes = roofs.flatMap((roof) => roofRuns(roof).filter((run) => !run.ridge && outlet(run, roof, solids)));
    assert.ok(pipes.length > 0, name);
    for (const style of STYLES) {
      const parts = roofs.flatMap((roof) => rainwater(roof, solids, style));
      for (const { positions } of parts) {
        assert.equal(positions.length % 9, 0);
        finite(positions);
      }
      // A pipe is of the metal and its clamps are of the trim.
      assert.equal(parts.filter((part) => part.downpipe).length, 2 * pipes.length, `${name} ${style}`);
    }
  }
});

test("a gable roof has an eave on either side and one ridge, and each style a gutter of its own", () => {
  const { solids } = styledScene(example("two-storey"));
  const [roof] = pitched(solids);
  const runs = roofRuns(roof);
  assert.equal(runs.filter((run) => run.ridge).length, 1);
  const [first, second] = runs.filter((run) => !run.ridge);
  assert.equal(runs.length, 3);
  assert.ok(Math.abs(first.dx * second.dx + first.dy * second.dy + 1) < 1e-9);
  const profiles = STYLES.map((style) => rainwater(roof, solids, style).find((part) => !part.downpipe && part.ridge === undefined).positions.length);
  assert.equal(new Set(profiles).size, 3);
  for (const style of STYLES) {
    const drawn = batches({ solids: [roof] }, style, new Set());
    assert.ok(drawn.every((batch) => batch.phase === "roof" && batch.ceiling));
    assert.ok(drawn.some((batch) => batch.pieces.some((piece) => piece.part?.ridge !== undefined)));
  }
});

test("a pipe goes down a wall from top to bottom, not across the glass between a window's sill and its head", () => {
  const footprint = [
    { x: 0, y: 400 },
    { x: 3000, y: 400 },
    { x: 3000, y: 680 },
    { x: 0, y: 680 }
  ];
  const wall = { id: "wall", kind: "wall", sides: "outer-wall", footprint, outdoors: [{ x: 1500, y: 400 }], bottom: 0, top: 2700, storey: 0 };
  const run = { x: 0, y: 0, z: 2950, dx: 1, dy: 0, length: 3000, ridge: false };
  const roof = { id: "roof:0:0" };
  assert.ok(outlet(run, roof, [wall]));
  assert.equal(
    outlet(run, roof, [
      { ...wall, top: 900 },
      { ...wall, bottom: 2100 }
    ]),
    undefined
  );
});

test("flat, sloping and gabled carports have beams under their roofs and each style's trim", () => {
  const source = JSON.parse(example("carport"));
  const plot = Object.values(source).find((value) => Object.keys(value).some((key) => key.startsWith("carport:")));
  const carport = plot[Object.keys(plot).find((key) => key.startsWith("carport:"))];
  for (const roofType of [undefined, "shed", "gable"]) {
    if (roofType) carport.roof = { type: roofType };
    const { solids } = styledScene(source);
    const roof = solids.find(isCarport);
    assert.equal(!!roof.surfaces, !!roofType);
    const looks = STYLES.map((style) => {
      const parts = carportFrame(roof, solids, style);
      assert.ok(parts.length >= 2);
      for (const { positions } of parts) {
        assert.ok(positions.length >= 108);
        finite(positions);
      }
      return parts.map(({ material, positions }) => `${material} ${positions.length}`).join();
    });
    assert.equal(new Set(looks).size, 3, `${roofType}`);
    if (roof.surfaces) assert.ok(roofRuns(roof).some((run) => !run.ridge && outlet(run, roof, solids)));
  }
});
