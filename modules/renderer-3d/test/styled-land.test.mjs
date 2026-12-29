// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the land round a plot shared out between its
// edges, and the streets on it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { anticlockwise, area, clipConvex, convexPieces } from "@plandl/core/geometry";
import { allocatedEdge, fits, isStreet, neighbourhoodLayout, strip } from "../dist/styled/neighbourhood/layout.js";
import { streetCorner, streets, surface } from "../dist/styled/neighbourhood/street.js";
import { resolveAny } from "../../../test/plans.mjs";
import { blankCanvas, finite } from "./styled-plot.mjs";

const BEYOND = ["NEIGHBOUR", "FOREST", "FIELD", "CLIFF", "ROAD", "FOOTPATH"];

// Corners in metres: a triangle, a skewed plot, an L, a U, notches, a sliver of an edge, a tiny plot and rounder ones.
const PLOTS = {
  triangle: [
    [0, 0],
    [30, 0],
    [19, 24]
  ],
  skewed: [
    [0, 0],
    [42, 0],
    [32, 25],
    [7, 29]
  ],
  "L-shaped": [
    [0, 0],
    [32, 0],
    [32, 14],
    [15, 14],
    [15, 30],
    [0, 30]
  ],
  "U-shaped": [
    [0, 0],
    [42, 0],
    [42, 38],
    [30, 38],
    [30, 9],
    [12, 9],
    [12, 38],
    [0, 38]
  ],
  notched: [
    [0, 0],
    [35, 0],
    [35, 32],
    [20, 32],
    [18, 14],
    [14, 28],
    [0, 26]
  ],
  "straight on at a corner": [
    [0, 0],
    [0.12, 0],
    [30, 0],
    [30, 16],
    [0, 16]
  ],
  tiny: [
    [0, 0],
    [2, 0],
    [2, 4],
    [0, 4]
  ],
  "narrowly notched": [
    [0, 0],
    [40, 0],
    [40, 14],
    [8, 14],
    [8, 19],
    [40, 19],
    [40, 35],
    [0, 35]
  ],
  "seven-sided": [
    [5, 0],
    [32, 0],
    [38, 8],
    [35, 23],
    [20, 31],
    [7, 28],
    [0, 13]
  ],
  ragged: [
    [0, 0],
    [50, 0],
    [50, 15],
    [37, 15],
    [30, 9],
    [24, 23],
    [12, 16],
    [10, 40],
    [0, 36]
  ]
};

function site(corners) {
  const points = corners.map((corner) => corner.map((metres) => metres * 1000));
  const { plan } = resolveAny(JSON.stringify({ version: "1.0", "plot:Garden": { points, beyond: "forest" } }));
  assert.ok(plan.plot, plan.diagnostics[0]?.message);
  return plan.plot;
}

/** The plot with these things past its edges, over and over. */
const beside = (plot, types) => ({ ...plot, edges: plot.edges.map((edge, i) => ({ ...edge, beyond: types[i % types.length] })) });

for (const [name, corners] of Object.entries(PLOTS)) {
  test(`every two things fit side by side round a ${name} plot, wound either way`, () => {
    for (const ring of [corners, corners.toReversed()]) {
      const base = site(ring);
      const property = convexPieces(anticlockwise(base.points));
      for (const a of BEYOND)
        for (const b of BEYOND) {
          const zones = neighbourhoodLayout(beside(base, [a, b]));
          const occupied = [...property];
          const reserve = (piece) => {
            assert.ok(piece.length >= 3 && piece.every(({ x, y }) => Number.isFinite(x + y)));
            for (const other of occupied) {
              const clash = area(clipConvex(piece, other));
              assert.ok(clash <= 1, `${a} / ${b} overlap by ${clash} mm²`);
            }
            occupied.push(piece);
          };
          for (const zone of zones.values()) {
            for (const piece of zone.pieces) reserve(piece);
            if (zone.cornerBounds) reserve(zone.cornerBounds);
            if (zone.hole) {
              const others = [...zones.values()].filter((other) => other !== zone).flatMap((other) => other.pieces);
              for (const piece of [...property, ...others]) assert.ok(area(clipConvex(zone.hole, piece)) < 1, `${a} / ${b}: a ravine`);
            }
            // People and cars keep to whole lanes.
            if (isStreet(zone.edge) && zone.clear[1] - zone.clear[0] > 7000)
              assert.ok(fits(zone, strip(zone.edge, ...zone.clear, 0, zone.reach)), `${a} / ${b}: street ${zone.edge.index}`);
          }
        }
    }
  });
}

test("nothing of one arm of a U comes out behind the other", () => {
  const base = site(PLOTS["U-shaped"]);
  for (const type of BEYOND) {
    const zones = neighbourhoodLayout(beside(base, [type]));
    for (const index of [4, 6]) {
      const zone = zones.get(index);
      assert.ok(!zone.hole);
      assert.ok(zone.pieces.length > 0);
      assert.ok(zone.pieces.flat().every((p) => p.x >= 12000 - 0.001 && p.x <= 30000 + 0.001));
    }
  }
});

test("adjacent cliffs widen round a planted shoulder, and not towards a street", () => {
  const base = site([
    [0, 0],
    [35, 0],
    [35, 36],
    [0, 36]
  ]);
  const [, east, north, west] = neighbourhoodLayout(beside(base, ["ROAD", "CLIFF", "CLIFF", "CLIFF"])).values();
  assert.equal(east.left, 0);
  assert.equal(west.right, 0);
  assert.ok(east.right && north.left && north.right && west.left);
  assert.ok(east.cornerBounds && north.cornerBounds);
  for (const zone of [east, north, west]) {
    for (const other of [east, north, west]) {
      if (zone !== other) assert.ok(area(clipConvex(zone.hole, other.hole)) < 1);
      if (other.cornerBounds) assert.ok(area(clipConvex(zone.hole, other.cornerBounds)) < 1);
    }
  }
});

test("a point past the fence belongs to the edge whose land it is on", () => {
  const plot = beside(site(PLOTS["L-shaped"]), ["ROAD", "FIELD", "FOREST"]);
  assert.equal(allocatedEdge(plot, 16000, -3000).index, 1);
  assert.equal(allocatedEdge(plot, 33000, 7000).index, 2);
  assert.equal(allocatedEdge(plot, 10000, 10000), undefined);
  for (const { edge, pieces } of neighbourhoodLayout(plot).values())
    for (const piece of pieces) {
      const middle = (axis) => piece.reduce((sum, p) => sum + p[axis], 0) / piece.length;
      assert.equal(allocatedEdge(plot, middle("x"), middle("y")), edge);
    }
});

test("streets cut short by the plot are paved with finite triangles on their own land", (t) => {
  blankCanvas(t);
  const plot = beside(site(PLOTS["narrowly notched"]), ["ROAD", "FOREST", "FOOTPATH", "FOOTPATH", "CLIFF", "NEIGHBOUR", "FIELD", "ROAD"]);
  const clipped = streets(plot).filter(({ zone }) => zone.clipped);
  assert.ok(clipped.some(({ road }) => !road));
  for (const street of clipped) {
    const { mesh } = surface(street);
    mesh.traverse(({ geometry, material }) => {
      for (const { array } of Object.values(geometry.attributes)) finite(array);
      const at = geometry.getAttribute("position");
      for (let i = 0; i < at.count; i += 3) {
        const middle = (axis) => ((at.array[3 * i + axis] + at.array[3 * i + 3 + axis] + at.array[3 * i + 6 + axis]) / 3) * 1000;
        assert.equal(allocatedEdge(plot, middle(0), middle(1)).index, street.index);
      }
      geometry.dispose();
      material.dispose();
    });
  }
});

test("two streets are joined round an outer corner, and not round an inner one", () => {
  const square = site([
    [0, 0],
    [20, 0],
    [20, 20],
    [0, 20]
  ]);
  for (const [plot, turned] of [
    [square, 1],
    [site([...PLOTS.skewed].reverse()), -1]
  ]) {
    for (const types of [["ROAD"], ["FOOTPATH"], ["ROAD", "FOOTPATH"]]) {
      const { edges } = beside(plot, types);
      const corner = streetCorner(edges[0], edges[1]);
      const { geometry } = corner;
      finite(geometry.getAttribute("position").array);
      // The paving faces up, for a plot wound either way.
      const normals = geometry.getAttribute("normal");
      assert.ok(normals.getZ(0) > 0.99, `${types} ${turned}`);
      const reach = types.includes("ROAD") && types.length === 1 ? 10.4 : types.length === 1 ? 3 : 2.5;
      geometry.computeBoundingSphere();
      const far = Math.max(
        ...Array.from({ length: normals.count }, (_, i) => Math.hypot(geometry.attributes.position.getX(i), geometry.attributes.position.getY(i)))
      );
      assert.ok(Math.abs(far - reach) < 1e-5, `${types}: ${far}`);
    }
    assert.equal(streetCorner(...beside(plot, ["ROAD", "FIELD"]).edges.slice(0, 2)), undefined);
  }
  const { edges } = beside(site(PLOTS["L-shaped"]), ["ROAD"]);
  assert.equal(streetCorner(edges[2], edges[3]), undefined);
});
