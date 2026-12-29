// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the neighbours' houses in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { neighbourHouse } from "../dist/styled/neighbour-house.js";
import { NEIGHBOUR_HOMES } from "../dist/styled/neighbour-homes.js";
import { neighbourHome, neighbourPlans } from "../dev/neighbours.mjs";
import { plotSides } from "../dist/styled/plot-trees.js";
import { surroundings } from "../dist/styled/surroundings.js";
import { resolveAny } from "../../../test/plans.mjs";
import { blankCanvas, emptyPlot, finite, styledSite } from "./styled-plot.mjs";
import { STYLES } from "./styled.mjs";

const rectangle = (w, d) => [
  [0, 0],
  [w, 0],
  [w, d],
  [0, d]
];
const lots = (sides) => sides.filter((side) => side.lot);

test("the neighbours' houses are the ones of their plans, which have no errors", () => {
  const plans = neighbourPlans();
  assert.deepEqual(
    NEIGHBOUR_HOMES.map(({ name }) => name),
    plans.map(({ name }) => name)
  );
  for (const [i, { name, source }] of plans.entries()) {
    const { diagnostics, grid } = resolveAny(source).plan;
    assert.deepEqual(
      diagnostics.filter(({ severity }) => severity === "error"),
      [],
      name
    );
    assert.equal(NEIGHBOUR_HOMES[i].area, grid.outerArea, name);
  }
  // One of them made again, as the rest take longer.
  assert.deepEqual(NEIGHBOUR_HOMES[0], JSON.parse(JSON.stringify(neighbourHome(plans[0]))), "run node modules/renderer-3d/dev/neighbours.mjs");
});

test("each neighbour has a house of their own that faces the street, with a path to it, the same in every style", () => {
  const { plan } = styledSite(emptyPlot(rectangle(24000, 32000)));
  const sides = plotSides(plan);
  assert.deepEqual(
    plotSides(plan).map((side) => side.lot),
    sides.map((side) => side.lot)
  );
  const beside = [sides[1], sides[3]];
  assert.equal(lots(sides).length, 3);
  assert.equal(new Set(lots(sides).map((side) => side.lot.home)).size, 3);
  for (const side of beside) {
    const { lot, l } = side;
    assert.ok(Math.abs(lot.face.y + 1) < 1e-9);
    assert.ok(lot.walk.to > lot.walk.from);
    assert.ok(lot.u > lot.span / 2 && l - lot.u > lot.span / 2);
    assert.ok(lot.near > 3 && lot.far < 28);
    const [first, ...rest] = STYLES.map((style) => neighbourHouse(side, lot, style).mesh.geometry.attributes);
    assert.ok(first.position.count > 1500);
    finite(first.position.array);
    for (const other of rest) {
      assert.deepEqual(other.position.array, first.position.array);
      assert.notDeepEqual(other.color.array, first.color.array);
    }
  }
});

test("a neighbour does not live in the house that is on the plot", () => {
  for (const { name, source: text } of neighbourPlans()) {
    const house = JSON.parse(text)["plan:House"];
    const source = emptyPlot(rectangle(40000, 40000), { "building:House": { plan: "House", at: [10000, 10000] } });
    const { plan } = styledSite({ ...source, "plan:House": house });
    const homes = lots(plotSides(plan)).map((side) => side.lot.home);
    assert.equal(homes.length, 3);
    assert.ok(homes.every((home) => home.name !== name));
  }
});

test("another land past one edge leaves the houses past the others as they were", () => {
  const houses = (items) => plotSides(styledSite(emptyPlot(rectangle(30000, 26000), items)).plan).map((side) => side.lot?.home.name);
  const before = houses({});
  const after = houses({ "fence:3": { edge: 3, beyond: "field" } });
  assert.equal(after[2], undefined);
  assert.deepEqual([after[1], after[3]], [before[1], before[3]]);
});

test("a plot too small for a house beside it has none", (t) => {
  blankCanvas(t);
  const { plan, model } = styledSite(emptyPlot(rectangle(9000, 9000)));
  assert.equal(lots(plotSides(plan)).length, 0);
  surroundings(plan, "country", model).dispose();
});
