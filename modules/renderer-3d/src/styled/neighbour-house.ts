// The neighbours' houses: real ones (neighbour-homes.ts), one past each edge with a neighbour that has the room, its
// front door towards the street, painted in the style. Only their outsides are drawn. Metres, but for the plans.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial, Vector3 } from "three";
import type { ColorRepresentation } from "three";
import type { Point } from "@plandl/core";
import { prism, shaped, triangles } from "../mesh.js";
import type { MeshSink } from "../mesh.js";
import type { Season } from "../season.js";
import { NEIGHBOUR_HOMES } from "./neighbour-homes.js";
import { fits, gardenDepth, isStreet, neighbourhoodLayout, strip } from "./neighbourhood/layout.js";
import type { LandEdge, Zone } from "./neighbourhood/layout.js";
import type { EdgeFrame, PlotSide } from "./plot-trees.js";
import type { Form, SitePlan, StyledMaterial, StyleName } from "./types.js";

/** The neighbour's house past an edge. */
export interface Lot {
  home: NeighbourHome;
  /** Where the plan's own origin comes, and how the plan is turned about it. */
  x: number;
  y: number;
  angle: number;
  /** How far along the edge its middle is, how wide it is there, and how far out its near and far sides are. */
  u: number;
  span: number;
  near: number;
  far: number;
  /** The path from its door to the street round the corner: from and to along the edge, and how far out. */
  walk: { from: number; to: number; d: number } | undefined;
  /** Whether the street is at the edge's start, -1, or its end, 1; 0 for a house that faces the plot. */
  dir: number;
  /** The way its front looks. */
  face: Point;
  /** Which of the style's colours it has, 0 to 11. */
  finish: number;
}

/** A house built from its plan, and what changes on it. */
export interface NeighbourHouse {
  mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  /** Snow on its roofs. */
  season(season: Pick<Season, "snow">): void;
  /** Lights its windows, `dusk` from 0 by day to 1 at night. */
  evening(dusk: number): void;
}

interface Finish {
  wall: readonly number[];
  roof: readonly number[];
  trim: number;
  accent: number;
}
const FINISHES: Readonly<Record<StyleName, Finish>> = {
  modern: { wall: [0xedebdb, 0x9daca9, 0xe6dbca, 0xd0b293], roof: [0x48515c, 0x393f40, 0x586267], trim: 0x303c40, accent: 0xad7445 },
  "art-deco": { wall: [0xd5ded4, 0xe8d7ae, 0xe7c4aa, 0xebe3cd], roof: [0x2e4c51, 0x355563, 0x424452], trim: 0x23393c, accent: 0xb79351 },
  country: { wall: [0xf0dfc6, 0xe4d7b2, 0xc9cdb6, 0xc98968], roof: [0x98472e, 0x634c40, 0xae6240, 0x525759], trim: 0xf1ead5, accent: 0x3f6149 }
};

/** A piece of a house's outside, mm: a footprint x, y, x, y … between two heights, or triangles. */
export type NeighbourSolid = { material: StyledMaterial } & (
  | { faces: readonly number[] }
  | {
      footprint: readonly number[];
      bottom: number;
      top: number;
      form?: Form;
      /** What its sides, its top and its underside are of, where not of its own material. */
      sides?: StyledMaterial;
      finish?: StyledMaterial;
      under?: StyledMaterial;
    }
);

/** The outside of a house the neighbours live in. */
export interface NeighbourHome {
  name: string;
  /** What its outer walls enclose, mm², by which a plot that has this very house on it is known. */
  area: number;
  /** Its front door, mm, and the way out of it. */
  door: { x: number; y: number; out: Point };
  /** The middle and the size of its bounds. */
  cx: number;
  cy: number;
  width: number;
  depth: number;
  solids: readonly NeighbourSolid[];
}

/** Adds a piece's triangles to the sink of each material. */
export function drawSolid(solid: NeighbourSolid, sink: (material: StyledMaterial) => MeshSink): void {
  const own = sink(solid.material);
  if ("faces" in solid) {
    triangles(own, solid.faces);
    return;
  }
  const { bottom, top, form, sides, finish, under } = solid;
  const footprint: Point[] = [];
  for (let i = 0; i < solid.footprint.length; i += 2) footprint.push({ x: solid.footprint[i]!, y: solid.footprint[i + 1]! });
  if (form) shaped(footprint, bottom, top, form, own);
  else
    prism(footprint, bottom, top, {
      caps: own,
      sides: sides ? sink(sides) : own,
      ...(finish ? { top: sink(finish) } : {}),
      ...(under ? { bottom: sink(under) } : {})
    });
}

const shells = new Map<NeighbourHome, { material: StyledMaterial; positions: Float32Array; normals: Float32Array }[]>();
/** A house's triangles, merged by material, worked out on first use. */
function shellOf(home: NeighbourHome): { material: StyledMaterial; positions: Float32Array; normals: Float32Array }[] {
  let shell = shells.get(home);
  if (!shell) {
    const sinks = new Map<StyledMaterial, MeshSink>();
    const sink = (material: StyledMaterial): MeshSink => {
      let found = sinks.get(material);
      if (!found) sinks.set(material, (found = { positions: [], normals: [] }));
      return found;
    };
    for (const solid of home.solids) drawSolid(solid, sink);
    shell = [...sinks]
      .filter(([, { positions }]) => positions.length > 0)
      .map(([material, { positions, normals }]) => ({ material, positions: new Float32Array(positions), normals: new Float32Array(normals) }));
    shells.set(home, shell);
  }
  return shell;
}

/** The path from a neighbour's door to the pavement round the corner, when nothing is in its way. */
function pathTo(street: Zone, zone: Zone, door: Point, { edge, dx, dy }: EdgeFrame, dir: number): Lot["walk"] {
  const { inward, start } = edge;
  const toward = street.edge;
  const d = (start.x / 1000 - door.x) * inward.x + (start.y / 1000 - door.y) * inward.y;
  const from = (door.x - start.x / 1000) * dx + (door.y - start.y / 1000) * dy;
  // Stop on the adjacent pavement, including when it is oblique.
  const slant = dx * toward.inward.x + dy * toward.inward.y;
  if (slant === 0) return undefined;
  const along = ((toward.start.x / 1000 - door.x) * toward.inward.x + (toward.start.y / 1000 - door.y) * toward.inward.y) / slant;
  if (along * dir <= 0) return undefined;
  const landing = from + along;
  const x = (door.x + along * dx) * 1000 - toward.start.x;
  const y = (door.y + along * dy) * 1000 - toward.start.y;
  const distance = (x * (toward.end.x - toward.start.x) + y * (toward.end.y - toward.start.y)) / toward.length;
  if (distance < street.start || distance > street.end) return undefined;
  const walk = { from: Math.min(from, landing), to: Math.max(from, landing), d };
  return fits(zone, strip(edge, walk.from * 1000, walk.to * 1000, d * 1000 - 610, d * 1000 + 610)) ? walk : undefined;
}

/**
 * Puts a house past each edge with a neighbour, as its side's `lot`. Different plots get different houses, the same each
 * time, whatever the style and however the plot's own house is turned.
 */
export function placeNeighbours(sides: readonly PlotSide[], plan: SitePlan): void {
  const plot = plan.plot!;
  const zones = neighbourhoodLayout(plot);
  // The same house again next door would look odd.
  const own = new Set(NEIGHBOUR_HOMES.filter(({ area }) => plan.plans?.some((placed) => placed.plan.grid?.outerArea === area)));
  let seed = plot.edges.reduce((a, e) => Math.imul(a ^ Math.round(e.length), 16777619), 2166136261) >>> 0;
  const rand = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  // Rank the houses for every edge, whatever is beyond it: a garden that becomes a field must not change the house across
  // the road.
  const used = new Set<NeighbourHome>();
  for (const [i, side] of sides.entries()) {
    const { edge, at, dx, dy, l } = side;
    const ranked = NEIGHBOUR_HOMES.map((home) => ({ home, order: rand() + (used.has(home) ? 1 : 0) + (own.has(home) ? 2 : 0) })).sort(
      (a, b) => a.order - b.order
    );
    const front = rand();
    const sideOffset = rand();
    const colour = rand();
    used.add(ranked[0]!.home);
    if (edge.beyond !== "NEIGHBOUR" || l < 10) continue;
    const zone = zones.get(edge.index)!;
    if (!zone.pieces.length) continue;
    const previous = sides[(i + sides.length - 1) % sides.length]!.edge;
    const next = sides[(i + 1) % sides.length]!.edge;
    const dir = isStreet(previous) ? -1 : isStreet(next) ? 1 : 0;
    const face = dir ? { x: dir * dx, y: dir * dy } : edge.inward;
    for (const { home } of ranked) {
      const { door, width, depth, cx, cy } = home;
      const angle = Math.atan2(face.y, face.x) - Math.atan2(door.out.y, door.out.x);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const xAlong = Math.abs(dx * cos + dy * sin) > 0.5;
      const span = xAlong ? width : depth;
      const wide = xAlong ? depth : width;
      if (span > l - 3 || wide > gardenDepth - 5) continue;
      const setback = Math.min(4.3 + front * 4.8, (l - span) / 2);
      const ideal = dir ? l / 2 + dir * ((l - span) / 2 - setback) : l / 2 + (front - 0.5) * Math.min(4, l - span - 3);
      const near = Math.min(4 + sideOffset * 2.8, gardenDepth - wide - 1);
      // Try the street end first, then slide along the fence before
      // trying another real design. Never shrink a building into a notch.
      const margin = span / 2 + 0.6;
      const u = [ideal, l / 2, margin, l - margin].find((u) =>
        fits(zone, strip(edge, (u - span / 2) * 1000, (u + span / 2) * 1000, near * 1000, (near + wide) * 1000))
      );
      if (u === undefined) continue;
      const centre = at(u, near + wide / 2);
      const x = centre.x - cos * cx + sin * cy;
      const y = centre.y - sin * cx - cos * cy;
      const doorway = { x: x + (door.x * cos - door.y * sin) / 1000, y: y + (door.x * sin + door.y * cos) / 1000 };
      const toward: LandEdge = dir < 0 ? previous : next;
      const walk = dir ? pathTo(zones.get(toward.index)!, zone, doorway, side, dir) : undefined;
      side.lot = { home, angle, x, y, u, span, near, far: near + wide, walk, dir, face, finish: Math.floor(12 * colour) };
      used.add(home);
      break;
    }
  }
}

/** A stretch of a mesh's colours, and what it is painted. */
type Stretch = [from: number, to: number, colour: Color];

/** The house on a side's lot in a style, with the path to its door. */
export function neighbourHouse({ at, dx, dy }: EdgeFrame, lot: Lot, style: StyleName): NeighbourHouse {
  const { home, x, y, angle, finish, walk } = lot;
  const groups = shellOf(home);
  const { trim, accent, ...palette } = FINISHES[style];
  const wall = palette.wall[finish % palette.wall.length]!;
  const roof = palette.roof[finish % palette.roof.length]!;
  const paints: Partial<Record<StyledMaterial, number>> = {
    "outer-wall": wall,
    "wall-top": wall,
    "inner-wall": wall,
    "roof-tile": roof,
    roof,
    fascia: trim,
    soffit: 0xece4cc,
    ceiling: 0xece4cc,
    glass: 0x425c6b,
    pane: 0x425c6b,
    frame: trim,
    door: accent,
    post: trim,
    railing: trim,
    terrace: 0xbcaa91,
    brick: 0x995846,
    wood: 0x885136,
    metal: 0x516069
  };
  const count = groups.reduce((n, g) => n + g.positions.length, 0);
  const positions = new Float32Array(count);
  const normals = new Float32Array(count);
  const colours = new Float32Array(count);
  const roofs: Stretch[] = [];
  const panes: Stretch[] = [];
  const paint = (from: number, to: number, colour: Color): void => {
    for (let i = from; i < to; i += 3) colour.toArray(colours, i);
  };
  let offset = 0;
  for (const g of groups) {
    const end = offset + g.positions.length;
    positions.set(g.positions, offset);
    normals.set(g.normals, offset);
    const colour = new Color(paints[g.material] ?? 0xbab3a4);
    paint(offset, end, colour);
    if (g.material === "roof-tile" || g.material === "roof") roofs.push([offset, end, colour]);
    if (g.material === "pane" || g.material === "glass") panes.push([offset, end, colour]);
    offset = end;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("color", new BufferAttribute(colours, 3));
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  mesh.name = home.name;
  mesh.position.set(x, y, 0.14);
  mesh.rotation.z = angle;
  mesh.castShadow = mesh.receiveShadow = true;
  function tint(stretches: readonly Stretch[], towards: ColorRepresentation): (level: number) => void {
    const target = new Color(towards);
    let previous = 0;
    return (level) => {
      if (level === previous) return;
      previous = level;
      for (const [from, to, colour] of stretches) paint(from, to, colour.clone().lerp(target, level));
      geometry.getAttribute("color").needsUpdate = true;
    };
  }
  const cover = tint(roofs, 0xe8eced);
  if (walk) {
    const centre = at((walk.from + walk.to) / 2, walk.d);
    const path = new Mesh(new BoxGeometry(walk.to - walk.from, 1.22, 0.08), new MeshStandardMaterial({ color: 0xc4b9a3, roughness: 0.94 }));
    path.position.set(centre.x - x, centre.y - y, -0.162).applyAxisAngle(new Vector3(0, 0, 1), -angle);
    path.rotation.z = Math.atan2(dy, dx) - angle;
    path.receiveShadow = true;
    mesh.add(path);
  }
  return { mesh, season: ({ snow }) => cover(snow), evening: tint(panes, finish % 2 ? 0xffcb85 : 0xffe3ac) };
}
