// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): wardrobes and cabinets with an angled or a rounded end in 3D: the
// piece's own outline, a door that opens on an angled end and open shelves in a rounded one, in the plain model and in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildScene } from "@plandl/3d";
import { area, clipConvex, convexPieces } from "@plandl/core/geometry";
import { orientPlan, resolveSource } from "@plandl/core/internal";
import { furnitureParts } from "../dist/styled/furniture.js";
import { shape, STYLES, styledScene } from "./styled.mjs";

const plan = (pieces) => JSON.stringify({ version: "1.0", "plan:House": { grid: { lines_x: [4100], lines_y: [4100] }, "room:Room": { x: [0, 1], y: [0, 1], ...pieces } } });
const RUN = { wall: "top", offset: 500, width: 2400 };
const ENDS = [{ angled: "end" }, { angled: "start" }, { angled: "both" }, { rounded: "end" }, { rounded: "both" }, { angled: "start", rounded: "end" }];
const load = (source) => {
  const { plan } = resolveSource(source);
  assert.deepEqual(plan.diagnostics.filter(({ severity }) => severity === "error"), []);
  const { solids } = buildScene(plan);
  const [item] = plan.furniture;
  const id = `furniture@${item.location.line}`;
  return { item, piece: solids.find((solid) => solid.id === id), doors: solids.filter((solid) => solid.id.startsWith(`${id}:door:`)) };
};
const inside = (footprint, outline) => area(footprint) - convexPieces(footprint).reduce((sum, part) => sum + (area(clipConvex(outline, part)) || 0), 0);

test("the solid one walks round is the piece's outline, and all of it stands inside", () => {
  for (const kind of ["wardrobe", "cabinet"]) {
    for (const more of [...ENDS, { angled: "both", width: 700 }, { angled: "both", width: 500 }, { rounded: "end", width: 400 }]) {
      const { item, piece, doors } = load(plan({ [kind]: { ...RUN, ...more } }));
      const name = `${kind} ${JSON.stringify(more)}`;
      assert.ok(Math.abs(area(piece.footprint) - area(item.outline)) < 300, name);
      // Its bar handles stand out into the room, and nothing else does.
      for (const part of [piece, ...doors].flatMap((solid) => solid.parts).filter((part) => part.material !== "metal")) assert.ok(inside(part.footprint, item.outline) < 300, `${name} ${part.material}`);
      assert.equal(Math.max(...piece.parts.map((part) => part.top)), piece.top, name);
      assert.equal(Math.min(...piece.parts.map((part) => part.bottom)), piece.bottom, name);
    }
  }
});

test("an angled end has a leaf on the cut that opens, and a rounded one none", () => {
  const plain = load(plan({ wardrobe: { ...RUN, width: 2050 } })).doors.length;
  for (const [more, extra] of [[{ angled: "end" }, 1], [{ rounded: "end" }, 0]]) assert.equal(load(plan({ wardrobe: { ...RUN, ...more } })).doors.length, plain + extra);
  const { item, doors } = load(plan({ wardrobe: { ...RUN, angled: "end" } }));
  const leaf = doors.at(-1), [p, q] = leaf.footprint;
  assert.ok(Math.abs(Math.abs(q.x - p.x) - Math.abs(q.y - p.y)) < 0.3, "at 45 degrees");
  assert.ok(Math.abs(leaf.hinge.angle) > 1.5, "a quarter turn");
  assert.ok(area(leaf.open[0].footprint) > 1 && inside(leaf.open[0].footprint, item.outline) > 0.9 * area(leaf.open[0].footprint), "it opens out into the room");
  // Shut, no two leaves run into each other, but for a sliver at the back of the turn.
  for (const [index, one] of doors.entries()) for (const other of doors.slice(index + 1)) assert.ok((area(clipConvex(one.footprint, other.footprint)) || 0) < 40);
});

test("a rounded end has shelves as round as its outline", () => {
  for (const [kind, least] of [["wardrobe", 5], ["cabinet", 1]]) {
    const { piece } = load(plan({ [kind]: { ...RUN, rounded: "end" } }));
    const boards = piece.parts.filter((part) => part.material === "lacquer" && part.footprint.length > 8 && part.top - part.bottom < 30);
    assert.ok(boards.length >= least + 1, `${kind}: ${boards.length}`);
  }
});

test("a sink set into a cabinet with a cut end goes through its worktop", () => {
  const { piece, item } = load(plan({ cabinet: { ...RUN, angled: "end" }, sink: { wall: "top", offset: 900, width: 600 } }));
  const stone = piece.parts.filter((part) => part.material === "stone").reduce((sum, part) => sum + area(part.footprint), 0);
  assert.ok(area(item.outline) - stone > 50000, "a hole for the bowl");
});

test("a turned and mirrored plan has the same piece", () => {
  for (const pieces of [{ wardrobe: { ...RUN, angled: "start", rounded: "end" } }, { cabinet: { ...RUN, angled: "end" } }]) {
    const first = load(plan(pieces));
    for (const [turns, mirror] of [[1, false], [2, true], [3, true]]) {
      const turned = load(orientPlan(plan(pieces), turns, mirror));
      assert.deepEqual([turned.piece.parts.length, turned.doors.length], [first.piece.parts.length, first.doors.length]);
      assert.ok(Math.abs(area(turned.piece.footprint) - area(first.piece.footprint)) < 300);
    }
  }
});

test("each style draws them in its own way, in the same outline and height", () => {
  for (const pieces of [...ENDS.slice(3), { angled: "both" }].flatMap((more) => [{ wardrobe: { ...RUN, ...more } }, { cabinet: { ...RUN, ...more } }])) {
    const solids = styledScene(JSON.parse(plan(pieces))).solids.filter((entry) => entry.cutEnds);
    const body = solids.find((entry) => !entry.id.includes(":door:"));
    const shapes = STYLES.map((style) => {
      const parts = furnitureParts(body, style);
      assert.equal(Math.min(...parts.map((part) => part.bottom)), body.bottom);
      assert.equal(Math.max(...parts.map((part) => part.top)), body.top);
      return shape(solids.flatMap((entry) => furnitureParts(entry, style)));
    });
    assert.equal(new Set(shapes).size, STYLES.length, JSON.stringify(pieces));
  }
  // A cabinet's door on the cut swings with the rest of its doors.
  const cabinet = styledScene(JSON.parse(plan({ cabinet: { ...RUN, angled: "end" } }))).solids.find((entry) => entry.cutEnds);
  for (const style of STYLES) assert.equal(new Set(furnitureParts(cabinet, style).filter((part) => part.cabinetDoor).map((part) => JSON.stringify(part.cabinetDoor))).size, 5, style);
});
