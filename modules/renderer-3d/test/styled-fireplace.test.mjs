// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): fireplaces, stoves and chimneys in the styles.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { area } from "@plandl/core/geometry";
import { LOOKS, SEE_THROUGH } from "../dist/styled/catalog.js";
import { chimneySections, isChimneyBreast, isStack, stackParts } from "../dist/styled/chimney.js";
import { furnitureParts } from "../dist/styled/furniture.js";
import { batches } from "../dist/styled/geometry.js";
import { example, shape, STYLES, styledScene } from "./styled.mjs";

// The example has a fireplace in a wall, one in a corner and a stove; the other corner of its wall makes a fourth.
const source = example("fireplaces");
const { solids } = styledScene(source);
const other = JSON.parse(source);
Object.assign(other["plan:House"]["room:Den"], {
  chimney: { wall: "bottom", offset: 0, width: 700 },
  fireplace: { wall: "bottom", offset: 0, width: 1100, corner: "start" }
});
const fires = [...solids, ...styledScene(other).solids.filter((solid) => solid.parts?.[1]?.footprint.length === 5)].filter((solid) => solid.fire);

/** Nothing opaque stands between the room and the middle flame, seen the way the fire faces, nor before a stove's logs. */
function seesFire(fire, style, parts) {
  const { light, flames } = fire.fire;
  const [p, , q] = flames[1].footprint;
  const from = new Vector3(light.x, light.y, light.z).multiplyScalar(0.001);
  const way = new Vector3((p.x + q.x) / 2, (p.y + q.y) / 2, light.z).multiplyScalar(0.001).sub(from);
  const ray = (origin) => new Raycaster(origin, way.clone().normalize(), 0, way.length());
  const log = parts.find((part) => part.material === "bark");
  const flame = ray(from),
    logs = ray(from.clone().setZ((log.bottom + log.top) / 2000));
  const stove = parts.some((part) => part.material === "glass");
  const material = new MeshBasicMaterial({ side: DoubleSide });
  for (const batch of batches({ solids: [fire] }, style, new Set())) {
    assert.ok(LOOKS[batch.material], batch.material);
    assert.ok(batch.positions.every(Number.isFinite) && batch.normals.every(Number.isFinite));
    if (SEE_THROUGH.has(batch.material)) continue;
    const mesh = new Mesh(new BufferGeometry().setAttribute("position", new Float32BufferAttribute(batch.positions, 3)), material);
    assert.equal(flame.intersectObject(mesh).length, 0, `${style}: ${batch.material} hides the fire of ${fire.id}`);
    if (stove && batch.material !== "bark")
      assert.equal(logs.intersectObject(mesh).length, 0, `${style}: ${batch.material} hides the logs of ${fire.id}`);
  }
}

test("a fireplace in a wall or a corner and a stove stay open and inside their footprint in every style", () => {
  assert.equal(fires.length, 4);
  for (const fire of fires) {
    const original = structuredClone(fire);
    const xs = fire.footprint.map((point) => point.x),
      ys = fire.footprint.map((point) => point.y);
    const logs = fire.parts.filter((part) => part.material === "bark");
    const door = fire.parts.find((part) => part.material === "glass");
    const versions = STYLES.map((style) => furnitureParts(fire, style));
    for (const [index, parts] of versions.entries()) {
      for (const part of parts) {
        assert.ok(part.bottom >= fire.bottom && part.top <= fire.top && part.bottom < part.top, `${fire.id}: ${part.material}`);
        for (const { x, y } of part.footprint) {
          const inside = x >= Math.min(...xs) - 0.01 && x <= Math.max(...xs) + 0.01 && y >= Math.min(...ys) - 0.01 && y <= Math.max(...ys) + 0.01;
          assert.ok(inside, `${fire.id}: ${part.material} past the hearth`);
        }
      }
      for (const log of logs) assert.ok(parts.includes(log));
      if (door) {
        const glass = parts.find((part) => part.material === "glass");
        assert.deepEqual(glass.footprint, door.footprint);
        assert.equal(glass.bottom, Math.min(...logs.map((part) => part.bottom)), "the glass reaches down to the logs");
        assert.equal(glass.top, door.top);
      }
      seesFire(fire, STYLES[index], parts);
    }
    assert.equal(new Set(versions.map(shape)).size, 3);
    assert.deepEqual(fire, original);
  }
});

test("a chimney breast is cut open round the fireplace set into it, and whole above it", () => {
  const volume = (list) => list.reduce((sum, { footprint, bottom, top }) => sum + area(footprint) * (top - bottom), 0);
  const breasts = solids.filter(isChimneyBreast);
  const set = breasts.filter((breast) => volume(chimneySections(breast, solids)) < volume([breast]) - 1);
  assert.equal(set.length, 1, "the corner fireplace stands in its breast, the others before theirs");
  const [breast] = set;
  const shelf = fires.find((fire) => fire.parts[1].footprint.length === 5).top;
  assert.deepEqual(
    chimneySections(breast, solids).map(({ bottom, top }) => [bottom, top]),
    [[shelf, breast.top]]
  );
  // A breast wider than its fireplace keeps its shoulders beside it, and is whole above it.
  const xs = breast.footprint.map((point) => point.x),
    ys = breast.footprint.map((point) => point.y);
  const [x0, x1, y0, y1] = [Math.min(...xs) - 2000, Math.max(...xs) + 500, Math.min(...ys), Math.max(...ys)];
  const wide = {
    ...breast,
    footprint: [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 }
    ]
  };
  const sections = chimneySections(wide, solids);
  assert.ok(sections.some((section) => section.bottom === shelf && section.top === wide.top && area(section.footprint) === area(wide.footprint)));
  assert.ok(volume(sections) < volume([wide]) - 1 && volume(sections) > (volume([wide]) * (wide.top - shelf)) / (wide.top - wide.bottom) + 1);
});

test("a chimney's stack, cap and pots keep their heights in every style", () => {
  const stacks = solids.filter(isStack);
  assert.ok(stacks.length > 0);
  for (const stack of stacks) {
    for (const style of STYLES) {
      const parts = stackParts(stack, style);
      assert.ok(parts.every((part) => LOOKS[part.material] && part.top > part.bottom));
      assert.equal(Math.min(...parts.map((part) => part.bottom)), stack.bottom);
      assert.ok(Math.abs(Math.max(...parts.map((part) => part.top)) - stack.top) < 1e-6);
    }
  }
});
