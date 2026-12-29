// Draws what goes on and by a bed, sofas and armchairs, and the small seats, in each style: throws and cushions,
// piping and arms, bedside tables, cots, stools and desk chairs.
import { frameOf } from "./casework.js";
import { rounded } from "./frame.js";
import type { Furnished, StyledForm, StyledMaterial, StyledPart, StyleName } from "./types.js";

const ROLLER: StyledForm = { shape: "roller", segments: 16 };

/** Adds to a bed as the style draws it (`base`) a folded duvet, a throw and cushions on its pillows. */
export function bedding(s: Furnished, style: StyleName, base: readonly StyledPart[]): StyledPart[] {
  const f = frameOf(s),
    { width: w, depth: d } = f,
    h = s.top - s.bottom;
  const deco = style === "art-deco",
    country = style === "country";
  // The duvet folds back over the top edge of a throw of its own.
  const parts = [...base, f.box("linen", 6, d * 0.34, w - 6, d * 0.42, h - 12, h + 32, rounded(20))];
  const hem = d * (deco ? 0.71 : country ? 0.67 : 0.78);
  parts.push(f.box(country ? "lacquer" : "linen", -8, hem, w + 8, d * 0.967, h - 8, h + 22, rounded(12)));
  if (country) {
    // Woven stripes along the selvedge, and a fringe.
    for (let j = 0; j < 3; j++) {
      const y = hem + 22 + j * 23;
      parts.push(f.box("soft", 6, y, w - 6, y + (j === 1 ? 13 : 6), h + 21, h + 24));
    }
    const count = Math.max(1, Math.floor(w / 33));
    for (let i = 0; i < count; i++) {
      const x = ((i + 0.5) * w) / count;
      parts.push(f.box("linen", x - 5, hem - 27, x + 5, hem + 3, h + 1, h + 11, rounded(4)));
    }
  } else if (deco) {
    // Bands along both edges, and a row of nested diamonds between them.
    for (const y of [hem + 32, d * 0.967 - 58])
      for (const offset of [0, 17]) parts.push(f.box("soft", 8, y + offset, w - 8, y + offset + 6, h + 21, h + 24));
    const mid = (hem + d * 0.967) / 2;
    const count = Math.max(1, Math.floor(w / 210)),
      step = w / count;
    for (let j = 0; j < count; j++) {
      const x = (j + 0.5) * step;
      for (const [r, material, z] of [
        [69, "soft", 23],
        [47, "linen", 25],
        [22, "soft", 27]
      ] as const) {
        const diamond = [
          { a: x - r, d: mid },
          { a: x, d: mid + r },
          { a: x + r, d: mid },
          { a: x, d: mid - r }
        ];
        parts.push(f.polygon(material, diamond, h + z - 2, h + z));
      }
    }
  } else {
    // Quilting.
    const n = Math.max(2, Math.round(w / 145));
    for (let i = 1; i < n; i++) {
      const x = (i * w) / n;
      parts.push(f.box("soft", x - 1.5, hem + 12, x + 1.5, d * 0.967 - 12, h + 21, h + 23));
    }
  }
  // A cushion against each pillow, as wide as the pillow allows.
  for (const p of s.parts) {
    if (p.material !== "linen" || p.top <= s.top) continue;
    const pillow = frameOf(p);
    const r = pillow.width * 0.31,
      x = pillow.width * 0.5,
      y = pillow.depth;
    parts.push(
      pillow.box(deco ? "soft" : country ? "frame" : "wood", x - r, y - 93, x + r, y + 39, 20, 207, deco ? ROLLER : rounded(country ? 54 : 27))
    );
    if (!deco) continue;
    for (const sign of [-1, 1]) {
      const t = x + sign * (r - 19);
      parts.push(pillow.box("linen", t - 5, y - 96, t + 5, y + 42, 18, 209, ROLLER));
    }
  }
  return parts;
}

// The heights the scene gives a sofa's and an armchair's parts, mm, which tell them apart (furniture.ts in this module).
const SEAT_CUSHION = 130;
const ARM = 550;
const SEAT_BASE = 240;

/** Adds to a sofa or an armchair as the style draws it (`base`) its piping, the tops of its arms and what it stands on. */
export function seating(s: Furnished, style: StyleName, base: readonly StyledPart[]): StyledPart[] {
  const deco = style === "art-deco",
    country = style === "country";
  const rail: StyledMaterial = deco ? "metal" : country ? "wood" : "dark";
  const parts = [...base];
  for (const p of s.parts) {
    if (p.material !== "soft" || p.footprint.length !== 4) continue;
    const f = frameOf(p),
      { width: w, depth: d } = f,
      h = p.top - p.bottom;
    if (h === SEAT_CUSHION) {
      // Piping along the front of each seat cushion, a corner sofa's return too.
      const welt = deco ? 6 : country ? 8 : 4;
      parts.push(f.box(country ? "linen" : deco ? "metal" : "soft", 24, d - 2, w - 24, d + welt, h * 0.54, h * 0.54 + welt, rounded(2)));
      if (country) for (const x of [w * 0.25, w * 0.75]) parts.push(f.ellipse("wood", x, d * 0.65, 10, 10, h - 2, h + 3, undefined, 12));
    } else if (h === ARM) {
      // The arms: a roll, a padded top on stepped brass, or a flush rail. A corner sofa's end arm lies across and stays plain.
      if (w >= d) continue;
      const r = Math.min(66, w * 0.37);
      const top = (base.find((arm) => arm.footprint === p.footprint)?.top ?? p.top) - p.bottom;
      if (country) parts.push(f.box("linen", w * 0.5 - r, 25, w * 0.5 + r, d - 26, top - r, top + r, ROLLER, true));
      else if (deco) {
        for (let i = 0; i < 3; i++) parts.push(f.box(rail, w * (0.1 + i * 0.04), 35, w * (0.9 - i * 0.04), d - 43, top - 3 + i * 8, top + 5 + i * 8));
        parts.push(f.box("soft", 22, 26, w - 22, d - 38, top + 21, top + 60, rounded(19)));
      } else parts.push(f.box(rail, 12, 20, w - 12, d - 24, top - 1, top + 10, rounded(5)));
    } else if (h === SEAT_BASE) {
      // A thin shadow line, a stepped brass stretcher or a broad timber base.
      parts.push(f.box(rail, 14, 14, w - 14, d - 14, country ? -40 : -18, 15, rounded(deco ? 6 : 3)));
      if (deco) parts.push(f.box("dark", 26, 26, w - 26, d - 26, -31, -18));
    }
  }
  return parts;
}

/** A bedside table, under what stands on it. */
export function bedside(s: Furnished, style: StyleName): StyledPart[] {
  const f = frameOf(s),
    { width: w, depth: d } = f,
    h = s.top - s.bottom;
  const deco = style === "art-deco",
    country = style === "country";
  const parts = s.parts.filter((p) => p.bottom >= s.top);
  const material: StyledMaterial = country ? "wood" : "lacquer",
    trim: StyledMaterial = country ? "copper" : deco ? "metal" : "dark";
  const base = country ? 118 : deco ? 58 : 30;
  if (country) {
    for (const x of [28, w - 28])
      for (const y of [28, d - 28]) parts.push(f.ellipse("wood", x, y, 17, 17, 0, base, { shape: "round", taper: 1.35 }, 16));
  } else parts.push(f.box(trim, 15, 17, w - 15, d - 17, 0, base, rounded(9)));
  parts.push(
    f.box(material, 0, 0, w, d - 19, base, h - 22, rounded(deco ? 28 : 6)),
    f.box(country ? "wood" : "stone", 0, 0, w, d, h - 22, h, rounded(deco ? 11 : 4))
  );
  const count = deco ? 3 : 2,
    step = (h - base - 22) / count;
  for (let j = 0; j < count; j++) {
    const z = base + step * j;
    parts.push(f.box(material, 6, d - 19, w - 6, d, z + 3, z + step - 2, rounded(5)));
    if (!deco && !country) {
      parts.push(f.box("dark", 22, d - 1, w - 22, d + 3, z + step - 18, z + step - 8, rounded(2)));
      continue;
    }
    if (deco) {
      for (let i = 0; i < 12; i++) {
        const x = 18 + ((w - 36) * (i + 0.5)) / 12;
        parts.push(f.box("wood", x - 11, d - 1, x + 11, d + 6, z + 9, z + step - 8, rounded(3)));
      }
    }
    const r = deco ? 22 : 16;
    parts.push(f.box(trim, w / 2 - r, d, w / 2 + r, d + 17, z + step / 2 - r, z + step / 2 + r, ROLLER, true));
  }
  return parts;
}

/** How thick a cot's corner posts are, mm. */
const COT_POST = 45;

export function cotParts(s: Furnished, style: StyleName): StyledPart[] {
  const deco = style === "art-deco",
    country = style === "country";
  const parts = s.parts.map((p): StyledPart => {
    if (p.material !== "wood") return p;
    // Its bars, turned but for Modern's.
    const f = frameOf(p);
    if (f.width > 20 || f.depth > 20) return p;
    if (!deco && !country) return { ...p, material: "lacquer" };
    const r = country ? 8 : 7;
    return f.ellipse(country ? "wood" : "metal", f.width / 2, f.depth / 2, r, r, 0, p.top - p.bottom, undefined, 12);
  });
  for (const post of s.parts) {
    if (post.bottom !== s.bottom) continue;
    const f = frameOf(post),
      h = post.top - post.bottom;
    if (country) parts.push(f.box("wood", 0, 0, COT_POST, COT_POST, h - 3, h + 42, { shape: "ellipsoid" }));
    else if (deco) {
      for (const [i, inset] of [0, 5, 10].entries())
        parts.push(f.box(i === 1 ? "lacquer" : "metal", inset, inset, COT_POST - inset, COT_POST - inset, h + i * 8, h + i * 8 + 8));
    } else parts.push(f.box("lacquer", 0, 0, COT_POST, COT_POST, h - 1, h + 12, rounded(4)));
  }
  return parts;
}

/** A stool at an island. */
export function stool(s: Furnished, style: StyleName): StyledPart[] {
  const f = frameOf(s),
    c = f.width / 2,
    h = s.top - s.bottom;
  if (style === "country") {
    const parts: StyledPart[] = [];
    const [near, far] = [c * 0.42, c * 1.58];
    for (const x of [near, far]) {
      for (const y of [near, far]) {
        parts.push(
          f.ellipse("wood", x, y, 18, 18, 0, h - 49, { shape: "round", taper: 1.22 }, 12),
          f.ellipse("metal", x, y, 21, 21, 0, 32, undefined, 12)
        );
      }
    }
    for (const x of [near, far]) parts.push(f.box("wood", x - 10, near, x + 10, far, 181, 201));
    parts.push(
      f.box("wood", near, near - 12, far, near + 12, 181, 201),
      f.box("wood", 5, 5, c * 2 - 5, c * 2 - 5, h - 50, h - 24, rounded(10)),
      f.box("linen", 11, 11, c * 2 - 11, c * 2 - 11, h - 24, h, rounded(12))
    );
    return parts;
  }
  const parts = s.parts.slice(0, 4);
  if (style === "art-deco") {
    parts.push(
      f.ellipse("metal", c, c, c - 8, c - 8, h - 50, h - 37),
      f.ellipse("soft", c, c, c - 11, c - 11, h - 37, h, { shape: "round", taper: 0.95 })
    );
    for (let i = 0; i < 8; i++) {
      const theta = (i * Math.PI) / 4;
      parts.push(f.ellipse("linen", c + Math.sin(theta) * c * 0.63, c + Math.cos(theta) * c * 0.63, 6, 6, h - 1, h + 3, undefined, 10));
    }
    return parts;
  }
  parts.push(
    f.box("dark", 9, 9, c * 2 - 9, c * 2 - 9, h - 50, h - 21, rounded(12)),
    f.box("soft", 12, 12, c * 2 - 12, c * 2 - 12, h - 21, h, rounded(10))
  );
  return parts;
}

/** How thick the armrests of a desk's chair are, mm; no other part of it is as thin. */
const ARMREST = 22;

/** A desk's chair: the scene's wheels and moulded back, with armrests of the style's own. */
export function officeChair(s: Furnished, style: StyleName): StyledPart[] {
  const deco = style === "art-deco",
    country = style === "country";
  return s.parts.flatMap((p): StyledPart | StyledPart[] => {
    if (p.footprint.length !== 4 || p.top - p.bottom !== ARMREST) return p;
    const f = frameOf(p),
      { width: w, depth: d } = f;
    return [
      { ...p, material: deco ? "metal" : country ? "wood" : "dark", form: rounded(country ? 7 : 3) },
      f.box(country ? "linen" : "soft", 0, 5, w, d - 5, 21, deco ? 50 : country ? 40 : 33, rounded(deco ? 14 : 5))
    ];
  });
}
