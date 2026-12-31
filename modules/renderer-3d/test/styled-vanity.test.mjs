// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): a bathroom's cabinets and basins in the styles, and the mirrors over them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { mirrorParts } from "../dist/styled/fittings.js";
import { furnitureParts } from "../dist/styled/furniture.js";
import { skin } from "../dist/styled/skin.js";
import { corners, example, oneRoom, shape, STYLES, styledScene } from "./styled.mjs";

const TOP = 900;
/** What a wall mirror over a basin starts at. */
const MIRROR = 1150;
const wall = (side, offset, width, more = {}) => ({ wall: side, offset, width, depth: 550, ...more });

/** Every way a plan writes a vanity, each on the wall it is given. */
const SHAPES = {
  "a basin with its own cabinet": (side) => ({ sink: wall(side, 2000, 900, { depth: 500 }) }),
  "a basin set into a cabinet": (side) => ({ cabinet: wall(side, 2000, 900), sink: wall(side, 2150, 600) }),
  "a cabinet much wider than its basin": (side) => ({ cabinet: wall(side, 1500, 2600), sink: wall(side, 1700, 600) }),
  "two basins in one cabinet": (side) => ({ cabinet: wall(side, 2000, 1600), "sink:1": wall(side, 2100, 600), "sink:2": wall(side, 2900, 600) }),
  "a cabinet alone": (side) => ({ cabinet: wall(side, 2000, 500, { depth: 400 }) }),
  "an angled end": (side) => ({ cabinet: wall(side, 2000, 1400, { angled: "end" }), sink: wall(side, 2150, 600) }),
  "both ends angled": (side) => ({ cabinet: wall(side, 2000, 1700, { angled: "both" }), sink: wall(side, 2550, 600) }),
  "a rounded end": (side) => ({ cabinet: wall(side, 2000, 1500, { rounded: "start" }), sink: wall(side, 2750, 600) }),
  "a basin across a corner": (side) => ({ sink: { wall: side, offset: 0, width: 900, corner: "start" } }),
  "a cabinet across a corner": (side) => ({ cabinet: { wall: side, offset: 0, width: 900, corner: "start" } })
};
const ALL = Object.entries(SHAPES).flatMap(([name, items]) =>
  ["top", "right", "bottom", "left"].map((side) => ({ name: `${name}, ${side}`, ...styledScene(oneRoom(items(side), "bathroom")) }))
);
const vanitiesOf = ({ solids }) => solids.filter((solid) => solid.vanity);
const partOf = (scene) => vanitiesOf(scene).map((solid) => solid.vanity.part).sort();

/** How far a point is outside a convex outline, mm; less than 0 inside it. */
function outside(outline, { x, y }) {
  const area = outline.reduce((sum, p, i) => sum + p.x * outline[(i + 1) % outline.length].y - p.y * outline[(i + 1) % outline.length].x, 0);
  return Math.max(
    ...outline.map((p, i) => {
      const q = outline[(i + 1) % outline.length];
      return (Math.sign(area) * ((y - p.y) * (q.x - p.x) - (x - p.x) * (q.y - p.y)) * -1) / Math.hypot(q.x - p.x, q.y - p.y);
    })
  );
}

test("bathrooms' cabinets and basins are vanities, and nothing else is", () => {
  const expected = [["whole"], ["basin", "cabinet"], ["basin", "cabinet"], ["basin", "basin", "cabinet"], ["cabinet"], ["basin", "cabinet"], ["basin", "cabinet"], ["basin", "cabinet"], ["whole"], ["cabinet"]];
  for (const [i, scene] of ALL.entries()) assert.deepEqual(partOf(scene), expected[Math.floor(i / 4)], scene.name);
  const pair = SHAPES["a basin set into a cabinet"]("top");
  assert.deepEqual(partOf(styledScene(oneRoom(pair, "wc"))), ["basin", "cabinet"]);
  for (const type of ["kitchen", "utility", "bedroom"]) assert.deepEqual(partOf(styledScene(oneRoom(pair, type))), [], type);
  assert.deepEqual(partOf(styledScene(oneRoom({ sink: wall("top", 2000, 600, { depth: 450 }) }, "bathroom"))), [], "a washstand");
  assert.deepEqual(partOf(styledScene(oneRoom({ sink: { wall: "top", offset: 0, width: 500, shape: "quadrant", corner: "start" } }, "bathroom"))), [], "a small basin across a corner");
  // Too narrow a cabinet for a door is drawn as elsewhere, with its basin.
  assert.deepEqual(partOf(styledScene(oneRoom({ cabinet: wall("top", 2000, 160) }, "bathroom"))), []);
  for (const solid of styledScene(example("kitchen-furniture")).solids) assert.ok(!(solid.vanity && solid.kitchen), solid.id);
});

test("each keeps within the plan's outline and its height, under the mirror", () => {
  for (const scene of ALL) {
    for (const solid of vanitiesOf(scene)) {
      for (const style of STYLES) {
        const points = corners(solid, style);
        const name = `${scene.name}: ${solid.vanity.part}, ${style}`;
        const over = Math.max(...points.map((point) => outside(solid.footprint, point)));
        assert.ok(over < 0.2, `${name}: ${over} mm out`);
        const [low, high] = [Math.min(...points.map(({ z }) => z)), Math.max(...points.map(({ z }) => z))];
        assert.ok(low > -0.01 && high < MIRROR - 50, `${name}: ${low} to ${high}`);
        if (solid.vanity.part === "basin") continue;
        assert.ok(Math.abs(low - (style === "modern" ? 300 : 0)) < 0.01, `${name} stands at ${low}`);
        // The top is as large as the plan's, and at its height.
        const slab = points.filter(({ z }) => Math.abs(z - TOP) < 45);
        for (const corner of solid.footprint) {
          assert.ok(slab.some((point) => Math.hypot(point.x - corner.x, point.y - corner.y) < 0.2), `${name}: its top at ${corner.x}, ${corner.y}`);
        }
      }
    }
  }
});

test("a style has its own shape for each, always the same, and leaves the scene's as it is", () => {
  for (const scene of ALL) {
    for (const solid of vanitiesOf(scene)) {
      const before = structuredClone(solid);
      const drawn = STYLES.map((style) => shape(furnitureParts(solid, style)));
      assert.equal(new Set(drawn).size, 3, scene.name);
      assert.deepEqual(STYLES.map((style) => shape(furnitureParts(solid, style))), drawn);
      assert.deepEqual(solid, before);
      const plain = scene.scene.solids.find(({ id }) => id === solid.id);
      assert.ok(!("vanity" in plain), "Off draws the scene itself");
    }
  }
});

test("its doors hang where they do in every style, and open into the room", () => {
  const doors = { "a basin with its own cabinet": 2, "a cabinet much wider than its basin": 5, "an angled end": 3, "both ends angled": 4, "a basin across a corner": 1 };
  for (const scene of ALL) {
    const solid = vanitiesOf(scene).find(({ vanity }) => vanity.part !== "basin");
    const hung = STYLES.map((style) => {
      const found = new Map();
      for (const part of furnitureParts(solid, style)) {
        if (!part.cabinetDoor) continue;
        const { hinge, angle } = part.cabinetDoor;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        const swung = part.footprint.map(({ x, y }) => ({ x: hinge.x + (x - hinge.x) * c - (y - hinge.y) * s, y: hinge.y + (x - hinge.x) * s + (y - hinge.y) * c }));
        const key = `${hinge.x.toFixed(1)},${hinge.y.toFixed(1)},${angle.toFixed(3)}`;
        const reach = Math.max(...swung.map((point) => outside(solid.footprint, point)));
        found.set(key, Math.max(found.get(key) ?? -Infinity, reach));
      }
      for (const [key, reach] of found) assert.ok(reach > 100, `${scene.name}, ${style}: ${key} opens ${reach} mm out`);
      return [...found.keys()].sort();
    });
    assert.deepEqual(hung[1], hung[0], scene.name);
    assert.deepEqual(hung[2], hung[0], scene.name);
    const count = doors[scene.name.split(",")[0]];
    if (count) assert.equal(hung[0].length, count, scene.name);
  }
});

test("the top is open where a basin is let in, and the tap reaches over it", () => {
  for (const scene of ALL) {
    const solids = vanitiesOf(scene);
    const cabinet = solids.find(({ vanity }) => vanity.part !== "basin");
    const basins = cabinet.vanity.part === "whole" ? [cabinet] : solids.filter(({ vanity }) => vanity.part === "basin");
    for (const style of STYLES) {
      const slab = style === "art-deco" ? "black-glass" : "stone";
      const all = corners(cabinet, style).filter(({ material }) => material === slab);
      const level = all.map(({ z }) => Math.abs(z - TOP) < 0.01);
      const top = all.filter((_, i) => [0, 1, 2].every((k) => level[i - (i % 3) + k]));
      const taps = new Set(style === "country" ? ["copper"] : style === "art-deco" ? ["metal"] : ["dark"]);
      for (const basin of basins) {
        const drawn = corners(basin, style);
        // Its bowl hangs below the top and its rim stands on it.
        const bowl = drawn.filter(({ material, z }) => material === "sanitary" && z > TOP - 145 && z < TOP - 90);
        assert.ok(bowl.length > 0);
        const [x0, x1] = [Math.min(...bowl.map(({ x }) => x)), Math.max(...bowl.map(({ x }) => x))];
        const [y0, y1] = [Math.min(...bowl.map(({ y }) => y)), Math.max(...bowl.map(({ y }) => y))];
        const middle = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
        const within = [middle, ...Array.from({ length: 16 }, (_, k) => ({ x: middle.x + 100 * Math.cos((k * Math.PI) / 8), y: middle.y + 100 * Math.sin((k * Math.PI) / 8) }))];
        for (let i = 0; i < top.length; i += 3) {
          assert.ok(within.every((point) => outside(top.slice(i, i + 3), point) > -0.01), `${scene.name}, ${style}: the top covers the bowl`);
        }
        const spout = drawn.filter(({ material, z }) => taps.has(material) && z > TOP + 75);
        assert.ok(spout.some((point) => Math.hypot(point.x - middle.x, point.y - middle.y) < 110), `${scene.name}, ${style}: its tap`);
      }
    }
  }
});

test("it is light enough for a phone", () => {
  for (const scene of ALL) {
    for (const style of STYLES) {
      const triangles = vanitiesOf(scene).reduce((sum, solid) => sum + corners(solid, style).length / 3, 0);
      const limit = scene.name.startsWith("a basin with its own cabinet") ? 11000 : 17000;
      assert.ok(triangles < limit, `${scene.name}, ${style}: ${triangles}`);
    }
  }
});

test("a mirror over a vanity has a painted frame within the plan's depth in Country; one elsewhere keeps its own", () => {
  const mirror = { wall: "top", offset: 2100, width: 700 };
  const find = (source) => {
    const { solids, plan } = styledScene(source);
    const item = plan.furniture.find(({ type }) => type === "MIRROR");
    return solids.find(({ id }) => id === `furniture@${item.location.line}`);
  };
  const vanity = SHAPES["a basin set into a cabinet"]("top");
  const over = find(oneRoom({ ...vanity, mirror }, "bathroom"));
  assert.equal(over.vanity?.part, "mirror");
  assert.ok(mirrorParts(over, "country").every(({ material }) => material !== "wood"));
  const frame = corners(over, "country").filter(({ material }) => material === "lacquer");
  assert.ok(frame.length > 0);
  for (const point of frame) {
    assert.ok(outside(over.footprint, point) < 0.2);
    assert.ok(point.z > over.bottom - 0.1 && point.z < over.top + 0.1);
  }
  for (const other of [find(oneRoom({ ...vanity, mirror: { ...mirror, offset: 4500 } }, "bathroom")), find(oneRoom({ ...vanity, mirror }, "bedroom")), find(oneRoom({ ...vanity, mirror: { ...mirror, wall: "bottom" } }, "bathroom"))]) {
    assert.equal(other.vanity, undefined);
    assert.ok(mirrorParts(other, "country").some(({ material }) => material === "wood"));
  }
  // Across a corner, on either wall.
  for (const side of ["top", "left"]) {
    const corner = find(oneRoom({ ...SHAPES["a basin across a corner"]("top"), mirror: { wall: side, offset: side === "top" ? 200 : 5300, width: 500 } }, "bathroom"));
    assert.equal(corner.vanity?.part, "mirror", side);
  }
});

test("a skin faces out of its outlines, and shades a crease as two faces", () => {
  const square = (z) => [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([x, y]) => ({ x: x * 100, y: y * 100, z }));
  const sink = { positions: [], normals: [] };
  skin({ shape: "skin", rings: [square(0), square(50), square(50).map(({ z }) => ({ x: 0, y: 0, z }))] }, sink);
  assert.equal(sink.positions.length / 9, 4 * 2 + 4);
  for (let i = 0; i < sink.positions.length; i += 3) {
    const [x, y, , nx, ny, nz] = [...sink.positions.slice(i, i + 3), ...sink.normals.slice(i, i + 3)];
    assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-9);
    assert.ok(nz > 0.999 || (nz < 1e-9 && nx * x + ny * y > 0), "out at the sides, up on top");
  }
});
