// A toilet is drawn as wide as the plan says it is, in 2D and in 3D, in every style.
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderSvg } from "@plandl/svg";
import { furnitureParts } from "../dist/styled/furniture.js";
import { TOILET_PARTS } from "../dist/furniture.js";
import { STYLES, axes, corners, oneRoom, styledScene } from "./styled.mjs";

const scene = (toilet, type = "bathroom") => {
  const drawn = styledScene(oneRoom({ toilet: { wall: "top", offset: 2000, ...toilet } }, type));
  return { ...drawn, toilet: drawn.solids.find((solid) => solid.fitting === "TOILET") };
};
/** How far a part reaches along the wall and out from it, mm. */
const box = (solid, part) => {
  const { local } = axes(solid.footprint);
  const points = part.footprint.map(local);
  const [a, d] = [points.map((point) => point.a), points.map((point) => point.d)];
  return { width: Math.max(...a) - Math.min(...a), from: Math.min(...d), to: Math.max(...d), bottom: part.bottom - solid.bottom, top: part.top - solid.bottom };
};
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1, `${message}: ${actual}, not ${expected}`);
/** The parts in Off, then in each style. */
const looks = (solid) => [["off", solid.parts], ...STYLES.map((style) => [style, furnitureParts(solid, style)])];

test("a toilet's seat and cistern are as wide as the toilet, and its seat is a seat's length", () => {
  for (const type of ["bathroom", "wc"]) {
    const { toilet } = scene({ width: 380 }, type);
    for (const [look, parts] of looks(toilet)) {
      assert.equal(parts.length, TOILET_PARTS, look);
      const [, cistern, , , , , lid] = parts.map((part) => box(toilet, part));
      near(lid.width, 380, `${look}: the lid's width`);
      near(cistern.width, 380, `${look}: the cistern's width`);
      near(lid.to - lid.from, 380 * 1.2, `${look}: the lid's length`);
      near(lid.to, 700, `${look}: the lid's front`);
      near(lid.top, 400, `${look}: the lid's height`);
      assert.ok(lid.from > cistern.to, `${look}: the lid opens clear of the cistern`);
    }
  }
});

test("a wider toilet has a wider cistern, not a wider seat", () => {
  const { toilet } = scene({ width: 500 });
  for (const [look, parts] of looks(toilet)) {
    const [, cistern, , , , , lid] = parts.map((part) => box(toilet, part));
    near(cistern.width, 500, `${look}: the cistern's width`);
    near(lid.width, 400, `${look}: the lid's width`);
  }
});

test("the cistern rests on the bowl, but for a modern one, which is a panel the bowl hangs on", () => {
  const { toilet } = scene({ width: 380 });
  for (const [look, parts] of looks(toilet)) {
    const [tank, , , foot, bowl] = parts.map((part) => box(toilet, part));
    const hung = look === "modern";
    near(tank.bottom, hung ? 0 : bowl.top, `${look}: the cistern's underside`);
    assert.ok(bowl.from < tank.to, `${look}: the bowl reaches the cistern`);
    assert.equal(foot.bottom === 0, !hung, `${look}: a foot on the floor`);
  }
});

test("no part of a toilet leaves the room the plan gives it, however small", () => {
  for (const size of [{ width: 380 }, { width: 360, depth: 500 }, { width: 500, depth: 600 }, { width: 400, depth: 800 }]) {
    const { toilet } = scene(size);
    const { width, depth, local } = axes(toilet.footprint);
    for (const style of STYLES) {
      for (const point of corners(toilet, style)) {
        const { a, d } = local(point);
        assert.ok(a > -1 && a < width + 1 && d > -1 && d < depth + 1, `${style} ${JSON.stringify(size)}: ${Math.round(a)}, ${Math.round(d)}`);
      }
    }
  }
});

test("a squat pan keeps its own shape, with a lid on its cistern in a style", () => {
  const { toilet } = scene({ width: 450, type: "squat" });
  assert.ok(toilet.parts.length > TOILET_PARTS);
  for (const style of STYLES) assert.equal(furnitureParts(toilet, style).length, toilet.parts.length + 1, style);
});

test("the 2D symbol is as wide as the toilet", () => {
  const { plan } = scene({ width: 380 });
  const [, symbol] = renderSvg(plan).match(/<g data-furniture="TOILET"[^>]*>(.*?)<\/g>/);
  const [, x, width] = symbol.match(/<rect x="([\d.-]+)"[^>]*? width="([\d.]+)"/);
  assert.deepEqual([Number(x), Number(width)], [0, 380]);
  // The bowl's outline, by the numbers across it.
  const across = [...symbol.match(/<path d="([^"]*)"/)[1].matchAll(/([\d.-]+) [\d.-]+/g)].map((match) => Number(match[1]));
  assert.deepEqual([Math.min(...across), Math.max(...across)], [0, 380]);
});
