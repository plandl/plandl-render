// Draws the coats on their hooks and the shoes in their bench in each style.
import { frameOf } from "./casework.js";
import { rounded } from "./frame.js";
import type { Furnished, Point, StyledForm, StyledMaterial, StyledPart, StyleName } from "./types.js";

const ROLLER: StyledForm = { shape: "roller", segments: 12 };

type Outline = ReadonlyArray<readonly [across: number, up: number]>;
const mirrored = (shape: Outline, sign: number): Outline => shape.map(([u, t]) => [u * sign, t]);

/** How thick a hook's stem is in the scene, mm, which tells it from the hook's tip. */
const STEM = 16;
/** A coat's body is wider than this, mm, and its sleeves are narrower. */
const COAT_BODY = 225;

// Hooks and coats go where the scene has them. A rack too narrow for a coat keeps its hooks empty.
export function coatRack(s: Furnished, style: StyleName): StyledPart[] {
  const f = frameOf(s),
    { width: w, depth: d } = f;
  if (d < 56 || w < 145) return s.parts;
  const back = s.parts[0]!,
    board = frameOf(back).depth;
  const deco = style === "art-deco",
    country = style === "country";
  const parts: StyledPart[] = [{ ...back, material: deco ? "lacquer" : "wood" }];
  const height = back.top - s.bottom,
    low = back.bottom - s.bottom;
  const along = (p: Point): number => (p.x - f.start.x) * f.along.x + (p.y - f.start.y) * f.along.y;
  /** A bar out from the wall at (x, z), from a to b. */
  const rod = (material: StyledMaterial, x: number, r: number, a: number, b: number, z: number): void => {
    parts.push(f.box(material, x - r, a, x + r, b, z - r, z + r, ROLLER, true));
  };
  if (country) {
    // A shelf over the hooks, on two brackets.
    parts.push(f.box("wood", 0, 0, w, d - 8, height - 19, height, rounded(4)));
    for (const x of [34, w - 34]) parts.push(f.box("wood", x - 10, board, x + 10, d * 0.58, height - 51, height - 19, rounded(5)));
  } else if (deco) {
    for (const z of [low + 8, low + 17, height - 21, height - 12]) parts.push(f.box("metal", 5, board, w - 5, board + 3, z, z + 4));
  } else parts.push(f.box("dark", 0, board, w, board + 5, height - 11, height));

  function hook(x: number, z: number): void {
    if (country) {
      rod("wood", x, 12, board, d - 19, z);
      rod("wood", x, 19, d - 19, d - 5, z + 3);
      rod("metal", x, 5, d - 5, d - 2, z + 3);
      return;
    }
    const metal: StyledMaterial = deco ? "metal" : "dark";
    if (deco) {
      rod("metal", x, 26, board, board + 6, z);
      rod("dark", x, 19, board + 6, board + 8, z);
    } else {
      parts.push(f.box("dark", x - 15, board, x + 15, board + 7, z - 29, z + 28, rounded(3)));
      for (const sign of [-1, 1]) rod("metal", x, 3, board + 7, board + 10, z + sign * 18);
    }
    rod(metal, x, 7, board + 6, d - 12, z);
    parts.push(f.box(metal, x - 7, d - 21, x + 7, d - 7, z - 7, z + 31, rounded(5)));
    if (deco) parts.push(f.box("metal", x - 11, d - 25, x + 11, d - 3, z + 22, z + 44, { shape: "ellipsoid" }));
  }

  /** A coat on a hanger at x, its hem at z0, in its own colour. */
  function coat(x: number, z0: number, fabric: StyledMaterial): void {
    const high = low + 80;
    // Shares of the way from the board out to the front, and from the hem up to the hook.
    const y = (t: number): number => board + (d - board) * t;
    const z = (t: number): number => z0 + t * (high - z0);
    /** A shape cut out of cloth, from `from` to `to` out from the board, drawn in at both faces by `inset`. */
    function profile(material: StyledMaterial, shape: Outline, from: number, to: number, inset = 0): void {
      const sections = inset
        ? [
            [from, inset],
            [(from + to) / 2, 0],
            [to, inset]
          ]
        : [
            [from, 0],
            [to, 0]
          ];
      parts.push(
        f.loft(
          material,
          sections.map(([out, pad]) => ({ d: y(out!), ring: shape.map(([a, b]) => ({ a: x + a * (1 - pad!), z: z(b) })) }))
        )
      );
    }
    // The hanger's neck curves over the hook.
    const knots = (
      [
        [-15, -9],
        [-13, 9],
        [0, 16],
        [14, 6],
        [0, -24],
        [0, -54]
      ] as const
    ).map(([u, h]) => ({ ...f.at(x + u, y(0.52)), z: s.bottom + high + h }));
    parts.push(f.box("metal", x - 18, y(0.45), x + 18, y(0.61), high - 58, high + 20, { shape: "hose", radius: 3, knots }));
    const hanger: Outline = [
      [-164, 0.807],
      [0, 0.956],
      [164, 0.807],
      [164, 0.786],
      [0, 0.912],
      [-164, 0.786]
    ];
    profile("wood", hanger, 0.35, 0.57);
    const hem = deco ? 166 : country ? 151 : 147;
    const body: Outline = [
      [-hem, 0.015],
      [-85, 0],
      [0, 0.012],
      [79, 0],
      [hem, 0.015],
      [132, 0.46],
      [157, 0.8],
      [46, 0.913],
      [-46, 0.913],
      [-157, 0.8],
      [-132, 0.46]
    ];
    profile(fabric, body, 0.1, 0.77, 0.055);
    for (const sign of [-1, 1]) {
      const sleeve: Outline = [
        [124, 0.14],
        [186, 0.124],
        [197, 0.47],
        [180, 0.743],
        [148, 0.807],
        [119, 0.69],
        [137, 0.49]
      ];
      const cuff: Outline = [
        [125, 0.14],
        [185, 0.122],
        [188, 0.173],
        [127, 0.19]
      ];
      const lapel: Outline = [
        [38, 0.918],
        [117, 0.834],
        [77, 0.776],
        [98, 0.75],
        [0, 0.526]
      ];
      const pocket: Outline = [
        [55, 0.275],
        [104, 0.373],
        [110, 0.355],
        [62, 0.26]
      ];
      profile(fabric, mirrored(sleeve, sign), 0.16, 0.85, 0.05);
      profile(fabric, mirrored(cuff, sign), 0.37, 0.9);
      profile(country ? "linen" : fabric, mirrored(lapel, sign), 0.65, 0.892);
      profile(fabric, mirrored(pocket, sign), 0.763, 0.84);
      if (deco) for (let i = 0; i < 4; i++) rod("metal", x + sign * 23, 6, y(0.77), y(0.89), z(0.22 + i * 0.094));
    }
    if (deco) {
      // A belt.
      parts.push(f.box("wood", x - 143, y(0.77), x + 143, y(0.87), z(0.39), z(0.435), rounded(3)));
      return;
    }
    // Buttons, or a zip.
    parts.push(f.box(country ? "wood" : "dark", x - 2, y(0.77), x + 2, y(0.81), z(0.015), z(0.535)));
    if (!country) {
      parts.push(f.box("metal", x - 5, y(0.81), x + 5, y(0.93), z(0.476), z(0.526), rounded(2)));
      return;
    }
    for (let i = 0; i < 4; i++) rod("wood", x, 8, y(0.81), y(0.9), z(0.16 + i * 0.112));
    // A scarf over one shoulder, striped at its end.
    const scarf: Outline = [
      [28, 0.825],
      [78, 0.845],
      [105, 0.333],
      [55, 0.311]
    ];
    profile("soft", scarf, 0.89, 0.96);
    for (let j = 0; j < 2; j++) {
      const up = j * 0.033;
      const stripe: Outline = [
        [54, 0.342 + up],
        [104, 0.364 + up],
        [103, 0.38 + up],
        [53, 0.358 + up]
      ];
      profile("linen", stripe, 0.96, 0.995);
    }
  }

  for (const p of s.parts.slice(1)) {
    const across = p.footprint.map(along);
    const x = across.reduce((sum, a) => sum + a, 0) / across.length;
    if (p.material === "metal" && p.top - p.bottom === STEM) hook(x, p.top - s.bottom - 6);
    const body = p.form?.shape === "round" && p.footprint.length >= 8 && Math.max(...across) - Math.min(...across) >= COAT_BODY;
    if (body) coat(x, p.bottom - s.bottom, p.material);
  }
  return parts;
}

/** A shoe from its heel to its toe: how far along, half its width and the height of its upper, as shares of the box it fills. */
const LAST = [
  [0, 0.24, 0.61],
  [0.055, 0.39, 0.82],
  [0.2, 0.44, 0.78],
  [0.34, 0.405, 0.81],
  [0.42, 0.41, 0.95],
  [0.585, 0.475, 0.68],
  [0.73, 0.49, 0.53],
  [0.9, 0.413, 0.46],
  [0.98, 0.25, 0.36],
  [1, 0.095, 0.3]
] as const;

/** A shoe in the box the scene has for it, `index` from the left: a trainer, a two-tone brogue or a laced boot. */
function shoe(p: StyledPart, style: StyleName, index: number): StyledPart[] {
  const f = frameOf(p),
    { width: w, depth: d } = f,
    h = p.top - p.bottom;
  if (w < 36 || h < 36 || d < 100) return [p];
  const deco = style === "art-deco",
    country = style === "country";
  const parts: StyledPart[] = [];
  const pair = Math.floor(index / 2);
  const upper: StyledMaterial = country ? (pair % 3 ? "wood" : "dark") : deco ? (pair % 2 ? "wood" : "dark") : p.material;
  // The toes of a pair lean to each other.
  const shift = index % 2 ? 1 : -1;
  function loft(material: StyledMaterial, ring: (top: number) => Outline): void {
    parts.push(
      f.loft(
        material,
        LAST.map(([t, r, top]) => ({
          d: d * t,
          ring: ring(top).map(([u, v]) => ({ a: w * (0.5 + u * r + shift * 0.047 * Math.max(0, t - 0.67)), z: h * v }))
        }))
      )
    );
  }
  loft(deco || country ? "dark" : "linen", () => [
    [-0.94, 0],
    [0.94, 0],
    [1, 0.065],
    [1, 0.16],
    [-1, 0.16],
    [-1, 0.065]
  ]);
  loft(country ? "dark" : deco ? "wood" : "soft", () => [
    [-1, 0.16],
    [1, 0.16],
    [1, 0.2],
    [-1, 0.2]
  ]);
  loft(upper, (top) => [
    [-0.96, 0.2],
    [0.96, 0.2],
    [0.94, top * 0.71],
    [0.75, top * 0.93],
    [0.47, top],
    [-0.47, top],
    [-0.75, top * 0.93],
    [-0.94, top * 0.71]
  ]);
  const box = (material: StyledMaterial, x: number, y: number, X: number, Y: number, z: number, Z: number, r: number): void => {
    parts.push(f.box(material, x * w, y * d, X * w, Y * d, z * h, Z * h, rounded(r)));
  };
  // The opening for the foot, and the tongue.
  box("dark", 0.225, 0.074, 0.775, 0.34, 0.71, 0.824, 8);
  box(upper, 0.24, 0.326, 0.76, 0.462, 0.765, 0.991, 6);
  if (deco) {
    box("wood", 0.13, 0.5, 0.87, 0.572, 0.678, 0.822, 4);
    box("metal", 0.28, 0.523, 0.72, 0.549, 0.818, 0.86, 1.6);
    return parts;
  }
  for (let i = 0; i < 4; i++) {
    const t = 0.448 + i * 0.055,
      level = 0.95 - (t - 0.42) * 1.63;
    box(country ? "linen" : "trim", 0.2, t, 0.8, t + 0.019, level - 0.033, level + 0.037, 2);
  }
  return parts;
}

/** The radius the scene rounds a shoe with, mm, which tells the shoes from the bench. */
const SHOE_RADIUS = 30;

export function shoeBench(s: Furnished, style: StyleName): StyledPart[] {
  const f = frameOf(s),
    { width: w, depth: d } = f,
    h = s.top - s.bottom;
  const country = style === "country",
    deco = style === "art-deco";
  const parts: StyledPart[] = [];
  let shoes = 0;
  for (const [i, p] of s.parts.entries()) {
    if (p.form?.shape === "rounded" && p.form.radius === SHOE_RADIUS) parts.push(...shoe(p, style, shoes++));
    else if (i < 3) {
      // The sides and the seat stop short of the front, so they do not flicker through the trim along it.
      const board = frameOf(p);
      parts.push(board.box(p.material, 0, 0, board.width, board.depth - 3, 0, p.top - p.bottom, p.form));
    } else if (p.material !== "soft") parts.push(p);
  }
  // The cushion, in one, two or a row of channels.
  const n = deco ? Math.max(3, Math.round(w / 108)) : country ? 2 : 1;
  const pitch = (w - 20) / n;
  const fabric: StyledMaterial = country ? "linen" : "soft";
  for (let j = 0; j < n; j++) {
    const left = 11 + j * pitch,
      right = 9 + (j + 1) * pitch;
    parts.push(f.box(fabric, left, 10, right, d - 10, h - 40, h, rounded(deco ? 18 : country ? 15 : 10)));
    if (!deco) parts.push(f.box(fabric, left + 7, d - 13, right - 7, d - 7, h - 24, h - 19, rounded(2)));
  }
  const accent: StyledMaterial = deco ? "metal" : country ? "wood" : "dark";
  parts.push(f.box(accent, 5, d - 4, w - 5, d, h - 58, h - 52));
  for (const x of [9, w - 9]) {
    if (country) for (const z of [40, h - 72]) parts.push(f.box("wood", x - 5, d - 6, x + 5, d, z - 5, z + 5, ROLLER, true));
    else parts.push(f.box(accent, x - 7, d - 12, x + 7, d, 3, deco ? h - 61 : 33, rounded(3)));
  }
  return parts;
}
