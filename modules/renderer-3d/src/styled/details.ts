// The outside of a building's windows and doors: where each window stands in its wall, the casing and sill round it, the
// front doors, and the band along the top of each outer wall.
import { BoxGeometry, InstancedMesh, Matrix4, Vector3 } from "three";
import type { Material } from "three";
import { openingInward } from "@plandl/core/geometry";
import type { PlacedOpening, PlacedWall, Point, SitePlan, StyledModel } from "./types.js";

/** A window in an outer wall, metres. */
export interface ExteriorWindow {
  /** Its solid in the scene. */
  id: string;
  /** The plan point `u` along the wall from the window's middle and `v` out from the wall's grid line. */
  point(u: number, v: number): Point;
  /** The turn of its wall about the upright. */
  angle: number;
  width: number;
  h: number;
  /** The height of its bottom. */
  z: number;
  /** The wall's outer face and the middle of the glass, out from the grid line. */
  face: number;
  glass: number;
  /** The clear wall between it and the nearest opening beside it, a metre at most. */
  gap: number;
  tall: boolean;
  /** Doors are set into it. */
  combined: boolean;
}

/** A building's front door, metres: `point(d)` is `d` out from the middle of the doorway. */
export interface FrontDoor {
  point(d: number): Point;
  angle: number;
  width: number;
  face: number;
  head: number;
}

/** A band along the top of an outer wall: its middle, length and turn, metres. */
export interface FacadeBand {
  x: number;
  y: number;
  z: number;
  length: number;
  angle: number;
}

export interface Elevations {
  entries: FrontDoor[];
  bands: FacadeBand[];
}

/**
 * The windows of the outer walls. The plan says which way is out and where the wall's faces are; the scene's panes give
 * the span and the heights, as a window may be glazed in several pieces and a building may stand higher on its plot.
 */
export function exteriorWindows(plan: SitePlan, model: StyledModel): ExteriorWindow[] {
  const openings = new Map(plan.openings.filter((o) => o.type === "WINDOW").map((o) => [`${o.prefix ?? ""}window@${o.location.line}`, o]));
  const windows: ExteriorWindow[] = [];
  for (const s of model.solids) {
    // The windows of an attic's gable come with their sloped heads and reveals already.
    if (s.kind !== "window" || s.surfaces) continue;
    const o = openings.get(s.id.replace(/(~\d+|:over)$/, ""));
    if (!o) continue;
    const normal = openingInward(o);
    const nx = -normal.x,
      ny = -normal.y;
    const tx = -ny,
      ty = nx;
    const projection = (p: Point): number => p.x * tx + p.y * ty;
    const us = s.footprint.map(projection);
    const low = Math.min(...us),
      high = Math.max(...us);
    const mid = (high + low) / 2;
    const point = (u: number, v: number): Point => ({
      x: (o.start.x + tx * (mid - projection(o.start))) / 1000 + tx * u + nx * v,
      y: (o.start.y + ty * (mid - projection(o.start))) / 1000 + ty * u + ny * v
    });
    const line = (p: Point): number => nx * (p.x - o.start.x) + ny * (p.y - o.start.y);
    const outside = (w: PlacedWall): boolean =>
      w.type === "OUTER" &&
      w.storey === o.storey &&
      w.prefix === o.prefix &&
      Math.abs(line(w.start)) < 2 &&
      Math.abs(line(w.end)) < 2 &&
      Math.min(projection(w.start), projection(w.end)) <= mid + 1 &&
      Math.max(projection(w.start), projection(w.end)) >= mid - 1;
    if (!plan.walls.some(outside)) continue;
    let gap = 1000;
    for (const other of plan.openings) {
      if (other === o || other.storey !== o.storey || other.prefix !== o.prefix || Math.abs(line(other.start)) > 2 || Math.abs(line(other.end)) > 2)
        continue;
      const a = projection(other.start),
        b = projection(other.end);
      gap = Math.min(gap, Math.max(Math.min(a, b) - high, low - Math.max(a, b), 0));
    }
    windows.push({
      id: s.id,
      point,
      angle: Math.atan2(ty, tx),
      width: (high - low) / 1000,
      h: (s.top - s.bottom) / 1000,
      z: s.bottom / 1000,
      face: o.faces.outside / 1000,
      glass: (o.faces.outside - o.faces.inside) / 2000,
      gap: gap / 1000,
      tall: !!o.tall,
      combined: !!o.doors
    });
  }
  return windows;
}

/** The casing round each window, and its sill. */
export function reveals(windows: readonly ExteriorWindow[], material: Material): InstancedMesh {
  const transforms: Matrix4[] = [];
  for (const { point, angle, width, h, z, face, tall, combined } of windows) {
    if (combined) continue;
    const bar = (u: number, v: number, w: number, d: number, height: number): void => {
      // It stands on the wall's face. Reaching back into the wall would lay its inner edge in the plane of the plaster.
      const { x, y } = point(u, face + d / 2);
      transforms.push(
        new Matrix4()
          .makeRotationZ(angle)
          .scale(new Vector3(w, d, height))
          .setPosition(x, y, z + v)
      );
    };
    for (const sign of [-1, 1]) bar(sign * (width / 2 + 0.033), h / 2, 0.066, 0.1025, h);
    bar(0, h + 0.045, width + 0.19, 0.11, 0.09);
    // A window down to the floor has a rail there already; a sill under it would lie flush with a terrace's tiles. A
    // window can begin at the floor of its light well, which the sill stays just under.
    if (!tall) bar(0, -0.038, width + 0.23, 0.16, 0.07);
  }
  const detail = new InstancedMesh(new BoxGeometry(), material, transforms.length);
  transforms.forEach((m, i) => detail.setMatrixAt(i, m));
  detail.castShadow = detail.receiveShadow = true;
  return detail;
}

/** The most an inner wall takes of an outer wall between the parts of it that two rooms have, mm. */
const WALL_JOINT = 400;

/** Each building's front door, plot gates left out, and the bands along its outer walls. */
export function elevations(plan: SitePlan, model: StyledModel): Elevations {
  const entries = new Map<string | undefined, FrontDoor>();
  for (const e of model.entrances) {
    const o = plan.openings.find((opening) => `${opening.prefix ?? ""}door@${opening.location.line}` === e.id);
    if (!o || e.rank < 0 || entries.has(o.prefix)) continue;
    const door = model.solids.find((s) => s.id === e.id);
    if (!door) continue;
    entries.set(o.prefix, {
      point: (d) => ({ x: e.x / 1000 + e.out.x * d, y: e.y / 1000 + e.out.y * d }),
      angle: Math.atan2(e.out.x, -e.out.y),
      width: e.width / 1000,
      face: o.faces.outside / 1000,
      head: door.top / 1000
    });
  }
  const bands: FacadeBand[] = [];
  const attics = model.solids.filter((s) => s.attic);
  /** The straight outer wall `w` is part of, where several rooms stand along it: how far it runs along `w`, from its start. */
  const straight = (w: SitePlan["walls"][number], dx: number, dy: number): [number, number] => {
    const at = (p: Point): [along: number, off: number] => [(p.x - w.start.x) * dx + (p.y - w.start.y) * dy, (p.y - w.start.y) * dx - (p.x - w.start.x) * dy];
    const run: [number, number] = [0, at(w.end)[0]];
    const parts = plan.walls
      .filter((v) => v !== w && v.type === "OUTER" && v.prefix === w.prefix && v.storey === w.storey && [v.start, v.end].every((p) => Math.abs(at(p)[1]) < 1))
      .map((v) => [at(v.start)[0], at(v.end)[0]].sort((a, b) => a - b) as [number, number])
      .sort((a, b) => a[0] - b[0]);
    for (const [from, to] of parts) if (from <= run[1] + WALL_JOINT && to > run[1]) run[1] = to;
    for (const [from, to] of parts.reverse()) if (to >= run[0] - WALL_JOINT && from < run[0]) run[0] = from;
    return run;
  };
  for (const w of plan.walls) {
    if (w.type !== "OUTER") continue;
    const index = w.levelIndex ?? model.storeys.findIndex((s) => s.name === w.storey);
    const level = model.storeys[index];
    // A full-height band would project through the slopes above the knee walls.
    if (!level || attics.some((s) => s.storey === index && s.id.startsWith(`${w.prefix ?? ""}roof:`))) continue;
    const dx = w.end.x - w.start.x,
      dy = w.end.y - w.start.y;
    const length = Math.hypot(dx, dy);
    if (!length) continue;
    const sign = w.interiorSide === "LEFT" ? 1 : -1;
    const nx = (sign * dy) / length,
      ny = (-sign * dx) / length;
    const room = plan.rooms.find((r) => r.name === w.rooms[0] && r.storey === w.storey);
    const z = (room?.floor ?? level.elevation) + (room?.roomHeight ?? level.height) - 180;
    // No band where a high window or door would cross it, nor on the rest of that straight wall, where it would stop short.
    const [from, to] = straight(w, dx / length, dy / length);
    const crosses = (o: PlacedOpening): boolean => {
      if (o.prefix !== w.prefix || o.storey !== w.storey) return false;
      const dist = (p: Point): number => (p.x - w.start.x) * nx + (p.y - w.start.y) * ny;
      if (Math.abs(dist(o.start)) > 1 || Math.abs(dist(o.end)) > 1) return false;
      const u = (p: Point): number => ((p.x - w.start.x) * dx + (p.y - w.start.y) * dy) / length;
      if (Math.max(u(o.start), u(o.end)) <= from || Math.min(u(o.start), u(o.end)) >= to) return false;
      const id = `${o.prefix ?? ""}${o.type.toLowerCase()}@${o.location.line}`;
      return model.solids.some((s) => s.id === id && s.top > z - 120);
    };
    if (plan.openings.some(crosses)) continue;
    const offset = w.outside + 24;
    bands.push({
      x: (w.start.x + dx / 2 + nx * offset) / 1000,
      y: (w.start.y + dy / 2 + ny * offset) / 1000,
      z: z / 1000,
      length: length / 1000,
      angle: Math.atan2(dy, dx)
    });
  }
  return { entries: [...entries.values()], bands };
}
