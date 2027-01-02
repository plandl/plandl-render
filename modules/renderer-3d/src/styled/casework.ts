// Draws kitchen cupboards, islands, fridges and dishwashers in each style: carcasses with shelves and what stands on
// them, behind fronts that open (furniture-motion.ts).
import { cornerUnitLayout } from "../corner-unit.js";
import { cutEndsLayout } from "../cut-ends.js";
import { fits, type Overhead } from "../overhead.js";
import { StyledFrame, distance, rounded } from "./frame.js";
import { boards, either, frontUnder, inside, level, lowest, type Top } from "./slope-top.js";
import type { CabinetDoor, Furnished, Point, StyledForm, StyledMaterial, StyledPart, StyleName } from "./types.js";

const KNOB: StyledForm = { shape: "roller", segments: 16 };

/** The frame of a piece's footprint; `reverse` takes it from the far side, for an island worked at from there. */
export function frameOf(s: Pick<StyledPart, "footprint" | "bottom">, reverse = false): StyledFrame {
  const [a, b, c, d] = s.footprint as [Point, Point, Point, Point];
  return new StyledFrame(reverse ? [c, d, a, b] : s.footprint, distance(a, b), distance(a, d), s.bottom);
}

/** A front in its unit's frame, mm: from x0 to x1 and z0 to z1, its face at `face`. */
interface Front {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  face: number;
  /** Its hinge is on the left, its handle on the right. */
  left: boolean;
  /** It opens. */
  hinged: boolean;
  /** Over head height: its handle is at the bottom. */
  high: boolean;
}

// Every moulding and handle of a front shares its hinge, so they swing together when the viewer opens it.
function panel(f: StyledFrame, style: StyleName, { x0, x1, z0, z1, face, left, hinged, high }: Front): StyledPart[] {
  const w = x1 - x0,
    h = z1 - z0;
  const parts: StyledPart[] = [];
  const at = (
    material: StyledMaterial,
    a: number,
    b: number,
    z: number,
    Z: number,
    d: number,
    D: number,
    form?: StyledForm,
    alongD?: boolean
  ): void => {
    parts.push(f.box(material, x0 + a, face + d, x0 + b, face + D, z0 + z, z0 + Z, form, alongD));
  };
  const pullZ = high ? Math.min(66, h * 0.2) : h - Math.min(78, h * 0.24);
  const pullX = left ? w - Math.min(w * 0.25, 46) : Math.min(w * 0.25, 46);
  /** A border `width` across, `offset` in from the front's edges and raised to `d`. */
  function border(material: StyledMaterial, offset: number, width: number, d: number): void {
    for (const a of [offset, w - offset - width]) at(material, a, a + width, offset, h - offset, -6, d);
    for (const z of [offset, h - offset - width]) at(material, offset + width, w - offset - width, z, z + width, -6, d);
  }
  if (style === "art-deco") {
    at("lacquer", 0, w, 0, h, -18, -6, rounded(3));
    border("metal", w * 0.05, 4, -1);
    border("metal", w * 0.05 + 9, 2, -3);
    for (const [r, d, D, material] of [
      [28, -6, 1, "metal"],
      [22, 1, 4, "lacquer"],
      [8, 4, 17, "metal"],
      [16, 17, 23, "metal"]
    ] as const)
      at(material, pullX - r, pullX + r, pullZ - r, pullZ + r, d, D, KNOB, true);
  } else if (style === "country") {
    at("wood", 0, w, 0, h, -18, -6, rounded(3));
    const rail = Math.min(44, w * 0.15, h * 0.13);
    border("lacquer", 0, rail, 0);
    const boards = Math.max(2, Math.round((w - 2 * rail) / 74));
    const step = (w - 2 * rail) / boards;
    for (let i = 0; i < boards; i++) at("frame", rail + step * i + 1, rail + step * (i + 1) - 1, rail, h - rail, -6, -3, rounded(1));
    at("metal", pullX - 10, pullX + 10, pullZ - 10, pullZ + 10, -3, 10, KNOB, true);
    at("sanitary", pullX - 17, pullX + 17, pullZ - 17, pullZ + 17, 7, 26, { shape: "ellipsoid" });
  } else {
    // A recessed finger channel runs behind a flush oak lip.
    at("dark", 0, w, 0, h, -18, -8);
    at("lacquer", 0, w, high ? 27 : 0, high ? h : h - 27, -8, 0, rounded(2));
    at("wood", 0, w, high ? 0 : h - 8, high ? 8 : h, -8, 3, rounded(1));
  }
  if (!hinged) return parts;
  const turn = f.along.x * f.inward.y - f.along.y * f.inward.x;
  const cabinetDoor: CabinetDoor = {
    side: left ? "left" : "right",
    hinge: f.at(left ? x0 : x1, face),
    angle: Math.sign(turn) * (left ? 1 : -1) * SWING
  };
  return parts.map((part) => ({ ...part, cabinetDoor }));
}

/** How far a front of a wall cabinet swings open, radians. */
const SWING = Math.PI * 0.47;

/**
 * A wall cabinet's front cut to what is over it, in the same design: its border runs along the slope, and it is hung at its
 * higher side, to open clear of it. One with no room for its handle, or that would run into the slope, is a fixed panel.
 */
function cutPanel(f: StyledFrame, style: StyleName, front: Front, over: readonly Overhead[]): StyledPart[] {
  const { z0, z1, face } = front;
  const cut = frontUnder(f, over, front.x0, front.x1, z0, z1, face - 18, face);
  if (!cut) return [];
  const { x0, x1, top } = cut;
  const w = x1 - x0;
  const own = new StyledFrame([f.at(x0, 0), f.at(x1, 0), f.at(x1, f.depth), f.at(x0, f.depth)], w, f.depth, f.floor + z0);
  const parts: StyledPart[] = [];
  const at = (material: StyledMaterial, a: number, b: number, low: number | Top, high: number | Top, d: number, D: number, form?: StyledForm): void => {
    if (b - a > 1) parts.push(...boards(own, material, a, b, low, high, face + d, face + D, form));
  };
  const line = (by: number): Top => (by > 0 ? either(inside(top, by), level(0, w, -1), 0, w, Math.max) : top);
  const under = (z: number, high: Top): Top => either(level(0, w, z), high, 0, w, Math.min);
  const above = (z: number, low: Top): Top => either(level(0, w, z), low, 0, w, Math.max);
  const border = (material: StyledMaterial, offset: number, width: number, d: number): void => {
    const [outer, inner] = [line(offset), line(offset + width)];
    for (const a of [offset, w - offset - width]) at(material, a, a + width, offset, outer, -6, d);
    at(material, offset + width, w - offset - width, offset, under(offset + width, outer), -6, d);
    at(material, offset + width, w - offset - width, above(offset + width, inner), outer, -6, d);
  };
  // Hung at the higher side, and the handle as near the other as there is height for it.
  const ends = [top[0]!.z, top.at(-1)!.z] as const;
  const left = Math.abs(ends[0] - ends[1]) < 1 ? front.left : ends[0] > ends[1];
  const usual = z1 - z0;
  const pullZ = Math.min(66, usual * 0.2);
  const edge = Math.min(w * 0.25, 46);
  let pull: number | undefined;
  for (let off = edge; off <= w - 32 && pull === undefined; off += 10) {
    const x = left ? w - off : off;
    if (lowest(top, Math.max(0, x - 32), Math.min(w, x + 32)) > pullZ + 34) pull = x;
  }
  const knob = (material: StyledMaterial, r: number, d: number, D: number, form: StyledForm = KNOB): void => {
    if (pull !== undefined) parts.push(own.box(material, pull - r, face + d, pull + r, face + D, pullZ - r, pullZ + r, form, true));
  };
  if (style === "art-deco") {
    at("lacquer", 0, w, 0, top, -18, -6);
    border("metal", w * 0.05, 4, -1);
    border("metal", w * 0.05 + 9, 2, -3);
    knob("metal", 28, -6, 1);
    knob("lacquer", 22, 1, 4);
    knob("metal", 8, 4, 17);
    knob("metal", 16, 17, 23);
  } else if (style === "country") {
    at("wood", 0, w, 0, top, -18, -6);
    const rail = Math.min(44, w * 0.15, usual * 0.13);
    border("lacquer", 0, rail, 0);
    const count = Math.max(2, Math.round((w - 2 * rail) / 74));
    const step = (w - 2 * rail) / count;
    for (let i = 0; i < count; i++) at("frame", rail + step * i + 1, rail + step * (i + 1) - 1, rail, line(rail), -6, -3, rounded(1));
    knob("metal", 10, -3, 10);
    knob("sanitary", 17, 7, 26, { shape: "ellipsoid" });
  } else {
    at("dark", 0, w, 0, top, -18, -8);
    at("lacquer", 0, w, 27, top, -8, 0);
    at("wood", 0, w, 0, under(8, top), -8, 3);
    pull ??= left ? w : 0;
  }
  if (!front.hinged || pull === undefined) return parts;
  const turn = Math.sign(f.along.x * f.inward.y - f.along.y * f.inward.x) * (left ? 1 : -1);
  return hung(parts, { side: left ? "left" : "right", hinge: own.at(left ? 0 : w, face), angle: turn * SWING }, over);
}

/** How a front stands on its way open, the share of its swing in steps of a twelfth, and the least it is worth opening. */
const STEPS = 12;
const LEAST_STEPS = 4;

/** A front's parts on a hinge that stops where they would run into what is over them: fixed where that is at once. */
function hung(parts: StyledPart[], door: CabinetDoor, over: readonly Overhead[]): StyledPart[] {
  const { x, y } = door.hinge;
  const clear = (angle: number): boolean => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const turned = <P extends Point>(p: P): P => ({ ...p, x: x + (p.x - x) * cos - (p.y - y) * sin, y: y + (p.x - x) * sin + (p.y - y) * cos });
    return parts.every((part) => fits({ ...part, footprint: part.footprint.map(turned) }, over, 0));
  };
  let steps = 0;
  while (steps < STEPS && clear((door.angle * (steps + 1)) / STEPS)) steps += 1;
  if (steps < LEAST_STEPS) return parts.map(({ cabinetDoor: _, ...part }) => part);
  const cabinetDoor: CabinetDoor = { ...door, angle: (door.angle * steps) / STEPS };
  return parts.map((part) => ({ ...part, cabinetDoor }));
}

/** What a style's carcasses are made of. */
const carcass = (style: StyleName): StyledMaterial => (style === "art-deco" ? "wood" : style === "modern" ? "lacquer" : "frame");

/** Pantry jars in a row on the floor of a cupboard, round (x, y). */
function pantryJars(f: StyledFrame, style: StyleName, x: number, y: number, r: number, base: number, jars: number): StyledPart[] {
  return Array.from({ length: jars }, (_, j) => {
    const a = x + (j - (jars - 1) / 2) * r * 2.32,
      h = 92 + (j % 3) * 20;
    return [
      f.ellipse(j % 2 ? "stone" : "lacquer", a, y, r, r, base, base + h, undefined, 16),
      f.ellipse(style === "art-deco" ? "metal" : "wood", a, y, r + 2, r + 2, base + h, base + h + 12, undefined, 16)
    ];
  }).flat();
}

/** A stack of glazed dishes with rolled lips, round (x, y). */
function dishes(f: StyledFrame, style: StyleName, x: number, y: number, radius: number, base: number, plates: number): StyledPart[] {
  return Array.from({ length: plates }, (_, j) => {
    const z = base + 17 * j;
    return [
      f.ellipse("sanitary", x, y, radius * 0.72, radius * 0.72, z, z + 12, { shape: "round", taper: 1.34 }, 20),
      f.ellipse(j === plates - 1 ? "sanitary" : carcass(style), x, y, radius, radius, z + 12, z + 17, undefined, 20)
    ];
  }).flat();
}

/** The base unit across a corner: its plinth and worktop as the scene has them, and one door across its front. */
export function cornerUnitBase(s: Furnished, style: StyleName): StyledPart[] {
  const layout = cornerUnitLayout(s.footprint);
  const { width: w, depth: d } = layout;
  const f = new StyledFrame(layout.footprint, w, d, s.bottom);
  const front = new StyledFrame(layout.front.footprint, layout.front.width, layout.front.depth, s.bottom);
  const material = carcass(style);
  const top = s.top - s.bottom - 40,
    bottom = 100;
  // Its ends are as deep as the units beside it.
  const [, , end, , farEnd] = layout.behind(22, 2) as { a: number; d: number }[];
  const middle = front.width / 2,
    face = front.depth - 1;
  return [
    ...s.parts.filter((p) => p.material === "stone" || p.bottom === s.bottom),
    f.polygon(material, layout.behind(22, 2), bottom, bottom + 17),
    f.box(material, 2, 1, w - 2, 13, bottom + 17, top),
    f.box(material, 1, 13, 13, d - 2, bottom + 17, top),
    f.box(material, w - 19, 13, w - 2, end!.d, bottom + 17, top),
    f.box(material, 13, d - 19, farEnd!.a, d - 2, bottom + 17, top),
    ...pantryJars(front, style, middle, face - 170, Math.min(50, front.width / 7.2), bottom + 17, 3),
    ...panel(front, style, { x0: 2, x1: front.width - 2, z0: bottom + 3, z1: top - 3, face, left: true, hinged: true, high: false })
  ];
}

/** A cabinet across a corner: that unit, with a shelf and dishes in it. */
export function cornerCabinet(s: Furnished, style: StyleName): StyledPart[] {
  const layout = cornerUnitLayout(s.footprint);
  const f = new StyledFrame(layout.footprint, layout.width, layout.depth, s.bottom);
  const front = new StyledFrame(layout.front.footprint, layout.front.width, layout.front.depth, s.bottom);
  const shelf = 100 + (s.top - s.bottom - 140) * 0.48;
  return [
    ...cornerUnitBase(s, style),
    f.polygon(carcass(style), layout.behind(50, 19), shelf - 17, shelf),
    ...dishes(front, style, front.width / 2, front.depth - 200, Math.min(107, front.width * 0.3), shelf, 5)
  ];
}

/** A cupboard on the floor or the wall, or an island. */
export function cabinetParts(s: Furnished, style: StyleName): StyledPart[] {
  const island = s.fitting === "ISLAND",
    high = s.fitting === "WALL_CABINET";
  const f = frameOf(s, s.reverseBase);
  const { width: w, depth: d } = f;
  const top = s.top - s.bottom - (high ? 0 : 40),
    bottom = high ? 0 : 100;
  const inset = island ? 20 : 2;
  const count = Math.max(1, Math.ceil((w - 2 * inset) / 630));
  const bay = (w - 2 * inset) / count;
  if (bay < 125 || d < 100 || top - bottom < 210) return s.parts;
  // The worktop stays as the scene has it, with its openings for what is let into it, and so does the plinth. An
  // island's carcass already keeps clear of the knees at its stools, so only its fronts are new.
  const parts = s.parts.filter((p) => p.material === "stone" || (!high && p.bottom === s.bottom) || (island && p.material === "lacquer"));
  const material = carcass(style);
  if (!island) {
    const board = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number): void => {
      parts.push(f.box(material, x0, y0, x1, y1, z0, z1));
    };
    board(2, 1, w - 2, 13, bottom, top);
    board(2, 13, w - 2, d - 22, bottom, bottom + 17);
    if (high) board(2, 13, w - 2, d - 22, top - 17, top);
    for (let i = 0; i <= count; i++) {
      const x = inset + bay * i;
      // A divider under a basin stops short of its bowl.
      const z1 = (high ? top - 17 : top) - (s.underSink && i > 0 && i < count ? 255 : 0);
      board(i === 0 ? 2 : x - (i === count ? 17 : 8), 13, i === count ? w - 2 : x + (i === 0 ? 17 : 8), d - 22, bottom + 17, z1);
    }
  }
  for (let i = 0; i < count; i++) {
    const a = inset + i * bay;
    const face = island ? d - 2 : d - 1;
    const front: Front = { x0: a + 2, x1: a + bay - 2, z0: bottom + 3, z1: top - 3, face, left: i % 2 === 0, hinged: !island, high };
    const cut = high && s.overhead && !fits(f.box("dark", front.x0, face - 18, front.x1, face + 3, front.z0, front.z1), s.overhead);
    const drawn = cut ? cutPanel(f, style, front, s.overhead!) : panel(f, style, front);
    const door = high && !cut && s.overhead ? drawn.find(({ cabinetDoor }) => cabinetDoor)?.cabinetDoor : undefined;
    parts.push(...(door ? hung(drawn, door, s.overhead!) : drawn));
    if (island) continue;
    const mid = a + bay / 2;
    const shelf = bottom + (top - bottom) * (s.underSink ? 0.36 : 0.48);
    parts.push(f.box(material, a + (i ? 8 : 17), 16, a + bay - (i === count - 1 ? 17 : 8), d - 32, shelf - 17, shelf));
    const radius = Math.min(107, (d - 74) / 2, (bay - 60) / 2);
    if (radius < 35) continue;
    const y = (d - 20) / 2;
    if (!s.underSink) {
      parts.push(...dishes(f, style, mid, y, radius, shelf, Math.min(5, Math.floor((top - shelf - 30) / 17))));
    }
    if (shelf - bottom > 183) {
      // Pantry jars on the floor of it. The shelf under a basin stays clear for the pipes.
      const jars = bay > 340 ? 3 : 2;
      parts.push(...pantryJars(f, style, mid, y, Math.min(radius * 0.55, (bay - 54) / (jars * 2.4)), bottom + 17, jars));
    }
  }
  return parts;
}

/**
 * A cabinet with an end cut: a cupboard in its straight part, and at each cut end a unit of its own, with a door on an angled cut.
 * A rounded end's open shelves stay as the scene has them, of the style's wood.
 */
export function cutCabinetParts(s: Furnished, style: StyleName): StyledPart[] {
  const layout = cutEndsLayout(s.footprint, s.cutEnds!);
  const f = new StyledFrame(layout.footprint, layout.width, layout.depth, s.bottom);
  const { a0, a1 } = layout.geometry.front;
  const material = carcass(style);
  const top = s.top - s.bottom - 40,
    bottom = 100;
  // Too narrow for doors of the styles' own.
  if (a1 - a0 < 130 || layout.depth < 200 || top - bottom < 210) return s.parts;
  const kept = s.parts.filter((p) => p.material === "stone" || p.bottom === s.bottom);
  const parts = cabinetParts({ ...s, footprint: [f.at(a0, 0), f.at(a1, 0), f.at(a1, layout.depth), f.at(a0, layout.depth)], parts: kept }, style);
  for (const unit of layout.units) {
    const atEnd = unit.at === "END";
    const [outer, inner] = atEnd ? [unit.a1 - 2, unit.a0] : [unit.a0 + 2, unit.a1];
    if (unit.shape === "ROUNDED") {
      // The scene's shelves and what stands on them: all it has in this stretch above the plinth and under the worktop, but its doors.
      const within = ({ x, y }: Point): boolean => {
        const a = (x - f.start.x) * f.along.x + (y - f.start.y) * f.along.y;
        return a >= unit.a0 - 1 && a <= unit.a1 + 1;
      };
      parts.push(
        ...s.parts
          .filter((p) => p.material !== "stone" && p.bottom !== s.bottom && p.footprint.every(within))
          .map((p): StyledPart => (p.material === "lacquer" ? { ...p, material: style === "modern" ? "wood" : material } : p))
      );
      continue;
    }
    const front = new StyledFrame(unit.front.footprint, unit.front.width, unit.front.depth, s.bottom);
    const shell = unit.behind(22, 2);
    const deep = Math.max(...shell.filter(({ a }) => Math.abs(a - outer) < 1).map(({ d }) => d));
    const side = atEnd ? -17 : 17;
    const shelf = bottom + (top - bottom) * 0.48;
    const board = (x0: number, x1: number, d0: number, d1: number, z0: number, z1: number): void => {
      parts.push(f.box(material, Math.min(x0, x1), d0, Math.max(x0, x1), d1, z0, z1));
    };
    parts.push(f.polygon(material, shell, bottom, bottom + 17), f.polygon(material, unit.behind(50, 19), shelf - 17, shelf));
    board(outer, inner, 1, 13, bottom, top);
    board(outer, outer + side, 13, deep, bottom + 17, top);
    board(inner, inner - side, 13, layout.depth - 22, bottom + 17, top);
    // Dishes and a jar where it is deepest.
    const wide = Math.abs(inner - outer) - 34;
    const middle = { a: (inner + outer) / 2, d: 13 + (deep - 13) * 0.62 };
    const radius = Math.min(107, wide / 2 - 8, deep / 2 - 20);
    if (radius >= 35) {
      parts.push(...dishes(f, style, middle.a, middle.d, radius, shelf, 5), ...pantryJars(f, style, middle.a, middle.d, Math.min(radius * 0.6, 50), bottom + 17, 1));
    }
    // Its door keeps clear of the one beside it, whose back it would run into at the turn.
    const turn = 8;
    parts.push(
      ...panel(front, style, {
        x0: atEnd ? turn : 2,
        x1: front.width - (atEnd ? 2 : turn),
        z0: bottom + 3,
        z1: top - 3,
        face: front.depth - 1,
        left: atEnd,
        hinged: true,
        high: false
      })
    );
  }
  return parts;
}

/** A fridge or a dishwasher. */
export function applianceParts(s: Furnished, style: StyleName): StyledPart[] {
  const f = frameOf(s);
  const { width: w, depth: d } = f,
    h = s.top - s.bottom;
  const deco = style === "art-deco",
    country = style === "country";
  const hardware: StyledMaterial = country ? "copper" : deco ? "metal" : "dark";
  const parts: StyledPart[] = [s.parts[0]!, ...s.parts.filter((p) => p.material === "stone")];
  const box = (material: StyledMaterial, x: number, X: number, y: number, Y: number, z: number, Z: number, r?: number): void => {
    parts.push(f.box(material, x, y, X, Y, z, Z, r ? rounded(r) : undefined));
  };
  if (s.fitting !== "FRIDGE") {
    parts.push(...panel(f, style, { x0: 5, x1: w - 5, z0: 40, z1: h - 119, face: d + 8, left: true, hinged: false, high: false }));
    box("black-glass", 8, w - 8, d - 10, d, h - 110, h - 12, 5);
    box("tint", w * 0.39, w * 0.61, d, d + 2, h - 92, h - 34);
    for (let i = 0; i < 3; i++) box(i === 0 ? "lens" : hardware, 26 + 26 * i, 40 + 26 * i, d, d + 3, h - 74, h - 60, 3);
    const r = country ? 22 : deco ? 17 : 12;
    parts.push(f.box(hardware, w - 53 - r, d, w - 53 + r, d + 10, h - 61 - r, h - 61 + r, KNOB, true));
    return parts;
  }
  // The freezer's door below, or above in Country, and the fridge's, a pair where it is wide enough.
  const split = h * (country ? 0.69 : deco ? 0.37 : 0.32),
    twin = !country && w >= 580;
  for (const [z0, z1] of [
    [15, split - 5],
    [split + 5, h - 3]
  ] as const) {
    const upper = z0 > split;
    const n = twin && upper ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const l = (i * w) / n + 3,
        r = ((i + 1) * w) / n - 3;
      const x = n === 2 ? (i ? l + 30 : r - 30) : r - 48;
      box(country ? "frame" : deco ? "lacquer" : "appliance", l, r, d - 30, d - 2, z0, z1, country ? 28 : deco ? 10 : 4);
      if (country) {
        const z = upper ? z0 + 110 : z1 - 110;
        box("copper", r - 215, r - 38, d + 15, d + 34, z - 11, z + 11, 8);
        for (const t of [r - 201, r - 52]) box("metal", t - 8, t + 8, d - 2, d + 16, z - 10, z + 10, 5);
      } else if (deco) {
        for (const z of [z0 + 25, z1 - 31]) box("metal", l + 10, r - 10, d - 2, d + 2, z, z + 6);
        const z = (z0 + z1) / 2;
        for (const side of [-1, 1]) {
          const v = z + side * 153;
          box("metal", x - 10, x + 10, d - 2, d + 19, v - 7, v + 7);
        }
        parts.push(f.ellipse("metal", x, d + 18, 10, 10, z - 173, z + 173));
      } else {
        box("dark", l + 14, r - 14, d - 2, d + 5, upper ? z0 + 13 : z1 - 37, upper ? z0 + 37 : z1 - 13, 3);
        if (upper && !i) {
          // A water dispenser with three lights over it.
          box("black-glass", l + 33, l + 124, d - 2, d + 3, h * 0.72, h * 0.82, 4);
          for (let j = 0; j < 3; j++) box("lens", l + 48 + j * 20, l + 58 + j * 20, d + 3, d + 5, h * 0.78, h * 0.79);
        }
      }
    }
  }
  return parts;
}
