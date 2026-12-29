// Living rooms open to a pitched roof: the sloped ceiling under it in place of the flat one, the walls carried up to
// it, and windows in the gable over the windows below. All in plan millimetres.
import { anticlockwise, area, clipConvex, spaceOutline, subtractConvex } from "@plandl/core/geometry";
import type { CoverGrid } from "../season.js";
import type {
  GableWindow,
  PlacedOpening,
  PlacedRoom,
  Point,
  SitePlan,
  StyledMaterial,
  StyledModel,
  StyledSolid,
  StyledSurface,
  Vault
} from "./types.js";

type Axis = "x" | "y";
type Corner = [x: number, y: number, z: number];
interface Point3 extends Point {
  z: number;
}
type Triangle = [Point3, Point3, Point3];

/** A plane over an outline: its height at a point. */
interface Slope {
  outline: Point[];
  height(p: Point): number;
}
interface Patch extends Slope {
  room: string;
  attic?: true;
}

/**
 * An upright face in the plane of a wall. Its outline is drawn as points of (distance along the axis `u`, height), and
 * `point` stands them up, `depth` off the plane. Windows are cut out of `pieces`; `profile` stays whole.
 */
interface Panel {
  u: Axis;
  line: number;
  point(p: Point, depth?: number): Corner;
  profile: Point[];
  pieces: Point[][];
}

type Layer = "gable" | "lining" | "ceiling" | "pane" | "frame";
type Buffers = Record<Layer, number[]>;

const LAYER_MATERIALS: ReadonlyArray<[Layer, StyledMaterial]> = [
  ["gable", "outer-wall"],
  ["lining", "inner-wall"],
  ["ceiling", "ceiling"],
  ["pane", "pane"],
  ["frame", "frame"]
];

/** How far the ceiling hangs under the roof's underside. */
const LINING_DEPTH = 85;
/** The widest pane, mm. */
const NARROW = 1550;

const other = (u: Axis): Axis => (u === "x" ? "y" : "x");
const pointOn = (u: Axis, along: number, across: number): Point => (u === "x" ? { x: along, y: across } : { x: across, y: along });

// The slopes are read from the roof's own triangles, hips and valleys and all, rather than fitted to the house's outline.
function triangles({ positions }: StyledSurface): Triangle[] {
  const corner = (i: number): Point3 => ({ x: positions[i]!, y: positions[i + 1]!, z: positions[i + 2]! });
  const out: Triangle[] = [];
  for (let i = 0; i < positions.length; i += 9) out.push([corner(i), corner(i + 3), corner(i + 6)]);
  return out;
}

/** The plane of a triangle, `depth` under it. */
function plane(triangle: Triangle, depth = LINING_DEPTH): Slope | undefined {
  const [a, b, c] = triangle;
  const x = b.x - a.x,
    y = b.y - a.y,
    u = c.x - a.x,
    v = c.y - a.y;
  const det = x * v - y * u;
  if (Math.abs(det) < 1) return undefined;
  const dx = ((b.z - a.z) * v - (c.z - a.z) * y) / det;
  const dy = ((c.z - a.z) * x - (b.z - a.z) * u) / det;
  return { outline: anticlockwise(triangle), height: (p) => a.z + dx * (p.x - a.x) + dy * (p.y - a.y) - depth };
}

function contains(polygon: readonly Point[], p: Point): boolean {
  return polygon.every((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= -0.01;
  });
}

/** The plane of a room's sloped ceiling over a point, if it has one there. */
export function vaultPatch(vaults: readonly Vault[] | undefined, room: string, p: Point): Vault | undefined {
  return vaults?.find((v) => v.room === room && contains(v.outline, p));
}

const heightAt = (vault: Vault, p: Point): number => vault.z + vault.dx * (p.x - vault.x) + vault.dy * (p.y - vault.y);

/** The height of a room's sloped ceiling over a point, mm. */
export function vaultHeight(vaults: readonly Vault[] | undefined, room: string, p: Point): number | undefined {
  const patch = vaultPatch(vaults, room, p);
  return patch && heightAt(patch, p);
}

/**
 * Raises the cover grid over the rooms open to the roof. The grid has one height for a whole roof, its lowest, which
 * here is inside the room; in these cells it becomes the roof's real underside, so rain and snow stay above the ceiling.
 */
export function shelterVaults(grid: CoverGrid, vaults: readonly Vault[] | undefined): void {
  if (!vaults?.length) return;
  const { minX, minY, sizeX, sizeY, width, height, data } = grid;
  const cellX = (1000 * sizeX) / width,
    cellY = (1000 * sizeY) / height;
  const x0 = 1000 * minX,
    y0 = 1000 * minY;
  for (const patch of vaults) {
    const xs = patch.outline.map((p) => p.x),
      ys = patch.outline.map((p) => p.y);
    const i0 = Math.max(0, Math.floor((Math.min(...xs) - x0) / cellX)),
      i1 = Math.min(width - 1, Math.floor((Math.max(...xs) - x0) / cellX));
    const j0 = Math.max(0, Math.floor((Math.min(...ys) - y0) / cellY)),
      j1 = Math.min(height - 1, Math.floor((Math.max(...ys) - y0) / cellY));
    for (let j = j0; j <= j1; j += 1) {
      const y = y0 + (j + 0.5) * cellY;
      for (let i = i0; i <= i1; i += 1) {
        const p = { x: x0 + (i + 0.5) * cellX, y };
        if (!contains(patch.outline, p)) continue;
        const index = j * width + i;
        data[index] = Math.max(data[index]!, (heightAt(patch, p) + LINING_DEPTH) / 1000);
      }
    }
  }
}

function cut(pieces: Point[][], hole: Point[]): Point[][] {
  return pieces.flatMap((piece) => (area(clipConvex(piece, hole)) > 0.01 ? subtractConvex(piece, hole).filter((p) => area(p) > 0.01) : [piece]));
}

/** A convex face as triangles from its first corner, seen from both sides if `both`. */
function fan(buffer: number[], points: readonly Corner[], both = false): void {
  for (let i = 1; i + 1 < points.length; i += 1) {
    buffer.push(...points[0]!, ...points[i]!, ...points[i + 1]!);
    if (both) buffer.push(...points[0]!, ...points[i + 1]!, ...points[i]!);
  }
}

function panel(u: Axis, line: number, points: readonly Point[]): Panel {
  const profile = anticlockwise(points);
  return { u, line, point: ({ x, y }, depth = 0) => (u === "x" ? [x, line + depth, y] : [line + depth, x, y]), profile, pieces: [profile] };
}

/** The top of an outline at a distance along it. */
function levelAt(polygon: readonly Point[], x: number): number {
  let height = -Infinity;
  for (const [i, a] of polygon.entries()) {
    const b = polygon[(i + 1) % polygon.length]!;
    if (x < Math.min(a.x, b.x) || x > Math.max(a.x, b.x) || a.x === b.x) continue;
    height = Math.max(height, a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x));
  }
  return height;
}

/** Glazes the gable over a window: the same holes cut in the outer wall and in the lining, with their reveals, frames and panes. */
function gableLights(
  opening: PlacedOpening,
  outer: readonly Panel[],
  inner: readonly Panel[],
  eave: number,
  buffers: Buffers,
  windows: GableWindow[]
): void {
  const u: Axis = opening.start.x === opening.end.x ? "y" : "x",
    v = other(u);
  const sign = opening.side === "BOTTOM" || opening.side === "LEFT" ? -1 : 1;
  const depth = opening.faces.outside;
  const line = opening.start[v],
    face = line + sign * depth;
  const front = outer.filter((g) => g.u === u && Math.abs(g.line - face) < 1);
  const back = inner.filter((g) => g.u === u && Math.abs(g.line - line) < 1);
  if (!front.length || !back.length) return;
  const x0 = Math.min(opening.start[u], opening.end[u]),
    x1 = Math.max(opening.start[u], opening.end[u]);
  const sill = eave + 60,
    low = sill + (x1 - x0 <= NARROW ? 155 : 300);
  const head = (x: number): number => Math.min(...[front, back].map((panels) => Math.max(...panels.map((g) => levelAt(g.profile, x))))) - 140;
  // A bar stands at each peak, so every pane has a straight sloping head.
  const peaks = front.flatMap((g) => g.profile.map((p) => p.x)).filter((x) => x > x0 + 1 && x < x1 - 1);
  const cuts = [x0, x1, ...peaks].sort((a, b) => a - b);
  // A narrow window under the ridge has one pane with a pointed head instead.
  const peak = cuts[1]!;
  const ends = [head(x0 + 12), head(x1 - 12)];
  const peaked =
    cuts.length === 3 &&
    x1 - x0 <= NARROW &&
    head(peak) - sill <= NARROW &&
    peak - x0 > 100 &&
    x1 - peak > 100 &&
    head(peak) > Math.max(...ends) &&
    Math.min(...ends) >= sill + 300;
  if (peaked) cuts.splice(1, 1);
  const project = (p: Point, d: number): Corner => back[0]!.point(p, d * sign);
  for (let j = 1; j < cuts.length; j += 1) {
    const from = cuts[j - 1]!,
      length = cuts[j]! - from;
    const count = Math.ceil(length / NARROW);
    for (let k = 0; k < count; k += 1) {
      let a = from + (length * k) / count + 12,
        b = from + (length * (k + 1)) / count - 12;
      const za = head(a),
        zb = head(b);
      if (!Number.isFinite(za + zb) || Math.max(za, zb) < low) continue;
      if (za < low) a += ((b - a) * (low - za)) / (zb - za);
      if (zb < low) b -= ((b - a) * (low - zb)) / (za - zb);
      if (b - a < 380 || Math.max(head(a), head(b), head((a + b) / 2)) <= sill + 300) continue;
      // None where a roof over part of the house, or a step in the wall, breaks into it.
      if (Array.from({ length: 5 }, (_, i) => head(a + ((b - a) * i) / 4)).some((z) => z < low - 1)) continue;
      const outline = (d: number): Point[] => [
        { x: a + d, y: sill + d },
        { x: b - d, y: sill + d },
        { x: b - d, y: head(b - d) - d },
        ...(peaked ? [{ x: peak, y: head(peak) - d }] : []),
        { x: a + d, y: head(a + d) - d }
      ];
      const hole = outline(0),
        glass = outline(54);
      for (const g of [...front, ...back]) g.pieces = cut(g.pieces, hole);
      const mid = depth * 0.48;
      for (let i = 0; i < hole.length; i += 1) {
        const next = (i + 1) % hole.length;
        const h = hole[i]!,
          t = hole[next]!,
          r = glass[i]!,
          s = glass[next]!;
        fan(buffers.lining, [project(h, 0), project(t, 0), project(t, depth), project(h, depth)], true);
        for (const d of [mid - 32, mid + 32])
          fan(
            buffers.frame,
            [h, t, s, r].map((p) => project(p, d)),
            true
          );
        fan(buffers.frame, [project(r, mid - 32), project(s, mid - 32), project(s, mid + 32), project(r, mid + 32)], true);
      }
      fan(
        buffers.pane,
        glass.map((p) => project(p, mid)),
        true
      );
      windows.push({ room: opening.room, base: sill, top: Math.max(...hole.map((p) => p.y)), width: b - a, centre: pointOn(u, (a + b) / 2, line) });
    }
  }
}

/** Opens `rooms` to a roof over them: the roof with their ceiling and gable in it, and the outlines to cut from the flat ceiling. */
function addVault(
  roof: StyledSolid,
  rooms: readonly PlacedRoom[],
  plan: SitePlan,
  model: StyledModel,
  vaults: Vault[],
  windows: GableWindow[]
): { regions: Point[][]; solid: StyledSolid } | undefined {
  const roofSurfaces = roof.surfaces ?? [];
  const slopes = roofSurfaces
    .filter((f) => f.material === "soffit")
    .flatMap(triangles)
    .map((triangle) => plane(triangle))
    .filter((slope) => slope !== undefined);
  const front: Panel[] = [],
    back: Panel[] = [];
  const patches: Patch[] = [];
  const regions: Point[][] = [];
  const buffers: Buffers = { ceiling: [], lining: [], frame: [], pane: [], gable: [] };
  for (const face of roofSurfaces.filter((f) => f.material === "outer-wall")) {
    for (const triangle of triangles(face)) {
      const [first] = triangle;
      const u: Axis | undefined = triangle.every((p) => p.y === first.y) ? "x" : triangle.every((p) => p.x === first.x) ? "y" : undefined;
      if (u)
        front.push(
          panel(
            u,
            first[other(u)],
            triangle.map((p) => ({ x: p[u], y: p.z }))
          )
        );
      else
        fan(
          buffers.gable,
          triangle.map((p): Corner => [p.x, p.y, p.z])
        );
    }
  }
  if (!front.length) return undefined;
  const level = model.storeys[roof.storey]!;
  const eave = (rooms[0]!.floor ?? level.elevation) + (rooms[0]!.roomHeight ?? level.height);
  for (const room of rooms) {
    const polygon = anticlockwise(spaceOutline(room));
    const faces: Patch[] = [];
    for (const slope of slopes) {
      const outline = clipConvex(polygon, slope.outline);
      if (area(outline) > 1) faces.push({ room: room.name, outline: anticlockwise(outline), height: slope.height });
    }
    // A roof over only part of the room leaves it its flat ceiling.
    if (Math.abs(faces.reduce((sum, f) => sum + area(f.outline), 0) - area(polygon)) > 5) continue;
    patches.push(...faces);
    regions.push(polygon);
    for (const { outline, height } of faces) {
      fan(buffers.ceiling, outline.map((p): Corner => [p.x, p.y, height(p)]).reverse());
      for (const [i, a] of outline.entries()) {
        const b = outline[(i + 1) % outline.length]!;
        const along = polygon.some((p, j) => {
          const q = polygon[(j + 1) % polygon.length]!;
          const on = (r: Point): boolean => Math.abs((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) < 1;
          return on(a) && on(b);
        });
        if (!along || Math.hypot(a.x - b.x, a.y - b.y) < 0.1) continue;
        const u: Axis = Math.abs(a.x - b.x) < 0.01 ? "y" : "x",
          v = other(u);
        if (Math.abs(a[v] - b[v]) > 0.01) {
          fan(
            buffers.lining,
            [
              [a.x, a.y, eave - 2],
              [b.x, b.y, eave - 2],
              [b.x, b.y, height(b)],
              [a.x, a.y, height(a)]
            ],
            true
          );
          continue;
        }
        // Only where the plan has a wall: rooms merged into one have none between them.
        for (const w of plan.walls) {
          if (!w.rooms.includes(room.name) || Math.abs(w.start[v] - a[v]) > 0.01 || Math.abs(w.end[v] - a[v]) > 0.01) continue;
          const l = Math.max(Math.min(a[u], b[u]), Math.min(w.start[u], w.end[u]));
          const r = Math.min(Math.max(a[u], b[u]), Math.max(w.start[u], w.end[u]));
          if (r - l < 0.01) continue;
          const z = (x: number): number => height(pointOn(u, x, a[v]));
          back.push(
            panel(u, a[v], [
              { x: l, y: eave - 2 },
              { x: r, y: eave - 2 },
              { x: r, y: z(r) },
              { x: l, y: z(l) }
            ])
          );
        }
      }
    }
  }
  if (!patches.length) return undefined;
  const names = new Set(patches.map((p) => p.room));
  for (const o of plan.openings) if (o.type === "WINDOW" && names.has(o.room)) gableLights(o, front, back, eave, buffers, windows);
  for (const [panels, buffer] of [
    [front, buffers.gable],
    [back, buffers.lining]
  ] as const) {
    for (const g of panels)
      for (const piece of g.pieces)
        fan(
          buffer,
          piece.map((p) => g.point(p)),
          true
        );
  }
  vaults.push(...patches.map(vaultOf));
  const surfaces = roofSurfaces.filter((f) => f.material !== "outer-wall");
  for (const [layer, material] of LAYER_MATERIALS) if (buffers[layer].length) surfaces.push({ material, positions: buffers[layer], vault: true });
  return { regions, solid: { ...roof, surfaces } };
}

/** A patch as the model keeps it: numbers, not functions, so it can be copied to a worker. */
function vaultOf({ room, outline, height, attic }: Patch): Vault {
  const { x, y } = outline[0]!;
  const z = height({ x, y });
  return { room, ...(attic ? { attic } : {}), outline, x, y, z, dx: height({ x: x + 1, y }) - z, dy: height({ x, y: y + 1 }) - z };
}

/**
 * An attic's roof as it is drawn: its underside plastered inside the rooms and boarded outside them, cut at their walls
 * so the two never lie in one plane. The whole underside stays in `surfaces` for what is asked of the roof.
 */
function atticSurfaces(surfaces: readonly StyledSurface[], rooms: ReadonlyArray<{ room: string; polygon: Point[] }>, vaults: Vault[]): StyledSurface[] {
  return surfaces.flatMap((face): StyledSurface[] => {
    if (face.material !== "soffit") return [face];
    const ceiling: number[] = [],
      eaves: number[] = [],
      uvs: number[] = [];
    for (const [index, triangle] of triangles(face).entries()) {
      const slope = plane(triangle, 0);
      if (!slope) continue;
      const corners = (outline: readonly Point[]): Corner[] =>
        anticlockwise(outline)
          .reverse()
          .map((p): Corner => [p.x, p.y, slope.height(p)]);
      let exposed = [slope.outline];
      for (const { room, polygon } of rooms) {
        const outline = clipConvex(slope.outline, polygon);
        if (area(outline) < 0.01) continue;
        vaults.push(vaultOf({ room, outline, height: slope.height, attic: true }));
        fan(ceiling, corners(outline));
        exposed = cut(exposed, polygon);
      }
      // The boards keep their grain where they are cut.
      const grain = face.uvs && [0, 1].map((axis) => plane(triangle.map((p, i) => ({ ...p, z: face.uvs![index * 6 + i * 2 + axis]! })) as Triangle, 0)!);
      for (const part of exposed) {
        const points = corners(part);
        fan(eaves, points);
        if (!grain) continue;
        const at = points.map(([x, y]) => grain.map((g) => g.height({ x, y })));
        for (let i = 1; i + 1 < at.length; i += 1) uvs.push(...at[0]!, ...at[i]!, ...at[i + 1]!);
      }
    }
    if (!ceiling.length) return [face];
    const drawn: StyledSurface[] = [{ material: "ceiling", positions: ceiling, vault: true }];
    if (eaves.length) drawn.push({ ...face, positions: eaves, ...(face.uvs ? { uvs } : {}) });
    return drawn;
  });
}

/**
 * The model with the living rooms of single-storey buildings opened to a gabled roof over them, and the rooms merged
 * with them, and with attics plastered under their roof. The same model when there are none. The plan and what a walker bumps into stay as they are.
 */
export function vaultedRooms(model: StyledModel, plan: SitePlan): StyledModel {
  const vaults: Vault[] = [];
  const windows: GableWindow[] = [];
  const replace = new Map<StyledSolid, StyledSolid>();
  const cuts: Array<{ prefix: string; storey: number; regions: Point[][] }> = [];
  const buildings = plan.plans?.length ? plan.plans.map((placed) => ({ plan: placed.plan, prefix: `${placed.name}/` })) : [{ plan, prefix: "" }];
  for (const { plan: p, prefix } of buildings) {
    const attic = p.roofs?.find((r) => r.kneeWall !== undefined);
    if (attic) {
      // PlanDL has cut the attic's walls to the roof already.
      const indoor = (q: SitePlan): PlacedRoom[] => [...q.rooms, ...(q.voids ?? []), ...(q.stairs ?? []).filter((s) => !s.stair?.outside)];
      const names = new Set(
        indoor(p)
          .filter((r) => r.storey === attic.storey)
          .map((r) => prefix + r.name)
      );
      const inside = indoor(plan)
        .filter((r) => names.has(r.name))
        .map((r) => ({ polygon: spaceOutline(r), room: r.name, level: r.levelIndex ?? model.storeys.findIndex((s) => s.name === r.storey) }));
      for (const roof of model.solids) {
        if (!roof.surfaces || !roof.id.startsWith(`${prefix}roof:`)) continue;
        const rooms = inside.filter((r) => r.level === roof.storey);
        if (rooms.length) replace.set(roof, { ...roof, displaySurfaces: atticSurfaces(roof.surfaces, rooms, vaults) });
      }
      continue;
    }
    if ((p.storeys?.length ?? 1) > 1 || !p.roofs?.some((r) => r.type === "GABLE" || r.gables?.length)) continue;
    const inside = plan.rooms.filter((r) => (r.prefix ?? "") === prefix);
    const living = inside.filter((r) => r.roomType === "LIVING");
    const rooms = inside.filter((r) => living.some((l) => l === r || l.merge?.some((name) => prefix + name === r.name)));
    if (!rooms.length) continue;
    for (const roof of model.solids) {
      if (!roof.id.startsWith(`${prefix}roof:`) || !roof.ceiling || !roof.surfaces) continue;
      const vault = addVault(roof, rooms, plan, model, vaults, windows);
      if (!vault) continue;
      replace.set(roof, vault.solid);
      cuts.push({ prefix, storey: roof.storey, regions: vault.regions });
    }
  }
  if (!replace.size) return model;
  const solids = model.solids.flatMap((s): StyledSolid[] => {
    const replaced = replace.get(s);
    if (replaced) return [replaced];
    if (!s.ceiling || s.kind !== "roof" || s.surfaces) return [s];
    const opened = cuts.find((c) => s.storey === c.storey && s.id.startsWith(`${c.prefix}slab:`));
    if (!opened) return [s];
    // The strips over the walls stay. Their edges that now show indoors, and those of the ceiling left, are plastered.
    const overWall = s.id.includes(":over:");
    const pieces = overWall ? [s.footprint] : opened.regions.reduce<Point[][]>((left, region) => cut(left, region), [anticlockwise(s.footprint)]);
    return pieces.map((footprint, i) => {
      const lined: Point[] = [];
      for (const [j, a] of footprint.entries()) {
        const b = footprint[(j + 1) % footprint.length]!;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (opened.regions.some((region) => contains(region, mid))) lined.push(mid);
      }
      return {
        ...s,
        footprint,
        id: i ? `${s.id}:flat:${i}` : s.id,
        // The strips are 1 mm thinner than the ceiling beside them. With it gone, daylight would show through the seam.
        ...(lined.length && overWall ? { bottom: s.bottom - 1, top: s.top + 1 } : {}),
        ...(lined.length ? { lined, lining: "inner-wall" as const, finish: "inner-wall" as const } : {})
      };
    });
  });
  return { ...model, solids, vaults, gableWindows: windows };
}
