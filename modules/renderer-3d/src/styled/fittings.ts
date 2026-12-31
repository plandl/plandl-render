// Draws mirrors, television stands, heaters and planters in each style, and dresses the taps and cisterns of bathroom
// fixtures whose shapes the styles keep.
import { TOILET_PARTS } from "../furniture.js";
import { frameOf } from "./casework.js";
import { coatRack, shoeBench } from "./entryway.js";
import { rounded } from "./frame.js";
import type { Furnished, Point, StyledForm, StyledMaterial, StyledPart, StyleName } from "./types.js";

const ROLLER: StyledForm = { shape: "roller", segments: 16 };

/**
 * The frame of a mirror over a vanity, painted as the vanity is: broad and moulded, mitred at its corners, within the
 * depth the plan has. It laps over the edge of the glass, just clear of it.
 */
function paintedFrame(s: Furnished, edges: readonly StyledPart[]): StyledPart {
  const f = frameOf(s),
    { width: w, depth: d } = f;
  const z0 = Math.min(...edges.map((p) => p.bottom)) - s.bottom,
    z1 = Math.max(...edges.map((p) => p.top)) - s.bottom;
  const k = Math.min(1, w / 400);
  const profile = [
    [0, 0],
    [0, d - 14],
    [2, d - 11],
    [7, d - 10],
    [10, d - 6],
    [13, d - 1],
    [16, d],
    [21, d],
    [24, d - 2],
    [38, d - 2],
    [39.5, d - 0.4],
    [43, d - 0.4],
    [44, d - 4]
  ] as const;
  const rings = profile.map(([inset, out]) => {
    const by = inset * k;
    return [
      { a: w - by, d: out, z: z0 + by },
      { a: by, d: out, z: z0 + by },
      { a: by, d: out, z: z1 - by },
      { a: w - by, d: out, z: z1 - by }
    ];
  });
  return f.skin("lacquer", rings);
}

// The trim goes on the frame alone, never over the glass, which shows the room behind the viewer; only a painted frame
// laps over its edge.
export function mirrorParts(s: Furnished, style: StyleName): StyledPart[] {
  const deco = style === "art-deco",
    country = style === "country";
  const material: StyledMaterial = country ? "wood" : deco ? "metal" : "dark";
  const edges = s.parts.filter((p) => p.material === "metal");
  if (country && s.vanity && edges.length === 4 && edges.every((p) => p.footprint.length === 4 && !p.form)) {
    return [...s.parts.filter((p) => !edges.includes(p)), paintedFrame(s, edges)];
  }
  const parts: StyledPart[] = [];
  for (const p of s.parts) {
    if (p.material !== "metal" || p.footprint.length !== 4) {
      parts.push(p);
      continue;
    }
    const f = frameOf(p),
      { width: w, depth: d } = f,
      h = p.top - p.bottom;
    parts.push({ ...p, material });
    if (p.form?.shape === "loft") {
      // Half of an oval mirror's frame, drawn again a little deeper.
      const deep = d + (country ? 12 : deco ? 7 : 2);
      const footprint = p.footprint.map((_, i): Point => f.at(i === 1 || i === 2 ? w : 0, i < 2 ? d : deep));
      parts.push({ ...p, footprint, material: country ? "wood" : deco ? "metal" : "trim" });
      continue;
    }
    if (w < 5 || h < 5) continue;
    const across = w > h;
    /** A moulding along the piece, `inset` in from its edge, `size` wide and raised by `depth`. */
    function bead(inset: number, size: number, depth: number, finish: StyledMaterial): void {
      const [x0, x1, z0, z1] = across ? [0, w, inset, inset + size] : [inset, inset + size, 0, h];
      parts.push(f.box(finish, x0, d, x1, d + depth, z0, z1, rounded(Math.min(3, size / 3))));
    }
    const size = Math.min(w, h);
    if (country) {
      bead(0, size, 10, material);
      if (across) parts.push(f.box("wood", 0, d, w, d + 22, 0, h, ROLLER));
    } else if (deco) {
      bead(0, size * 0.25, 9, material);
      bead(size * 0.28, size * 0.41, 5, "lacquer");
      bead(size * 0.72, size * 0.28, 9, material);
    } else bead(size * 0.38, size * 0.24, 2, "trim");
  }
  return parts;
}

// The screen, its bezel and its foot are one appliance, the same in every style; only the cabinet under it changes. They
// are drawn in the screen's own frame, so what lies round the glass keeps to the face the scene gives it.
function televisionParts(s: Furnished, panel: StyledPart): StyledPart[] {
  const f = frameOf(panel);
  const { width: w, depth: d } = f;
  const h = panel.top - panel.bottom;
  const foot = s.top - panel.bottom,
    mid = w / 2;
  const base = Math.min(w * 0.17, 212);
  const parts = [
    panel,
    f.box("dark", mid - base, -d, mid + base, d * 3.4, foot, foot + 10, rounded(4)),
    f.box("trim", mid - base + 4, -d + 3, mid + base - 4, d * 3.4 - 3, foot + 10, foot + 13, rounded(1)),
    f.box("dark", mid - 39, -d * 0.46, mid + 39, d * 0.65, foot + 13, 55, rounded(4)),
    f.box("dark", w * 0.18, -d * 0.72, w * 0.82, 0, 17, h * 0.43, rounded(6)),
    f.box("black-glass", 4, d, w - 4, d + 3, 2, 17, rounded(1)),
    f.box("trim", 7, d + 2, w - 7, d + 4, 2, 4),
    f.box("trim", mid - 15, d + 3, mid + 15, d + 4, 8, 11),
    f.box("black-glass", 1, d, 8, d + 3, 17, h - 8),
    f.box("black-glass", w - 8, d, w - 1, d + 3, 17, h - 8),
    f.box("black-glass", 4, d, w - 4, d + 3, h - 8, h - 2)
  ];
  // Vents in its back.
  for (const side of [0.22, 0.78]) {
    for (let i = 0; i < 12; i++) {
      const x = side * w + (i - 5.5) * w * 0.008;
      parts.push(f.box("black-glass", x - 1.6, -d * 0.72 - 1, x + 1.6, -d * 0.72, h * 0.32, h * 0.395));
    }
  }
  return parts;
}

/** A television on its stand. */
export function mediaParts(s: Furnished, style: StyleName): StyledPart[] {
  const f = frameOf(s),
    { width: w, depth: d } = f,
    h = s.top - s.bottom;
  const deco = style === "art-deco",
    country = style === "country";
  const panel = s.parts.find((p) => p.material === "dark" && p.bottom > s.top && p.top - p.bottom > 100 && p.footprint.length === 4);
  // The plinth and the cabinet stay; the seams between the doors go, and the scene's own foot with them.
  const parts = s.parts.filter((p) => p.material !== "dark" || (!panel && p.bottom >= s.top) || p.bottom === s.bottom);
  if (panel) parts.push(...televisionParts(s, panel));
  const n = Math.max(2, Math.round(w / 560)),
    step = w / n;
  for (let j = 0; j < n; j++) {
    const x = step * j;
    if (deco) {
      parts.push(f.box("lacquer", x + 2, d, x + step - 2, d + 8, 65, h - 5));
      for (let i = 0; i < 9; i++) {
        const a = x + ((i + 0.5) * step) / 9;
        parts.push(f.box("wood", a - step / 21, d + 8, a + step / 21, d + 15, 73, h - 13, rounded(3)));
      }
      const mid = x + step / 2;
      parts.push(f.box("metal", mid - 29, d + 14, mid + 29, d + 24, h * 0.53 - 29, h * 0.53 + 29, ROLLER, true));
    } else if (country) {
      parts.push(f.box("lacquer", x + 3, d, x + step - 3, d + 6, 66, h - 6));
      for (const a of [x + 3, x + step - 32]) parts.push(f.box("wood", a, d + 6, a + 29, d + 16, 66, h - 6, rounded(3)));
      for (const z of [66, h - 35]) parts.push(f.box("wood", x + 32, d + 6, x + step - 32, d + 16, z, z + 29, rounded(3)));
      parts.push(f.box("copper", x + step / 2 - 14, d + 6, x + step / 2 + 14, d + 26, h - 84, h - 56, ROLLER, true));
    } else {
      parts.push(f.box("dark", x + 2, d, x + step - 2, d + 6, 63, h - 4));
      const half = (h - 67) / 2;
      for (let k = 0; k < 2; k++) parts.push(f.box("lacquer", x + 3, d + 6, x + step - 3, d + 12, 65 + half * k, 65 + half * (k + 1) - 13));
    }
  }
  return parts;
}

/** Hooks with coats on them, a bench for shoes, a sauna's heater, or a planter. */
export function accessories(s: Furnished, style: StyleName): StyledPart[] {
  if (s.fitting === "HOOKS") return coatRack(s, style);
  if (s.fitting === "SHOE_BENCH") return shoeBench(s, style);
  const f = frameOf(s),
    { width: w, depth: d } = f,
    h = s.top - s.bottom;
  const deco = style === "art-deco",
    country = style === "country";
  const parts = [...s.parts];
  if (s.fitting === "HEATER") {
    // Bars across its front, and two dials over them.
    const n = country ? 6 : deco ? 11 : 4;
    const pitch = (w - 42) / n;
    for (let j = 0; j < n; j++) {
      const x = pitch * j + 21;
      parts.push(
        country
          ? f.box("cast-iron", 22, d, w - 22, d + 9, 104 + j * 51, 135 + j * 51, rounded(6))
          : f.box(deco ? "metal" : "trim", x, d, x + pitch * (deco ? 0.2 : 0.8), d + 7, 110, h * 0.78 - 60, rounded(2))
      );
    }
    for (const x of [0.35, 0.65]) parts.push(f.box("metal", x * w - 12, d, x * w + 12, d + 15, h * 0.78 - 44, h * 0.78 - 20, ROLLER, true));
  } else if (s.fitting === "PLANTER") {
    const top = s.parts[0]!.top - s.bottom;
    if (country) {
      const n = Math.max(3, Math.round(w / 92));
      for (let i = 0; i < n; i++) parts.push(f.box("wood", (i * w) / n + 2, d, ((i + 1) * w) / n - 2, d + 8, 4, top - 4, rounded(3)));
    } else {
      for (const z of deco ? [12, 25, top - 32, top - 19] : [top - 28])
        parts.push(f.box(deco ? "metal" : "dark", -3, -3, w + 3, d + 3, z, z + (deco ? 5 : 16)));
    }
  }
  return parts;
}

// Corner baths, special basins, squat toilets and bidets keep the scene's rims and drains (bathroom.ts). Only the lid of
// a cistern and the tap are the style's, each where the scene has it.
export function fixtureTrim(s: Furnished, style: StyleName): StyledPart[] {
  const deco = style === "art-deco",
    country = style === "country";
  const parts = [...s.parts];
  if (s.fitting === "TOILET" && s.parts.length > TOILET_PARTS) {
    // A squat toilet's cistern, high on the wall.
    const tank = s.parts[7];
    if (tank?.footprint.length !== 4) return parts;
    const f = frameOf(tank),
      h = tank.top - tank.bottom;
    const lid = h + (deco ? 16 : country ? 27 : 7);
    parts.push(f.box(country ? "wood" : deco ? "metal" : "dark", 2, 0, f.width - 2, f.depth + 3, h, lid, rounded(3)));
    return parts;
  }
  const tap = s.parts.find((p) => p.material === "metal" && p.footprint.length > 8 && p.top - p.bottom > 90);
  if (!tap) return parts;
  const spout = s.parts.find((p) => p.material === "metal" && p.footprint.length === 4 && p.bottom > tap.bottom && p.top <= tap.top);
  if (!spout) return parts;
  const f = frameOf(spout),
    centre = f.width / 2;
  const z = tap.bottom - spout.bottom;
  const material: StyledMaterial = country ? "copper" : deco ? "metal" : "dark";
  for (const piece of [tap, spout]) parts[parts.indexOf(piece)] = { ...piece, material };
  if (country) {
    // A cross-headed tap on each side.
    for (const sign of [-1, 1]) {
      const x = centre + sign * 55;
      parts.push(
        f.ellipse("copper", x, 0, 15, 15, z, z + 38),
        f.box("sanitary", x - 23, -7, x + 23, 7, z + 38, z + 48, rounded(4)),
        f.box("sanitary", x - 7, -23, x + 7, 23, z + 39, z + 49, rounded(4))
      );
    }
  } else if (deco) {
    for (let i = 0; i < 3; i++) {
      const r = 34 - i * 4;
      parts.push(f.ellipse(i === 1 ? "lacquer" : "metal", centre, 0, r, r, z + i * 9, z + i * 9 + 9, undefined, 8));
    }
  } else parts.push(f.box("dark", centre - 23, -23, centre + 23, 23, z, z + 15, rounded(3)));
  return parts;
}
