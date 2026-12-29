// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): potted plants in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pottedPlantType } from "@plandl/core/geometry";
import { batches } from "../dist/styled/geometry.js";
import { furnitureParts } from "../dist/styled/furniture.js";
import { example, STYLES, styledScene } from "./styled.mjs";

const { plan, solids } = styledScene(example("indoor-plants"));
const plants = solids.filter((solid) => solid.material === "potted");

test("each type of plant has a pot and blades of each style's own, its stems and flowers where they were", () => {
  const types = new Set();
  for (const solid of plants) {
    types.add(pottedPlantType(plan.furniture.find((item) => solid.id === `furniture@${item.location.line}`)));
    const original = structuredClone(solid.parts);
    const pots = new Set();
    const blades = new Set();
    for (const style of STYLES) {
      const parts = furnitureParts(solid, style);
      const end = parts.findIndex((part) => part.material === "compost");
      assert.ok(end > 0);
      pots.add(JSON.stringify(parts.slice(0, end).map(({ footprint, top, form }) => [footprint, top, form])));
      const plant = parts.slice(end);
      let blade;
      assert.equal(plant.length, original.length - 2);
      for (const [i, part] of plant.entries()) {
        const source = original[i + 2];
        assert.equal(part.material, source.material);
        assert.deepEqual(part.footprint, source.footprint);
        assert.equal(part.bottom, source.bottom);
        assert.equal(part.top, source.top);
        const sections = part.form?.sections;
        if (sections?.length === 4 || sections?.length === 7) {
          blade ??= sections;
          assert.deepEqual(sections[0], source.form.sections[0]);
          assert.deepEqual(sections.at(-1), source.form.sections.at(-1));
        } else assert.deepEqual(part, source);
      }
      blades.add(JSON.stringify(blade));
    }
    assert.equal(pots.size, 3);
    assert.equal(blades.size, 3);
    assert.deepEqual(solid.parts, original);
  }
  assert.deepEqual(types, new Set(["PALM", "FLOWERING", "UPRIGHT", "LEAFY"]));
});

test("a pot stays within its rim and reaches from the floor to its soil, on a raised floor too", () => {
  const lift = (part) => ({ ...part, bottom: part.bottom + 450, top: part.top + 450 });
  const raised = plants.map((solid) => ({ ...lift(solid), parts: solid.parts.map(lift) }));
  for (const style of STYLES) {
    for (const solid of [...plants, ...raised]) {
      const [base, rim, soil] = solid.parts;
      const p = rim.footprint[0];
      const q = rim.footprint[rim.footprint.length / 2];
      const x = (p.x + q.x) / 2;
      const y = (p.y + q.y) / 2;
      const radius = Math.max(...rim.footprint.map((point) => Math.hypot(point.x - x, point.y - y)));
      let bottom = base.bottom;
      for (const part of furnitureParts(solid, style)) {
        if (part.material === "compost") break;
        assert.equal(part.bottom, bottom);
        assert.ok(part.top > part.bottom);
        bottom = part.top;
        const scale = Math.max(1, part.form.taper);
        for (const point of part.footprint) assert.ok(Math.hypot(point.x - x, point.y - y) * scale <= radius + 1e-6);
      }
      assert.equal(bottom, soil.bottom);
    }
    for (const { positions, normals } of batches({ solids: raised }, style, new Set())) {
      assert.ok(positions.length > 0 && positions.every(Number.isFinite) && normals.every(Number.isFinite));
    }
  }
});
