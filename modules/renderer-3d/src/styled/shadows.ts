import { CanvasTexture } from "three";
import type { Vector4 } from "three";
import type { StyleName } from "../styles.js";
import { SEE_THROUGH } from "./catalog.js";
import { furnitureParts } from "./furniture.js";
import type { StyledModel, StyledPart, StyledSolid } from "./types.js";

// The furniture's shadows on the floor under each lamp, drawn once a model into one picture, a square a lamp: casting
// them as the sun's are cast would draw the house again for every lamp, in every frame.

/** The lamps a picture holds, across and down, and the pixels of each one's square. */
const COLUMNS = 8;
const ROWS = 4;
const SIZE = 256;

interface Source {
  storey: number;
  floor: number;
  point: { x: number; y: number; z: number };
  bounds: Vector4;
}

/** A part's shadow on the floor under a lamp, as polygons (metres): its foot's, its top's and its sides'. */
export function project(part: StyledPart, lamp: Source): Array<Array<[number, number]>> {
  const { point, floor, bounds: b } = lamp;
  const bottom = part.bottom / 1000;
  if (bottom >= point.z || part.top / 1000 <= floor) return [];
  const corners = part.footprint.map(({ x, y }) => ({ x: x / 1000, y: y / 1000 }));
  if (!corners.some(({ x, y }) => x >= b.x && x <= b.y && y >= b.z && y <= b.w)) return [];
  const cast = (z: number): Array<[number, number]> => {
    const k = (point.z - floor) / Math.max(0.05, point.z - z);
    return corners.map(({ x, y }) => [point.x + (x - point.x) * k, point.y + (y - point.y) * k]);
  };
  const foot = cast(bottom);
  const top = cast(part.top / 1000);
  const sides = foot.map((corner, i): Array<[number, number]> => {
    const next = (i + 1) % foot.length;
    return [corner, foot[next]!, top[next]!, top[i]!];
  });
  return [foot, top, ...sides];
}

/**
 * The picture of every lamp's shadows, for lighting.ts's shader. `moved` gives a part where the reader has moved it to: a
 * chair pulled out, a cupboard's door open.
 */
export function furnitureShadows(
  lamps: readonly Source[],
  model: StyledModel,
  style: StyleName,
  moved: (solid: StyledSolid, part: StyledPart) => StyledPart = (_solid, part) => part
): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const atlas = document.createElement("canvas");
  const square = document.createElement("canvas");
  square.width = square.height = SIZE;
  atlas.width = COLUMNS * SIZE;
  atlas.height = ROWS * SIZE;
  const out = atlas.getContext("2d");
  const g = square.getContext("2d");
  if (!out || !g) return null;
  const furniture = model.solids
    .filter((solid) => solid.kind === "furniture" && solid.parts?.length)
    .map((solid) => ({
      storey: solid.storey,
      parts: furnitureParts(solid, style)
        .filter((part) => !SEE_THROUGH.has(part.material) && part.footprint.length >= 3)
        .map((part) => moved(solid, part))
    }));
  for (const [i, lamp] of lamps.entries()) {
    g.clearRect(0, 0, SIZE, SIZE);
    const b = lamp.bounds;
    const sx = SIZE / (b.y - b.x);
    const sy = SIZE / (b.w - b.z);
    for (const { storey, parts } of furniture) {
      if (storey !== lamp.storey) continue;
      for (const part of parts) {
        for (const polygon of project(part, lamp)) {
          g.beginPath();
          for (const [x, y] of polygon) g.lineTo((x - b.x) * sx, (y - b.z) * sy);
          g.fill();
        }
      }
    }
    const x = (i % COLUMNS) * SIZE;
    const y = Math.floor(i / COLUMNS) * SIZE;
    out.save();
    out.beginPath();
    out.rect(x, y, SIZE, SIZE);
    out.clip();
    out.filter = `blur(${Math.min(8, 0.045 * Math.min(sx, sy))}px)`;
    out.drawImage(square, x, y);
    out.restore();
  }
  const texture = new CanvasTexture(atlas);
  texture.flipY = false;
  return texture;
}
