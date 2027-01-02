import type { Point, ResolvedFurniture } from "@plandl/core";
import type { FurnitureDoor } from "./car.js";
import { LocalFrame } from "./furniture.js";
import type { Form, Part } from "./scene.js";

// A shower's doors, each a solid of its own that opens on a click. A plain tray's and a pentagon's hang on hinges and
// open out into the room; a corner entry's two slide along its sides, and a quadrant's two round its curve. Every pane
// runs from its handle, as the styles take it (styled/shower.ts), and has its second axis in towards the tray.

/** A shower's doors hang this far off the floor, clear of its tray, mm. */
export const SHOWER_DOOR_BOTTOM = 105;
/** The widest hinged door that is sold, and how wide one is beside a fixed panel on a wider front, mm. */
const WIDEST = 1000;
const BESIDE_PANEL = 900;
/** The narrowest gap a door is hung in: less is a fixed pane. */
const NARROWEST = 400;
/** How high the middle of a door's handle is, mm: lower where the door is. */
export const SHOWER_HANDLE = 1040;
/** How far a handle stands out from the glass, mm. */
const HANDLE = 50;
/** Fixed glass, this far in from the tray's edge, mm, and a sliding pane's, past it. */
const FIXED: readonly [number, number] = [6, 14];
const SLIDING: readonly [number, number] = [24, 32];
/** How far a sliding pane laps the fixed one, shut and open, and the track over it, mm. */
const LAP = 15;
const TRACK = 14;
/** How far a door that has no room to open out turns in over the tray, radians: it stops short of the glass beside it. */
const INWARD = (Math.PI * 80) / 180;

const rounded = (radius: number): Form => ({ shape: "rounded", radius });

/** Where a hinged door hangs: its hinge, the ways to its handle and out into the room, and its width, mm. */
export interface ShowerHinge {
  hinge: Point;
  closed: Point;
  open: Point;
  width: number;
}

/** An edge of the tray with nothing on it but the shower's own glass, and the way in from it. */
export interface TrayEdge {
  from: Point;
  to: Point;
  inward: Point;
}

/** The hinge a plan names (PlanDL 1.1's "hinge"), which a compiler before it does not give. */
export const namedHinge = (item: ResolvedFurniture): ShowerHinge | undefined => (item as ResolvedFurniture & { door?: ShowerHinge }).door;

const step = (from: Point, way: Point, by: number): Point => ({ x: from.x + way.x * by, y: from.y + way.y * by });
const lengthOf = ({ from, to }: TrayEdge): number => Math.hypot(to.x - from.x, to.y - from.y);
const alongOf = (edge: TrayEdge): Point => ({ x: (edge.to.x - edge.from.x) / lengthOf(edge), y: (edge.to.y - edge.from.y) / lengthOf(edge) });
const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;

/** A pane along part of an edge, `a0` to `a1` mm from its start, z0 to z1. */
function pane(edge: TrayEdge, a0: number, a1: number, z0: number, z1: number, [near, far] = FIXED, material: Part["material"] = "glass"): Part {
  const along = alongOf(edge);
  const at = (a: number, d: number): Point => step(step(edge.from, along, a), edge.inward, d);
  return { material, footprint: [at(a0, near), at(a1, near), at(a1, far), at(a0, far)], bottom: z0, top: z1 };
}

/** Fixed glass all along an edge of the tray. */
export const trayGlass = (edge: TrayEdge, bottom: number, top: number): Part => pane(edge, 0, lengthOf(edge), bottom, top);

/**
 * The glass and the door of a shower's front, along the free `runs` of it: the door fills the widest run, up to the widest
 * door sold, with a fixed pane beside it. `named`: where the plan hangs it. Without that it hangs at whichever end lets it
 * open further, which scene.ts tries (`instead`), and turns in over the tray where it cannot open out.
 */
export function hingedFront(runs: readonly TrayEdge[], named: ShowerHinge | undefined, floor: number, tray: number, H: number, grasp = SHOWER_HANDLE): { fixed: Part[]; doors: FurnitureDoor[] } {
  const glass = (edge: TrayEdge, a0: number, a1: number): Part[] => (a1 - a0 < 1 ? [] : [pane(edge, a0, a1, floor + tray, floor + H)]);
  const widest = [...runs].sort((a, b) => lengthOf(b) - lengthOf(a))[0];
  const whole = runs.flatMap((edge) => glass(edge, 0, lengthOf(edge)));
  if (!widest || (!named && lengthOf(widest) < NARROWEST)) return { fixed: whole, doors: [] };
  if (named) {
    // The glass is what the door leaves of each run.
    const fixed = runs.flatMap((edge) => {
      const along = alongOf(edge);
      const place = (point: Point): number => (point.x - edge.from.x) * along.x + (point.y - edge.from.y) * along.y;
      const [d0, d1] = [place(named.hinge), place(step(named.hinge, named.closed, named.width))].sort((a, b) => a - b) as [number, number];
      const L = lengthOf(edge);
      return [...glass(edge, 0, Math.min(L, d0)), ...glass(edge, Math.max(0, d1), L)];
    });
    return { fixed, doors: [hingedDoor(named, floor, H, grasp)] };
  }
  const L = lengthOf(widest);
  const width = L > WIDEST ? BESIDE_PANEL : L;
  const along = alongOf(widest);
  const open = { x: -widest.inward.x, y: -widest.inward.y };
  const ends: ShowerHinge[] = [
    { hinge: widest.from, closed: along, open, width },
    { hinge: step(widest.from, along, width), closed: { x: -along.x, y: -along.y }, open, width }
  ];
  const [first, ...instead] = [...ends.map((end) => hingedDoor(end, floor, H, grasp)), ...ends.map((end) => hingedDoor(end, floor, H, grasp, true))];
  return { fixed: [...glass(widest, width, L), ...runs.filter((edge) => edge !== widest).flatMap((edge) => glass(edge, 0, lengthOf(edge)))], doors: [{ ...first!, instead }] };
}

/** An upright handle at `a` along a pane between d0 and d1, on its inner side, and on its outer side where there is room. */
function handles(frame: LocalFrame, a: number, d0: number, d1: number, outside: boolean, height: number): Part[] {
  const low = height - 110, high = height + 110;
  return [
    ...[low, high].map((z) => frame.box("metal", a - 6, d1, a + 6, d1 + HANDLE - 8, z - 6, z + 6)),
    frame.box("metal", a - 8, d1 + HANDLE - 20, a + 8, d1 + HANDLE - 8, low - 30, high + 30, rounded(6)),
    ...(outside
      ? [...[low, high].map((z) => frame.box("metal", a - 6, d0 - HANDLE + 8, a + 6, d0, z - 6, z + 6)), frame.box("metal", a - 8, d0 - HANDLE + 8, a + 8, d0 - HANDLE + 20, low - 30, high + 30, rounded(6))]
      : [frame.box("metal", a - 12, d0 - 3, a + 12, d0, height - 60, height + 60, rounded(3))])
  ];
}

/** The box round a handle that a click takes hold of. */
function gripAt(frame: LocalFrame, a: number, d0: number, d1: number, height: number): FurnitureDoor["grip"] {
  const { footprint, bottom, top } = frame.box("metal", a - 50, d0 - HANDLE - 20, a + 50, d1 + HANDLE + 20, height - 190, height + 190);
  return { footprint, bottom, top };
}

/** A door on two hinges, with a handle on each side at its other end. It turns about the tray's edge, out into the room, or `into` the tray. */
function hingedDoor({ hinge, closed, open, width: w }: ShowerHinge, floor: number, H: number, height: number, into = false): FurnitureDoor {
  const at = (s: number, t: number): Point => step(step(hinge, closed, s), open, -t);
  const frame = new LocalFrame([at(w, 0), at(0, 0), at(0, 20), at(w, 20)], w, 20, floor);
  const [near, far] = FIXED;
  const glass = frame.box("glass", 4, near, w - 4, far, SHOWER_DOOR_BOTTOM, H);
  const grasp = 70;
  const parts = [
    glass,
    ...[SHOWER_DOOR_BOTTOM + 250, Math.min(H, height < SHOWER_HANDLE ? height + 200 : H) - 250].map((z) => frame.box("metal", w - 60, 2, w - 7, 18, z - 40, z + 40, rounded(4))),
    ...handles(frame, grasp, near, far, true, height)
  ];
  // Its outline from above takes in the handle on the side it opens to, which stops it short of a wall there.
  const reach = into ? far + HANDLE : near - HANDLE;
  const [front, back] = into ? [near, 20] : [far, 0];
  const footprint = frame.polygon("glass", [{ a: 4, d: front }, { a: 4, d: reach }, { a: grasp + 10, d: reach }, { a: w, d: back }, { a: w, d: front }], 0, 0).footprint;
  const turns = Math.sign(cross(closed, open));
  return {
    parts,
    hinge: into ? { pivot: at(0, 20), angle: -turns * INWARD } : { pivot: hinge, angle: (turns * Math.PI) / 2 },
    grip: gripAt(frame, grasp, near, far, height),
    footprint,
    bottom: glass.bottom,
    top: glass.top
  };
}

/**
 * A side of a corner entry, from the wall to the open corner: a fixed pane by the wall, and one that slides behind it from
 * the corner, under a track.
 */
export function slidingSide(edge: TrayEdge, floor: number, tray: number, H: number, grasp = SHOWER_HANDLE): { fixed: Part[]; door: FurnitureDoor } {
  const L = lengthOf(edge);
  const half = L / 2;
  // From the corner, where its handle is; clear of the other side's pane.
  const back: TrayEdge = { from: edge.to, to: edge.from, inward: edge.inward };
  const [start, end] = [SLIDING[1] + 1, half + LAP];
  const glass = pane(back, start, end, floor + SHOWER_DOOR_BOTTOM, floor + H - TRACK, SLIDING);
  const frame = new LocalFrame(glass.footprint, end - start, SLIDING[1] - SLIDING[0], floor);
  const along = alongOf(back);
  const travel = end - start - 2 * LAP;
  return {
    fixed: [
      pane(edge, 0, half + LAP, floor + tray, floor + H),
      pane(edge, half + LAP, L - FIXED[0], floor + H - TRACK, floor + H, FIXED, "metal")
    ],
    door: { parts: [glass, ...handles(frame, 65, 0, frame.depth, false, grasp)], slide: { x: along.x * travel, y: along.y * travel }, grip: gripAt(frame, 65, 0, frame.depth, grasp), footprint: glass.footprint, bottom: glass.bottom, top: glass.top }
  };
}

/**
 * A quadrant's two doors, which meet in the middle of its curve and slide apart round it, each behind the fixed glass
 * beside it. `curve` is the pieces the curve is drawn in, in order: a door is a quarter of them.
 */
export function curvedDoors(curve: readonly TrayEdge[], centre: Point, floor: number, H: number, height = SHOWER_HANDLE): { fixed: TrayEdge[]; tracks: Part[]; doors: FurnitureDoor[] } {
  const quarter = curve.length / 4;
  const middle = curve.length / 2;
  const point = (corner: Point, d: number): Point => {
    const r = Math.hypot(corner.x - centre.x, corner.y - centre.y);
    return { x: centre.x + ((corner.x - centre.x) * (r - d)) / r, y: centre.y + ((corner.y - centre.y) * (r - d)) / r };
  };
  const corner = (index: number): Point => (index < curve.length ? curve[index]!.from : curve.at(-1)!.to);
  const doors = [-1, 1].map((side): FurnitureDoor => {
    // Its pieces from the middle out, each with its first corner nearer the middle.
    const panes = Array.from({ length: quarter }, (_, k): Part => {
      const [p, q] = [corner(middle + side * k), corner(middle + side * (k + 1))];
      return { material: "glass", footprint: [point(p, SLIDING[0]), point(q, SLIDING[0]), point(q, SLIDING[1]), point(p, SLIDING[1])], bottom: floor + SHOWER_DOOR_BOTTOM, top: floor + H - TRACK };
    });
    const [a, b] = panes[0]!.footprint as [Point, Point];
    const width = Math.hypot(b.x - a.x, b.y - a.y);
    const frame = new LocalFrame(panes[0]!.footprint, width, SLIDING[1] - SLIDING[0], floor);
    const [from, to] = [corner(middle), corner(middle + side * quarter)].map((p) => ({ x: p.x - centre.x, y: p.y - centre.y })) as [Point, Point];
    const turned = Math.atan2(cross(from, to), from.x * to.x + from.y * to.y);
    const grasp = Math.min(45, width / 2);
    return {
      parts: [...panes, ...handles(frame, grasp, 0, frame.depth, false, height)],
      hinge: { pivot: centre, angle: turned * 0.94 },
      track: true,
      grip: gripAt(frame, grasp, 0, frame.depth, height),
      footprint: [...panes.map(({ footprint }) => footprint[0]!), panes.at(-1)!.footprint[1]!, panes.at(-1)!.footprint[2]!, ...panes.map(({ footprint }) => footprint[3]!).reverse()],
      bottom: panes[0]!.bottom,
      top: panes[0]!.top
    };
  });
  const over = curve.slice(middle - quarter, middle + quarter);
  return {
    fixed: [...curve.slice(0, middle - quarter), ...curve.slice(middle + quarter)],
    tracks: over.map((edge) => pane(edge, 0, lengthOf(edge), floor + H - TRACK, floor + H, FIXED, "metal")),
    doors
  };
}
