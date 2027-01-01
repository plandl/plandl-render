import type { LocalRing } from "../furniture.js";
import { StyledFrame, distance, rounded } from "./frame.js";
import type { Furnished, Point, StyledMaterial, StyledPart, StyleName } from "./types.js";

// Draws a fireplace in each style, set in a wall or a corner, or a freestanding stove, round the fire the scene gives
// it.

/** The parts of a fireplace that is not a stove, before its logs. */
type Hearth = [hearth: StyledPart, base: StyledPart, left: StyledPart, right: StyledPart, back: StyledPart, lintel: StyledPart, shelf: StyledPart];
/** A point of a relief, mm along the opening and up from the floor. */
type Pair = [number, number];

// The hearth's first edge follows the opening, even on a mirrored corner. Use that edge instead of the axis-aligned
// walking bounds. Positive depth points into the room. All heights below are relative to the storey floor.
export function fireplaceParts(s: Furnished, style: StyleName): StyledPart[] {
  const [hearth, base, left, right, back, lintel, shelf] = s.parts as Partial<Hearth>,
    logs = s.parts.slice(7);
  if (hearth?.material !== "stone" || hearth.footprint.length !== 4) return s.parts;
  if (s.parts.some((p) => p.material === "glass")) return stove(s, style);
  if (shelf?.material !== "wood" || back?.material !== "dark" || !base || !left || !right || !lintel) return s.parts;
  if ([base, left, right, lintel].some((p) => p.material !== "stone") || ![4, 5].includes(base.footprint.length)) return s.parts;

  const f = StyledFrame.of(hearth.footprint, s.bottom);
  const corner = base.footprint.length === 5;
  const a = left.footprint[corner ? 2 : 3]!,
    b = left.footprint[corner ? 3 : 2]!;
  const edge = distance(hearth.footprint[0]!, a);
  const jamb = distance(a, b);
  const w = f.width,
    l = edge + jamb,
    r = w - l,
    mid = w / 2;
  const low = back.bottom - s.bottom,
    high = back.top - s.bottom,
    top = shelf.bottom - s.bottom;
  if (!(jamb > 0 && l < r && low < high && high < top)) return s.parts;
  const deco = style === "art-deco",
    country = style === "country";
  const stone = (p: StyledPart): StyledPart => (country ? { ...p, material: "brick" } : p);
  const parts: StyledPart[] = [
    { ...hearth, material: style === "modern" ? "concrete" : "stone", form: rounded(4) },
    stone(base),
    stone(left),
    stone(right),
    { ...back, material: "cast-iron" },
    country ? { ...stone(lintel), top: shelf.bottom - 42 } : lintel,
    ...logs
  ];
  const slab = (material: StyledMaterial, x0: number, x1: number, z0: number, z1: number, front: number, rear = 0, radius = 0) =>
    parts.push(f.box(material, x0, rear, x1, front, z0, z1, radius ? rounded(radius) : undefined));
  const relief = (material: StyledMaterial, points: readonly Pair[], rear: number, front: number): void => {
    const ring: LocalRing = points.map(([a, z]) => ({ a, z }));
    parts.push(
      f.loft(material, [
        { d: rear, ring },
        { d: front, ring }
      ])
    );
  };
  const surround = (material: StyledMaterial, width: number, front: number, rear = 0): void => {
    slab(material, l - width, l, low, high, front, rear);
    slab(material, r, r + width, low, high, front, rear);
    slab(material, l - width, r + width, high, high + width, front, rear);
  };

  // Line the tapered cavity all the way to its rear without moving the scene's logs, flame envelope or click target.
  const [bl, br] = (corner ? back.footprint.slice(1) : back.footprint.slice(2).reverse()) as [Point, Point];
  const fr = right.footprint[corner ? 2 : 3]!;
  parts.push({ material: "cast-iron", footprint: [bl, br, fr, b], bottom: back.bottom, top: back.bottom + 5 });
  for (const [rear, front, otherRear, otherFront] of [
    [bl, b, br, fr],
    [br, fr, bl, b]
  ] as const) {
    const inset = (p: Point, q: Point): Point => ({ x: p.x + (q.x - p.x) * 0.018, y: p.y + (q.y - p.y) * 0.018 });
    parts.push({
      material: "cast-iron",
      footprint: [rear, front, inset(front, otherFront), inset(rear, otherRear)],
      bottom: back.bottom + 5,
      top: back.top
    });
  }
  const rail = (r - l) * 0.39;
  for (const x of [mid - rail, mid + rail]) {
    parts.push(f.ellipse("cast-iron", x, -17, 10, 10, low + 5, low + 106));
    if (deco || country) parts.push(f.box(deco ? "metal" : "cast-iron", x - 16, -33, x + 16, -1, low + 92, low + 124, { shape: "ellipsoid" }));
  }
  for (const z of [low + 34, low + 76]) parts.push(f.box("cast-iron", mid - rail, -24, mid + rail, -10, z, z + 14, { shape: "roller" }));

  if (country) {
    // A shallow segmental arch with individual voussoirs, a projecting keystone and a black iron infill above the
    // rectangular opening.
    const radius = (r - l) / 2,
      rise = Math.min(128, radius * 0.38);
    const count = 2 * Math.round(radius / 86) + 1;
    const arch = (t: number, h: number): Pair => {
      // Spread the springers along the capitals so the underside of the first and last block rests flush on the
      // supporting stone.
      const angle = Math.asin(0.75) * t;
      const x = Math.sin(angle) / 0.75;
      return [mid + (radius + h * 0.76) * x, high + rise * (1 - x * x) + h * Math.min(1, ((1 - Math.abs(t)) * count) / 2)];
    };
    const points = Array.from({ length: count + 1 }, (_, i) => arch((2 * i) / count - 1, 0));
    relief("cast-iron", points, 0, 9);
    const trim = Math.min(88, jamb * 0.4);
    for (let i = 0; i < count; i++) {
      const key = i === (count - 1) / 2;
      const u = (2 * i) / count - 1 + (i ? 2 / radius : 0),
        v = (2 * (i + 1)) / count - 1 - (i < count - 1 ? 2 / radius : 0);
      const h = key ? trim + 22 : trim;
      relief("stone", [arch(u, 0), arch(v, 0), arch(v, h), arch(u, h)], 0, key ? 44 : 28);
    }
    slab("stone", edge - 15, w - edge + 15, low - 51, low, 46, 0, 4);
    for (const x of [l - trim * 0.38, r + trim * 0.38]) {
      slab("stone", x - trim * 0.38, x + trim * 0.38, low, high - 34, 22, 0, 3);
      slab("stone", x - trim * 0.56, x + trim * 0.56, high - 34, high, 32, 0, 3);
    }
    for (const x of [edge + jamb * 0.35, w - edge - jamb * 0.35]) {
      // Corbels get wider and deeper as they rise to the beam.
      parts.push(
        f.loft("wood", [
          {
            d: 0,
            ring: [
              { a: x - 38, z: top - 193 },
              { a: x + 38, z: top - 193 },
              { a: x + 52, z: top - 42 },
              { a: x - 52, z: top - 42 }
            ]
          },
          {
            d: 47,
            ring: [
              { a: x - 38, z: top - 105 },
              { a: x + 38, z: top - 105 },
              { a: x + 52, z: top - 42 },
              { a: x - 52, z: top - 42 }
            ]
          }
        ])
      );
    }
    const footprint = shelf.footprint.map((p, i) => {
      if (i !== 2 && i !== 3) return p;
      const by = corner ? 68 : 28;
      return { x: p.x + by * f.inward.x, y: p.y + by * f.inward.y };
    });
    parts.push({ ...shelf, footprint, bottom: shelf.bottom - 42, form: rounded(5) });
  } else if (deco) {
    // Stepped lacquer pilasters and a brass fan set into the frieze.
    surround("lacquer", 56, 17);
    surround("metal", 9, 21, 17);
    for (const x of [edge + jamb * 0.32, w - edge - jamb * 0.32]) {
      const h = jamb * 0.27;
      slab("lacquer", x - h, x + h, low, top - 55, 30);
      for (let i = -2; i <= 2; i++) {
        const cx = x + i * h * 0.36;
        parts.push(f.ellipse(i === 0 ? "metal" : "frame", cx, 30, h * 0.145, 9, low + 40, top - 96));
      }
      for (const z of [low, top - 96]) {
        slab("lacquer", x - h - 9, x + h + 9, z, z + 41, 43);
        slab("metal", x - h - 10, x + h + 10, z + 15, z + 23, 45);
      }
    }
    const z = high + 56;
    slab("lacquer", l - 56, r + 56, z, top - 55, 12);
    for (let i = -5; i <= 5; i++) {
      const tip = (t: number, k: number): Pair => [mid + Math.sin(t) * k * 1.38, z + Math.cos(t) * k];
      const t = (i * Math.PI) / 11;
      const len = 147 - 9 * Math.abs(i);
      relief("metal", [tip(t - 0.12, 12), tip(t + 0.12, 12), tip(t + 0.08, len), tip(t - 0.08, len)], 12, 18);
    }
    const hub = Array.from({ length: 17 }, (_, i): Pair => [mid - 39 * Math.cos((i * Math.PI) / 16), z + 37 * Math.sin((i * Math.PI) / 16)]);
    relief("metal", hub, 18, 23);
    slab("lacquer", edge, w - edge, top - 55, top - 12, 37);
    slab("metal", edge - 4, w - edge + 4, top - 12, top, 41);
    parts.push({ ...shelf, material: "lacquer" });
    slab("metal", edge, w - edge, low - 12, low, 16);
    slab("lacquer", edge, w - edge, hearth.top - s.bottom, low - 12, 13);
  } else {
    // Hone the slab edge, with a recessed join under the oak shelf and a thin graphite cassette with a slotted
    // convection grille.
    surround("frame", 45, 12);
    slab("frame", l - 45, r + 45, low - 45, low, 12);
    for (let i = 0; i < 3; i++) slab("cast-iron", l, r, high + 86 + i * 16, high + 93 + i * 16, 4);
    parts.push({ ...shelf, material: "frame", top: shelf.bottom + 16 }, { ...shelf, bottom: shelf.bottom + 16, form: rounded(3) });
    slab("frame", edge, w - edge, hearth.top - s.bottom, low - 83, 6);
  }
  return parts;
}

// The stove floor of the scene reaches up through the logs. End it at the log bed and extend the glass down to match.
// Leave the flue and fire in place.
function stove(s: Furnished, style: StyleName): StyledPart[] {
  const plate = s.parts[0]!,
    rest = s.parts.slice(1);
  const glass = rest.find((p) => p.material === "glass")!;
  const base = rest.find((p) => p.material === "dark" && p.top === glass.bottom);
  const cap = rest.find((p) => p.material === "dark" && p.bottom === glass.top);
  if (!base || !cap || base.footprint.length !== 4) return s.parts;
  const deco = style === "art-deco",
    country = style === "country";
  const f = StyledFrame.of(base.footprint, s.bottom),
    w = f.width,
    d = f.depth;
  const fuel = rest.filter((p) => p.material === "bark");
  const bed = Math.min(...fuel.map((p) => p.bottom));
  if (!(bed > base.bottom && bed <= glass.bottom)) return s.parts;
  const low = bed - s.bottom,
    high = glass.top - s.bottom;
  const bottom = base.bottom - s.bottom,
    top = cap.top - s.bottom;
  const l = (w - distance(glass.footprint[0]!, glass.footprint[1]!)) / 2,
    r = w - l;
  if (!(l > 0 && r > l && top > high)) return s.parts;
  const body = deco ? "lacquer" : country ? "door" : "cast-iron";
  const accent = deco ? "metal" : country ? "copper" : "trim";
  const parts: StyledPart[] = [{ ...plate, form: rounded(4) }, { ...glass, bottom: bed }, ...fuel, ...rest.filter((p) => p.bottom >= cap.top || (p.material === "dark" && p.form?.shape === "roller"))];
  const box = (mat: StyledMaterial, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, radius = 0) =>
    parts.push(f.box(mat, x0, y0, x1, y1, z0, z1, radius ? rounded(radius) : undefined));
  if (style === "modern") {
    box("cast-iron", w * 0.18, d * 0.1, w * 0.82, d * 0.83, plate.top - s.bottom, bottom, 8);
  } else {
    for (const leg of rest.filter((p) => p.top === base.bottom)) {
      const a = leg.footprint[0]!,
        c = leg.footprint[2]!;
      const x = (a.x + c.x) / 2,
        y = (a.y + c.y) / 2;
      const foot = (size: number, z0: number, z1: number, mat: StyledMaterial) =>
        parts.push({
          material: mat,
          bottom: z0,
          top: z1,
          footprint: leg.footprint.map((p) => ({ x: x + (p.x - x) * size, y: y + (p.y - y) * size })),
          form: rounded(country ? 10 : 2)
        });
      foot(1.25, plate.top + 29, base.bottom, body);
      foot(1.64, plate.top, plate.top + 29, accent);
    }
  }
  box(body, 0, 0, w, d, bottom, low, 6);
  box(body, 0, 0, w, d, high, top, 8);
  box("cast-iron", l, 0, r, d * 0.35, low, high);
  for (const x of [0, r]) box(body, x, 0, x + l, d, low, high);
  const width = deco ? 19 : 15;
  for (const x of [l - width, r]) box(accent, x, d, x + width, d + 9, low, high);
  for (const z of [low - width, high]) box(accent, l - width, d, r + width, d + 9, z, z + width);
  // Attach the latch to the side stile, clear of the glass.
  const handle = rest.find((p) => p.material === "metal");
  if (handle) {
    const z = (handle.top + handle.bottom) / 2 - s.bottom;
    for (const h of [z - 52, z + 40]) box("cast-iron", r + 2, d + 9, r + width - 2, d + 34, h, h + 12);
    box(accent, r, d + 34, r + width, d + 52, z - 60, z + 60, 5);
  }
  for (const z of [low + 60, high - 115]) parts.push(f.ellipse("cast-iron", l - width, d + 7, 10, 10, z, z + 55));
  const margin = country ? 16 : deco ? 12 : 0;
  if (margin) {
    box(body, -margin, -margin, w + margin, d + margin, top - 9, top + 20, 5);
    box(accent, -margin, -margin, w + margin, d + margin, top - 16, top - 9, 1);
  }
  if (country) {
    // Copper spandrels soften the top of the Country stove door.
    for (const sign of [-1, 1]) {
      const ring = Array.from({ length: 10 }, (_, i) => {
        const t = (i * Math.PI) / 18;
        return { a: w / 2 + sign * (r - l) * 0.5 * Math.sin(t), z: high - 96 * (1 - Math.cos(t)) };
      });
      ring.push({ a: w / 2 + sign * (r - l) * 0.5, z: high });
      parts.push(
        f.loft(accent, [
          { d, ring },
          { d: d + 9, ring }
        ])
      );
    }
  }
  if (deco || country) {
    for (let i = -3; i <= 3; i++) {
      const x = w / 2 + i * w * 0.086;
      const h = deco ? 92 - Math.abs(i) * 16 : 50;
      box(deco ? "metal" : "flue", x - 7, d, x + 7, d + 5, high + 85 - h * 0.5, high + 85 + h * 0.5, 2);
    }
  } else {
    for (const z of [high + 74, high + 94]) box("flue", l, d, r, d + 4, z, z + 9);
  }
  // Slim ash drawer below the firebox, in front of the pedestal.
  box("cast-iron", l, d * 0.85, r, d + 6, bottom - 58, bottom, 3);
  box(accent, w / 2 - 42, d + 6, w / 2 + 42, d + 20, bottom - 36, bottom - 23, 4);
  return parts;
}
