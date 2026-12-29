// Draws the doors between rooms and to the outside in each style: the panels on their leaves, and the side of their
// frames that shows indoors. The scene keeps the opening, the hinge or the track, the glass, the lock and the handles.
import { StyledFrame, distance, rounded } from "./frame.js";
import type { Entrance } from "../scene.js";
import type { Furnished, Point, StyledMaterial, StyledModel, StyledPart, StyledSolid, StyleName } from "./types.js";

/** What a door has to do with the way in: its solid's id, and which way is out of the house. */
export type DoorEntrance = Pick<Entrance, "id" | "out">;

/** The id of a door, from its leaf's, its head's or its jamb's. */
const doorOf = (id: string): string => id.split(":")[0]!;

/**
 * Gives a door's head and jambs, as the scene has them, the finish of the room side ("door-lining"). One at an entrance
 * is split at the shut leaf, so the front of the house stays as it was. Any other solid comes back unchanged.
 */
export function doorLinings(model: Pick<StyledModel, "solids" | "entrances">): (s: StyledSolid) => StyledSolid {
  const leaves = new Map(model.solids.filter((s) => s.kind === "door" && (s.hinge || s.slide)).map((s) => [doorOf(s.id), s]));
  const outwards = new Map(model.entrances.map((e) => [e.id, e.out]));
  const lining = (p: StyledPart): StyledPart => ({ ...p, material: "door-lining" });
  return (s) => {
    const id = doorOf(s.id);
    const leaf = leaves.get(id);
    if (!leaf || !s.parts || !/(^|\/)door@\d+:(head|jamb:\d+)$/.test(s.id)) return s;
    const out = outwards.get(id);
    if (!out) return { ...s, parts: s.parts.map(lining) };
    const project = (p: Point): number => out.x * p.x + out.y * p.y;
    const line = leaf.footprint.reduce((total, p) => total + project(p), 0) / leaf.footprint.length;
    return {
      ...s,
      parts: s.parts.flatMap((p) => {
        const [a, b, c, d] = p.footprint as [Point, Point, Point, Point];
        const low = project(a),
          high = project(d);
        if (Math.max(low, high) <= line) return [lining(p)];
        if (Math.min(low, high) >= line) return [p];
        const t = (line - low) / (high - low);
        const between = (from: Point, to: Point): Point => ({ x: from.x + t * (to.x - from.x), y: from.y + t * (to.y - from.y) });
        const l = between(a, d),
          r = between(b, c);
        const near = { ...p, footprint: [a, b, r, l] },
          far = { ...p, footprint: [l, r, c, d] };
        return [low < line ? lining(near) : near, high < line ? lining(far) : far];
      })
    };
  };
}

/**
 * A room door's leaf in a style. Both faces are cut into the leaf, never built out from it, so a pocket door still slides
 * into its wall. The outer face of an entrance keeps the front door's colour. Anything but a room door's leaf comes back
 * with the parts it has, the same array.
 */
export function roomDoorParts(s: Furnished, style: StyleName, entrances: readonly DoorEntrance[] = []): StyledPart[] {
  if (!/(^|\/)door@\d+(:leaf:\d+)?$/.test(s.id) || !(s.hinge || s.slide) || s.footprint.length !== 4) return s.parts;
  const [first, ...hardware] = s.parts;
  const pane = first?.material === "pane" ? first : undefined;
  if (!first || (!pane && first.material !== "door")) return s.parts;
  const [a, b, , d] = s.footprint as [Point, Point, Point, Point];
  const w = distance(a, b),
    depth = distance(a, d);
  const h = first.top - first.bottom;
  if (w < 360 || h < 750 || depth < 24 || w < depth) return s.parts;
  const f = new StyledFrame(s.footprint, w, depth, first.bottom);
  const entrance = entrances.find((e) => e.id === doorOf(s.id));
  const modern = style === "modern",
    country = style === "country";
  const inside: StyledMaterial = modern || country ? "lacquer" : "door";
  const along = (p: Point): number => (p.x - a.x) * f.along.x + (p.y - a.y) * f.along.y;
  // The panels are laid out from the hinge; a sliding door's from the edge away from its pull.
  const onRight = (p: Point): boolean => along(p) > w / 2;
  const hingeRight = s.hinge ? onRight(s.hinge.pivot) : !onRight(hardware.at(-1)?.footprint[0] ?? a);
  const recess = modern ? 5 : 8;
  const parts = pane
    ? s.parts.map((p): StyledPart => (modern && !entrance && p.material === "frame" ? { ...p, material: inside } : p))
    : [...hardware, f.box(country ? "door" : inside, 0, recess, w, depth - recess, 0, h)];
  for (const side of [-1, 1] as const) {
    const outer = entrance !== undefined && side * ((d.x - a.x) * entrance.out.x + (d.y - a.y) * entrance.out.y) > 0;
    const coat = outer ? "door" : inside;
    /** A box on this face, x from the hinge, `front` and `back` measured in from the face. */
    function piece(material: StyledMaterial, x0: number, x1: number, z0: number, z1: number, front = 0, back = recess, radius?: number): void {
      const [l, r] = hingeRight ? [w - x1, w - x0] : [x0, x1];
      const [near, far] = side < 0 ? [front, back] : [depth - back, depth - front];
      parts.push(f.box(material, l, near, r, far, z0, z1, radius ? rounded(radius) : undefined));
    }
    /** A frame `rail` wide, `x` in from both sides, from z0 to z1. */
    function border(material: StyledMaterial, x: number, z0: number, z1: number, rail: number, front: number, back: number): void {
      for (const u of [x, w - x - rail]) piece(material, u, u + rail, z0, z1, front, back);
      for (const z of [z0, z1 - rail]) piece(material, x + rail, w - x - rail, z, z + rail, front, back);
    }
    if (pane) {
      // Beads round the glass, inside its frame, clear of the view through it.
      const gap = Math.min(...pane.footprint.map(along));
      if (gap < 1 || gap > w / 2 - 36) continue;
      const back = depth / 2 - 4;
      if (modern) border(entrance ? "frame" : inside, gap, 0, h, 7, 4, back);
      else if (country) {
        border("frame", gap, 0, h, 18, 1, back);
        border("frame", gap + 18, 18, h - 18, 9, 6, back);
      } else {
        border("metal", gap, 0, h, 9, 2, back);
        border("frame", gap + 9, 9, h - 9, 8, 5, back);
      }
      continue;
    }
    if (modern) {
      // A plain face with a fluted strip by the hinge.
      const x = w * 0.115,
        span = Math.min(160, w * 0.2);
      piece(coat, 0, x, 0, h);
      piece(coat, x + span, w, 0, h);
      for (const z of [0, h - 24]) piece(coat, x, x + span, z, z + 24);
      const step = span / 5;
      for (let i = 0; i < 5; i++) {
        const u = x + i * step;
        piece(coat, u + 3, u + step - 3, 24, h - 24, 0, recess, 2.3);
      }
    } else if (country) {
      // Two panels of tongued boards in a frame, the lower one shorter.
      const stile = Math.min(108, 0.18 * w),
        mid = h * 0.43;
      for (const x of [0, w - stile]) piece(coat, x, x + stile, 0, h);
      for (const [lo, hi] of [
        [0, 125],
        [mid - 50, mid + 50],
        [h - 100, h]
      ] as const)
        piece(coat, stile, w - stile, lo, hi);
      for (const [lo, hi] of [
        [125, mid - 50],
        [mid + 50, h - 100]
      ] as const) {
        border(outer ? "wood" : "door", stile, lo, hi, 5, 2, recess);
        border(coat, stile + 5, lo + 5, hi - 5, 11, 3, recess);
        const width = w - stile * 2 - 32;
        const n = Math.ceil(width / 105),
          step = width / n;
        for (let i = 0; i < n; i++) {
          const u = stile + 16 + i * step;
          piece(coat, u + 1.6, u + step - 1.6, lo + 16, hi - 16, 5, recess);
        }
      }
    } else {
      // One tall panel in brass lines, with a stepped motif at its top and bottom.
      const x = Math.min(112, w * 0.23);
      border(coat, 0, 0, h, x, 0, recess);
      border("metal", x, x, h - x, 10, 1, recess);
      border(coat, x + 10, x + 10, h - x - 10, 24, 4, recess);
      border("metal", x + 34, x + 34, h - x - 34, 5, 2, recess);
      const inset = x + 39;
      piece(coat, inset, w - inset, inset, h - inset, 5, recess);
      for (const z of [inset, h - inset - 18]) {
        const low = z === inset;
        piece("metal", w * 0.39, w * 0.61, z, z + 18, 2, 5);
        piece("metal", w * 0.465, w * 0.535, low ? z + 18 : z - 36, low ? z + 54 : z, 2, 5);
      }
    }
  }
  return parts;
}
