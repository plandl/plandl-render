// The trim inside the rooms: skirting, wall panels, cornices, the casings round doors and windows, and the plaster roses
// over hanging lamps. Also where each room's walls run, clear of its openings.
import { BoxGeometry, CylinderGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D } from "three";
import type { Matrix4 } from "three";
import type { RoomType } from "@plandl/core";
import { SLAB_THICKNESS, openingHeights, opensToCeiling, rectangle, subtractConvex } from "@plandl/core/geometry";
import { layoutLights, lightMaterials } from "./lighting.js";
import type { LightingUniforms } from "./lighting.js";
import { designs } from "./styles.js";
import type { DisposableGroup, PlacedRoom, Point, SitePlan, StyledModel, StyleName } from "./types.js";
import { uncovered, wallBacks, type WallArea } from "./wall-backs.js";

/** An opening in a wall run, from `a` to `b` along it, `sill` to `head` above the room's floor, mm. */
export interface WallHole {
  a: number;
  b: number;
  sill: number;
  head: number;
  /** Open up to the ceiling, with no lintel to carry a casing or a cornice. */
  fullHeight?: true;
  /** An attic's gable window, whose head slopes with the roof. */
  raked?: true;
  /** A window with curtains, which hang close in front of its trim. */
  curtained?: true;
}

/** A straight piece of a room's wall, mm: its face at `face`, the room on the `sign` side, from `start` to `end`. */
export interface WallRun {
  room: PlacedRoom;
  /** The storey of the model, lowest first, and the height of the room's floor. */
  storey: number;
  floor: number;
  /** It runs along Y, with its face at an X; else along X. */
  vertical: boolean;
  sign: number;
  face: number;
  start: number;
  end: number;
  holes: WallHole[];
}

/** Whether a room's walls are panelled up to the dado. */
function wallPanels(style: StyleName, type: RoomType | undefined): boolean {
  return (style === "art-deco" && type === "LIVING") || (style === "country" && (type === "LIVING" || type === "CIRCULATION"));
}

/**
 * The walls of every room, each as long as it runs straight on one face. The plan has a wall for each grid cell, so they
 * are joined before the openings are placed, among them the ones written from the room on the other side.
 */
export function wallRuns(plan: SitePlan, model: StyledModel): WallRun[] {
  const runs: WallRun[] = [];
  const panes = new Map(model.solids.filter((s) => s.kind === "window").map((s) => [s.id, s]));
  for (const room of plan.rooms) {
    const { minX, maxX, minY, maxY } = room.bounds;
    const storey = room.levelIndex ?? model.storeys.findIndex((l) => l.name === room.storey);
    const level = model.storeys[storey];
    if (!level || room.half) continue;
    // The panes' heights are the site's, so the floor they are measured from must be the one the trim stands on.
    const floor = room.floor ?? level.elevation;
    const heights = openingHeights(room.roomHeight ?? level.height);
    for (const [vertical, line, sign] of [
      [true, minX, 1],
      [true, maxX, -1],
      [false, minY, 1],
      [false, maxY, -1]
    ] as const) {
      const u = vertical ? "y" : "x",
        v = vertical ? "x" : "y";
      const along = (s: { storey?: string; prefix?: string; start: Point; end: Point }): boolean =>
        s.storey === room.storey && s.prefix === room.prefix && s.start[v] === line && s.end[v] === line;
      const walls = plan.walls.filter((w) => along(w) && w.rooms.includes(room.name)).sort((a, b) => a.start[u] - b.start[u]);
      const spans: Array<{ start: number; end: number; face: number }> = [];
      for (const w of walls) {
        const last = spans.at(-1);
        const face = line + sign * w.inside;
        if (last && last.end === w.start[u] && last.face === face) last.end = w.end[u];
        else spans.push({ start: w.start[u], end: w.end[u], face });
      }
      // How far the walls crossing at a run's end reach into it.
      const inset = (at: number): number => {
        const crossing = plan.walls.filter(
          (w) =>
            w.storey === room.storey &&
            w.start[u] === at &&
            w.end[u] === at &&
            Math.min(w.start[v], w.end[v]) <= line &&
            Math.max(w.start[v], w.end[v]) >= line
        );
        return Math.max(0, ...crossing.map((w) => w.inside));
      };
      for (const { start, end, face } of spans) {
        const openings = new Map<string, WallHole>();
        for (const o of plan.openings.filter(along)) {
          // A door set into a window shares its casing; the pane's own parts have the bars and sills between them.
          if (o.inWindow !== undefined) continue;
          const a = Math.min(o.start[u], o.end[u]),
            b = Math.max(o.start[u], o.end[u]);
          if (a >= end || b <= start) continue;
          const key = `${a}/${b}`;
          if (openings.has(key) && o.type === "WINDOW") continue;
          const id = `${o.prefix ?? ""}window@${o.location.line}`;
          const pane = o.type === "WINDOW" ? panes.get(id) : undefined;
          const upperPane = o.doors ? (panes.get(`${id}:over`) ?? pane) : pane;
          // Beside stairs and voids a wall can be left open whole.
          const fullHeight = o.type === "OPENING" && (o.edge !== undefined || opensToCeiling(plan, o) || heights.opening === heights.ceiling);
          const head = fullHeight ? heights.ceiling : o.type === "OPENING" ? heights.opening : heights.door;
          openings.set(key, {
            a,
            b,
            sill: pane && !o.doors ? pane.bottom - floor : 0,
            head: upperPane ? upperPane.top - floor : head,
            ...(upperPane?.surfaces ? { raked: true } : {}),
            ...(fullHeight ? { fullHeight } : {}),
            ...(o.curtains ? { curtained: true } : {})
          });
        }
        const holes = [...openings.values()].sort((a, b) => a.a - b.a);
        runs.push({ room, storey, floor, vertical, sign, face, start: start + inset(start), end: end - inset(end), holes });
      }
    }
  }
  return runs;
}

/** The furthest the trim round a window with curtains stands out from the wall, mm: the cloth hangs just clear of it (inhabited). */
export const BEHIND_CURTAINS = 51;

/** The furthest one strip of trim runs on past the end of the one it lies on, mm. */
const MOST_PAST = 3;
/** How far short of what is flat on the wall the lowest strip ends, mm: the one that runs on the most meets it. */
const SHORT = MOST_PAST;

type Finish = "panel" | "base" | "edge" | "frame" | "crown";

const FINISHES: Record<StyleName, Record<Finish, string>> = {
  modern: { panel: "#dac1a3", base: designs.modern.colors.lacquer!, edge: "#6d5340", frame: "#c29e78", crown: "#f8f5eb" },
  "art-deco": { panel: "#1c4947", base: "#132f31", edge: "#d7ab61", frame: "#143b3c", crown: "#f4e3c2" },
  country: { panel: "#a6b4a1", base: "#efe4cc", edge: "#647761", frame: "#faf0db", crown: "#fff2d8" }
};

/** Each step of a cornice: how far down from the ceiling it reaches, and out from the wall, mm. */
const CORNICES: Record<StyleName, ReadonlyArray<readonly [number, number]>> = {
  modern: [
    [43, 18],
    [19, 65]
  ],
  "art-deco": [
    [130, 22],
    [101, 42],
    [66, 76],
    [32, 113]
  ],
  country: [
    [108, 20],
    [86, 34],
    [64, 46],
    [48, 61],
    [32, 76],
    [20, 97]
  ]
};

/**
 * The trim of every room, one mesh for each storey, finish, and side of the cut (`userData.ceiling`: what goes with the
 * ceiling).
 */
export function interior(plan: SitePlan, model: StyledModel, style: StyleName, lighting: LightingUniforms): DisposableGroup {
  const group = new Group();
  const materials = new Map<Finish, MeshStandardMaterial>();
  const batches = new Map<string, { storey: number; ceiling: boolean; key: Finish; instances: Matrix4[] }>();
  const pose = new Object3D();
  const deco = style === "art-deco",
    country = style === "country";
  for (const [key, color] of Object.entries(FINISHES[style]) as Array<[Finish, string]>) {
    materials.set(key, new MeshStandardMaterial({ color, roughness: key === "base" && style === "modern" ? 0.45 : 0.6, metalness: key === "edge" && deco ? 0.44 : 0 }));
  }
  lightMaterials(materials, lighting);
  // The worktops, piece by piece: a dishwasher's cover and the strip behind a sink are pieces of their own.
  const tops: Array<{ storey: number; top: number; footprint: Point[] }> = [];
  for (const s of model.solids) {
    if (s.kind !== "furniture") continue;
    if (s.cornerUnit || (s.cutEnds && s.fitting === "CABINET")) {
      // Whole: its pieces meet at a slant, and cut one by one would leave slivers of a sill between them.
      tops.push({ storey: s.storey, top: s.top, footprint: s.footprint });
      continue;
    }
    for (const p of s.parts ?? []) {
      if (p.material === "stone" && p.footprint.length === 4) tops.push({ storey: s.storey, top: p.top, footprint: p.footprint });
    }
  }
  function box(storey: number, ceiling: boolean, key: Finish, x: number, y: number, z: number, w: number, d: number, h: number): void {
    if (Math.min(w, d, h) < 0.5) return;
    const id = `${storey}/${ceiling}/${key}`;
    let batch = batches.get(id);
    if (!batch) batches.set(id, (batch = { storey, ceiling, key, instances: [] }));
    pose.position.set(x / 1000, y / 1000, z / 1000);
    pose.scale.set(w / 1000, d / 1000, h / 1000);
    pose.updateMatrix();
    batch.instances.push(pose.matrix.clone());
  }
  const backsOn = wallBacks(model, style);
  for (const run of wallRuns(plan, model)) {
    const { room, storey, floor, vertical, sign, face, start, end, holes } = run;
    const { covered, boards } = backsOn(run);
    const height = (room.roomHeight ?? model.storeys[storey]!.height) - SLAB_THICKNESS;
    const paneled = wallPanels(style, room.roomType);
    const width = deco ? 78 : country ? 74 : 46;
    // A strip on the wall from `a` to `b` along it, `low` to `high` above the floor, `depth` out from its face. It ends
    // at the sides of a mirror and of what else is flat on the wall. Of strips laid on one another, each runs on `past`
    // the end of the one under it, so that at a corner where the wall stops their ends do not lie in one plane.
    function strip(key: Finish, a: number, b: number, low: number, high: number, depth: number, { ceiling = false, past = 0, back = past, whole = false }: { ceiling?: boolean; past?: number; back?: number; whole?: boolean } = {}): void {
      // Its back runs as far into the wall: over a window's head it shows from outside.
      const thick = depth + back;
      const across = face + (sign * (depth - back)) / 2;
      // One that is drawn `whole` or not at all keeps clear of them too.
      const clear = whole ? SHORT + 1 : past;
      const pieces = uncovered({ a: a - clear, b: b + clear, low, high }, covered);
      // How much farther a piece goes at its end `at`, up to the piece of the strip beyond it: at a mirror the higher one,
      // beside it, stops short, and the one below it goes on to that. Two as high as each other meet.
      const further = (piece: WallArea, at: number, beyond: "a" | "b"): number => {
        const next = pieces.filter((other) => other[beyond] === at && other.low < piece.high && other.high > piece.low);
        const most = Math.max(0, ...next.map((other) => other.high - other.low));
        return Math.sign(most - (piece.high - piece.low)) * (SHORT - past);
      };
      for (const piece of pieces) {
        if (whole && (piece.a > a - clear || piece.b < b + clear)) continue;
        const from = whole ? a : piece.a === a - past ? piece.a : piece.a - further(piece, piece.a, "b"),
          to = whole ? b : piece.b === b + past ? piece.b : piece.b + further(piece, piece.b, "a");
        if (to - from < 1) continue;
        const along = (from + to) / 2,
          length = to - from;
        box(
          storey,
          ceiling,
          key,
          vertical ? across : along,
          vertical ? along : across,
          floor + (piece.low + piece.high) / 2,
          vertical ? thick : length,
          vertical ? length : thick,
          piece.high - piece.low
        );
      }
    }
    // The cornice, with a thin gilt line in Art Deco. A room open to the roof has no flat ceiling to carry one.
    const vaulted = model.vaults?.some((v) => v.room === room.name) ?? false;
    function cornice(a: number, b: number): void {
      if (vaulted || b <= a) return;
      for (const [drop, depth] of CORNICES[style]) strip("crown", a, b, height - drop, height, depth, { ceiling: true, past: 1 });
      if (deco) strip("edge", a, b, height - 95, height - 86, 45, { ceiling: true, past: MOST_PAST });
    }
    function panels(a: number, b: number, cap = 840): void {
      if (b - a < 1) return;
      const skirting = deco ? 130 : country ? 112 : 76;
      strip("base", a, b, 1, skirting, 28);
      strip(deco ? "edge" : country ? "frame" : "base", a, b, skirting - 10, skirting + 3, 32, { past: 1 });
      if (!paneled || cap < skirting + 100) return;
      strip("panel", a, b, skirting, cap - 3, 13);
      strip("base", a, b, cap - 38, cap, 26, { past: 1 });
      strip(deco ? "edge" : "frame", a, b, cap - 10, cap + 6, 34, { past: MOST_PAST });
      const count = Math.max(1, Math.round((b - a) / (country ? 114 : deco ? 800 : 590)));
      const span = (b - a) / count;
      for (let i = 0; i < count; i += 1) {
        const x = a + i * span;
        if (deco && span > 240) {
          const l = x + 48,
            r = x + span - 48,
            lo = skirting + 58,
            hi = cap - 84;
          for (const z of [lo, hi]) strip("edge", l, r, z, z + 8, 17);
          for (const p of [l, r - 8]) strip("edge", p, p + 8, lo + 8, hi, 17);
        } else if (i) strip("edge", x - 2, x + 2, skirting + 4, cap - 38, 16, { whole: true });
      }
    }
    let cursor = start,
      crownStart = start;
    for (const { a, b, sill, head, fullHeight, raked, curtained } of holes) {
      if (raked) {
        panels(cursor, a);
        if (sill > 0) panels(a, b, Math.min(840, sill - 85));
        cursor = b;
        continue;
      }
      if (fullHeight) {
        cornice(crownStart, a);
        panels(cursor, a);
        crownStart = cursor = b;
        continue;
      }
      const left = Math.max(start, a - width),
        right = Math.min(end, b + width);
      panels(cursor, left);
      if (sill > 0) panels(left, right, Math.min(840, sill - 85));
      const low = sill ? Math.max(0, sill - 65) : 0;
      // The modern door casings are the leaves' lacquer.
      const casing = style === "modern" && !sill ? "base" : "frame";
      // It stands a little over the opening's edge, in no plane of a cupboard that ends there.
      strip(casing, left, a + 2, low, head, 35);
      strip(casing, b - 2, right, low, head, 35);
      strip(casing, left, right, head - 2, head + width, 36);
      if (sill) {
        // Where a worktop is level with the sill, the two would lie in one plane, so the sill is cut away over it.
        const depth = curtained ? BEHIND_CURTAINS : 68;
        const from = Math.min(face, face + sign * depth);
        let pieces = [vertical ? rectangle(from, left, from + depth, right) : rectangle(left, from, right, from + depth)];
        for (const top of tops) {
          if (top.storey !== storey || Math.abs(top.top - floor - sill) > 0.5) continue;
          pieces = pieces.flatMap((p) => subtractConvex(p, top.footprint));
          if (!pieces.length) break;
        }
        // It ends at what is flat on the wall, as the rest of the trim does, and stays behind a headboard that it would
        // stand a little out of.
        const cutBack = (a: number, b: number, from: number): void => {
          const near = face + sign * from,
            far = face + sign * depth;
          const [low, high] = [Math.min(near, far), Math.max(near, far)];
          const cut = vertical ? rectangle(low, a, high, b) : rectangle(a, low, b, high);
          pieces = pieces.flatMap((p) => subtractConvex(p, cut));
        };
        for (const c of covered) if (c.low < sill && c.high > low) cutBack(c.a - SHORT, c.b + SHORT, 0);
        for (const c of boards) if (c.low < sill && c.high >= sill && c.front > 35 && c.front < depth) cutBack(c.a, c.b, 35);
        for (const piece of pieces) {
          const xs = piece.map((p) => p.x),
            ys = piece.map((p) => p.y);
          const x0 = Math.min(...xs),
            x1 = Math.max(...xs),
            y0 = Math.min(...ys),
            y1 = Math.max(...ys);
          box(storey, false, "frame", (x0 + x1) / 2, (y0 + y1) / 2, floor + (low + sill) / 2, x1 - x0, y1 - y0, sill - low);
        }
      }
      if (deco || country) {
        const accent = deco ? "edge" : "base";
        strip(accent, left + 10, left + 19, low - 3, head + width - 10, 39, { past: 1, back: 3 });
        strip(accent, right - 19, right - 10, low - 3, head + width - 10, 39, { past: 1, back: 3 });
        strip(accent, left + 10, right - 10, head + width - 10, head + width, 41, { past: 1, back: 3 });
        strip("frame", left, right, head + width, head + width + 18, BEHIND_CURTAINS);
      }
      cursor = right;
    }
    cornice(crownStart, end);
    panels(cursor, end);
  }
  // A stepped plaster rose over each hanging lamp.
  if (deco || country) {
    for (const lamp of layoutLights(plan, model)) {
      if (lamp.vaulted || lamp.drop < 0.25) continue;
      const radius = lamp.radius * (deco ? 1.28 : 1.06);
      for (const [i, fraction] of [1, 0.88, 0.79, 0.55, 0.4].entries()) {
        const geometry = new CylinderGeometry(radius * fraction, radius * fraction, 0.009, deco ? 8 : 48);
        geometry.rotateX(Math.PI / 2);
        const mesh = new Mesh(geometry, materials.get(deco && i === 1 ? "edge" : "crown")!);
        mesh.position.set(lamp.point.x, lamp.point.y, lamp.ceiling - 0.004 - i * 0.0075);
        mesh.userData = { storey: lamp.storey, ceiling: true, fixture: true };
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
  }
  for (const { storey, ceiling, key, instances } of batches.values()) {
    const mesh = new InstancedMesh(new BoxGeometry(), materials.get(key)!, instances.length);
    instances.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.userData = { storey, ceiling };
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return Object.assign(group, {
    dispose(): void {
      group.removeFromParent();
      for (const mesh of group.children) {
        if (mesh instanceof InstancedMesh) mesh.dispose();
        if (mesh instanceof Mesh) mesh.geometry.dispose();
      }
      for (const material of materials.values()) material.dispose();
    }
  });
}
