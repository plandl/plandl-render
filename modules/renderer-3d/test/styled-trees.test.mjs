// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the trees, the garden and what stands round a
// plot in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Matrix4, Vector3 } from "three";
import { area, clipConvex, convexPieces } from "@plandl/core/geometry";
import { CITIES, seasonAt, SUMMER } from "@plandl/3d";
import { elevations } from "../dist/styled/details.js";
import { landscape } from "../dist/styled/landscape.js";
import { NEIGHBOUR_HOMES } from "../dist/styled/neighbour-homes.js";
import { plotTrees } from "../dist/styled/plot-trees.js";
import { planting } from "../dist/styled/plotless.js";
import { surroundings } from "../dist/styled/surroundings.js";
import { dropsLeaves, localTree, treeRegion } from "../dist/styled/tree-regions.js";
import { grove } from "../dist/styled/trees.js";
import { blankCanvas, emptyPlot, finite, styledSite } from "./styled-plot.mjs";
import { example, oneRoom, STYLES } from "./styled.mjs";

const WINTER = seasonAt(15, 51.5);
const AUTUMN = seasonAt(300, 51.5);
const HOMES = new Set(NEIGHBOUR_HOMES.map((home) => home.name));
const planted = (sides) => sides.flatMap(({ trees, garden }) => [...trees, ...garden]);
const bytes = (attribute) => Buffer.from(attribute.array.slice().buffer);

/** Crowns against the actual pieces of lawn, cut round paths and buildings. */
function checkPlanting({ plan, model }) {
  const sides = plotTrees(plan, model);
  assert.deepEqual(planted(sides), planted(plotTrees(plan, model)));
  assert.ok(planted(sides).length <= 66);
  const plot = convexPieces(plan.plot.points);
  const lawn = model.solids.filter((s) => s.id.startsWith("plot:")).map((s) => s.footprint);
  const occupied = model.solids.flatMap((s) => {
    if (s.id.startsWith("gate@")) return [s.footprint, ...(s.open ?? []).map((part) => part.footprint)];
    return s.id.startsWith("furniture@") ? [s.footprint] : [];
  });
  for (const { edge, trees, garden } of sides) {
    if (["ROAD", "FOOTPATH", "FIELD", "CLIFF"].includes(edge.beyond)) assert.equal(trees.length, 0);
    for (const tree of [...garden, ...trees]) {
      finite([tree.x, tree.y, tree.z, tree.r, tree.h]);
      const crown = Array.from({ length: 24 }, (_, i) => ({
        x: 1000 * (tree.x + tree.r * Math.cos((i * Math.PI) / 12)),
        y: 1000 * (tree.y + tree.r * Math.sin((i * Math.PI) / 12))
      }));
      const overlap = (pieces) => pieces.reduce((sum, piece) => sum + area(clipConvex(crown, piece)), 0);
      assert.ok(overlap(occupied) < 1);
      if (garden.includes(tree)) assert.ok(Math.abs(area(crown) - overlap(lawn)) < 1);
      else assert.ok(overlap(plot) < 1);
    }
  }
  return sides;
}

test("every plot is planted the same each time, clear of its paths, gates and buildings", () => {
  for (const name of [
    "basement-garage",
    "carport",
    "garden-plants",
    "house-and-shed",
    "outdoor-furniture",
    "plot-and-garden",
    "sauna-pool-garage",
    "site-roofs"
  ]) {
    checkPlanting(styledSite(example(name)));
  }
});

test("large and concave plots share their trees between the edges", () => {
  for (const points of [
    [
      [0, 0],
      [160000, 0],
      [160000, 130000],
      [0, 130000]
    ],
    [
      [0, 0],
      [36000, 0],
      [36000, 23000],
      [25000, 23000],
      [25000, 8000],
      [18000, 10000],
      [18000, 22000],
      [0, 22000]
    ]
  ]) {
    const sides = checkPlanting(styledSite(emptyPlot(points)));
    assert.ok(sides[1].trees.length && sides.at(-1).trees.length);
  }
});

test("the neighbours' trees keep off their roofs, and a garden gets no more trees than it lacks", () => {
  for (const name of ["sauna-pool-garage", "garden-plants"]) {
    const { plan, model } = styledSite(example(name));
    const sides = plotTrees(plan, model);
    // One for each 50 m² of garden, the plan's own counted.
    const added = sides.reduce((sum, side) => sum + side.garden.length, 0);
    assert.ok(added > 0 && added + model.trees.length <= Math.ceil(plan.plot.gardenArea / 50e6), name);
    const full = { ...model, trees: Array(10).fill(model.trees[0]) };
    assert.ok(
      plotTrees(plan, full).every((side) => side.garden.length === 0),
      name
    );
    let neighbours = 0;
    for (const { lot, trees, at, dx, dy } of sides) {
      if (!lot) continue;
      neighbours += 1;
      assert.ok(trees.length > 1);
      const { x, y } = at(lot.u, (lot.near + lot.far) / 2);
      for (const tree of trees) {
        const along = Math.abs((tree.x - x) * dx + (tree.y - y) * dy);
        const across = Math.abs((tree.y - y) * dx - (tree.x - x) * dy);
        assert.ok(Math.hypot(Math.max(0, along - lot.span / 2), Math.max(0, across - (lot.far - lot.near) / 2)) > tree.r);
      }
    }
    assert.ok(neighbours > 0, name);
  }
});

test("a plan's trees keep their five types, and the Christmas lights sit on their trunks and branches", () => {
  const { model } = styledSite(example("garden-plants"));
  assert.equal(new Set(model.trees.map((tree) => tree.type)).size, 5);
  const strings = model.festive.filter((string) => string.kind === "garden");
  const trees = model.trees.filter((tree) => tree.type !== "CONIFER");
  assert.equal(strings.length, trees.length);
  for (const style of STYLES) {
    for (const [i, tree] of trees.entries()) {
      const { group, lights } = grove([tree], style);
      const wood = group.getObjectByName("wood");
      const stems = Array.from({ length: wood.count }, (_, index) => {
        const matrix = new Matrix4();
        wood.getMatrixAt(index, matrix);
        const radius = new Vector3().setFromMatrixColumn(matrix, 0).length();
        return { inverse: matrix.invert(), radius };
      });
      assert.equal(lights.length, 1);
      const [{ bulbs, storey }] = lights;
      assert.equal(storey, strings[i].storey);
      finite(bulbs);
      let onTrunk = 0;
      let onBranches = 0;
      const local = new Vector3();
      for (let j = 0; j < bulbs.length; j += 3) {
        const at = new Vector3().fromArray(bulbs, j).multiplyScalar(0.001);
        // In a stem's own space the tapered cylinder runs from -0.5 to 0.5.
        const contact = stems.findIndex(({ inverse, radius }) => {
          local.copy(at).applyMatrix4(inverse);
          const surface = 1 - 0.52 * (local.z + 0.5);
          return Math.abs(local.z) <= 0.5001 && Math.abs(Math.hypot(local.x, local.y) - surface) * radius <= 0.03;
        });
        assert.ok(contact >= 0, `${tree.type}: a bulb in the air at ${at.toArray()}`);
        if (contact === 0) onTrunk += 1;
        else onBranches += 1;
      }
      assert.ok(onTrunk > 5 && onBranches > 10);
    }
    // The trees round a plot are not the plan's own: no lights.
    assert.deepEqual(grove(trees, style, "plot").lights, []);
  }
});

test("a crown turns in autumn, is bare in winter and comes back the same in summer; needles whiten with snow", () => {
  const tree = { x: 1, y: 2, z: 0, r: 2, h: 7, base: 2 };
  const trees = grove(
    [
      { ...tree, type: "DECIDUOUS" },
      { ...tree, x: 9, type: "CONIFER" }
    ],
    "modern"
  );
  const leaves = trees.group.getObjectByName("leaves");
  const needles = trees.group.getObjectByName("needles");
  const shown = () => [leaves.instanceMatrix, leaves.instanceColor, needles.instanceColor].map(bytes);
  trees.season(SUMMER);
  const summer = shown();
  trees.season(AUTUMN);
  assert.notDeepEqual(shown()[1], summer[1]);
  trees.season(WINTER);
  assert.equal(leaves.visible, false);
  assert.equal(needles.visible, true);
  assert.notDeepEqual(shown()[2], summer[2]);
  trees.season(SUMMER);
  assert.equal(leaves.visible, true);
  assert.deepEqual(shown(), summer);
});

const SQUARE = [
  [0, 0],
  [16000, 0],
  [16000, 16000],
  [0, 16000]
];
const closedIn = () => styledSite({ version: "1.0", "plot:Site": { points: SQUARE, beyond: "neighbour" } });
/** The neighbours' houses among what stands round a plot: the only meshes there named after a plan. */
const housesIn = (context) => context.group.children.filter((child) => HOMES.has(child.name));

test("the neighbours' houses keep their shadows whatever the trees do", () => {
  const { plan, model } = closedIn();
  for (const style of STYLES) {
    const context = surroundings(plan, style, model);
    const trees = () => context.group.children.filter((child) => child.isGroup).flatMap((stand) => stand.children);
    assert.equal(housesIn(context).length, 4);
    assert.ok(trees().length > 0);
    for (const on of [true, false]) {
      context.setTreeShadows(on);
      context.plant(on ? "northern" : "coastal");
      assert.ok(trees().every((mesh) => mesh.castShadow === on));
      assert.ok(housesIn(context).every((house) => house.visible && house.castShadow && house.receiveShadow));
    }
    context.dispose();
  }
});

test("snow lies on the neighbours' roofs, their windows light up at dusk, and both go back", () => {
  const { plan, model } = closedIn();
  const context = surroundings(plan, "country", model);
  for (const house of housesIn(context)) {
    const colours = () => bytes(house.geometry.attributes.color);
    const day = colours();
    context.season(WINTER);
    const snowy = colours();
    assert.notDeepEqual(snowy, day);
    context.evening(1);
    assert.notDeepEqual(colours(), snowy);
    context.evening(0);
    context.season(SUMMER);
    assert.deepEqual(colours(), day);
  }
  context.dispose();
});

test("each climate has its own trees, a city's the same a little way off, and none in the tropics is ever bare", () => {
  assert.equal(new Set(CITIES.map((city) => treeRegion(city))).size, 6);
  assert.equal(treeRegion(), "temperate");
  for (const city of CITIES) {
    const region = treeRegion(city);
    assert.equal(treeRegion({ latitude: city.latitude + 0.3, longitude: city.longitude - 0.3 }), region, city.name);
    for (const setting of ["garden", "forest"]) {
      for (let i = 0; i < 21; i++) {
        const tree = localTree({ setting, draw: i / 21, x: 0, y: 0, z: 0, r: 2, base: 2, h: 6 }, region);
        assert.ok(tree.type && tree.base > 0 && tree.base < tree.h);
        if (region === "tropical") assert.equal(dropsLeaves(tree.type), false);
      }
    }
  }
});

test("another climate plants other trees in the same places and leaves the houses and the plan's own trees", (t) => {
  blankCanvas(t);
  const { plan, model } = styledSite(emptyPlot(SQUARE, { "tree:1": { type: "birch", at: [8500, 7500], width: 3500 } }));
  assert.equal(model.trees[0].type, "BIRCH");
  const authored = structuredClone(model.trees);
  const context = surroundings(plan, "modern", model, "foothills");
  const houses = housesIn(context);
  assert.ok(houses.length > 0);
  const before = context.leafSources;
  assert.ok(before.some((tree) => tree.type === "FRUIT"));
  context.season(WINTER);
  context.plant("tropical");
  const places = (trees) => trees.map(({ x, y, z, h, r }) => [x, y, z, h, r]);
  assert.deepEqual(places(context.leafSources), places(before));
  assert.ok(context.leafSources.every((tree) => ["EVERGREEN", "PALM"].includes(tree.type)));
  assert.deepEqual(housesIn(context), houses);
  context.plant("foothills");
  assert.deepEqual(context.leafSources, before);
  assert.deepEqual(model.trees, authored);
  // Planted in winter, the trees are bare from the start.
  const leaves = context.group.children.flatMap((stand) => stand.children).filter((mesh) => mesh.name === "leaves");
  assert.ok(leaves.length > 0 && leaves.every((mesh) => !mesh.visible));
  context.dispose();
});

test("a snowstorm covers the road once, and clearing it brings the markings back", (t) => {
  const calls = blankCanvas(t);
  const { plan, model } = styledSite(emptyPlot(SQUARE));
  const context = surroundings(plan, "modern", model);
  const count = (name) => calls.filter((call) => call === name).length;
  context.snowstorm(false);
  assert.equal(count("putImageData"), 0);
  context.snowstorm(true);
  context.snowstorm(true);
  assert.equal(count("getImageData"), 1);
  context.snowstorm(false);
  context.snowstorm(false);
  assert.equal(count("putImageData"), 1);
  context.dispose();
});

test("a house without a plot has beds and trees clear of the building and its entrances", () => {
  for (const name of ["first-plan", "two-storey", "three-bedroom-house"]) {
    const { plan, model } = styledSite(example(name));
    const garden = planting(model);
    assert.ok(garden.beds.length > 0);
    for (const [x, y] of garden.beds) assert.ok(!garden.inside(x, y) && garden.clear(x, y));
    const input = { model, plan, snowDepth: { value: 0 }, elevation: elevations(plan, model) };
    const land = landscape(input);
    assert.ok(land.near.length > 0);
    for (const tree of land.near) assert.ok(!garden.inside(tree.x, tree.y) && garden.clear(tree.x, tree.y, tree.r));
    assert.ok(land.paving.length > 0, `${name}: a paved approach`);
    const again = landscape(input);
    assert.deepEqual(again.near, land.near);
    assert.deepEqual(
      again.group.children.map((mesh) => bytes(mesh.instanceMatrix)),
      land.group.children.map((mesh) => bytes(mesh.instanceMatrix))
    );
    again.dispose();
    land.dispose();
  }
});

test("snow buries the grass and the flowers, and only a garden without a plot casts shadows", () => {
  const house = styledSite(oneRoom({ "door:Entry": { wall: "bottom", offset: 2000, width: 900 } }));
  const land = landscape({ ...house, snowDepth: { value: 0 } });
  const drawn = () => land.group.children.filter((mesh) => mesh.visible).length;
  land.season(SUMMER);
  assert.equal(drawn(), land.group.children.length);
  land.season(WINTER);
  assert.deepEqual(
    land.group.children.filter((mesh) => !mesh.visible).map((mesh) => mesh.name),
    ["grass", "flower", "flower"]
  );
  land.season(SUMMER);
  assert.equal(drawn(), land.group.children.length);
  land.castShadow(true);
  assert.ok(land.group.children.every((mesh) => mesh.castShadow));
  land.castShadow(false);
  assert.ok(land.group.children.every((mesh) => !mesh.castShadow));
  land.dispose();

  const woods = landscape({ ...styledSite(emptyPlot(SQUARE)), snowDepth: { value: 0 } });
  assert.deepEqual([woods.near, woods.paving], [[], []]);
  woods.castShadow(true);
  assert.ok(woods.group.children.every((mesh) => !mesh.castShadow));
  woods.dispose();
});

test("another climate changes the garden's trees and the distant woods, not its lawn, beds or paving", () => {
  const { plan, model } = styledSite(example("first-plan"));
  const mulch = { dispose: () => assert.fail("the soil's texture is not the garden's to free") };
  const land = landscape({ model, plan, snowDepth: { value: 0 }, elevation: elevations(plan, model), mulch });
  land.season(AUTUMN);
  const kept = land.group.children.filter((mesh) => mesh.name !== "woods");
  const woods = land.group.children.filter((mesh) => mesh.name === "woods");
  assert.ok(kept.length > 0 && woods.length > 0);
  const near = land.near;
  land.plant("oasis");
  assert.deepEqual(
    land.near.map(({ x, y, r, h }) => [x, y, r, h]),
    near.map(({ x, y, r, h }) => [x, y, r, h])
  );
  assert.notDeepEqual(land.near, near);
  assert.ok(kept.every((mesh) => mesh.parent === land.group) && woods.every((mesh) => mesh.parent === null));
  // What is planted in autumn has autumn's colours.
  const tints = land.group.children.map((mesh) => mesh.material.color.getHexString());
  assert.equal(new Set(tints).size, 1);
  assert.notEqual(tints[0], "ffffff");
  land.dispose();
});
