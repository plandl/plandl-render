import { DataTexture, LinearFilter, RGFormat } from "three";
import type { Vector3, Vector4 } from "three";
import type { Point } from "@plandl/core";
import type { StyledModel, StyledSolid } from "./types.js";

// Where each lamp's light reaches past the walls, and how close to a wall each spot is, drawn once a model into one
// picture, a square a lamp. Each light sees a little beyond its room. Shadow wedges come from the walls' own faces, so
// merged rooms share their light and an open doorway leaves a pool of light on the far side.

/** How far past its room's sides a lamp's light may reach, metres. */
export const SPILL = 1.8;

/** The lamps a picture holds, across and down, and the pixels of each one's square. */
const COLUMNS = 8;
const ROWS = 4;
const SIZE = 160;

interface Source {
  storey: number;
  floor: number;
  point: Vector3;
  /** The room's sides, metres: least x, greatest x, least y, greatest y. */
  bounds: Vector4;
}

/** A door as the viewer keeps it: how far it is open, 0 to 1. */
export interface WallDoor {
  solid: Pick<StyledSolid, "kind" | "storey" | "bottom" | "top" | "footprint" | "parts">;
  openness: number;
}

/** The picture: in red how much of a lamp's light reaches a spot, in green how near it is to a wall. */
export class WallShadows extends DataTexture {
  constructor(
    data: Uint8Array<ArrayBuffer>,
    private readonly refresh: readonly (() => boolean)[]
  ) {
    super(data, COLUMNS * SIZE, ROWS * SIZE, RGFormat);
    this.magFilter = this.minFilter = LinearFilter;
    this.needsUpdate = true;
  }

  /** Draws again the squares of the lamps near a door that has opened or shut. The hour and the furniture change nothing here. */
  updateDoors(): void {
    for (const drawn of this.refresh.map((refresh) => refresh())) if (drawn) this.needsUpdate = true;
  }
}

// Scan-convert convex polygons clipped to a tile. Pixel centres lie at half
// integers, as in the bilinear GPU sampler. Reuse the arrays between lamps.
function fill(mask: Uint8Array, polygon: readonly Point[]): void {
  const y = polygon.map((p) => p.y);
  const end = Math.min(SIZE, Math.ceil(Math.max(...y) - 0.5));
  for (let j = Math.max(0, Math.ceil(Math.min(...y) - 0.5)); j < end; j++) {
    const scan = j + 0.5;
    let lo = SIZE;
    let hi = 0;
    let a = polygon.at(-1)!;
    for (const b of polygon) {
      if (a.y > scan !== b.y > scan) {
        const x = a.x + ((b.x - a.x) * (scan - a.y)) / (b.y - a.y);
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
      a = b;
    }
    if (lo < hi) mask.fill(255, j * SIZE + Math.max(0, Math.ceil(lo - 0.5)), j * SIZE + Math.min(SIZE, Math.ceil(hi - 0.5)));
  }
}

// A sliding box filter keeps the same cost for a broad ambient contact
// shadow near a skirting board and a narrow penumbra at the edge of a door.
function blur(src: Uint8Array, dst: Uint8Array, radius: number, xStep: number, yStep: number): void {
  for (let j = 0; j < SIZE; j++) {
    let sum = 0;
    const start = yStep * j;
    for (let k = 0; k < radius; k++) sum += src[start + k * xStep]!;
    for (let i = 0; i < SIZE; i++) {
      if (i + radius < SIZE) sum += src[start + (i + radius) * xStep]!;
      if (i > radius) sum -= src[start + (i - radius - 1) * xStep]!;
      dst[start + i * xStep] = sum / (radius * 2 + 1);
    }
  }
}

/** The walls' and shut doors' shadows round each lamp, as many lamps as lighting.ts lights. A door with a pane lets the light by. */
export function wallShadows(model: Pick<StyledModel, "solids">, lamps: readonly Source[], doors: readonly WallDoor[] = []): WallShadows {
  const width = COLUMNS * SIZE;
  const bytes = new Uint8Array(width * ROWS * SIZE * 2);
  const hard = new Uint8Array(SIZE * SIZE);
  const contact = new Uint8Array(SIZE * SIZE);
  const scratch = new Uint8Array(SIZE * SIZE);
  const walls = model.solids.filter((s) => s.kind === "wall" || s.kind === "post");
  const panels = doors.filter(({ solid }) => solid.kind === "door" && !solid.parts?.some((p) => p.material === "pane"));
  const refresh = lamps.map((lamp, index) => {
    const { bounds: b, point } = lamp;
    const x0 = b.x - SPILL;
    const y0 = b.z - SPILL;
    const sx = SIZE / (b.y + SPILL - x0);
    const sy = SIZE / (b.w + SPILL - y0);
    const near = (s: WallDoor["solid"]): boolean =>
      s.storey === lamp.storey &&
      s.top > lamp.floor * 1000 + 450 &&
      s.bottom < lamp.floor * 1000 + 500 &&
      !s.footprint.every((p) => p.x < x0 * 1000) &&
      !s.footprint.every((p) => p.x > (b.y + SPILL) * 1000) &&
      !s.footprint.every((p) => p.y < y0 * 1000) &&
      !s.footprint.every((p) => p.y > (b.w + SPILL) * 1000);
    const pixels = (s: WallDoor["solid"]): Point[] => s.footprint.map((p) => ({ x: (p.x / 1000 - x0) * sx, y: (p.y / 1000 - y0) * sy }));
    const solids = walls.filter(near).map(pixels);
    const leaves = panels.filter((door) => near(door.solid)).map((door) => ({ door, polygon: pixels(door.solid), closed: false }));
    const x = (point.x - x0) * sx;
    const y = (point.y - y0) * sy;
    function block(polygon: readonly Point[]): void {
      fill(contact, polygon);
      fill(hard, polygon);
      const far = polygon.map((p) => ({ x: x + 128 * (p.x - x), y: y + 128 * (p.y - y) }));
      for (let i = 0; i < polygon.length; i++) {
        const k = (i + 1) % polygon.length;
        fill(hard, [polygon[i]!, polygon[k]!, far[k]!, far[i]!]);
      }
    }
    function bake(): void {
      hard.fill(0);
      contact.fill(0);
      for (const polygon of solids) block(polygon);
      for (const leaf of leaves) {
        leaf.closed = leaf.door.openness < 0.45;
        if (leaf.closed) block(leaf.polygon);
      }
      const passes: [Uint8Array, number][] = [
        [hard, 0.037],
        [contact, 0.125],
        [contact, 0.125]
      ];
      for (const [data, r] of passes) {
        blur(data, scratch, Math.max(1, Math.round(r * sx)), 1, SIZE);
        blur(scratch, data, Math.max(1, Math.round(r * sy)), SIZE, 1);
      }
      const base = (index % COLUMNS) * SIZE + Math.floor(index / COLUMNS) * SIZE * width;
      for (let i = 0; i < hard.length; i++) {
        const k = 2 * (base + (i % SIZE) + Math.floor(i / SIZE) * width);
        bytes[k] = 255 - hard[i]!;
        bytes[k + 1] = contact[i]!;
      }
    }
    bake();
    return (): boolean => {
      if (!leaves.some((leaf) => leaf.closed !== leaf.door.openness < 0.45)) return false;
      bake();
      return true;
    };
  });
  return new WallShadows(bytes, refresh);
}
