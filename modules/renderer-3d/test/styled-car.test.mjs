// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the car of each style.
import assert from "node:assert/strict";
import { test } from "node:test";
import { vehicleDoorParts, vehicleParts } from "../dist/styled/vehicles.js";
import { axes, corners, oneRoom, STYLES, styledScene } from "./styled.mjs";

const { solids } = styledScene(oneRoom({ car: { wall: "top", offset: 2000, width: 2000 } }, "garage"));
const car = solids.find((solid) => solid.material === "car" && !solid.open);
const doors = solids.filter((solid) => solid.id.startsWith(`${car.id}:door:`));
const { width: W, depth: L, local } = axes(car.footprint);
const span = (part, key) => {
  const values = part.footprint.map((point) => local(point)[key]);
  return [Math.min(...values), Math.max(...values)];
};
const isBonnet = (part) => part.material === "car" && part.form?.sections?.[0].ring.length === 23;
const bonnetOf = (parts) => parts.find(isBonnet).form.sections;
const wheels = car.parts.filter((part) => part.form?.shape === "roller" && part.bottom === car.bottom);

test("the Art Deco car has one flush upright lamp on each side of its tailgate", () => {
  const lamps = vehicleParts(car, "art-deco").filter((part) => part.material === "brake");
  assert.equal(lamps.length, 2);
  const sides = lamps.map((lamp) => {
    const [a0, a1] = span(lamp, "a"),
      [d0, d1] = span(lamp, "d");
    assert.ok(lamp.top - lamp.bottom > 400 && a1 - a0 < 0.03 * W);
    assert.ok(d0 >= L - 12 && d1 <= L);
    const out = [a0 - W / 2, a1 - W / 2];
    assert.ok(out.every((a) => Math.abs(a) > 0.36 * W && Math.abs(a) < 0.425 * W));
    return Math.sign(out[0]);
  });
  assert.deepEqual(sides.sort(), [-1, 1]);
});

test("the Art Deco car's bonnet rises without a dip to the windscreen it had", () => {
  const drawn = bonnetOf(vehicleParts(car, "art-deco")),
    scene = bonnetOf(car.parts);
  for (const [i, { ring }] of drawn.entries()) {
    for (let j = 9; j <= 15 && i > 0; j += 1) assert.ok(ring[j][1] >= drawn[i - 1].ring[j][1]);
    for (const j of [0, 1, 2, 3, 21, 22]) assert.deepEqual(ring[j], scene[i].ring[j]);
  }
  assert.deepEqual(drawn.at(-1), scene.at(-1));
});

test("the pickup's bonnet rises from its grille to the windscreen it had, a ridge down its middle", () => {
  const parts = vehicleParts(car, "country");
  const bonnet = parts.find(isBonnet),
    drawn = bonnetOf(parts),
    scene = bonnetOf(car.parts);
  for (const [i, { ring }] of drawn.entries()) {
    for (let j = 9; j <= 15; j += 1) {
      const [x, z] = ring[j];
      assert.ok(z <= 1 && (i === 0 || z >= drawn[i - 1].ring[j][1]));
      assert.ok(Math.abs(x + ring[24 - j][0] - 1) < 1e-6 && z === ring[24 - j][1], "the same on both sides");
      if (j < 12) assert.ok(z < ring[j + 1][1]);
    }
    for (const j of [0, 1, 2, 3, 21, 22]) assert.equal(ring[j][1], scene[i].ring[j][1]);
  }
  assert.deepEqual(drawn.at(-1).ring.slice(6, 19), scene.at(-1).ring.slice(6, 19));
  const [, end] = span(bonnet, "d");
  assert.ok(
    !parts.some((part) => part !== bonnet && part.material === "car" && part.top > bonnet.top && span(part, "d")[1] <= end),
    "no panel over it"
  );
});

test("the cars have rooflines of their own and keep the wheels, the doors and the size", () => {
  const original = structuredClone(car);
  assert.equal(doors.length, 4);
  assert.equal(wheels.length, 4);
  const [modern, deco, country] = STYLES.map((style) => {
    const parts = vehicleParts(car, style);
    assert.ok(wheels.every((wheel) => parts.includes(wheel)));
    for (const door of doors) assert.equal(vehicleParts(door, style), door.parts);
    const materials = new Set(corners(car, style).map((corner) => corner.material));
    assert.ok(materials.has("lens") && materials.has("brake"));
    for (const part of parts) {
      assert.ok(part.top <= car.top + 1 && part.bottom >= car.bottom && part.top > part.bottom);
      if (car.parts.includes(part)) continue; // The scene's own shut lines stand 1.5mm proud.
      const [a0, a1] = span(part, "a"),
        [d0, d1] = span(part, "d");
      assert.ok(a0 >= -1 && a1 <= W + 1 && d0 >= -1 && d1 <= L + 1, `${style}: ${part.material}`);
    }
    const height = car.top - car.bottom;
    const roof = parts.filter((part) => part.top > car.bottom + 0.9 * height && part.bottom > car.bottom + 0.85 * height);
    return Math.max(...roof.map((part) => span(part, "d")[1]));
  });
  assert.ok(country < modern - 500 && modern < deco - 100, `roofs end at ${modern}, ${deco}, ${country}`);
  assert.deepEqual(car, original);
});

test("a turned car on a raised floor is the same car", () => {
  const raise = (part) => ({
    ...part,
    footprint: part.footprint.map(({ x, y }) => ({ x: 12000 - y, y: x - 1950 })),
    bottom: part.bottom + 850,
    top: part.top + 850
  });
  for (const style of STYLES) {
    const expected = vehicleParts(car, style).map(raise);
    const drawn = vehicleParts({ ...raise(car), parts: car.parts.map(raise) }, style);
    assert.equal(drawn.length, expected.length);
    for (const [index, part] of drawn.entries()) {
      const other = expected[index];
      assert.equal(part.material, other.material);
      assert.ok(Math.abs(part.bottom - other.bottom) < 1e-6 && Math.abs(part.top - other.top) < 1e-6);
      part.footprint.forEach((p, k) => assert.ok(Math.hypot(p.x - other.footprint[k].x, p.y - other.footprint[k].y) < 1e-6));
    }
  }
});

test("the cars have bonnets, rims and door trim of their own, and their arches clear the tyres", () => {
  const front = doors.find((door) => door.parts.filter((part) => part.material === "trim").length >= 5);
  const noses = [],
    rims = [];
  for (const style of STYLES) {
    const parts = vehicleParts(car, style);
    noses.push(Math.max(...bonnetOf(parts)[0].ring.map((point) => point[1])));
    const alloys = parts.filter((part) => part.material === "trim" && part.form?.sections?.[0].ring.length >= 24 && part.bottom < car.bottom + 150);
    assert.equal(alloys.length, 4);
    rims.push(alloys[0].form.sections[0].ring.length);
    const arches = parts.filter((part) => part.form?.sections?.[0].ring.length === 42);
    assert.equal(arches.length, style === "art-deco" ? 0 : 4);
    for (const arch of arches) {
      // An arch is drawn with its first edge along the car.
      const [from, to] = arch.footprint.map((point) => local(point).d);
      const middle = (wheel) => span(wheel, "d").reduce((sum, d) => sum + d / 2, 0);
      const wheel = wheels.toSorted((p, q) => Math.abs(middle(p) - (from + to) / 2) - Math.abs(middle(q) - (from + to) / 2))[0];
      const radius = (wheel.top - wheel.bottom) / 2;
      for (const [u, w] of arch.form.sections[0].ring) {
        const along = from + (to - from) * u - middle(wheel),
          up = arch.bottom + (arch.top - arch.bottom) * w - (wheel.bottom + radius);
        assert.ok(Math.hypot(along, up) > radius + 5, `${style}: an arch ${Math.hypot(along, up)} from the axle`);
      }
    }
    assert.equal(vehicleDoorParts(front, style).filter((part) => part.material === "trim").length >= 5, style === "art-deco");
  }
  assert.ok(noses[0] < noses[1] && noses[1] < noses[2]);
  assert.equal(new Set(rims).size, 3);
});
