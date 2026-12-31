import type { LocalBox, LocalPoint } from "@plandl/core/geometry";
import { cornerUnitLayout } from "../corner-unit.js";
import { cutEndsLayout, halfOf } from "../cut-ends.js";
import type { CutEndUnit } from "../cut-ends.js";
import { insetConvex } from "../mesh.js";
import { UPSTAND, basinHole, basinIn, basinParts, cornerBasinIn, turned } from "./basin.js";
import type { Basin } from "./basin.js";
import { StyledFrame, distance, rounded } from "./frame.js";
import type { CabinetDoor, Furnished, PlacedFurniture, Point, SitePlan, StyledMaterial, StyledModel, StyledPart, StyleName } from "./types.js";

// A bathroom's cabinets, with the basins let into them: painted and panelled on bun feet in Country, fluted between brass
// lines in Art Deco, and hung on the wall in Modern. The kitchen's are in casework.ts.

/** What a solid is of a vanity. */
export interface Vanity {
  /** A cabinet, a basin set into a cabinet that is a solid of its own, a basin with its cabinet, or the mirror over one. */
  part: "cabinet" | "basin" | "whole" | "mirror";
  /** The sinks set into a cabinet, each the box it takes in the cabinet's own frame. */
  sinks: LocalBox[];
}

/** A cabinet's measures in a style, mm: its front and its ends set back under the top; its floor; how thick the top is. */
interface Measures {
  back: number;
  gap: number;
  base: number;
  slab: number;
}
const MEASURES: Readonly<Record<StyleName, Measures>> = {
  country: { back: 28, gap: 8, base: 96, slab: 40 },
  "art-deco": { back: 24, gap: 8, base: 70, slab: 40 },
  modern: { back: 10, gap: 2, base: 300, slab: 22 }
};
/** How far in from the front the ends of the body stop. */
const FRAME: Readonly<Record<StyleName, number>> = { country: 22, "art-deco": 0, modern: 0 };
/** From the end of a front to its first door, and from the front to the doors' hinges: in every style, so one left open stays open in the next. */
const END = 34;
const HINGE = 30;
const BOARD = 16;

/** A straight stretch of the front, along the last edge of its frame, with its doors. */
interface Face {
  frame: StyledFrame;
  x0: number;
  x1: number;
  doors: number;
  /** Where a turned front begins and ends once it is set back: it may be wider there. */
  set?: readonly [number, number];
}

type Segment = readonly [LocalPoint, LocalPoint];

/** A cabinet's plan, whatever its shape. Outlines run anticlockwise in its frame. */
interface Unit {
  frame: StyledFrame;
  outline: LocalPoint[];
  behind(back: number, gap: number): LocalPoint[];
  faces: Face[];
  /** The edges of an outline set back that have no doors, and those of them that are the cabinet's ends. */
  closed(outline: LocalPoint[]): Segment[];
  ends(outline: LocalPoint[]): Segment[];
  /** The edges along the walls. */
  walls: Segment[];
  /** Rounded ends, with open shelves. */
  open: CutEndUnit[];
  /** Where an angled front, turned, takes the place of a corner. */
  angled: Array<CutEndUnit["at"]>;
  /** The basins, and the frame they are in. */
  basins: Array<Basin & { frame: StyledFrame }>;
}

const edges = (outline: readonly LocalPoint[]): Segment[] => outline.map((p, k) => [p, outline[(k + 1) % outline.length]!]);
/** A door about every 630 mm, as on the kitchen's cupboards; a basin with its own cabinet has the plan's one every 600. */
const doorsIn = (width: number, whole: boolean): number => Math.max(1, whole ? Math.round(width / 600) : Math.ceil((width - 4) / 630));

/** A front turned from the walls, with one door. */
function turnedFace({ footprint, width, depth }: CutEndUnit["front"], behind: Unit["behind"], frame: StyledFrame, style: StyleName): Face {
  const { back, gap } = MEASURES[style];
  const own = new StyledFrame(footprint, width, depth, frame.floor);
  const along = behind(back, gap)
    .map(({ a, d }) => own.local(frame.at(a, d)))
    .filter(({ d }) => Math.abs(d - (depth - back)) < 0.5)
    .map(({ a }) => a);
  return { frame: own, x0: 0, x1: width, doors: 1, set: [Math.min(...along), Math.max(...along)] };
}

function unitOf(s: Furnished, style: StyleName): Unit | undefined {
  const { sinks, part } = s.vanity!;
  if (s.cornerUnit) {
    const layout = cornerUnitLayout(s.footprint);
    const { front } = layout;
    const frame = new StyledFrame(layout.footprint, layout.width, layout.depth, s.bottom);
    const face = turnedFace(front, layout.behind, frame, style);
    return {
      frame,
      outline: layout.behind(0),
      behind: (back, gap) => layout.behind(back, gap),
      faces: [face],
      closed: (outline) => edges(outline).filter((_, k) => k !== 3),
      // Units stand at both.
      ends: () => [],
      walls: [
        [{ a: 0, d: 0 }, { a: layout.width, d: 0 }],
        [{ a: 0, d: layout.depth }, { a: 0, d: 0 }]
      ],
      open: [],
      angled: [],
      basins: part === "whole" ? [{ ...cornerBasinIn(front.bowl, front.tap.d), frame: face.frame }] : []
    };
  }
  const cut = s.cutEnds && cutEndsLayout(s.footprint, s.cutEnds);
  if (!cut && s.footprint.length !== 4) return undefined;
  const frame = cut ? new StyledFrame(cut.footprint, cut.width, cut.depth, s.bottom) : StyledFrame.of(s.footprint, s.bottom);
  const { width, depth } = frame;
  const behind = (back: number, gap: number): LocalPoint[] =>
    cut
      ? cut.behind(back, gap)
      : [
          { a: gap, d: 0 },
          { a: width - gap, d: 0 },
          { a: width - gap, d: depth - back },
          { a: gap, d: depth - back }
        ];
  const { a0, a1 } = cut ? cut.geometry.front : { a0: 0, a1: width };
  const faces: Face[] = a1 - a0 > 1 ? [{ frame, x0: a0, x1: a1, doors: doorsIn(a1 - a0, part === "whole") }] : [];
  for (const { shape, front } of cut?.units ?? []) {
    if (shape === "ANGLED") faces.push(turnedFace(front, behind, frame, style));
  }
  const boxes = part === "whole" ? [{ a0: 0, d0: 0, a1: width, d1: depth }] : sinks;
  return {
    frame,
    outline: behind(0, 0),
    behind,
    faces,
    // The front runs back toward the start of the wall.
    closed: (outline) => edges(outline).filter(([p, q]) => q.a - p.a > -1e-6),
    ends: (outline) => edges(outline).filter(([p, q]) => Math.abs(q.a - p.a) < 1e-6 && Math.abs(q.d - p.d) > 120),
    walls: [[{ a: 0, d: 0 }, { a: width, d: 0 }]],
    open: cut?.units.filter(({ shape }) => shape === "ROUNDED") ?? [],
    angled: cut?.units.filter(({ shape }) => shape === "ANGLED").map(({ at }) => at) ?? [],
    basins: boxes.map((box) => ({ ...basinIn(box, style), frame })).sort((p, q) => p.a - q.a)
  };
}

/** A bathroom's cabinet, basin or both; undefined for the mirror over them (fittings.ts). */
export function vanityParts(s: Furnished, style: StyleName): StyledPart[] | undefined {
  if (s.vanity!.part === "mirror") return undefined;
  if (s.vanity!.part === "basin") {
    const { width, depth } = StyledFrame.of(s.footprint, s.top);
    return basinParts(StyledFrame.of(s.footprint, s.top), basinIn({ a0: 0, d0: 0, a1: width, d1: depth }, style), style);
  }
  const unit = unitOf(s, style);
  if (!unit || !fits(unit)) return undefined;
  const parts = [...cabinet(unit, style, s.top - s.bottom), ...worktop(unit, style, s.top - s.bottom)];
  if (s.vanity!.part === "whole") {
    for (const basin of unit.basins) {
      const { frame } = basin;
      const raised = new StyledFrame([frame.at(0, 0), frame.at(frame.width, 0), frame.at(frame.width, frame.depth), frame.at(0, frame.depth)], frame.width, frame.depth, s.top);
      parts.push(...basinParts(raised, basin, style));
    }
  }
  return parts;
}

/** Whether a cabinet is large enough: a basin in one that is not has the plain top's square hole round it. */
const fits = ({ frame, faces }: Unit): boolean => frame.depth >= 280 && faces.length > 0 && faces.every(({ x0, x1, doors }) => (x1 - x0 - 2 * END) / doors >= 110);

/**
 * What is drawn as a vanity, by the solids' ids: the cabinets of bathrooms and WCs with the sinks set into them, and sinks
 * outside a kitchen that have a cabinet of their own with two doors or more, or stand across a bathroom's corner. A
 * narrower sink is a washstand (bathroom.ts).
 */
export function vanities(model: StyledModel, plan: SitePlan, inKitchen: (item: PlacedFurniture) => boolean): Map<string, Vanity> {
  const solids = new Map(model.solids.filter(({ kind }) => kind === "furniture").map((s) => [s.id, s]));
  const wet = (item: PlacedFurniture): boolean => {
    const room = plan.rooms.find((r) => r.name === item.room && r.storey === item.storey);
    const type = room?.roomType ?? plan.rooms.find((r) => r.name === room?.compound && r.storey === item.storey)?.roomType;
    return type === "BATHROOM" || type === "WC";
  };
  const idOf = (item: PlacedFurniture): string => `${item.prefix ?? ""}furniture@${item.location.line}`;
  const found = new Map<string, Vanity>();
  const units: Array<{ item: PlacedFurniture; unit: Unit }> = [];
  const add = (item: PlacedFurniture, vanity: Vanity): boolean => {
    const id = idOf(item);
    const s = solids.get(id);
    if (!s?.parts) return false;
    if (vanity.part !== "basin") {
      const unit = unitOf({ ...s, parts: s.parts, vanity, ...(item.cutEnds ? { cutEnds: item.cutEnds } : {}), cornerUnit: item.unitCorner !== undefined }, "modern");
      if (!unit || !fits(unit)) return false;
      units.push({ item, unit });
    }
    found.set(id, vanity);
    return true;
  };
  const items = plan.furniture.filter((item) => !inKitchen(item));
  for (const item of items) {
    if (item.type === "SINK" && !item.setInto && !item.corner && (item.unitCorner ? wet(item) : Math.round(item.width / 600) > 1)) {
      add(item, { part: "whole", sinks: [] });
    }
    if (item.type !== "CABINET" || !wet(item)) continue;
    const insets = item.insets ?? [];
    if (insets.some(({ type }) => type !== "SINK") || !add(item, { part: "cabinet", sinks: insets })) continue;
    // Each sink stands where the cabinet has its inset.
    const frame = StyledFrame.of(item.footprint, 0);
    const middles = insets.map(({ a0, d0, a1, d1 }) => frame.at((a0 + a1) / 2, (d0 + d1) / 2));
    for (const sink of items) {
      if (sink.type !== "SINK" || sink.setInto?.type !== "CABINET" || sink.storey !== item.storey) continue;
      const [p, , q] = sink.footprint as [Point, Point, Point];
      if (middles.some((middle) => distance(middle, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }) < 1)) add(sink, { part: "basin", sinks: [] });
    }
  }
  // A mirror over a vanity goes with it.
  for (const mirror of items) {
    if (mirror.type !== "MIRROR" || mirror.tall) continue;
    const [p, q] = mirror.footprint as [Point, Point];
    const over = units.some(({ item, unit: { frame, walls } }) => {
      if (item.storey !== mirror.storey || item.room !== mirror.room || item.prefix !== mirror.prefix) return false;
      const { a, d } = frame.local({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
      return (Math.abs(d) < 60 && a > 0 && a < frame.width) || (walls.length > 1 && Math.abs(a) < 60 && d > 0 && d < frame.depth);
    });
    if (over) found.set(idOf(mirror), { part: "mirror", sinks: [] });
  }
  return found;
}

/** A moulding round a cabinet, through its outlines set back by each step. */
function moulding(unit: Unit, material: StyledMaterial, steps: ReadonlyArray<readonly [back: number, gap: number, z: number]>): StyledPart[] {
  const outlines = steps.map(([back, gap]) => unit.behind(back, gap));
  if (outlines.every((outline) => outline.length === outlines[0]!.length)) {
    return [unit.frame.skin(material, outlines.map((outline, k) => outline.map((p) => ({ ...p, z: steps[k]![2] }))))];
  }
  // A rounded end loses corners as it is set back: there it is stepped.
  return steps.slice(1).flatMap(([, , z], k) => (z > steps[k]![2] ? [unit.frame.polygon(material, outlines[k + 1]!, steps[k]![2], z)] : []));
}

/** The frame of an end of a cabinet, its last edge along it: `p` to `q` anticlockwise in the cabinet's. */
function endFrame(f: StyledFrame, [p, q]: Segment): StyledFrame {
  const length = Math.hypot(q.a - p.a, q.d - p.d);
  const inner = ({ a, d }: LocalPoint): Point => f.at(a - ((q.d - p.d) / length) * 100, d + ((q.a - p.a) / length) * 100);
  return new StyledFrame([inner(p), inner(q), f.at(q.a, q.d), f.at(p.a, p.d)], length, 100, f.floor);
}

/** The body, its doors and what is in it. */
function cabinet(unit: Unit, style: StyleName, H: number): StyledPart[] {
  const { frame: f, faces } = unit;
  const { back, gap, base, slab } = MEASURES[style];
  const top = H - slab;
  const body = unit.behind(back, gap);
  const shell: StyledMaterial = "lacquer";
  const inside: StyledMaterial = style === "country" ? "frame" : style === "modern" ? "lacquer" : "wood";
  // What is behind the doors, without the open ends.
  const boxed = (outline: LocalPoint[]): LocalPoint[] =>
    unit.open.reduce((left, { at, a0, a1 }) => (at === "END" ? halfOf(left, 1, 0, a0 - BOARD) : halfOf(left, -1, 0, -a1 - BOARD)), outline);
  const parts = [f.polygon(shell, body, base, base + BOARD), f.polygon(inside, boxed(unit.behind(back + 24, gap + 2)), base + BOARD, base + BOARD + 2)];
  const board = (material: StyledMaterial, [p, q]: Segment, z0: number, z1: number, thick: number, inset = 0): void => {
    const length = Math.hypot(q.a - p.a, q.d - p.d);
    if (length < 1) return;
    const n = { a: -(q.d - p.d) / length, d: (q.a - p.a) / length };
    const at = ({ a, d }: LocalPoint, by: number): LocalPoint => ({ a: a + n.a * by, d: d + n.d * by });
    parts.push(f.polygon(material, [at(p, inset), at(q, inset), at(q, inset + thick), at(p, inset + thick)], z0, z1));
  };
  // At a rounded end the shelves are open, so its side is a board across the cabinet.
  // The ends stop behind what frames the front, whose corners are turned columns in Country, but not beside a turned front.
  const box = (set: number): LocalPoint[] => unit.open.reduce((left, { at, a0, a1 }) => (at === "END" ? halfOf(left, 1, 0, a0) : halfOf(left, -1, 0, -a1)), unit.behind(set, gap));
  const sides = (of: (outline: LocalPoint[]) => Segment[]): Segment[] => {
    const whole = of(box(back));
    if (unit.walls.length > 1) return whole;
    return of(box(back + FRAME[style])).map((side, k) => {
      const across = Math.abs(side[1].a - side[0].a) < 1e-6;
      return across && unit.angled.includes(side[0].a > f.width / 2 ? "END" : "START") ? whole[k]! : side;
    });
  };
  for (const segment of sides(unit.closed)) {
    // The sides of a corner unit show their edges in its front, so they are painted right through.
    const lined = unit.walls.length === 1 || segment.every(({ a }) => a === 0) || segment.every(({ d }) => d === 0);
    board(shell, segment, base + BOARD, top, lined ? BOARD - 3 : BOARD);
    if (lined) board(inside, segment, base + BOARD, top, 3, BOARD - 3);
  }
  for (const end of sides(unit.ends)) {
    // Not the board at an open end.
    const outer = unit.open.every(({ at, a0, a1 }) => Math.abs(end[0].a - (at === "END" ? a0 : a1)) > 1);
    if (outer) parts.push(...endTrim(endFrame(f, end), style, top));
  }
  const shelf = Math.round(base + (top - base) * 0.42);
  parts.push(f.polygon(inside, boxed(unit.behind(back + 55, gap + BOARD)), shelf - BOARD, shelf));
  // Over the pipes, no towels on the shelf.
  const overPipes = (p: Point, half: number): boolean => unit.basins.some((basin) => distance(p, basin.frame.at(basin.a, basin.d)) < half + 90);
  for (const face of faces) {
    parts.push(...front(face, style, top));
    const { frame, x0, x1, doors } = face;
    const bay = (x1 - x0 - 2 * END) / doors;
    for (let i = 0; i < doors; i++) {
      const x = x0 + END + bay * i;
      if (i > 0) parts.push(frame.box(inside, x - 8, BOARD, x + 8, frame.depth - back - 24, base + BOARD, shelf - BOARD));
      const deep = Math.min(230, frame.depth - back - 90),
        wide = Math.min(300, bay - 70);
      const d = frame.depth - back - 50 - deep / 2;
      if (wide < 90 || deep < 90) continue;
      const middle = x + bay / 2;
      parts.push(...towels(frame, middle, d, wide, deep, base + BOARD + 2, 3));
      if (!overPipes(frame.at(middle, d), wide / 2)) parts.push(...towels(frame, middle, d, wide, deep, shelf, 2));
    }
  }
  for (const basin of unit.basins) parts.push(...trap(basin.frame, basin, H, shelf, unit.walls.length > 1 ? 24 : 4));
  for (const end of unit.open) parts.push(...openShelves(unit, end, style, top));
  return [...parts, ...footing(unit, style)];
}

/** Folded towels in a pile. */
function towels(f: StyledFrame, a: number, d: number, wide: number, deep: number, z: number, count: number): StyledPart[] {
  return Array.from({ length: count }, (_, k) =>
    f.box(k % 2 ? "soft" : "linen", a - wide / 2 + (k % 3) * 4, d - deep / 2, a + wide / 2 - (k % 2) * 6, d + deep / 2, z + 44 * k, z + 44 * k + 43, rounded(17))
  );
}

/** The waste under a basin: down from its drain into a bottle, and back to the wall, or into the corner, as far as `back`. */
function trap(f: StyledFrame, { a, d }: Basin, H: number, shelf: number, back: number): StyledPart[] {
  const z = Math.max(shelf + 12, H - 330);
  return [
    turned(f, "trim", { a, d, z: 0 }, [
      [0, z],
      [26, z],
      [30, z + 6],
      [30, z + 74],
      [26, z + 80],
      [15, z + 82],
      [15, H - 140]
    ]),
    f.box("trim", a - 14, back, a + 14, d, z + 46, z + 74, { shape: "roller", segments: 12 }, true)
  ];
}

/** What a cabinet stands on. */
function footing(unit: Unit, style: StyleName): StyledPart[] {
  const { back, gap, base } = MEASURES[style];
  if (style === "modern") return [];
  if (style === "art-deco") {
    return [unit.frame.polygon("dark", unit.behind(back + 52, gap + 20), 0, base - 7), ...moulding(unit, "metal", [[back - 5, gap - 4, base - 7], [back - 5, gap - 4, base]])];
  }
  // A foot under each corner, and more under a long cabinet.
  const inset = 29;
  const feet: LocalPoint[] = [];
  for (const [p, q] of edges(unit.behind(back + inset, gap + inset))) {
    // Clear of the walls and of what stands beside it.
    const { width, depth } = unit.frame;
    const clear = ({ a, d }: LocalPoint): LocalPoint => ({ a: Math.min(Math.max(a, 36), width - 36), d: Math.min(Math.max(d, 36), depth - 36) });
    const [from, to] = [clear(p), clear(q)];
    const pieces = Math.max(1, Math.ceil(Math.hypot(to.a - from.a, to.d - from.d) / 1250));
    for (let k = 0; k < pieces; k++) {
      const foot = { a: from.a + ((to.a - from.a) * k) / pieces, d: from.d + ((to.d - from.d) * k) / pieces };
      if (feet.every(({ a, d }) => Math.hypot(a - foot.a, d - foot.d) > 170)) feet.push(foot);
    }
  }
  return [
    ...feet.map((foot) =>
      turned(
        unit.frame,
        "wood",
        { ...foot, z: 0 },
        [
          [17, 0],
          [25, 5],
          [33, 20],
          [35, 36],
          [31, 52],
          [22, 62],
          [19, 68],
          [26, 74],
          [26, 82],
          [21, 87],
          [21, base - 2]
        ]
      )
    ),
    ...moulding(unit, "lacquer", [
      [back + 60, gap + 60, base - 5],
      [back - 6, gap - 6, base - 5],
      [back - 7, gap - 7, base],
      [back - 7, gap - 7, base + 16],
      [back - 5, gap - 5, base + 21],
      [back - 2, gap - 2, base + 25],
      [back, gap, base + 34]
    ])
  ];
}

type SkinRing = Array<LocalPoint & { z: number }>;
/** A rectangle on a front, drawn in from x0, x1, z0 and z1 by `by`, at `d`. */
const pane = (x0: number, x1: number, z0: number, z1: number, by: number, d: number): SkinRing => [
  { a: x1 - by, d, z: z0 + by },
  { a: x0 + by, d, z: z0 + by },
  { a: x0 + by, d, z: z1 - by },
  { a: x1 - by, d, z: z1 - by }
];

/** A framed panel with a bead round it and its field raised, on a front at `face`; its frame stands `proud` of it. */
function panelled(f: StyledFrame, x0: number, x1: number, z0: number, z1: number, face: number, thick: number, proud: number): StyledPart {
  const w = x1 - x0,
    s = Math.min(56, w * 0.19);
  const field = Math.min(20, w * 0.07);
  const deep = proud - thick * 0.5;
  const ring = (by: number, d: number): SkinRing => pane(x0, x1, z0, z1, by, face + d);
  const middle = { a: (x0 + x1) / 2, d: face + deep + thick * 0.33, z: (z0 + z1) / 2 };
  return f.skin("lacquer", [
    ring(0, proud - thick),
    ring(0, proud - 1.5),
    ring(1.5, proud),
    ring(s - 9, proud),
    ring(s - 8, proud + 2),
    ring(s - 4, proud + 2),
    ring(s - 2, proud - 1),
    ring(s, deep),
    ring(s + field * 0.7, deep),
    ring(s + field * 1.8, deep + thick * 0.33),
    ring(0, 0).map(() => middle)
  ]);
}

/** The moulding on a cabinet's end, in that end's own frame. */
function endTrim(f: StyledFrame, style: StyleName, top: number): StyledPart[] {
  const { width: w, depth: d } = f;
  if (style === "modern" || w < 180) return [];
  if (style === "country") return [panelled(f, 6, w - 6, MEASURES.country.base + 38, top - 6, d, 6, 5)];
  const z0 = MEASURES["art-deco"].base + 22,
    z1 = top - 30;
  return [
    ...[34, w - 38].map((x) => f.box("metal", x, d, x + 4, d + 2, z0, z1)),
    ...[z0, z1 - 4].map((z) => f.box("metal", 38, d, w - 38, d + 2, z, z + 4)),
    f.box("metal", 0, d, w, d + 3, top - 9, top - 4)
  ];
}

/** A stretch of the front: what frames it, and its doors, with what is on each hung on its hinge. */
function front({ frame: f, x0, x1, doors, set }: Face, style: StyleName, top: number): StyledPart[] {
  const { back, gap, base } = MEASURES[style];
  const face = f.depth - back;
  const parts: StyledPart[] = [];
  const [left, right] = [x0 + gap, x1 - gap];
  // From the bottom to the top of the doors.
  const [z0, z1] = style === "country" ? [base + 38, top - 36] : style === "art-deco" ? [base + 5, top - 22] : [base + 20, top - 30];
  if (set && set[0] < left) parts.push(f.box("lacquer", set[0], face - 26, left, face, base + BOARD, top));
  if (set && set[1] > right) parts.push(f.box("lacquer", right, face - 26, set[1], face, base + BOARD, top));
  if (style === "country") {
    parts.push(f.box("lacquer", left, face - 18, right, face, z1 + 3, top), f.box("lacquer", left, face - 18, right, face - 3, base + BOARD, z0 - 3));
    for (const [a, b] of [
      [left, x0 + END - 2],
      [x1 - END + 2, right]
    ] as const) {
      // A slim turned column between two blocks.
      const x = (a + b) / 2;
      const inner = a === left ? [b - 4, b] : [a, a + 4];
      parts.push(
        f.box("lacquer", a, face - 26, b, face - 22, z0 - 3, z1 + 3),
        f.box("lacquer", inner[0]!, face - 24, inner[1]!, face - 1, z0 - 3, z1 + 3),
        ...[
          [z0 - 3, z0 + 52],
          [z1 - 46, top]
        ].map(([lo, hi]) => f.box("lacquer", a, face - 24, b, face + 3, lo!, hi!, rounded(1.5))),
        turned(
          f,
          "lacquer",
          { a: x, d: face - 10.5, z: 0 },
          [
            [11.5, z0 + 51],
            [11.5, z0 + 58],
            [6, z0 + 64],
            [8, z0 + 74],
            [11, z0 + 130],
            [9, z1 - 76],
            [6, z1 - 60],
            [11.5, z1 - 54],
            [11.5, z1 - 45]
          ],
          "z",
          12
        )
      );
    }
  } else if (style === "art-deco") {
    parts.push(
      f.box("lacquer", left, face - 18, right, face, z1 + 3, top),
      f.box("metal", left, face, right, face + 3, top - 9, top - 4),
      f.box("lacquer", left, face - 18, right, face - 2, base, z0 - 2)
    );
    for (const side of [0, 1]) {
      // A stepped pilaster at each end.
      const at = (from: number, to: number): [number, number] => (side ? [right - to, right - from] : [left + from, left + to]);
      const [a, b] = at(0, END - gap - 2),
        [c, d] = at(0, 17);
      parts.push(f.box("lacquer", a, face - 18, b, face + 6, base, z1), f.box("lacquer", c, face - 18, d, face + 13, base, z1 - 26));
      parts.push(f.box("metal", c, face + 4, d, face + 14, z1 - 26, z1 - 21), f.box("metal", a, face - 2, b, face + 7, z1, z1 + 5));
    }
  } else {
    // An open joint under the top to take hold of the fronts by, and the edges of the box round them.
    parts.push(
      f.box("dark", left + 2, face - 30, right - 2, face - 23, z1 - 26, top),
      f.box("lacquer", left, face - 34, x0 + END - 4, face, base, top),
      f.box("lacquer", x1 - END + 4, face - 34, right, face, base, top),
      f.box("lacquer", left, face - 34, right, face, base, z0 - 4)
    );
  }
  // Behind the joints at both ends of the doors, so that nothing in there shows through them.
  for (const [a, b] of [
    [x0 + END - 6, x0 + END + 9],
    [x1 - END - 9, x1 - END + 6]
  ] as const) {
    parts.push(f.box("dark", a, face - 27, b, face - 24, z0, z1));
  }
  const bay = (x1 - x0 - 2 * END) / doors;
  const turn = Math.sign(f.along.x * f.inward.y - f.along.y * f.inward.x);
  for (let i = 0; i < doors; i++) {
    const [a, b] = [x0 + END + bay * i, x0 + END + bay * (i + 1)];
    const hung = i % 2 === 0;
    const cabinetDoor: CabinetDoor = {
      side: hung ? "left" : "right",
      hinge: f.at(hung ? a : b, f.depth - HINGE),
      angle: turn * (hung ? 1 : -1) * Math.PI * 0.47
    };
    const door = DOORS[style](f, a + 1.5, b - 1.5, z0, z1, face, hung);
    // A strip behind the joint with the next door, which keeps the light in there from showing.
    if (i < doors - 1) door.push(f.box("dark", b - 7, face - 22, b + 5, face - 20.5, z0, z1));
    parts.push(...door.map((part) => ({ ...part, cabinetDoor })));
  }
  return parts;
}

/** A door from x0 to x1 and z0 to z1, its face at `face`, hung at x0 when `left`. */
type Door = (f: StyledFrame, x0: number, x1: number, z0: number, z1: number, face: number, left: boolean) => StyledPart[];

const DOORS: Readonly<Record<StyleName, Door>> = {
  // A beaded frame round a raised panel, and a porcelain knob on a copper rose.
  country: (f, x0, x1, z0, z1, face, left) => {
    const grip = Math.min(28, (x1 - x0) * 0.095);
    const at = { a: left ? x1 - grip : x0 + grip, d: face, z: z1 - Math.min(150, (z1 - z0) * 0.24) };
    return [
      f.box("frame", x0, face - 20, x1, face - 17, z0, z1),
      panelled(f, x0, x1, z0, z1, face, 18, 0),
      turned(f, "copper", at, [[13, -1], [13, 2], [9, 4], [6, 6], [6, 11]], "d"),
      turned(f, "sanitary", at, [[6, 9], [12, 11], [16, 16], [16, 20], [12, 25], [5, 27], [0, 27]], "d")
    ];
  },
  // Flutes from one brass line to the other, and half of a round brass plate that the next door completes.
  "art-deco": (f, x0, x1, z0, z1, face, left) => {
    const w = x1 - x0,
      h = z1 - z0;
    const [lo, hi] = [z0 + 20, z1 - 20];
    const count = Math.max(4, Math.round((w - 8) / 25)),
      pitch = (w - 8) / count,
      steps = 6;
    const flutes = Array.from({ length: count * steps + 1 }, (_, k): LocalPoint => {
      const on = (k % steps) / steps;
      return { a: x1 - 4 - (pitch * k) / steps, d: face - 3 + 10 * Math.sqrt(Math.sin(Math.PI * on)) };
    });
    const outline = [{ a: x0 + 4, d: face - 6 }, { a: x1 - 4, d: face - 6 }, ...flutes];
    const edge = left ? x1 : x0,
      side = left ? -1 : 1;
    const R = Math.min(70, w * 0.34),
      middle = z0 + h * 0.6;
    const half = (r: number, d: number): SkinRing =>
      Array.from({ length: 17 }, (_, k) => {
        const angle = (Math.PI * k) / 16 + (left ? Math.PI : 0);
        return { a: edge + r * Math.sin(angle), d: face + d, z: middle + r * Math.cos(angle) };
      });
    const grip = [edge + side * 3, edge + side * 12];
    return [
      f.box("lacquer", x0, face - 18, x1, face - 3, z0, z1),
      f.skin(
        "wood",
        [lo, hi].map((z) => outline.map((p) => ({ ...p, z })))
      ),
      ...[lo - 5, hi].map((z) => f.box("metal", x0 + 2, face - 4, x1 - 2, face + 8, z, z + 5)),
      f.skin("metal", [half(R, 0), half(R, 9), half(R - 2, 11), half(R - 12, 11), half(R - 13, 9)]),
      f.skin("lacquer", [half(R - 12, 9), half(0, 9)]),
      f.box("metal", Math.min(...grip), face + 8, Math.max(...grip), face + 22, middle - 34, middle + 34, rounded(3))
    ];
  },
  // Flat oak.
  modern: (f, x0, x1, z0, z1, face) => [f.box("wood", x0 + 0.5, face - 19, x1 - 0.5, face, z0, z1, rounded(1.5))]
};

/** A rounded end: a board under the top and one at the bottom, a shelf between them, and towels. */
function openShelves(unit: Unit, end: CutEndUnit, style: StyleName, top: number): StyledPart[] {
  const { frame: f } = unit;
  const { back, gap, base } = MEASURES[style];
  const material: StyledMaterial = style === "country" ? "lacquer" : "wood";
  const outline = end.behind(back, gap);
  const inner = end.at === "END" ? end.a0 : end.a1,
    outer = end.at === "END" ? end.a1 - gap : end.a0 + gap;
  const middle = base + (top - base) * 0.48;
  const parts = [
    f.box(material, Math.min(inner, outer), 0, Math.max(inner, outer), 12, base, top),
    f.polygon(material, outline, base + BOARD, base + BOARD + 3),
    ...[middle, top - BOARD].map((z) => f.polygon(material, outline, z, z + BOARD))
  ];
  const wide = Math.min(Math.abs(outer - inner) * 0.6, 260),
    deep = Math.min(220, (f.depth - end.size) * 0.7 + 60);
  if (wide < 90) return parts;
  const a = inner + Math.sign(outer - inner) * (wide / 2 + 22);
  return [...parts, ...towels(f, a, 24 + deep / 2, wide, deep, base + BOARD + 3, 3), ...towels(f, a, 24 + deep / 2, wide, deep, middle + BOARD, 2)];
}

/** The section of a top's edge in each style: in from the outline, and up from the top's underside. */
const EDGES: Readonly<Record<StyleName, ReadonlyArray<readonly [inset: number, z: number]>>> = {
  country: [[45, 0], [10, 0], [10, 5], [8.5, 11], [4, 15], [1, 17], [0, 20], [0, 30], [1, 34], [3.5, 38], [8, 40]],
  "art-deco": [[45, 0], [13, 0], [13, 14], [6, 14], [6, 20], [0, 20], [0, 38], [2, 40]],
  modern: [[30, 0], [0, 0], [0, 20.5], [1.5, 22]]
};

/** The top with its edge moulded, open where the basins are, and the upstand along the walls. */
function worktop(unit: Unit, style: StyleName, H: number): StyledPart[] {
  const { frame: f, outline } = unit;
  const material: StyledMaterial = style === "art-deco" ? "black-glass" : "stone";
  const z0 = H - MEASURES[style].slab;
  const inward = (by: number): LocalPoint[] =>
    by === 0 ? outline : (insetConvex(outline.map(({ a, d }) => ({ x: a, y: d })), by) ?? []).map(({ x, y }) => ({ a: x, d: y }));
  const rings = EDGES[style].map(([by, z]) => inward(by).map((p) => ({ ...p, z: z0 + z })));
  const parts = [f.skin(material, rings)];
  if (style === "art-deco") parts.push(f.skin("metal", [inward(5), inward(5)].map((ring, k) => ring.map((p) => ({ ...p, z: z0 + 15 + 4 * k })))));
  // Its face, a piece round each basin.
  const face = rings.at(-1)!.map(({ a, d }) => ({ a, d }));
  const holes = unit.basins.map((basin) => {
    const place = ({ a, d }: LocalPoint): LocalPoint => f.local(basin.frame.at(a, d));
    return { middle: place(basin), points: basinHole(basin, style).map(place) };
  });
  if (!holes.length) {
    const middle = { a: face.reduce((sum, p) => sum + p.a, 0) / face.length, d: face.reduce((sum, p) => sum + p.d, 0) / face.length };
    parts.push(f.skin(material, [face, face.map(() => middle)].map((ring) => ring.map((p) => ({ ...p, z: H })))));
  }
  for (const [k, { middle, points }] of holes.entries()) {
    const before = holes[k - 1],
      after = holes[k + 1];
    let piece = face;
    if (before) piece = halfOf(piece, -1, 0, -(before.middle.a + middle.a) / 2);
    if (after) piece = halfOf(piece, 1, 0, (after.middle.a + middle.a) / 2);
    // A point on each for every corner of either, so the two join without a gap.
    const angles = [...piece, ...points].map(({ a, d }) => Math.atan2(d - middle.d, a - middle.a)).sort((p, q) => p - q);
    const turns = angles.filter((angle, i) => i === 0 || angle - angles[i - 1]! > 1e-5);
    parts.push(f.skin(material, [piece, points].map((shape) => turns.map((angle) => ({ ...met(shape, middle, angle), z: H })))));
  }
  return [...parts, ...upstand(unit, style, H, holes.map(({ middle }) => middle))];
}

/** Where a line from a point in a convex outline leaves it. */
function met(outline: readonly LocalPoint[], from: LocalPoint, angle: number): LocalPoint {
  const u = { a: Math.cos(angle), d: Math.sin(angle) };
  let far = 0;
  for (const [p, q] of edges(outline)) {
    const n = { a: q.d - p.d, d: p.a - q.a };
    const toward = u.a * n.a + u.d * n.d;
    if (toward <= 1e-9) continue;
    const t = ((p.a - from.a) * n.a + (p.d - from.d) * n.d) / toward;
    if (far === 0 || t < far) far = t;
  }
  return { a: from.a + u.a * far, d: from.d + u.d * far };
}

function upstand(unit: Unit, style: StyleName, H: number, basins: readonly LocalPoint[]): StyledPart[] {
  const deep = UPSTAND[style];
  if (!deep) return [];
  return unit.walls.flatMap((wall): StyledPart[] => {
    // From the wall out, in a frame along it.
    const length = Math.hypot(wall[1].a - wall[0].a, wall[1].d - wall[0].d);
    const n = { a: -(wall[1].d - wall[0].d) / length, d: (wall[1].a - wall[0].a) / length };
    const [p, q] = wall.map(({ a, d }) => unit.frame.at(a, d)) as [Point, Point];
    const [o, m] = wall.map(({ a, d }) => unit.frame.at(a + n.a * 100, d + n.d * 100)) as [Point, Point];
    const f = new StyledFrame([p, q, m, o], length, 100, unit.frame.floor);
    const bar = (material: StyledMaterial, x0: number, x1: number, depth: number, z0: number, z1: number, r?: number): StyledPart =>
      f.box(material, Math.max(0, x0), 0, Math.min(length, x1), depth, H + z0, H + z1, r ? rounded(r) : undefined);
    if (style === "country") return [bar("stone", 0, length, deep, -1, 72, 5), bar("stone", 0, length, deep + 4, -1, 9, 3)];
    const parts = [bar("black-glass", 0, length, deep, 0, 44), bar("metal", 0, length, deep, 44, 47)];
    // Steps up behind each basin.
    if (unit.walls.length > 1) return parts;
    for (const { a } of basins) {
      for (const [half, low, high] of [
        [190, 47, 66],
        [118, 69, 88]
      ] as const) {
        parts.push(bar("black-glass", a - half, a + half, deep, low, high), bar("metal", a - half, a + half, deep, high, high + 3));
      }
    }
    return parts;
  });
}
