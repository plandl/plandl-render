// How the drawings show what plandl/plandl checks in modules/core/test/corner-unit.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseLines, resolvePlan } from "@plandl/core/internal";
import { renderSvg } from "@plandl/svg";

// A kitchen 3.5 x 3.5m inside, its door at the bottom.
const draw = (...lines) => {
  const parsed = parseLines(["VERSION 1.0", "GRID LINES_X=[3.6m] LINES_Y=[3.6m]", "ROOM NAME=K TYPE=KITCHEN X=[0,1] Y=[0,1]", "DOOR BETWEEN=[OUTSIDE,K] SIDE=BOTTOM WIDTH=900mm", ...lines].join("\n") + "\n");
  const plan = resolvePlan(parsed.document, parsed.diagnostics);
  assert.deepEqual(plan.diagnostics.filter(({ severity }) => severity === "error"), []);
  const svg = renderSvg(plan, { labels: false });
  return (type) => svg.match(new RegExp(`<g data-furniture="${type}".*?(?=<g data-furniture|$)`, "s"))[0];
};
/** The lines along the edges of a worktop, as [x1, y1, x2, y2]. */
const edges = (body) => [...body.matchAll(/<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)" fill="none" stroke="#2d3748" stroke-width="26"/g)].map((match) => match.slice(1).map(Number));
const has = (body, ...edge) => edges(body).some((other) => other.every((value, index) => value === edge[index]));
const START = "SINK WALL=K_TOP OFFSET=0 WIDTH=900mm CORNER=START";
const END = "SINK WALL=K_TOP OFFSET=2.6m WIDTH=900mm CORNER=END";

test("a corner sink is cut across at the front, its bowl turned to it", () => {
  const sink = draw(START)("SINK");
  assert.match(sink, /data-shape="CORNER"/);
  assert.match(sink, /M 0 0 L 900 0 L 900 600 L 600 900 L 0 900 Z/);
  assert.ok(has(sink, 900, 600, 600, 900), "its front");
  // The bowl's own axes: along the front, and out to it.
  assert.match(sink, /matrix\(-0\.70711 0\.70711 0\.70711 0\.70711 [\d.]+ [\d.]+\)/);
  assert.doesNotMatch(sink, /matrix\(-1 0 0 1/);
  assert.match(draw(END)("SINK"), /<g transform="matrix\(-1 0 0 1 900 0\)"><path d="M 0 0 L 900 0 L 900 600 L 600 900 L 0 900 Z"/, "at END, the same mirrored");
});

test("alone it has a line at each end; between two runs the worktop goes on without one", () => {
  const alone = draw(START)("SINK");
  assert.ok(has(alone, 900, 0, 900, 600));
  assert.ok(has(alone, 0, 900, 600, 900));
  for (const [corner, along, across] of [
    [START, "CABINET WALL=K_TOP OFFSET=900mm WIDTH=1.2m", "OVEN WALL=K_LEFT OFFSET=2m WIDTH=600mm"],
    [END, "CABINET WALL=K_TOP OFFSET=1.4m WIDTH=1.2m", "OVEN WALL=K_RIGHT OFFSET=2m WIDTH=600mm"]
  ]) {
    const piece = draw(corner, along, across);
    assert.deepEqual(edges(piece("SINK")).filter(([x1, y1, x2, y2]) => (x1 === 900 && x2 === 900) || (y1 === 900 && y2 === 900)), []);
    // Nor has the cabinet beside it, but at its other end.
    const sides = edges(piece("CABINET")).filter(([x1, , x2]) => x1 === x2);
    assert.deepEqual(sides, [corner === START ? [1200, 0, 1200, 600] : [0, 0, 0, 600]]);
    assert.equal(edges(piece("OVEN")).filter(([x1, , x2]) => x1 === x2).length, 1);
  }
});

test("a deeper cabinet beside it shows the end that stands out", () => {
  const cabinet = draw(START, "CABINET WALL=K_TOP OFFSET=900mm WIDTH=1.2m DEPTH=700mm")("CABINET");
  assert.ok(has(cabinet, 0, 600, 0, 700));
});

test("a corner cabinet is that worktop without a bowl, and runs on into the units beside it", () => {
  for (const corner of [START, END]) {
    const cabinet = corner.replace("SINK", "CABINET");
    const body = draw(cabinet)("CABINET");
    assert.match(body, /data-shape="CORNER"/);
    assert.match(body, /M 0 0 L 900 0 L 900 600 L 600 900 L 0 900 Z/);
    assert.deepEqual(edges(body), edges(draw(corner)("SINK")).filter(([x1]) => x1 >= 0 && x1 <= 900).slice(0, 5));
    assert.doesNotMatch(body, /<rect|<ellipse/);
  }
  const beside = draw("CABINET WALL=K_TOP OFFSET=0 WIDTH=900mm CORNER=START", "SINK WALL=K_TOP OFFSET=900mm WIDTH=800mm", "OVEN WALL=K_LEFT OFFSET=2m WIDTH=600mm");
  assert.deepEqual(edges(beside("CABINET")).filter(([x1, y1, x2, y2]) => (x1 === 900 && x2 === 900) || (y1 === 900 && y2 === 900)), []);
  assert.deepEqual(edges(beside("SINK")).filter(([x1, , x2]) => x1 === x2).map(([x1]) => x1).filter((x) => x === 0), []);
});

test("a corner basin has a curved or a cut front, its oval bowl turned to it, at either end", () => {
  const basin = (rest) => draw(`SINK WALL=K_TOP ${rest}`)("SINK");
  const curved = basin("OFFSET=0 WIDTH=400mm SHAPE=QUADRANT CORNER=START");
  assert.match(curved, /data-shape="QUADRANT"/);
  assert.match(curved, /M 0 0 H 400 V 120 A 280 280 0 0 1 120 400 H 0 Z/);
  assert.match(curved, /<g transform="matrix\(0\.70711 -0\.70711 0\.70711 0\.70711 [\d.]+ [\d.]+\)"><ellipse/);
  assert.match(basin("OFFSET=0 WIDTH=400mm SHAPE=PENTAGON CORNER=START"), /M 0 0 H 400 V 180 L 180 400 H 0 Z/);
  assert.match(basin("OFFSET=3m WIDTH=500mm DEPTH=400mm SHAPE=PENTAGON CORNER=END"), /<g transform="matrix\(-1 0 0 1 500 0\)"><path d="M 0 0 H 500 V 180 L 180 400 H 0 Z"/);
});
