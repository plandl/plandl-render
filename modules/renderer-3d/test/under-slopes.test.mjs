// What furniture cut to a stair or an attic's roof looks like; that none of it reaches through is in under-flight-*.test.mjs
// and the others of them.
import assert from "node:assert/strict";
import test from "node:test";
import { buildScene } from "@plandl/3d";
import { furnitureParts } from "../dist/styled/furniture.js";
import { ceilings, drawn, houseUnder, reach, scenes } from "./under-slopes.mjs";
import { example, STYLES } from "./styled.mjs";
import { resolveAny } from "../../../test/plans.mjs";

const room = (over, type, furniture, height) => scenes(houseUnder(over, type, furniture, height));
/** The piece as the styles are given it: with its kind. */
const pieceOf = ({ model }) => model.solids.find(({ id, kind }) => kind === "furniture" && /^furniture@\d+$/.test(id));
const materials = (parts) => new Set(parts.map(({ material }) => material));

test("what reaches through is found", () => {
  const { plan, scene } = room("landing", "living", {});
  const planes = ceilings(plan, scene);
  const [x, y, z] = [2, 3.5, planes[0].height({ x: 2000, y: 3500 }) / 1000];
  const post = (top) => [x, y, 0, x + 0.05, y, 0, x, y, top];
  assert.ok(Math.abs(reach(post(z + 0.05), planes).over - 50) < 0.01);
  assert.ok(reach(post(z - 0.05), planes).over < 0);
});

test("a wall cabinet cut down to a sliver has each style's own fronts", () => {
  // At the foot of the slope: under 240 mm of it is left at its high end, and nothing at its low one.
  const made = room("flight", "kitchen", { wall_cabinet: { wall: "left", offset: 300, width: 600 } });
  const piece = pieceOf(made);
  assert.ok(piece.whole && piece.parts.length > 0);
  const looks = STYLES.map((style) => furnitureParts(piece, style));
  // A carcass with boards of its own, and fronts of more than the plain look's one board.
  for (const parts of looks) assert.ok(parts.length > piece.parts.length + 3, [...materials(parts)].join());
  assert.equal(new Set(looks.map((parts) => JSON.stringify(parts))).size, STYLES.length);
});

test("a wall cabinet wholly over the underside of a landing is not drawn", () => {
  const made = room("landing", "kitchen", { wall_cabinet: { wall: "left", offset: 300, width: 600 } });
  assert.deepEqual(pieceOf(made)?.parts ?? [], []);
  for (const style of [undefined, ...STYLES]) assert.deepEqual(drawn(made, style).filter(({ name }) => name.startsWith("furniture")), []);
});

test("a wardrobe cut to a slope is of the materials it has where it stands free, in every style", () => {
  const scene = buildScene(resolveAny(example("wardrobe-under-stairs")).plan);
  const body = scene.solids.find(({ whole, id }) => whole && !id.includes(":door:"));
  for (const style of STYLES) {
    const { overhead, whole, ...rest } = body;
    const free = furnitureParts({ ...rest, ...whole }, style);
    const cut = furnitureParts(body, style);
    // Each board of it lies within the board it was cut from, in that one's material; the lid is the top board's.
    const top = free.find((part) => Math.abs(part.top - whole.top) < 1 && part.top - part.bottom < 19).material;
    const box = ({ footprint }) => [Math.min, Math.max].flatMap((most) => [most(...footprint.map(({ x }) => x)), most(...footprint.map(({ y }) => y))]);
    for (const part of cut) {
      const [x0, y0, x1, y1] = box(part);
      const from = free.filter((one) => {
        const [a0, b0, a1, b1] = box(one);
        return a0 <= x0 + 0.1 && b0 <= y0 + 0.1 && a1 >= x1 - 0.1 && b1 >= y1 - 0.1 && one.bottom <= part.bottom + 0.1 && one.top >= part.top - 0.1;
      });
      assert.ok(from.some(({ material }) => material === part.material) || part.material === top, `${style}: ${part.material} at ${part.bottom}`);
    }
  }
});

test("a fridge, a television, hooks and a mirror under a landing are whole, and lower or smaller", () => {
  const sizes = (made) => [pieceOf(made).parts.length, Math.max(...pieceOf(made).parts.map(({ top }) => top))];
  for (const [type, furniture] of [
    ["kitchen", { fridge: { wall: "left", offset: 300, width: 600 } }],
    ["living", { tv_stand: { wall: "left", offset: 100, width: 1700 } }],
    ["living", { hooks: { wall: "left", offset: 300, width: 900 } }]
  ]) {
    const [parts, high] = sizes(room("landing", type, furniture));
    const [free, tall] = sizes(scenes({ grid: { lines_x: [4200], lines_y: [2000] }, "room:Under": { type, x: [0, 1], y: [0, 1], ...furniture } }));
    assert.equal(parts, free, JSON.stringify(furniture));
    assert.ok(high < tall, JSON.stringify(furniture));
  }
  const { scene } = room("landing", "bathroom", { mirror: { wall: "left", offset: 300, width: 600 } });
  assert.equal(scene.mirrors.length, 1);
  assert.ok(scene.mirrors[0].top - scene.mirrors[0].bottom > 100);
});

test("a piece that fits under a stair is drawn as it is anywhere", () => {
  const made = room("flight", "kitchen", { cabinet: { wall: "left", offset: 900, width: 1200 } });
  const piece = pieceOf(made);
  assert.ok(piece.overhead && !piece.whole);
  const { overhead, ...free } = piece;
  assert.ok(furnitureParts(piece, "modern").length > piece.parts.length);
  for (const style of STYLES) assert.deepEqual(furnitureParts(piece, style), furnitureParts(free, style));
});
