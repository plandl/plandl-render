import { StyledFrame, distance, rounded } from "./frame.js";
import type { Furnished, StyledPart, StyleName } from "./types.js";

// Draws a desk or a vanity in each style, under the things that stand on it.

// Use the axes of each piece. This keeps the pedestal on its assigned end and leaves the exact knee space of narrow and
// rotated desks.
const frameOf = (p: StyledPart): StyledFrame => StyledFrame.of(p.footprint, p.bottom);

function desktop(top: StyledPart, style: StyleName): StyledPart[] {
  const f = frameOf(top);
  const { width: w, depth: d } = f;
  const h = top.top - top.bottom;
  if (style === "country") {
    const count = Math.max(2, Math.round(d / 150));
    const pitch = d / count;
    return [
      f.box("wood", 0, 0, w, d, 0, h - 8, rounded(5)),
      ...Array.from({ length: count }, (_, i) => f.box("wood", 0, i * pitch, w, (i + 1) * pitch, h - 8, h, rounded(2)))
    ];
  }
  if (style === "art-deco") {
    // Build up a walnut edge, a slim brass fillet and a writing panel.
    const border = Math.min(35, w / 8, d / 8);
    return [
      f.box("lacquer", 3, 3, w - 3, d - 3, 0, 6),
      f.box("metal", 0, 0, w, d, 6, 11, rounded(2)),
      f.box("wood", 0, 0, w, d, 11, h - 2, rounded(4)),
      f.box("metal", border, border, w - border, d - border, h - 2, h - 1),
      f.box("lacquer", border + 4, border + 4, w - border - 4, d - border - 4, h - 1, h)
    ];
  }
  return [f.box("dark", 8, 8, w - 8, d - 8, 0, 5), f.box("wood", 0, 0, w, d, 5, h, rounded(5))];
}

function supports(legs: readonly StyledPart[], style: StyleName): StyledPart[] {
  const parts: StyledPart[] = [];
  for (const [i, leg] of legs.entries()) {
    const f = frameOf(leg);
    const { width: w, depth: d } = f;
    const h = leg.top - leg.bottom;
    if (style === "modern") {
      // The scene orders each pair from the back to the front.
      if (i % 2 === 0) {
        const span = distance(f.start, legs[i + 1]!.footprint[3]!);
        parts.push(f.box("dark", 3, 0, w - 3, span, 0, 24, rounded(3)));
      }
      parts.push(f.box("dark", 3, 0, w - 3, d, 24, h, rounded(3)));
    } else if (style === "art-deco") {
      const foot = w * 0.18;
      parts.push(
        f.box("metal", foot, foot, w - foot, d - foot, 0, 64),
        f.box("lacquer", foot, foot, w - foot, d - foot, 64, h - 48, { taper: 1.5 }),
        f.box("metal", 0, 0, w, d, h - 48, h - 36),
        f.box("wood", 0, 0, w, d, h - 36, h)
      );
    } else {
      // A turned spindle with a bead under the square shoulder.
      const turn = (lo: number, hi: number, r: number, r2: number): StyledPart =>
        f.ellipse("lacquer", w / 2, d / 2, r, r, lo, hi, { shape: "round", taper: r2 / r }, 12);
      parts.push(
        turn(0, 26, 15, 18),
        turn(26, 44, 18, 11),
        turn(44, h - 172, 11, 18),
        turn(h - 172, h - 142, 18, 12),
        turn(h - 142, h - 118, 12, 20),
        turn(h - 118, h - 100, 20, 15),
        f.box("lacquer", 0, 0, w, d, h - 100, h, rounded(2))
      );
    }
  }
  return parts;
}

// The same drawer details fit a full pedestal and a shallow vanity front.
function face(f: StyledFrame, style: StyleName, lo: number, hi: number, back = 0): StyledPart[] {
  const { width: w, depth: d } = f;
  const x = w / 2,
    z = (lo + hi) / 2;
  if (style === "modern") {
    return [
      f.box("lacquer", 1, back, w - 1, d - 4, lo, hi, rounded(2)),
      f.box("dark", w * 0.26, d - 4, w * 0.74, d + 9, hi - 19, hi - 12, rounded(2))
    ];
  }
  if (style === "art-deco") {
    const count = Math.ceil(w / 25);
    const pitch = (w - 8) / count;
    return [
      f.box("wood", 0, back, w, d - 6, lo, hi),
      ...Array.from({ length: count }, (_, i) => f.box("wood", 4 + i * pitch, d - 6, 4 + (i + 1) * pitch, d, lo + 3, hi - 3, rounded(3))),
      f.box("metal", x - 46, d, x + 46, d + 7, z - 2, z + 7, rounded(2)),
      f.box("metal", x - 30, d + 7, x + 30, d + 13, z - 9, z + 7, rounded(2))
    ];
  }
  const edge = Math.min(24, (hi - lo) / 5);
  return [
    f.box("lacquer", 0, back, w, d - 5, lo, hi),
    ...[lo, hi - edge].map((b) => f.box("lacquer", 0, d - 5, w, d, b, b + edge, rounded(2))),
    ...[0, w - edge].map((a) => f.box("lacquer", a, d - 5, a + edge, d, lo + edge, hi - edge, rounded(2))),
    f.box("metal", x - 7, d - 5, x + 7, d + 4, z - 7, z + 7),
    f.box("wood", x - 15, d + 3, x + 15, d + 15, z - 15, z + 15, { shape: "ellipsoid" })
  ];
}

export function deskParts(s: Furnished, style: StyleName): StyledPart[] {
  const [top, ...rest] = s.parts;
  if (!top || top.footprint.length !== 4) return s.parts;
  const things = rest.filter((p) => p.bottom >= top.top);
  const legs = rest.filter((p) => p.bottom === s.bottom && (p.material === "metal" || p.material === "wood"));
  if (legs.length !== 4) return s.parts;
  const parts = [...desktop(top, style), ...supports(legs, style)];
  const [cabinet, ...fronts] = rest.filter((p) => p.material === "lacquer" && p.bottom < top.bottom);
  if (cabinet) {
    if (fronts.length) {
      // The mirror and chair are separate solids. Only dress the vanity.
      parts.push(cabinet);
      for (const front of fronts) parts.push(...face(frameOf(front), style, 0, front.top - front.bottom));
    } else {
      const f = frameOf(cabinet);
      const { width: w, depth: d } = f;
      const h = cabinet.top - cabinet.bottom;
      const seams = rest.filter((p) => p.material === "dark" && p.top < top.bottom).map((p) => (p.bottom + p.top) / 2 - cabinet.bottom);
      const levels = [0, ...seams, h];
      parts.push(f.box(style === "art-deco" ? "wood" : "lacquer", 0, 0, w, d - 16, 0, h));
      for (let j = 1; j < levels.length; j++) parts.push(...face(f, style, levels[j - 1]! + 2, levels[j]! - 2, d - 16));
    }
  }
  return [...parts, ...things];
}
