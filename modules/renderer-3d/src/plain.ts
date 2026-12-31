import type { Point } from "@plandl/core";
import { hash, prism, shaped, triangles } from "./mesh.js";
import type { MeshSink } from "./mesh.js";
import type { Material, Solid } from "./scene.js";
import type { PlantRole } from "./season-look.js";

// The triangles of the plain look, sorted by material, as the viewer draws them. No browser here, so the tests can go over them.

/** Parts of plants that change with the seasons (season-look.ts), by material. */
export const PLANT_ROLES: Readonly<Partial<Record<Material, PlantRole>>> = {
  foliage: "leaves",
  leaf: "leaves",
  blossom: "blossom",
  bloom: "bloom",
  petal: "bloom",
  litter: "fallen"
};

/** Materials light goes through, drawn after the rest without a depth of their own. */
export const SEE_THROUGH: ReadonlySet<Material> = new Set(["glass", "pane", "railing", "water"]);

/** The triangles of one while the plain look is built. */
export interface Bucket extends MeshSink {
  material: Material;
  storey: number;
  ceiling: boolean;
  /** Texture coordinates given with a surface, from its first corner on; the rest are laid flat (planarUvs). */
  uvs?: Array<{ at: number; uvs: number[] }>;
  /** For a plant material: four values a vertex, the point its part grows from (metres) and its kind plus seed, or -1. */
  plants?: number[];
}

/** A solid's triangles: its parts in their forms, or its block, with the floor finish on top. */
export function drawSolid(solid: Solid, index: number, bucket: (material: Material) => Bucket): void {
  if (solid.parts) {
    solid.parts.forEach((part, partIndex) => {
      const sink = bucket(part.material);
      const before = sink.positions.length;
      shaped(part.footprint, part.bottom, part.top, part.form, sink, Math.floor(hash(index, partIndex) * 1e5));
      if (!PLANT_ROLES[part.material]) return;
      const tag = part.plant;
      const values = tag ? [tag.x / 1000, tag.y / 1000, tag.z / 1000, tag.kind + Math.min(tag.seed, 0.9999)] : [0, 0, 0, -1];
      const plants = (sink.plants ??= []);
      for (let k = before; k < sink.positions.length; k += 3) plants.push(...values);
    });
    return;
  }
  if (solid.surfaces) {
    for (const surface of solid.surfaces) {
      const sink = bucket(surface.material);
      const at = sink.positions.length / 3;
      const uvs = triangles(sink, surface.positions, surface.uvs);
      if (surface.uvs) (sink.uvs ??= []).push({ at, uvs });
    }
    return;
  }
  const sides = bucket(solid.sides ?? solid.material);
  const inside = solid.inside ? bucket(solid.inside) : undefined;
  const lining = solid.lining ? bucket(solid.lining) : undefined;
  const outdoors = solid.outdoors ?? [];
  const lined = solid.lined ?? [];
  const at = (middles: readonly Point[], p: Point, q: Point): boolean => middles.some((m) => Math.hypot(m.x - (p.x + q.x) / 2, m.y - (p.y + q.y) / 2) < 1);
  prism(solid.footprint, solid.bottom, solid.top, {
    caps: bucket(solid.material),
    ...(solid.finish ? { top: bucket(solid.finish) } : {}),
    ...(solid.under ? { bottom: bucket(solid.under) } : {}),
    sides: inside || lining ? (p, q) => (lining && at(lined, p, q) ? lining : inside && !at(outdoors, p, q) ? inside : sides) : sides
  });
}
