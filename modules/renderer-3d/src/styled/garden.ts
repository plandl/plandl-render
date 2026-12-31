// The garden's colours in each style, and fences built of rails, pickets or boards in place of the plain sheets.
import { FENCE_POST_SPACING } from "@plandl/core/geometry";
import { FENCE_POST, FENCE_THICKNESS, OPEN_FENCE_THICKNESS } from "../scene.js";
import type { Point, StyledMaterial, StyledPart, StyledSolid, StyleName } from "./types.js";

type OutsideMaterial =
  | "fence"
  | "post"
  | "terrace"
  | "lawn"
  | "leaf"
  | "foliage"
  | "evergreen"
  | "bloom"
  | "petal"
  | "pot"
  | "railing"
  | "water"
  | "concrete"
  | "car"
  | "potted-light"
  | "brick";

// They tint the plants' colours of the season, so each species still turns and flowers in its own way.
const OUTSIDE: Record<StyleName, Record<OutsideMaterial, string>> = {
  modern: {
    fence: "#434e50",
    post: "#849598",
    terrace: "#c8c4b9",
    lawn: "#a4bbb0",
    leaf: "#d7eee4",
    foliage: "#bedcc5",
    evergreen: "#3e6655",
    bloom: "#f0dfc1",
    petal: "#f2f4dc",
    pot: "#a97858",
    railing: "#447479",
    water: "#578395",
    concrete: "#7e9091",
    car: "#34545b",
    "potted-light": "#769c7c",
    brick: "#bcbdbb"
  },
  "art-deco": {
    fence: "#153e40",
    post: "#d5ae67",
    terrace: "#c5af8b",
    lawn: "#9ab6a0",
    leaf: "#badcce",
    foliage: "#b2d6be",
    evergreen: "#1b4943",
    bloom: "#de6578",
    petal: "#efd092",
    pot: "#1c574f",
    railing: "#24716e",
    water: "#3e8685",
    concrete: "#b4996d",
    car: "#13483f",
    "potted-light": "#538876",
    brick: "#dbc3a6"
  },
  country: {
    fence: "#ebe0c3",
    post: "#936447",
    terrace: "#d69774",
    lawn: "#c6ca97",
    leaf: "#f6ecb8",
    foliage: "#dfedbd",
    evergreen: "#5c793d",
    bloom: "#bd77bd",
    petal: "#ffc64a",
    pot: "#be6039",
    railing: "#856450",
    water: "#578799",
    concrete: "#ada598",
    car: "#923c32",
    "potted-light": "#95af5e",
    brick: "#d49c83"
  }
};

/** The colours of what stands outside, by material. */
export function gardenColors(style: StyleName): Record<OutsideMaterial | "flower" | "flower-eye" | "potted" | "carport" | "duckboard", string> {
  const colors = OUTSIDE[style];
  return { ...colors, flower: colors.bloom, "flower-eye": colors.petal, potted: colors.evergreen, carport: colors.post, duckboard: colors.terrace };
}

/**
 * One piece of a fence in a style. Every rail and picket keeps to the piece's own length, so the gaps at the gates and
 * the turns at the corners stay as they are.
 */
export function fenceParts(s: StyledSolid, style: StyleName): StyledPart[] {
  const points = s.footprint;
  const edges = points.map((p, i) => {
    const q = points[(i + 1) % 4]!;
    return { p, q, len: Math.hypot(p.x - q.x, p.y - q.y) };
  });
  const { p, q, len } = edges.sort((a, b) => b.len - a.len)[0]!;
  const center = points.reduce((c, a) => ({ x: c.x + a.x / 4, y: c.y + a.y / 4 }), { x: 0, y: 0 });
  const dx = (q.x - p.x) / len,
    dy = (q.y - p.y) / len;
  const parts: StyledPart[] = [];
  // A bar `from` to `to` along the piece, `depth` across it.
  function bar(from: number, to: number, bottom: number, top: number, depth: number, material: StyledMaterial = "fence"): void {
    if (to - from < 1 || top <= bottom) return;
    const at = (u: number, v: number): Point => ({ x: center.x + dx * (u - len / 2) - dy * v, y: center.y + dy * (u - len / 2) + dx * v });
    const r = depth / 2;
    parts.push({ material, footprint: [at(from, -r), at(to, -r), at(to, r), at(from, r)], bottom, top });
  }
  // A picket's side, back from the plane of a post's: `side` -1 for the side towards the piece's start, 1 for the other.
  // The piece goes on past the middle of the post at each end.
  const beyond = (s.material === "railing" ? OPEN_FENCE_THICKNESS : FENCE_THICKNESS) / 2;
  const run = len - 2 * beyond;
  const pitch = run / Math.max(1, Math.round(run / FENCE_POST_SPACING));
  const clearOfPosts = (u: number, side: 1 | -1): number => {
    const post = beyond + Math.round((u - beyond - (side * FENCE_POST) / 2) / pitch) * pitch + (side * FENCE_POST) / 2;
    return Math.abs(u - post) < 4 ? post - side * 4 : u;
  };
  const h = s.top;
  const open = s.material === "railing",
    deco = style === "art-deco",
    country = style === "country";
  if (!open) {
    bar(0, len, s.bottom, h - 42, 52);
    if (style === "modern") {
      for (let z = 95; z < h - 45; z += 130) bar(0, len, z, z + 8, 59, "post");
    } else {
      const step = len / Math.max(1, Math.round(len / (country ? 145 : 650)));
      for (let u = step; u < len - 1; u += step) bar(clearOfPosts(u - 9, -1), clearOfPosts(u + 9, 1), 0, h - 42, 64, country ? "wood" : "post");
    }
  } else if (style === "modern") {
    const count = Math.max(2, Math.round(h / 200));
    const spacing = (h - 230) / (count - 1);
    for (let k = 0; k < count; k += 1) bar(0, len, 82 + k * spacing, 150 + k * spacing, 24);
  } else {
    const count = Math.max(1, Math.round(len / (country ? 130 : 100)));
    for (let i = 0; i < count; i += 1) {
      const x = ((i + 0.5) * len) / count;
      const r = Math.min((len / count) * 0.38, country ? 35 : 10);
      bar(clearOfPosts(x - r, -1), clearOfPosts(x + r, 1), 45, country ? h : h - 42, 29);
      if (deco && i % 3 === 1) bar(Math.max(0, x - 26), Math.min(len, x + 26), h - 295, h - 180, 48, "post");
    }
    for (const z of [190, h - 210]) bar(0, len, z, z + 46, 40);
  }
  if (!open || !country) bar(0, len, h - 42, h, 70, deco ? "post" : "fence");
  return parts;
}
