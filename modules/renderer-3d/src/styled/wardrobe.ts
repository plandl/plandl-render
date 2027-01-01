import { WARDROBE_LEAF_HEIGHT } from "../furniture.js";
import { StyledFrame, rounded } from "./frame.js";
import { along, inside, level, lowest, topOf, type Top } from "./slope-top.js";
import type { Furnished, StyledForm, StyledMaterial, StyledPart, StyleName } from "./types.js";

// Draws a wardrobe in each style: its case, and each of its doors, which are solids of their own.

// Keep the leaf's hinge, swing limit and click target. All trim is cut out of the panel thickness. Only the pull
// projects into the room.
export function wardrobeParts(s: Furnished, style: StyleName): StyledPart[] {
  const first = s.parts[0];
  if (!first) return s.parts;
  const deco = style === "art-deco",
    country = style === "country";
  if (!s.id.includes(":door:")) {
    // Keep the scene's shelves, rails and clothes, including short sections fitted under a stair. Finish the case and
    // recessed plinth.
    if (s.cutEnds) {
      // Its ends are units of their own, each with a plinth and boards: all of a case is wood where its boards are.
      return s.parts.map((part) => {
        if (part.material === "lacquer" && !deco) return { ...part, material: "wood" };
        if (part.material === "dark" && part.bottom === s.bottom && deco) return { ...part, material: "metal" };
        return part;
      });
    }
    if (first.footprint.length !== 4) return s.parts;
    return s.parts.map((part, i) => {
      if (part.material === "lacquer" && (country || (!deco && i >= 1 && i <= 4))) return { ...part, material: "wood" };
      if (i === 0 && deco) return { ...part, material: "metal" };
      return part;
    });
  }
  // The leaf's panel, in several pieces where a stair over it has cut it to its slope, and its handle.
  const pieces = s.parts.slice(0, -1),
    handle = s.parts.at(-1)!;
  if (!pieces.length || handle.material !== "metal" || handle.form || pieces.some((piece) => piece.material !== "lacquer")) return s.parts;
  // The leaf's own outline runs along its front; a piece cut to fit under a landing can start at another corner.
  const f = StyledFrame.of(s.footprint, first.bottom);
  const W = f.width,
    D = f.depth;
  const top = topOf(pieces, f, first.bottom);
  if (!top || W < 180 || D < 16 || lowest(top, 0, W) < 400) return s.parts;
  const handleX = handle.footprint.reduce((x, point) => x + f.local(point).a / 4, 0);
  const middle = (handle.top + handle.bottom) / 2 - first.bottom;
  const over = lowest(top, Math.max(0, handleX - 12), Math.min(W, handleX + 12)) - middle;
  if (middle < 126 || over < 126) return s.parts;
  const parts: StyledPart[] = [];
  /** A board from x0 to x1, between two heights or as high as a line along the leaf's top: a box where both are level. */
  function board(mat: StyledMaterial, x0: number, x1: number, z0: number | Top, z1: number | Top, d0: number, d1: number, form?: StyledForm): void {
    const [low, high] = [z0, z1].map((z) => (typeof z === "number" ? level(x0, x1, z) : along(z, x0, x1))) as [Top, Top];
    if (low.length === 2 && high.length === 2 && low[0]!.z === low[1]!.z && high[0]!.z === high[1]!.z) {
      parts.push(f.box(mat, x0, d0, x1, d1, low[0]!.z, high[0]!.z, form));
      return;
    }
    const ring = [...low, ...high.toReversed()];
    parts.push(f.loft(mat, [d0, d1].map((d) => ({ d, ring }))));
  }
  /** A border `rail` wide, `inset` in from the sides, `bottom` up from the foot and `drop` down from the top, which it follows. */
  function frame(mat: StyledMaterial, inset: number, bottom: number, drop: number, rail: number, depth: number): void {
    const edge = W - inset,
      outer = inside(top!, drop);
    for (const x of [inset, edge - rail]) board(mat, x, x + rail, bottom, outer, D - depth, D);
    board(mat, inset + rail, edge - rail, bottom, bottom + rail, D - depth, D);
    board(mat, inset + rail, edge - rail, inside(top!, drop + rail), outer, D - depth, D);
  }
  function roundPull(mat: StyledMaterial, radius: number, start: number, end: number): void {
    const form: StyledForm = { shape: "roller", segments: 24 };
    parts.push(f.box(mat, handleX - radius, start, handleX + radius, end, middle - radius, middle + radius, form, true));
  }
  if (country) {
    // Painted tongue-and-groove panels sit back in an oak shaker frame.
    const rail = Math.min(68, W * 0.14),
      // As high on a leaf that is cut down as on the whole ones beside it.
      split = 0.36 * WARDROBE_LEAF_HEIGHT;
    const upper = inside(top, rail);
    // A leaf too low for two panels has one.
    const divided = lowest(upper, rail, W - rail) > split + 2 * rail;
    board("lacquer", 0, W, 0, top, 0, D - 8);
    frame("wood", 0, 0, 0, rail, 8);
    if (divided) board("wood", rail, W - rail, split, split + rail, D - 8, D);
    const grooves = Math.max(2, Math.round((W - rail * 2) / 78));
    for (let i = 0; i < grooves; i++) {
      const step = (W - rail * 2) / grooves;
      const panels: [number, number | Top][] = divided
        ? [
            [rail, split],
            [split + rail, upper]
          ]
        : [[rail, upper]];
      for (const [z0, z1] of panels) {
        board("linen", rail + i * step + 1.5, rail + (i + 1) * step - 1.5, z0, z1, D - 8, D - 5, rounded(1));
      }
    }
    roundPull("metal", 24, D - 7, D + 4);
    roundPull("metal", 10, D + 4, D + 13);
    roundPull("linen", 18, D + 13, D + 25);
  } else if (deco) {
    // Stepped brass inlay and paired circular escutcheons in deep lacquer.
    board("lacquer", 0, W, 0, top, 0, D - 4);
    frame("metal", 18, 22, 22, 5, 4);
    frame("metal", 32, 50, 50, 3, 4);
    const corner = inside(top, 53);
    for (const x of [35, W - 48]) {
      board("metal", x, x + 13, 53, 144, D - 4, D);
      board("metal", x, x + 13, lowest(corner, x, x + 13) - 91, corner, D - 4, D);
    }
    roundPull("metal", 39, D - 4, D + 2);
    roundPull("lacquer", 32, D + 2, D + 5);
    for (const z of [middle - 108, middle + 108]) board("metal", handleX - 6, handleX + 6, z - 6, z + 6, D - 4, D + 18);
    parts.push(f.ellipse("metal", handleX, D + 18, 8, 7, middle - 126, middle + 126));
  } else {
    // Flush slab with an off-centre oak channel and slim black edge pull.
    board("lacquer", 0, W, 0, top, 0, D - 5);
    const left = handleX < W / 2;
    board("wood", left ? 0 : W - 74, left ? 74 : W, 0, top, D - 5, D);
    board("lacquer", left ? 78 : 0, left ? W : W - 78, 0, top, D - 5, D);
    const half = Math.min(226, middle - 12, over - 12);
    board("dark", handleX - 12, handleX + 12, middle - half, middle + half, D, D + 3);
    for (const z of [middle - half + 9, middle + half - 9]) board("dark", handleX - 5, handleX + 5, z - 7, z + 7, D + 3, D + 20);
    board("dark", handleX - 6, handleX + 6, middle - half, middle + half, D + 15, D + 25, rounded(3));
  }
  return parts;
}
