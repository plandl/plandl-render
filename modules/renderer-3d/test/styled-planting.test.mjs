// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the bushes, flower beds and grass of a garden in
// the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { borderFlower, flowerParts } from "../dist/styled/flowers.js";
import { batches } from "../dist/styled/geometry.js";
import { autumnLeaf, grassTuft, seedLawn } from "../dist/styled/groundcover.js";
import { borderShrub } from "../dist/styled/shrubs.js";
import { finite } from "./styled-plot.mjs";
import { example, STYLES, styledScene } from "./styled.mjs";

const { solids } = styledScene(example("garden-plants"));
const petals = (part) => part.material === "bloom" || part.material === "petal";

test("a flower bed keeps its soil and the middles of its clumps, with flowers of each style's own on stalks", () => {
  const beds = solids.filter((solid) => solid.fitting === "FLOWERS");
  assert.ok(beds.length > 0);
  for (const bed of beds) {
    const middles = bed.parts.filter(petals).map(({ plant }) => [plant.x, plant.y, plant.seed]);
    const sizes = new Set();
    for (const style of STYLES) {
      const [soil, ...plants] = flowerParts(bed, style);
      assert.equal(soil, bed.parts[0]);
      const of = (material) => plants.filter((part) => part.material === material);
      assert.deepEqual(
        of("stalk").map(({ plant }) => [plant.x, plant.y, plant.seed]),
        middles
      );
      // Six flowers a clump, each with nine triangles of pollen.
      assert.equal(of("pollen").length, middles.length);
      assert.ok(of("pollen").every((part) => part.faces.length === 6 * 9 * 9));
      assert.ok(plants.some((part) => part.faces.some((value, i) => i % 3 === 2 && value > soil.top + 400)));
      sizes.add(plants.filter(petals).reduce((sum, part) => sum + part.faces.length, 0));
      const xs = soil.footprint.map((point) => point.x);
      const ys = soil.footprint.map((point) => point.y);
      for (const { plant, faces } of plants) {
        assert.equal(plant.z, soil.top);
        assert.ok(faces.length > 0 && faces.length % 9 === 0);
        for (let i = 0; i < faces.length; i += 3) {
          assert.ok(faces[i] >= Math.min(...xs) && faces[i] <= Math.max(...xs));
          assert.ok(faces[i + 1] >= Math.min(...ys) && faces[i + 1] <= Math.max(...ys));
          assert.ok(faces[i + 2] >= soil.top && faces[i + 2] <= bed.top);
        }
      }
      for (const { material, plants: tags, positions } of batches({ solids: [bed] }, style, new Set())) {
        if (material !== "soil") assert.equal(tags.length, (positions.length / 3) * 4);
      }
    }
    assert.equal(sizes.size, 3);
  }
});

test("a bush has the leaves and blossom of its species, within the dome the scene gives it", () => {
  const bushes = solids.filter((solid) => solid.fitting === "BUSH");
  assert.deepEqual(new Set(bushes.map((bush) => bush.plantType)), new Set(["DECIDUOUS", "EVERGREEN", "FLOWERING"]));
  for (const bush of bushes) {
    const drawn = batches({ solids: [bush] }, "modern", new Set());
    const has = (material) => drawn.some((batch) => batch.material === material);
    assert.ok(has("bark"));
    assert.equal(has("blossom"), bush.plantType === "FLOWERING");
    assert.equal(has("evergreen"), bush.plantType === "EVERGREEN");
    const xs = bush.footprint.map((point) => point.x);
    const ys = bush.footprint.map((point) => point.y);
    for (const { material, positions, plants } of drawn) {
      if (material !== "bark" && material !== "evergreen") assert.equal(plants.length, (positions.length / 3) * 4);
      for (let i = 0; i < positions.length; i += 3) {
        const [x, y, z] = [positions[i] * 1000, positions[i + 1] * 1000, positions[i + 2] * 1000];
        assert.ok(z >= bush.bottom - 1e-6 && z <= bush.top + 1e-6);
        assert.ok(x >= Math.min(...xs) && x <= Math.max(...xs) && y >= Math.min(...ys) && y <= Math.max(...ys));
      }
    }
  }
});

test("grass grows on the plot's lawn alone, not on its paths or in its beds", () => {
  const footprint = [
    { x: 6000, y: 4000 },
    { x: 9000, y: 4000 },
    { x: 6000, y: 7000 }
  ];
  const bed = [
    { x: 6500, y: 4000 },
    { x: 7000, y: 4500 },
    { x: 6500, y: 5000 },
    { x: 6000, y: 4500 }
  ];
  const lawn = { id: "plot:Garden:1", material: "lawn", top: 0, footprint };
  const path = { ...lawn, id: "path:Garden:2", material: "terrace", footprint: footprint.map((point) => ({ ...point, x: point.x + 4000 })) };
  let seed = 9182;
  const rand = () => (seed = Math.imul(seed, 48271) >>> 0) / 4294967296;
  let tufts = 0;
  seedLawn({ ground: -250, solids: [lawn, { id: "bed", fitting: "FLOWERS", footprint: bed }, path] }, rand, (x, y, z, w, d, h) => {
    assert.ok(x >= 6 && y >= 4 && x + y <= 13.00001);
    assert.ok(Math.abs(x - 6.5) + Math.abs(y - 4.5) > 0.5);
    assert.ok(z > 0.25 && z < 0.25 + h && w > 0 && d > 0);
    tufts += 1;
  });
  assert.ok(tufts > 20);
});

test("a tuft, a leaf, a shrub and the flowers of the borders are coloured triangles", () => {
  for (const geometry of [grassTuft(), autumnLeaf(), borderShrub(), borderFlower(false), borderFlower(true)]) {
    const { position, normal, color } = geometry.attributes;
    assert.ok(position.count > 15 && position.count % 3 === 0);
    for (const attribute of [position, normal, color]) {
      assert.equal(attribute.count, position.count);
      finite(attribute.array);
    }
    geometry.dispose();
  }
});
