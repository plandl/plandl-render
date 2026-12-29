import { distance } from "./frame.js";
import type { Point, StyledMaterial, StyledPart, StyledSolid, StyleName } from "./types.js";

// Draws the mat inside an entrance in each style: a ribbed scraper, a clipped rectangle with a sunburst, a braided
// oval.

/** A point of the mat, mm along the threshold and in from it. */
type Pair = [number, number];

// Work in the placed mat's own axes. The first edge follows the threshold. PlanDL has already chosen a clear patch of
// floor and a mat that fits it.
export function entryMatParts(s: StyledSolid, style: StyleName): StyledPart[] {
  if (s.footprint.length !== 4) return s.parts ?? [];
  const [a, b, , d] = s.footprint as [Point, Point, Point, Point];
  const w = distance(a, b),
    h = distance(a, d);
  const parts: StyledPart[] = [];
  /** Adds an outline between two heights, fractions of the mat's thickness. */
  function layer(material: StyledMaterial, bottom: number, top: number, outline: readonly Pair[]): void {
    parts.push({
      material,
      bottom: s.bottom + bottom * (s.top - s.bottom),
      top: s.bottom + top * (s.top - s.bottom),
      footprint: outline.map(([x, y]) => ({
        x: a.x + ((b.x - a.x) * x) / w + ((d.x - a.x) * y) / h,
        y: a.y + ((b.y - a.y) * x) / w + ((d.y - a.y) * y) / h
      }))
    });
  }
  const rect = (x: number, y: number, width: number, depth: number): Pair[] => [
    [x, y],
    [x + width, y],
    [x + width, y + depth],
    [x, y + depth]
  ];

  if (style === "art-deco") {
    // Clipped corners and a sunburst woven into an emerald field.
    function octagon(inset: number): Pair[] {
      const cut = 0.16 * h + 0.59 * inset;
      return [
        [cut, inset],
        [w - cut, inset],
        [w - inset, cut],
        [w - inset, h - cut],
        [w - cut, h - inset],
        [cut, h - inset],
        [inset, h - cut],
        [inset, cut]
      ];
    }
    layer("dark", 0, 0.45, octagon(0));
    layer("linen", 0.45, 0.6, octagon(12));
    layer("soft", 0.6, 0.82, octagon(22));
    const ray = (angle: number, radius: number): Pair => [w * (0.5 + radius * Math.cos(angle)), h * (0.5 + radius * Math.sin(angle))];
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8;
      layer("linen", 0.82, 1, [ray(angle, 0.09), ray(angle - 0.13, 0.17), ray(angle, i % 2 ? 0.25 : i % 4 ? 0.32 : 0.39), ray(angle + 0.13, 0.17)]);
    }
    layer(
      "linen",
      0.82,
      1,
      [0, 1, 2, 3].map((i) => ray((i * Math.PI) / 2, 0.068))
    );
  } else if (style === "country") {
    // A braided oval with alternating flax and terracotta bands.
    const oval = (inset: number, angle: number): Pair => [w / 2 + (w / 2 - inset) * Math.cos(angle), h / 2 + (h / 2 - inset) * Math.sin(angle)];
    const bands = [
      ["soft", 0],
      ["coir", 0.04],
      ["linen", 0.066],
      ["soft", 0.16],
      ["linen", 0.205],
      ["coir", 0.226]
    ] as const;
    let base = 0;
    for (const [i, [material, inset]] of bands.entries()) {
      const top = 0.4 + i * 0.12;
      layer(
        material,
        base,
        top,
        Array.from({ length: 48 }, (_, j) => oval(h * inset, (j * Math.PI) / 24))
      );
      base = top;
    }
    for (let i = 0; i < 24; i++) {
      const angle = (i * Math.PI) / 12;
      layer("soft", 0.64, 0.76, [oval(0.08 * h, angle), oval(0.112 * h, angle + 0.09), oval(0.144 * h, angle), oval(0.112 * h, angle - 0.09)]);
    }
  } else {
    // Ribbed scraper with two offset coir stripes and a rubber binding.
    layer("dark", 0, 0.58, rect(0, 0, w, h));
    const stripe = w * 0.76;
    const step = (h - 40) / 10;
    for (let i = 0; i < 10; i++) {
      const y = 20 + step * i;
      layer("soft", 0.58, 1, rect(20, y, stripe - 26, step - 5));
      layer("soft", 0.58, 1, rect(stripe + 52, y, w - stripe - 72, step - 5));
    }
    layer("coir", 0.58, 1, rect(stripe, 20, 28, h - 45));
    layer("coir", 0.58, 1, rect(stripe + 35, 20, 11, h - 45));
  }

  return parts;
}
