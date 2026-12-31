import type { LocalBox, LocalPoint } from "@plandl/core/geometry";
import { rounded, type StyledFrame } from "./frame.js";
import type { StyledForm, StyledMaterial, StyledPart, StyleName } from "./types.js";

// The basin of a vanity (vanity.ts) and its tap in each style: an oval with a rolled rim, an octagon in a brass collar,
// or a thin-walled rectangle, let into the top.

/** Where a basin is: its middle and half its size, and how far in its tap stands. In a frame whose floor is the top it is let into. */
export interface Basin {
  a: number;
  d: number;
  ra: number;
  rd: number;
  tap: number;
}

type SkinRing = Array<LocalPoint & { z: number }>;

/** How far the upstand along the wall comes out, mm. */
export const UPSTAND: Readonly<Record<StyleName, number>> = { country: 17, "art-deco": 15, modern: 0 };

/** How wide a basin gets, mm, and how wide for its depth. */
const WIDEST: Readonly<Record<StyleName, readonly [number, number]>> = { country: [520, 1.6], "art-deco": [520, 1.7], modern: [580, 1.95] };

/** The basin of a sink that takes this box of its unit, against the unit's back. */
export function basinIn({ a0, d0, a1, d1 }: LocalBox, style: StyleName): Basin {
  const deep = Math.min(360, 0.6 * (d1 - d0));
  const [most, share] = WIDEST[style];
  const wide = Math.min(most, share * deep, 0.8 * (a1 - a0));
  return basinAt((a0 + a1) / 2, d0 + 0.57 * (d1 - d0), wide, Math.min(deep, 0.85 * wide), style, d0);
}

/** A basin `wide` by `deep` round (a, d), its tap between it and what is behind it, from `back`. */
function basinAt(a: number, d: number, wide: number, deep: number, style: StyleName, back: number): Basin {
  return { a, d, ra: wide / 2, rd: deep / 2, tap: (back + UPSTAND[style] + d - deep / 2) / 2 };
}

/** The basin in the bowl of a sink across a corner, whose tap stands where the plan has it. */
export function cornerBasinIn({ a0, d0, a1, d1 }: LocalBox, tap: number): Basin {
  return { a: (a0 + a1) / 2, d: (d0 + d1) / 2, ra: (a1 - a0) / 2, rd: (d1 - d0) / 2, tap };
}

/** The outline of a basin with half sizes `ra` and `rd`, anticlockwise, always of as many points in a style. */
function contour({ a, d }: LocalPoint, ra: number, rd: number, style: StyleName): LocalPoint[] {
  if (style === "country") {
    return Array.from({ length: 40 }, (_, k) => ({ a: a + ra * Math.cos((k * Math.PI) / 20), d: d + rd * Math.sin((k * Math.PI) / 20) }));
  }
  const r = Math.min(ra, rd) * (style === "modern" ? 0.2 : 0.36);
  return (
    [
      [1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1]
    ] as const
  ).flatMap(([x, y], corner) => {
    const steps = style === "modern" ? 5 : 1;
    return Array.from({ length: steps + 1 }, (_, k) => {
      const turn = ((corner - 1 + k / steps) * Math.PI) / 2;
      return { a: a + x * (ra - r) + r * Math.cos(turn), d: d + y * (rd - r) + r * Math.sin(turn) };
    });
  });
}

/** The hole a basin needs in the top: its rim covers the edge. */
export const basinHole = (basin: Basin, style: StyleName): LocalPoint[] => contour(basin, basin.ra - 7, basin.rd - 7, style);

/** A piece turned about an axis through a point: its radius at each distance along the axis. It ends in a point where that is 0. */
export function turned(
  f: StyledFrame,
  material: StyledMaterial,
  { a, d, z }: LocalPoint & { z: number },
  profile: ReadonlyArray<readonly [radius: number, along: number]>,
  axis: "a" | "d" | "z" = "z",
  segments = 16
): StyledPart {
  return f.skin(
    material,
    profile.map(([r, t]) =>
      Array.from({ length: segments }, (_, k) => {
        const angle = (2 * Math.PI * k) / segments;
        const u = r * Math.cos(angle),
          v = r * Math.sin(angle);
        if (axis === "z") return { a: a + u, d: d + v, z: z + t };
        return axis === "a" ? { a: a + t, d: d + u, z: z + v } : { a: a + v, d: d + t, z: z + u };
      })
    )
  );
}

const ROLLER: StyledForm = { shape: "roller", segments: 12 };

/** A step of a bowl's section: in from its edge, mm, how far on toward its drain, 0 to 1, and its height over the top. */
type Step = readonly [inset: number, on: number, z: number];

const BOWLS: Readonly<Record<StyleName, { steps: readonly Step[]; floor: number }>> = {
  // A rolled rim round a deep oval.
  country: {
    steps: [
      [0, 0, -2],
      [0, 0, 5],
      [3, 0, 12],
      [9, 0, 16],
      [16, 0, 15],
      [22, 0, 9],
      [26, 0, -4],
      [30, 0.03, -45],
      [30, 0.12, -86],
      [30, 0.3, -116],
      [30, 0.6, -132]
    ],
    floor: -138
  },
  // Facets down to a flat floor.
  "art-deco": {
    steps: [
      [0, 0, -2],
      [0, 0, 15],
      [3, 0, 18],
      [22, 0, 18],
      [25, 0, 15],
      [27, 0, -2],
      [27, 0.2, -108],
      [27, 0.34, -124]
    ],
    floor: -130
  },
  // Thin walls straight down.
  modern: {
    steps: [
      [0, 0, -2],
      [0, 0, 26],
      [1.5, 0, 28],
      [8, 0, 28],
      [9.5, 0, 26],
      [11, 0, -74],
      [14, 0.02, -88],
      [16, 0.09, -96]
    ],
    floor: -102
  }
};
const DRAIN = 22;

/** A basin and its tap, in a frame whose floor is the top it is let into. */
export function basinParts(f: StyledFrame, basin: Basin, style: StyleName): StyledPart[] {
  const { a, d, ra, rd } = basin;
  const { steps, floor } = BOWLS[style];
  const ring = ([inset, on, z]: Step): SkinRing => {
    const toward = (r: number): number => (r - inset) * (1 - on) + DRAIN * on;
    return contour(basin, toward(ra), toward(rd), style).map((p) => ({ ...p, z }));
  };
  const point = (z: number): SkinRing => ring([0, 0, z]).map(() => ({ a, d, z }));
  const metal = METAL[style];
  const parts = [
    f.skin("sanitary", [...steps.map(ring), ring([0, 1, floor]), point(floor)]),
    // Its underside, over the pipes in the cabinet.
    f.skin("sanitary", [point(floor - 12), ring([0, 1, floor - 12]), ring([20, 0.35, floor - 8]), ring([14, 0.06, floor * 0.6]), ring([12, 0, -30])]),
    turned(f, metal, { a, d, z: floor }, [
      [DRAIN, 0],
      [DRAIN, 2],
      [17, 3],
      [15, 1],
      [15, 5],
      [11, 7],
      [0, 7]
    ])
  ];
  if (style === "art-deco") {
    parts.push(f.skin("metal", [ring([-6, 0, -1]), ring([-6, 0, 5]), ring([-4, 0, 7]), ring([1, 0, 7])]));
  }
  return [...parts, ...TAPS[style](f, basin)];
}

const METAL: Readonly<Record<StyleName, StyledMaterial>> = { country: "copper", "art-deco": "metal", modern: "dark" };

/** How far apart a basin's two valves can stand from its spout. */
const spread = (basin: Basin, most: number): number => Math.min(most, basin.ra * 0.62);

const TAPS: Readonly<Record<StyleName, (f: StyledFrame, basin: Basin) => StyledPart[]>> = {
  // A swan-necked spout between two valves with porcelain-tipped cross heads.
  country: (f, basin) => {
    const { a, d, rd, tap } = basin;
    const reach = d - tap - rd * 0.3;
    const knots = (
      [
        [0, 62],
        [0, 104],
        [0.14, 136],
        [0.42, 154],
        [0.72, 144],
        [0.93, 116],
        [1, 88]
      ] as const
    ).map(([t, z]) => ({ ...f.at(a, tap + reach * t), z: f.floor + z }));
    const parts = [
      turned(f, "copper", { a, d: tap, z: 0 }, [
        [25, 0],
        [25, 5],
        [21, 9],
        [14, 14],
        [12, 30],
        [15, 38],
        [15, 44],
        [12, 50],
        [11, 70],
        [0, 71]
      ]),
      f.box("copper", a - 10, tap - 10, a + 10, tap + reach + 10, 62, 164, { shape: "hose", knots, radius: 9.5 }),
      turned(f, "copper", { a, d: tap + reach, z: 80 }, [
        [0, 0],
        [12, 0],
        [13, 8],
        [10, 14],
        [9, 16]
      ])
    ];
    for (const side of [-1, 1]) {
      const at = { a: a + side * spread(basin, 98), d: tap, z: 0 };
      const arm = [
        [0, -31],
        [6, -29],
        [7, -24],
        [5, -20],
        [4, -10],
        [4, 10],
        [5, 20],
        [7, 24],
        [6, 29],
        [0, 31]
      ] as const;
      parts.push(
        turned(f, "copper", at, [
          [22, 0],
          [22, 4],
          [18, 9],
          [12, 13],
          [10, 26],
          [14, 32],
          [14, 38],
          [8, 43],
          [8, 54],
          [11, 56],
          [11, 64]
        ]),
        turned(f, "sanitary", at, [
          [11, 63],
          [11, 65],
          [8, 69],
          [0, 70]
        ]),
        turned(f, "sanitary", { ...at, z: 58 }, arm, "a", 10),
        turned(f, "sanitary", { ...at, z: 58 }, arm, "d", 10)
      );
    }
    return parts;
  },
  // Stepped brass: a square column with a flat spout, and a lever each side.
  "art-deco": (f, basin) => {
    const { a, d, rd, tap } = basin;
    const reach = d - tap - rd * 0.42;
    const block = (x: number, half: number, deep: number, z0: number, z1: number, material: StyledMaterial = "metal"): StyledPart =>
      f.box(material, x - half, tap - deep, x + half, tap + deep, z0, z1, rounded(1.5));
    const parts = [
      block(a, 27, 22, 0, 8),
      block(a, 21, 17, 8, 16),
      block(a, 15, 13, 16, 128),
      block(a, 11, 10, 128, 136),
      block(a, 6, 6, 136, 142),
      f.box("metal", a - 18, tap - 4, a + 18, tap + reach, 100, 112, rounded(2)),
      f.box("metal", a - 11, tap, a + 11, tap + reach - 9, 112, 118, rounded(2)),
      f.box("black-glass", a - 3, tap + 12.5, a + 3, tap + 14.5, 24, 94)
    ];
    for (const side of [-1, 1]) {
      const x = a + side * spread(basin, 108);
      const lever = [x - side * 8, x + side * 48];
      parts.push(
        block(x, 21, 19, 0, 8),
        block(x, 15, 14, 8, 16),
        block(x, 10, 10, 16, 44),
        f.box("metal", Math.min(...lever), tap - 8, Math.max(...lever), tap + 8, 44, 52, rounded(2)),
        f.box("black-glass", x - 6, tap - 6, x + 6, tap + 6, 52, 56, rounded(1))
      );
    }
    return parts;
  },
  // One slim column, with a lever on it.
  modern: (f, basin) => {
    const { a, d, rd, tap } = basin;
    const reach = d - tap - rd * 0.35;
    return [
      turned(f, "dark", { a, d: tap, z: 0 }, [
        [23, 0],
        [23, 4],
        [16, 5],
        [16, 148],
        [15, 149],
        [15, 151],
        [16, 152],
        [16, 170],
        [15, 172],
        [0, 172]
      ]),
      f.box("dark", a - 9, tap, a + 9, tap + reach, 118, 136, ROLLER, true),
      f.box("dark", a - 5, tap + reach - 18, a + 5, tap + reach - 8, 112, 122, ROLLER, true),
      f.box("dark", a - 4, tap - 6, a + 4, tap + 58, 172, 178, rounded(2.5))
    ];
  }
};
