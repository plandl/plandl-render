import { StyledFrame, distance, rounded } from "./frame.js";
import type { Furnished, Point, StyledMaterial, StyledPart, StyleName } from "./types.js";

// Draws a desk or a vanity in each style, and the desk's lamp, under and among the other things that stand on it.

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
    // Build up a walnut edge, a slim brass fillet and a writing panel. The fillet is a rim round the panel: a plate as
    // large as the panel, 1 mm under it, showed through it from far off.
    const border = Math.min(35, w / 8, d / 8);
    const [x0, x1, y0, y1] = [border + 4, w - border - 4, border + 4, d - border - 4];
    const fillet = (a0: number, b0: number, a1: number, b1: number): StyledPart => f.box("metal", a0, b0, a1, b1, h - 2, h - 1);
    return [
      f.box("lacquer", 3, 3, w - 3, d - 3, 0, 6),
      f.box("metal", 0, 0, w, d, 6, 11, rounded(2)),
      f.box("wood", 0, 0, w, d, 11, h - 2, rounded(4)),
      fillet(border, border, w - border, y0),
      fillet(border, y1, w - border, d - border),
      fillet(border, y0, x0, y1),
      fillet(x1, y0, w - border, y1),
      f.box("lacquer", x0, y0, x1, y1, h - 2, h)
    ];
  }
  return [f.box("dark", 8, 8, w - 8, d - 8, 0, 5), f.box("wood", 0, 0, w, d, 5, h, rounded(5))];
}

/** The top of an L-shaped, a corner or a curved desk: the same layers, each of the top's own outline. */
function shapedDesktop(top: StyledPart, style: StyleName): StyledPart[] {
  const h = top.top - top.bottom;
  const layer = (material: StyledMaterial, z0: number, z1: number): StyledPart => ({ material, footprint: top.footprint, bottom: top.bottom + z0, top: top.bottom + z1 });
  if (style === "country") return [layer("wood", 0, h - 8), layer("wood", h - 8, h)];
  if (style === "art-deco") return [layer("lacquer", 0, 6), layer("metal", 6, 11), layer("wood", 11, h)];
  return [layer("dark", 0, 5), layer("wood", 5, h)];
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

// The scene packs a desk's lamp last, after the laptop, the stationery and the books, on the side a left-handed desk has
// it. Things in another order are left alone.
function styleLamp(items: readonly StyledPart[], style: StyleName): readonly StyledPart[] {
  const [foot, post, arm, shade, lens] = items.slice(-5);
  if (!foot || !post || !arm || !shade || !lens) return items;
  const known =
    foot.material === "dark" &&
    foot.form?.shape === "round" &&
    post.material === "metal" &&
    post.form?.shape === "round" &&
    arm.form?.shape === "loft" &&
    shade.form?.shape === "round" &&
    lens.material === "linen" &&
    lens.top === shade.bottom &&
    [foot, shade].every((p) => p.footprint.length > 0 && p.footprint.length % 2 === 0);
  if (!known) return items;

  const centre = ({ footprint }: StyledPart): Point => {
    const a = footprint[0]!,
      b = footprint[footprint.length / 2]!;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  // Drawn along the line from its foot to its shade.
  const base = centre(foot),
    head = centre(shade);
  const dx = head.x - base.x,
    dy = head.y - base.y;
  const reach = Math.hypot(dx, dy);
  if (reach < 100) return items;
  const side = { x: base.x - dy, y: base.y + dx };
  const f = new StyledFrame([base, head, { x: head.x - dy, y: head.y + dx }, side], reach, reach, foot.bottom);
  const parts = items.slice(0, -5);
  const turn = (material: StyledMaterial, z0: number, z1: number, r: number, top = r, x = 0): StyledPart =>
    f.ellipse(material, x, 0, r, r, z0, z1, { shape: "round", taper: top / r }, 24);
  if (style === "modern") {
    // Paired rods, pivot pins and a flat head with a strip of light let into it.
    parts.push(turn("dark", 0, 12, 64, 61), turn("metal", 12, 45, 13));
    const elbow = -34,
      end = reach - 32;
    for (const [a, b, z, h] of [
      [0, elbow, 45, 247],
      [elbow, end, 247, 385]
    ] as const) {
      const scale = 5 / Math.hypot(b - a, h - z);
      const u = (h - z) * scale,
        v = (a - b) * scale;
      const ring = [
        { a: a + u, z: z + v },
        { a: b + u, z: h + v },
        { a: b - u, z: h - v },
        { a: a - u, z: z - v }
      ];
      for (const d of [-9, 9])
        parts.push(
          f.loft("dark", [
            { d: d - 3, ring },
            { d: d + 3, ring }
          ])
        );
    }
    for (const [x, z] of [
      [0, 45],
      [elbow, 247],
      [end, 385]
    ] as const)
      parts.push(f.box("metal", x - 12, -15, x + 12, 15, z - 12, z + 12, { shape: "roller" }, true));
    parts.push(
      f.box("dark", end - 49, -25, reach + 55, 25, 366, 380, rounded(6)),
      f.box("linen", end - 40, -18, reach + 46, 18, 364, 366, rounded(1))
    );
  } else if (style === "art-deco") {
    // A brass yoke and a banker's shade, curved over and rolled in at both ends.
    parts.push(
      turn("metal", 0, 10, 64),
      turn("dark", 10, 23, 61, 53),
      turn("metal", 23, 33, 51, 26),
      turn("metal", 33, 239, 10),
      turn("metal", 37, 76, 21, 13),
      turn("metal", 214, 242, 11, 17),
      f.box("metal", -32, -7, reach + 32, 7, 240, 253, rounded(4))
    );
    for (const x of [-25, reach + 25])
      parts.push(turn("metal", 247, 314, 6, 6, x), f.box("metal", x - 11, -11, x + 11, 11, 300, 322, { shape: "ellipsoid" }));
    // The same place turned a quarter, so the shade's sections follow one another along the arm.
    const across = new StyledFrame([base, f.at(0, -reach), f.at(reach, -reach), head], reach, reach, foot.bottom);
    const section = (d: number, scale: number): { d: number; ring: { a: number; z: number }[] } => ({
      d,
      ring: Array.from({ length: 15 }, (_, i) => ({
        a: 57 * scale * Math.cos((i * Math.PI) / 14),
        z: 289 + 74 * scale * Math.sin((i * Math.PI) / 14)
      }))
    });
    parts.push(
      across.loft("lacquer", [section(-17, 0.82), section(-7, 1), section(reach + 7, 1), section(reach + 17, 0.82)]),
      f.box("metal", -16, -57, reach + 16, 57, 285, 290, rounded(2)),
      f.box("linen", -3, -51, reach + 3, 51, 283, 285, rounded(1)),
      turn("metal", 176, 284, 1.6, 1.6, reach - 11),
      turn("metal", 165, 178, 5, 5, reach - 11)
    );
  } else {
    // A turned oak stand, a curved copper neck and a bound linen shade.
    const x = reach - 9;
    const knots = (
      [
        [0, 220],
        [0, 324],
        [18, 382],
        [x * 0.62, 404],
        [x, 389],
        [x, 357]
      ] as const
    ).map(([a, h]) => ({ ...f.at(a, 0), z: foot.bottom + h }));
    parts.push(
      turn("wood", 0, 15, 64, 61),
      turn("copper", 15, 20, 60),
      turn("wood", 20, 42, 60, 24),
      turn("wood", 42, 78, 24, 14),
      turn("wood", 78, 193, 14, 11),
      turn("wood", 193, 215, 11, 19),
      turn("copper", 215, 231, 19, 14),
      f.box("copper", -8, -7, x + 8, 7, 220, 412, { shape: "hose", knots, radius: 6 }),
      turn("copper", 355, 376, 18, 13, x),
      turn("copper", 351, 357, 33, 31, x),
      turn("linen", 248, 351, 63, 32, x),
      turn("copper", 243, 248, 64, 63, x),
      turn("linen", 241, 243, 57, 57, x)
    );
  }
  return parts;
}

export function deskParts(s: Furnished, style: StyleName): StyledPart[] {
  const [top, ...rest] = s.parts;
  if (!top) return s.parts;
  const things = rest.filter((p) => p.bottom >= top.top);
  const legs = rest.filter((p) => p.bottom === s.bottom && (p.material === "metal" || p.material === "wood"));
  if (legs.length < 4 || legs.length % 2) return s.parts;
  const parts = [...(top.footprint.length === 4 ? desktop : shapedDesktop)(top, style), ...supports(legs, style)];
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
  return [...parts, ...styleLamp(things, style)];
}
