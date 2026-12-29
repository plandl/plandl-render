import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from "three";
import type { Texture } from "three";

import type { StyleName } from "../styles.js";
import type { StyledMaterial } from "./types.js";

// What each style is made of: its colours by material, its walls, roof, tiles and floors as textures drawn on a canvas,
// and the relief of its walls and roof. Its furniture is in furniture.ts, its joinery in details.ts and ornaments.ts.

/** A style's metal (door handles, lamps' trim), its accent, and the materials it paints in colours of its own. */
export interface Design {
  metal: string;
  accent: string;
  colors: Partial<Record<StyledMaterial, string>>;
}

export const designs: Readonly<Record<StyleName, Design>> = {
  modern: {
    metal: "#41494a",
    accent: "#4a3624",
    colors: {
      frame: "#20292b",
      car: "#849da9",
      door: "#834222",
      fascia: "#262c30",
      soffit: "#b98151",
      soft: "#91adae",
      linen: "#efede5",
      lacquer: "#e2ded4",
      stair: "#d4b48f",
      wood: "#e7c9aa",
      "inner-wall": "#fff9ee"
    }
  },
  "art-deco": {
    metal: "#dcab58",
    accent: "#124241",
    colors: {
      frame: "#133838",
      car: "#174840",
      door: "#125351",
      fascia: "#0c3030",
      soffit: "#d7b374",
      soft: "#157565",
      linen: "#e5b56b",
      lacquer: "#133d41",
      metal: "#e9b55b",
      stair: "#5d3320",
      wood: "#815039",
      "inner-wall": "#e6c998",
      dark: "#37261d"
    }
  },
  country: {
    metal: "#f6e8cc",
    accent: "#325142",
    colors: {
      frame: "#fff3d6",
      car: "#a84130",
      door: "#284738",
      fascia: "#f5ebd2",
      soffit: "#ffedd6",
      soft: "#c36b53",
      linen: "#eee1bb",
      lacquer: "#a9bd9b",
      stair: "#95643c",
      wood: "#b58956",
      "inner-wall": "#ffedce",
      metal: "#635549"
    }
  }
};

type Rect = (x: number, y: number, w: number, h: number, colour: string | CanvasGradient) => void;

/** A texture that repeats every `size` metres, drawn on 1024 px square, with a fine grain over it. The same every time. */
function tile(size: number, draw: (g: CanvasRenderingContext2D, random: () => number, rect: Rect) => void): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d")!;
  let s = 3901;
  const r = (): number => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const rect: Rect = (x, y, w, h, colour) => {
    g.fillStyle = colour;
    g.fillRect(x, y, w, h);
  };
  draw(g, r, rect);
  for (let i = 0; i < 42000; i++) rect(r() * 1024, r() * 1024, 1 + r() * 2, 1 + r() * 2, r() < 0.5 ? "#31180113" : "#fff7e91f");
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.setScalar(1 / size);
  map.anisotropy = 8;
  return map;
}

/**
 * Washes of lime over brick, laid across the joints. Those near an edge are drawn again on the other side, so a long
 * wall and a chimney have one finish without a seam.
 */
function limewash(g: CanvasRenderingContext2D, random: () => number, rect: Rect): void {
  rect(0, 0, 1024, 1024, "#fff6e036");
  for (let i = 0; i < 120; i++) {
    const u = random() * 1024,
      v = random() * 1024,
      radius = 32 + 140 * random();
    const tint = random() < 0.7 ? "#fffbe853" : "#a6794926";
    const wrap = (at: number): number[] => (at < radius ? [at, at + 1024] : at + radius > 1024 ? [at, at - 1024] : [at]);
    for (const x of wrap(u))
      for (const y of wrap(v)) {
        const wash = g.createRadialGradient(x, y, 0, x, y, radius);
        wash.addColorStop(0, tint);
        wash.addColorStop(1, `${tint.slice(0, 7)}00`);
        rect(x - radius, y - radius, 2 * radius, 2 * radius, wash);
      }
  }
}

/** Limestone slabs, or limewashed bricks in a running bond. */
function masonry(deco: boolean): CanvasTexture {
  return tile(deco ? 3.2 : 1.92, (g, r, rect) => {
    const h = deco ? 128 : 1024 / 24,
      w = deco ? 256 : 128,
      gap = deco ? 2 : 5;
    rect(0, 0, 1024, 1024, deco ? "#948367" : "#b3a689");
    const palette = deco ? ["#ede0c6", "#e9dec7", "#e6d9c0", "#f0e5ce"] : ["#f4ead2", "#eadcbc", "#e7d6b6", "#f3e4c4", "#eee4cb", "#ddceb1"];
    for (let j = 0; j < Math.round(1024 / h); j++)
      for (let x = (-(j % 2) * w) / 2; x < 1024; x += w) {
        const y = j * h;
        const color = palette[Math.floor(r() * palette.length)]!;
        for (const a of x < 0 ? [x, x + 1024] : [x]) {
          rect(a, y, w - gap, h - gap, deco ? "#77533c" : "#c9b99b");
          rect(a + 1, y + 1, w - gap - 1, h - gap - 2, color);
          rect(a + 2, y + 1, w - gap - 4, 2, "#fff8e74d");
          for (let k = 0; k < 52; k++)
            rect(a + 2 + r() * (w - gap - 10), y + 2 + r() * (h - gap - 6), r() * 7, r() * 3, r() < 0.5 ? "#fff8e71c" : "#35190219");
        }
      }
    if (!deco) limewash(g, r, rect);
  });
}
/** Bronze shingles, or clay tiles. */
function roof(deco: boolean): CanvasTexture {
  return tile(2.4, (g, r, rect) => {
    const w = deco ? 128 : 64,
      h = 128;
    rect(0, 0, 1024, 1024, "#32261f");
    for (let j = 0; j < 8; j++)
      for (let x = deco && j % 2 ? -64 : 0; x < 1024; x += w) {
        const y = j * h,
          shade = deco ? 14 + r() * 8 : 39 + r() * 8;
        const grad = g.createLinearGradient(x, y, x + w, y);
        for (const [stop, factor] of (deco
          ? [
              [0, 0.88],
              [0.08, 1],
              [1, 1.06]
            ]
          : [
              [0, 0.55],
              [0.2, 0.84],
              [0.52, 1.35],
              [0.83, 1],
              [1, 0.58]
            ]) as [number, number][])
          grad.addColorStop(stop, "hsl(" + (deco ? "196 15% " : "16 52% ") + shade * factor + "%)");
        rect(x, y, w - 2, h - 4, grad);
        rect(x, y + h - 7, w - 2, 3, "#ffffff45");
      }
  });
}
function parquet(): CanvasTexture {
  return tile(1.6, (g, r, rect) => {
    for (let y = 0; y < 1024; y += 256)
      for (let x = 0; x < 1024; x += 256) {
        g.save();
        g.translate(x + 128, y + 128);
        if ((x + y) % 512) g.rotate(Math.PI / 2);
        rect(-128, -128, 256, 256, "#2b180f");
        for (let i = -128; i < 128; i += 64) {
          rect(i + 1, -127, 62, 254, "hsl(26 43% " + (29 + r() * 12) + "%)");
          for (let n = 0; n < 95; n++) rect(i + r() * 60, -127 + r() * 170, 1, 80, "#f8ce8722");
        }
        g.restore();
      }
  });
}
/** Fans of brass on green, or a chequer of terracotta. */
function geometric(deco: boolean): CanvasTexture {
  return tile(deco ? 1.2 : 0.8, (g, _random, rect) => {
    rect(0, 0, 1024, 1024, deco ? "#163b3c" : "#d9b999");
    for (let y = 0; y < 1024; y += 256)
      for (let x = 0; x < 1024; x += 256) {
        if (deco) {
          g.strokeStyle = "#caa15c";
          g.lineWidth = 5;
          for (let d = 20; d <= 128; d += 27) {
            g.beginPath();
            g.moveTo(x + 128 - d, y + 256);
            g.lineTo(x + 128, y + 256 - 2 * d);
            g.lineTo(x + 128 + d, y + 256);
            g.stroke();
          }
        } else {
          rect(x + 3, y + 3, 250, 250, (x + y) % 512 ? "#8d5340" : "#cc8054");
        }
      }
  });
}
// Real-world repeats: honed stone slabs, glossy fluted green ceramics,
// and a running bond of small hand-glazed cream tiles.
function showerTile(name: StyleName): CanvasTexture {
  const deco = name === "art-deco",
    country = name === "country";
  return tile(country ? 0.8 : 1.2, (g, r, rect) => {
    const w = deco ? 64 : country ? 256 : 512,
      h = country ? 128 : 256;
    rect(0, 0, 1024, 1024, deco ? "#182f2f" : country ? "#a79880" : "#777974");
    for (let y = 0; y < 1024; y += h)
      for (let x = country && (y / h) % 2 ? -w / 2 : 0; x < 1024; x += w) {
        const gap = country ? 4 : 2.4;
        const l = deco ? 22 + r() * 7 : country ? 85 + r() * 8 : 68 + r() * 4;
        const grad = g.createLinearGradient(x, y, x + w, y);
        const stops: [number, number][] = deco
          ? [
              [0, -8],
              [0.1, 5],
              [0.35, 1],
              [0.87, -3],
              [1, -8]
            ]
          : [
              [0, -3],
              [0.03, 1],
              [0.95, 0],
              [1, -4]
            ];
        for (const [t, value] of stops) grad.addColorStop(t, "hsl(" + (deco ? "173 42% " : country ? "42 33% " : "45 6% ") + (l + value) + "%)");
        rect(x + gap / 2, y + gap / 2, w - gap, h - gap, grad);
        rect(x + gap, y + gap, w - 2 * gap, 2, "#ffffff42");
        rect(x + gap, y + h - gap - 2, w - 2 * gap, 2, "#2d251c26");
      }
  });
}
// Red stores relief and green stores roughness, independent of colour.
// Joints line up with the colour recipes, so pale mortar recedes and dark
// terracotta rises. The scale and seed stay fixed across camera changes.
export function finishRelief(name: StyleName, roof: boolean): DataTexture {
  const modern = name === "modern",
    deco = name === "art-deco";
  const cols = modern ? (roof ? 4 : 16) : roof ? (deco ? 8 : 16) : deco ? 4 : 8;
  const rows = modern ? 1 : roof ? 8 : deco ? 8 : 24;
  const n = 512,
    data = new Uint8Array(n * n * 4);
  let seed = 13579;
  for (let j = 0; j < n; j++) {
    const row = ((j + 0.5) * rows) / n,
      y = row % 1;
    const shift = !modern && (deco || !roof) ? (Math.floor(row) % 2) * 0.5 : 0;
    for (let i = 0; i < n; i++) {
      const x = (((i + 0.5) * cols) / n + shift) % 1;
      const grain = (seed = Math.imul(16807, seed) >>> 0) / 4294967296 - 0.5;
      const joint = modern
        ? x < (roof ? 0.046 : 0.055)
        : x > 1 - ((roof ? 2 : deco ? 2 : 5) * cols) / 1024 || y > 1 - ((roof ? 4 : deco ? 2 : 5) * rows) / 1024;
      const tile = roof && !modern && !deco ? 0.31 + 0.5 * Math.sin(Math.PI * x) : 0.68;
      const h = joint ? (modern && roof ? 0.99 : 0.09) : tile + (roof && !modern ? 0.11 * y : 0);
      const off = (j * n + i) * 4;
      data[off] = 255 * Math.min(1, h + grain * (modern ? 0.025 : 0.08));
      data[off + 1] = 255 * (joint ? 0.99 : (deco ? 0.75 : 0.88) + grain * 0.13);
      data[off + 3] = 255;
    }
  }
  const map = new DataTexture(data, n, n);
  map.flipY = true;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.setScalar(1 / (modern ? 1.92 : roof ? 2.4 : deco ? 3.2 : 1.92));
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

/** A surface's finish: its texture and how it shines. */
export interface Finish {
  map: Texture;
  roughness: number;
  metalness?: number;
  color?: string;
}

/** The groups of materials a style gives a finish to. */
export type SurfaceName = "Walls" | "Roof" | "Frames" | "Doors" | "Interior" | "Floor" | "Tile" | "Shower" | "Fabric" | "Timber";

/** The textures of a style's own; what it leaves out keeps the usual one. */
export function finishes(name: StyleName): Partial<Record<SurfaceName, Finish>> {
  const Shower: Finish = { map: showerTile(name), roughness: name === "modern" ? 0.5 : 0.24 };
  if (name === "modern") return { Shower };
  const deco = name === "art-deco";
  return {
    Walls: { map: masonry(deco), roughness: 0.88 },
    Shower,
    Roof: { map: roof(deco), roughness: 0.72 },
    Tile: { map: geometric(deco), roughness: 0.32 },
    ...(deco ? { Floor: { map: parquet(), roughness: 0.37 } } : {})
  };
}
