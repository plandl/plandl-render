// The timber and metal under a carport's roof: rafters cut to its underside, trim along its edges, beams on its posts with
// collars and braces, and a rain pipe on a flat one.
import { Vector3 } from "three";
import type { Point } from "@plandl/core";
import type { StyledMaterial, StyledSolid, StyleName } from "./types.js";

/** Triangles of one material, mm. */
export interface Joinery {
  material: StyledMaterial;
  positions: number[];
}

/** A point under the roof: `u` across it, `v` along it, and its height, mm. */
interface Under {
  u: number;
  v: number;
  z: number;
}

/** Square members between two points, one buffer for each material, so that rafters, flashing and brackets share draws. */
function joinery(): { beam(material: StyledMaterial, a: Vector3, b: Vector3, width: number, depth?: number): void; parts(): Joinery[] } {
  const materials = new Map<StyledMaterial, number[]>();
  type Corner = [number, number, number];
  type Corners = [Corner, Corner, Corner, Corner];
  function beam(material: StyledMaterial, a: Vector3, b: Vector3, width: number, depth = width): void {
    const axis = new Vector3().subVectors(b, a);
    if (axis.lengthSq() < 0.01) return;
    axis.normalize();
    const side = new Vector3(-axis.y, axis.x, 0);
    if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
    side.setLength(width / 2);
    const up = new Vector3().crossVectors(axis, side).setLength(depth / 2);
    const corner = (p: Vector3, s: number, h: number): Corner => p.clone().addScaledVector(side, s).addScaledVector(up, h).toArray();
    const corners = (p: Vector3): Corners => [corner(p, -1, -1), corner(p, 1, -1), corner(p, 1, 1), corner(p, -1, 1)];
    const start = corners(a);
    const end = corners(b);
    let out = materials.get(material);
    if (!out) materials.set(material, (out = []));
    const faces = out;
    const quad = (a: Corner, b: Corner, c: Corner, d: Corner): number => faces.push(...a, ...b, ...c, ...a, ...c, ...d);
    quad(...end);
    quad(start[3], start[2], start[1], start[0]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(start[i]!, start[j]!, end[j]!, end[i]!);
    }
  }
  return { beam, parts: () => Array.from(materials, ([material, positions]) => ({ material, positions })) };
}

export const isCarport = (s: Pick<StyledSolid, "id">): boolean => /(?:^|\/)carport:[^:]*:roof:/.test(s.id);

type Run = [Pick<Under, "u" | "z">, Pick<Under, "u" | "z">];

// Where the line `v` along the roof meets the actual triangles of its underside. Even a rafter
// crossing a hip or a ridge must end exactly under the roof skin.
function sections(triangles: readonly Under[], v: number): Run[] {
  const segments: Run[] = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const hits: Pick<Under, "u" | "z">[] = [];
    for (let k = 0; k < 3; k++) {
      const a = triangles[i + k]!;
      const b = triangles[i + ((k + 1) % 3)]!;
      if (Math.abs(a.v - b.v) < 1e-5) continue;
      const t = (v - a.v) / (b.v - a.v);
      if (t >= 0 && t <= 1) hits.push({ u: a.u + t * (b.u - a.u), z: a.z + t * (b.z - a.z) });
    }
    const [from, to] = hits;
    if (hits.length === 2 && from && to && Math.abs(from.u - to.u) > 1) segments.push([from, to]);
  }
  return segments;
}

/** The frame under a carport's roof, which stands on the posts among `solids`; nothing for another roof or an odd outline. */
export function carportFrame(roof: StyledSolid, solids: readonly StyledSolid[], style: StyleName): Joinery[] {
  if (!isCarport(roof) || roof.footprint.length !== 4) return [];
  const { beam, parts } = joinery();
  const [a, b, , d] = roof.footprint as [Point, Point, Point, Point];
  const span = (p: Point): number => Math.hypot(p.x - a.x, p.y - a.y);
  const [across, along] = span(b) < span(d) ? [b, d] : [d, b];
  const W = span(across);
  const L = span(along);
  if (W < 500) return [];
  const uAxis = new Vector3(across.x - a.x, across.y - a.y, 0).normalize();
  const vAxis = new Vector3(along.x - a.x, along.y - a.y, 0).normalize();
  if (Math.abs(uAxis.dot(vAxis)) > 0.001) return [];
  const at = (u: number, v: number, z: number): Vector3 => new Vector3(a.x, a.y, z).addScaledVector(uAxis, u).addScaledVector(vAxis, v);
  const project = (x: number, y: number, z: number): Under => {
    const p = new Vector3(x - a.x, y - a.y, 0);
    return { u: p.dot(uAxis), v: p.dot(vAxis), z };
  };
  // A pitched roof's underside; a flat one has no faces of its own.
  const soffit = roof.surfaces?.find((f) => f.material === "soffit")?.positions;
  const triangles: Under[] = [];
  for (let i = 0; soffit && i < soffit.length; i += 3) triangles.push(project(soffit[i]!, soffit[i + 1]!, soffit[i + 2]!));
  const country = style === "country";
  const deco = style === "art-deco";
  const frame = country ? "post" : "fascia";
  const cap = country ? "copper" : deco ? "metal" : "flashing";
  const n = Math.ceil(L / (country ? 560 : 750));
  const size = country ? 104 : deco ? 73 : 55;
  for (let i = 0; i <= n; i++) {
    const v = 55 + ((L - 110) * i) / n;
    const runs: Run[] = soffit
      ? sections(triangles, v)
      : [
          [
            { u: 0, z: roof.bottom },
            { u: W, z: roof.bottom }
          ]
        ];
    for (const [start, end] of runs) {
      const edge = i === 0 || i === n;
      // The rafters end inside the posts, whose outer faces are flush with the roof's edge.
      const point = (p: Pick<Under, "u" | "z">, h: number): Vector3 => at(Math.max(4, Math.min(W - 4, p.u)), v, p.z + h);
      beam(frame, point(start, -size * 0.43), point(end, -size * 0.43), edge ? 86 : 54, size);
      if (!edge) continue;
      const lip = (p: Pick<Under, "u" | "z">): Vector3 => point(p, 103).addScaledVector(vAxis, i === 0 ? -57 : 57);
      beam(cap, lip(start), lip(end), 26, deco ? 45 : 25);
    }
  }
  if (!soffit) {
    // Cappings round a flat roof, and standing seams across it.
    for (const u of [0, W]) beam(cap, at(u, -24, roof.top), at(u, L + 24, roof.top), 52, 52);
    for (const v of [0, L]) beam(cap, at(0, v, roof.top), at(W, v, roof.top), 48, 48);
    const count = Math.ceil(W / 440);
    for (let i = 1; i < count; i++) beam(frame, at((i * W) / count, 23, roof.top + 8), at((i * W) / count, L - 23, roof.top + 8), 18, 22);
  }
  const prefix = `${roof.id.split("carport:")[0]}carport:`;
  const posts = solids
    .filter((s) => s.kind === "post" && s.id.startsWith(prefix))
    .map((s) => {
      const [p, , q] = s.footprint as [Point, Point, Point];
      return { ...project((p.x + q.x) / 2, (p.y + q.y) / 2, s.top), base: s.bottom };
    })
    .filter((p) => p.u >= 0 && p.u <= W && p.v >= 0 && p.v <= L);
  for (const side of [true, false]) {
    const row = posts.filter((p) => p.u < W / 2 === side).sort((a, b) => a.v - b.v);
    const last = row.at(-1);
    const seat = (p: Under): Vector3 => at(p.u, p.v, p.z - 131);
    for (let i = 1; i < row.length; i++) beam(frame, seat(row[i - 1]!), seat(row[i]!), 138, 128);
    for (const p of row) {
      const collar = (z: number, w: number, h: number, material: StyledMaterial): void => beam(material, at(p.u, p.v, z), at(p.u, p.v, z + h), w);
      collar(p.z - 238, 165, 48, cap);
      collar(p.base, 153, 108, frame);
      collar(p.base + 106, 165, 22, cap);
      if (deco) {
        collar(p.z - 281, 148, 18, cap);
        collar(p.z - 185, 205, 39, cap);
      }
      // A brace from each post along the beam.
      if (country && row.length >= 2) beam(frame, at(p.u, p.v, p.z - 636), at(p.u, p.v + (p === last ? -1 : 1) * 495, p.z - 145), 88, 104);
    }
    if (!soffit && side && last) {
      // A flat roof drains at its last post on this side.
      const u = last.u - 116;
      beam(cap, at(u, last.v, last.base + 100), at(u, last.v, roof.top - 64), 77);
      beam(cap, at(u, last.v, roof.top - 65), at(last.u, last.v, roof.top - 65), 99);
    }
  }
  return parts();
}
