// Chairs that pull out from their table and cupboards that open when they are clicked. Only what is drawn moves: the
// scene's solids, and so walking and what walkers bump into, stay as they are. The furniture stays in the merged meshes;
// the vertices of the piece that moves are rewritten in place.
import { Box3, Matrix4, Vector3 } from "three";
import type { BufferAttribute, Intersection, Material, Mesh, Object3D, Raycaster } from "three";
import type { SolidKind } from "../scene.js";
import type { Phase, Piece } from "./geometry.js";
import type { CabinetDoor, Point, StyledPart, StyledSolid } from "./types.js";

/** How much room PlanDL's checker asks for behind a table to sit down at it, mm (core's CHAIR_PULL_OUT). */
const CHAIR_PULL_OUT = 750;
/** How long a cupboard's front takes to swing and a chair to slide, ms. */
const SWING = 470;
const SLIDE = 390;

/** What stands in a chair's way, at its height. */
const BLOCKS: ReadonlySet<SolidKind> = new Set<SolidKind>(["wall", "post", "furniture", "door", "window", "railing", "curtain", "stair"]);

/** Whether two convex outlines overlap: angled walls and turned furniture too. Sharing an edge is not overlapping. */
function overlap(a: readonly Point[], b: readonly Point[]): boolean {
  for (const outline of [a, b]) {
    let p = outline.at(-1)!;
    for (const q of outline) {
      const nx = q.y - p.y,
        ny = p.x - q.x;
      p = q;
      if (!nx && !ny) continue;
      const project = (v: Point): number => nx * v.x + ny * v.y;
      const as = a.map(project),
        bs = b.map(project);
      if (Math.max(...as) <= Math.min(...bs) || Math.max(...bs) <= Math.min(...as)) return false;
    }
  }
  return true;
}

const moved = (points: readonly Point[], x: number, y: number): Point[] => points.map((p) => ({ x: p.x + x, y: p.y + y }));
/** The id of the table, desk or island a chair stands at. */
const tableOf = (chair: Solid): string => chair.id.split(":chair:")[0]!;

/** What chairs are moved by: a solid's outline and heights. */
type Solid = Pick<StyledSolid, "id" | "kind" | "footprint" | "bottom" | "top">;

/** Which way a chair is pulled out, a unit vector; how far it goes, mm; and how far it would with nothing behind it. */
export interface ChairTravel {
  dx: number;
  dy: number;
  distance: number;
  aim: number;
}

/** How far a chair can be pulled out among `obstacles`. A chair's first edge is the one at the table. */
export function chairTravel(chair: Solid, obstacles: readonly Solid[]): ChairTravel {
  const [a, b, , d] = chair.footprint as [Point, Point, Point, Point];
  const depth = Math.hypot(d.x - a.x, d.y - a.y);
  const dx = (d.x - a.x) / depth,
    dy = (d.y - a.y) / depth;
  const table = tableOf(chair);
  const blocks = obstacles.filter(
    (o) =>
      o.id !== chair.id &&
      o.id !== table &&
      BLOCKS.has(o.kind) &&
      o.bottom < chair.top - 3 &&
      o.top > chair.bottom + 10 &&
      o.footprint.length >= 3 &&
      !/:(?:rug|mat)$/.test(o.id)
  );
  // The room asked for is behind the table, and part of the chair is there already.
  const out = (p: Point): number => p.x * dx + p.y * dy;
  const parent = obstacles.find((o) => o.id === table);
  const under = parent ? Math.max(...parent.footprint.map(out)) - out(a) : 100;
  const aim = Math.max(300, CHAIR_PULL_OUT - depth + Math.max(0, Math.min(depth, under)));
  // All the way there is tried, not only where it ends.
  const clear = (n: number): boolean => {
    const swept = [a, b, ...moved(chair.footprint.slice(2), n * dx, n * dy)];
    return !blocks.some((o) => overlap(swept, o.footprint));
  };
  if (clear(aim)) return { dx, dy, distance: aim, aim };
  let lo = 0,
    hi = aim;
  while (hi - lo > 1) {
    const mid = (lo + hi) / 2;
    if (clear(mid)) lo = mid;
    else hi = mid;
  }
  return { dx, dy, distance: Math.max(0, Math.floor(lo) - 5), aim };
}

/** What is drawn, as furniture-motion needs it: the look's meshes (geometry.ts, look.ts). */
export interface MotionView {
  readonly model: { readonly solids: readonly StyledSolid[] };
  readonly buckets: Iterable<{ readonly mesh: Mesh; readonly phase: Phase; readonly pieces: readonly Piece[] }>;
  /** The material of a mesh that is cut away, which cannot be clicked. */
  readonly ghost: Material;
}

type Key = "position" | "normal";
const KEYS: readonly Key[] = ["position", "normal"];

/** The values of one piece in a mesh, from `start` to `end`, and what they are at rest. */
interface Range {
  mesh: Mesh;
  start: number;
  end: number;
  item: MovingItem;
  rest: Record<Key, Float32Array>;
}

/** A chair, or a cupboard's front with all that is on it. */
export interface MovingItem {
  readonly key: string;
  readonly solid: StyledSolid;
  /** A cupboard's front's hinge; a chair has none. */
  readonly door: CabinetDoor | undefined;
  readonly bounds: Box3;
  readonly ranges: Range[];
  /** Where a chair goes, mm. */
  x: number;
  y: number;
  /** How far out it is, 0 to 1, and where it is going. */
  amount: number;
  target: 0 | 1;
  /** While it moves: from where, and since when, as performance.now() has it. */
  from: number;
  start: number | undefined;
}

/** What the pointer is over, and what a click on it does. */
export interface FurnitureHit {
  /** From the camera, metres. */
  distance: number;
  /** What a click does, for a tooltip: "Open cabinet". */
  label: string;
  /** Moves it, at once with `instant` (reduced motion). `animate` then has to be called until it says it is done. */
  click(instant: boolean): void;
}

export interface FurnitureMotion {
  readonly items: ReadonlyMap<string, MovingItem>;
  /** The nearest chair or cupboard front the ray points at. Whether something else stands in front is the caller's to tell. */
  pick(ray: Raycaster): FurnitureHit | undefined;
  /** Moves what is moving to where it is at `now`, as performance.now() has it. False once all of it has arrived. */
  animate(now: number): boolean;
  /** A part of a solid where it stands now, for the shadows of the lamps. */
  transform(solid: StyledSolid, part: StyledPart): StyledPart;
}

const keyOf = (solid: StyledSolid, door: CabinetDoor | undefined): string => (door ? [solid.id, door.hinge.x, door.hinge.y].join(":") : solid.id);

/** Where an item stands `amount` of the way out, metres. */
function pose(item: MovingItem, amount: number): Matrix4 {
  if (!item.door) return new Matrix4().makeTranslation((item.x * amount) / 1000, (item.y * amount) / 1000, 0);
  const { x, y } = item.door.hinge;
  return new Matrix4()
    .makeTranslation(x / 1000, y / 1000, 0)
    .multiply(new Matrix4().makeRotationZ(amount * item.door.angle))
    .multiply(new Matrix4().makeTranslation(-x / 1000, -y / 1000, 0));
}

/** Writes an item's vertices where it stands, always from where they are at rest, so nothing drifts, and uploads only them. */
function apply(item: MovingItem): void {
  const matrix = pose(item, item.amount),
    v = new Vector3();
  item.bounds.makeEmpty();
  for (const { mesh, start, end, rest } of item.ranges) {
    const { geometry } = mesh;
    for (const key of KEYS) {
      const attribute = geometry.getAttribute(key) as BufferAttribute;
      for (let i = start; i < end; i += 3) {
        v.fromArray(rest[key], i - start);
        if (key === "position") {
          v.applyMatrix4(matrix);
          item.bounds.expandByPoint(v);
        } else v.transformDirection(matrix);
        v.toArray(attribute.array, i);
      }
      attribute.addUpdateRange(start, end - start);
      attribute.needsUpdate = true;
    }
    geometry.boundingSphere = null;
    geometry.boundingBox = null;
  }
}

/**
 * Finds the chairs and cupboard fronts in what is drawn. Made again whenever the meshes are; with the motion before it as
 * `previous`, what was pulled out or open still is, in another style too.
 */
export function furnitureMotion(view: MotionView, previous?: FurnitureMotion): FurnitureMotion {
  const items = new Map<string, MovingItem>();
  const ranges = new Map<Object3D, Range[]>();
  for (const { mesh, pieces, phase } of view.buckets) {
    if (phase !== "furnish") continue;
    const attributes = mesh.geometry.attributes;
    for (const [i, { start, part, solid }] of pieces.entries()) {
      const door = part && "cabinetDoor" in part ? part.cabinetDoor : undefined;
      if (!door && (!solid.id.includes(":chair:") || solid.footprint.length !== 4)) continue;
      const end = pieces[i + 1]?.start ?? attributes["position"]!.array.length;
      if (start >= end) continue;
      const key = keyOf(solid, door);
      let item = items.get(key);
      if (!item) {
        const old = previous?.items.get(key);
        const target = old?.target ?? 0;
        item = {
          key,
          solid,
          door,
          bounds: new Box3(),
          ranges: [],
          x: old?.x ?? 0,
          y: old?.y ?? 0,
          amount: target,
          target,
          from: target,
          start: undefined
        };
        items.set(key, item);
      }
      const rest = (name: Key): Float32Array => (attributes[name]!.array as Float32Array).slice(start, end);
      const range: Range = { mesh, start, end, item, rest: { position: rest("position"), normal: rest("normal") } };
      item.ranges.push(range);
      item.bounds.union(new Box3().setFromArray(range.rest.position));
      const others = ranges.get(mesh);
      if (others) others.push(range);
      else ranges.set(mesh, [range]);
    }
  }
  for (const item of items.values()) if (item.amount) apply(item);

  function toggle(item: MovingItem, instant: boolean): void {
    if (!item.door && !item.target && item.amount === 0) {
      // Other chairs stand in its way where they are now.
      const solids = view.model.solids.map((s) => {
        const chair = items.get(s.id);
        return chair ? { ...s, footprint: moved(s.footprint, chair.x * chair.target, chair.y * chair.target) } : s;
      });
      const { dx, dy, distance } = chairTravel(item.solid, solids);
      item.x = dx * distance;
      item.y = dy * distance;
      if (!distance) return;
    }
    item.target = item.target ? 0 : 1;
    item.from = item.amount;
    item.start = performance.now() - (instant ? 1000 : 0);
  }

  const itemAt = (hit: Intersection): MovingItem | undefined => {
    const i = hit.faceIndex! * 9;
    return ranges.get(hit.object)?.find((range) => i >= range.start && i < range.end)?.item;
  };

  return {
    items,
    pick(ray) {
      const meshes = new Set<Mesh>();
      for (const item of items.values()) {
        if (!ray.ray.intersectsBox(item.bounds)) continue;
        for (const { mesh } of item.ranges) if (mesh.visible && mesh.material !== view.ghost) meshes.add(mesh);
      }
      if (!meshes.size) return undefined;
      for (const hit of ray.intersectObjects([...meshes], false)) {
        const item = itemAt(hit);
        if (!item) continue;
        const label = item.door ? (item.target ? "Close cabinet" : "Open cabinet") : item.target ? "Push chair in" : "Pull chair out";
        return { distance: hit.distance, label, click: (instant) => toggle(item, instant) };
      }
      return undefined;
    },
    animate(now) {
      let active = false;
      for (const item of items.values()) {
        if (item.start === undefined) continue;
        const t = Math.min(1, Math.max(0, (now - item.start) / (item.door ? SWING : SLIDE)));
        item.amount = item.from + (item.target - item.from) * t * t * (3 - 2 * t);
        apply(item);
        if (t < 1) active = true;
        else item.start = undefined;
      }
      return active;
    },
    transform(solid, part) {
      const item = items.get(keyOf(solid, part.cabinetDoor));
      if (!item?.amount) return part;
      const matrix = pose(item, item.amount);
      return {
        ...part,
        footprint: part.footprint.map((p) => {
          const { x, y } = new Vector3(p.x / 1000, p.y / 1000, 0).applyMatrix4(matrix);
          return { x: x * 1000, y: y * 1000 };
        })
      };
    }
  };
}
