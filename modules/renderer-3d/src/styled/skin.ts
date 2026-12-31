import type { MeshSink } from "../mesh.js";
import type { StyledForm } from "./types.js";

// A surface drawn through outlines of equally many points, each joined to the next: a moulded edge, a bowl, a turned foot.

/** A point of an outline, mm. */
export interface SkinPoint {
  x: number;
  y: number;
  z: number;
}

type Vec = readonly [number, number, number];

const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const minus = (a: SkinPoint, b: SkinPoint): Vec => [a.x - b.x, a.y - b.y, a.z - b.z];
const unit = (a: Vec): Vec => {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Faces that turn by less than this from each other shade as one curve. */
const CREASE = Math.cos((40 * Math.PI) / 180);
/** Twice the area of the least face drawn, mm². */
const LEAST = 1e-4;

/**
 * Draws a skin. It is seen from the side where its outlines run anticlockwise round one that goes up. An outline drawn
 * together to a point closes it.
 */
export function skin({ rings }: Extract<StyledForm, { shape: "skin" }>, sink: MeshSink): void {
  const n = rings[0]!.length;
  const at = (i: number, k: number): SkinPoint => rings[i]![(k + n) % n]!;
  const faces = rings.slice(1).map((_, i) => rings[i]!.map((_, k) => cross(minus(at(i + 1, k + 1), at(i, k)), minus(at(i + 1, k), at(i, k + 1)))));
  /** The normal of the face from outline i and point k at its corner (row, column): with those round it that it runs on into. */
  function normal(i: number, k: number, row: number, column: number): Vec {
    const own = unit(faces[i]![k]!);
    let sum: Vec = [0, 0, 0];
    for (const r of [row - 1, row]) {
      for (const c of [column - 1, column]) {
        const face = faces[r]?.[(c + n) % n];
        if (face && Math.hypot(...face) > LEAST && dot(unit(face), own) > CREASE) sum = [sum[0] + face[0], sum[1] + face[1], sum[2] + face[2]];
      }
    }
    return unit(sum);
  }
  for (const [i, row] of faces.entries()) {
    for (const [k, face] of row.entries()) {
      if (Math.hypot(...face) <= LEAST) continue;
      for (const corners of [
        [
          [i, k],
          [i, k + 1],
          [i + 1, k + 1]
        ],
        [
          [i, k],
          [i + 1, k + 1],
          [i + 1, k]
        ]
      ] as const) {
        const [a, b, c] = corners.map(([r, m]) => at(r, m)) as [SkinPoint, SkinPoint, SkinPoint];
        if (Math.hypot(...cross(minus(b, a), minus(c, a))) <= LEAST) continue;
        for (const [r, m] of corners) {
          const p = at(r, m);
          sink.positions.push(p.x / 1000, p.y / 1000, p.z / 1000);
          sink.normals.push(...normal(i, k, r, m));
        }
      }
    }
  }
}
