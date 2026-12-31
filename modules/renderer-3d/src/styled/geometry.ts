import {
  BufferGeometry,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Mesh,
  Path,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3
} from "three";
import { hash, planarUvs, prism, shaped, triangles } from "../mesh.js";
import type { MeshSink } from "../mesh.js";
import { NO_SHADOW, PLANT_ROLES, SEE_THROUGH } from "./catalog.js";
import { chimneySections, isChimneyBreast, isStack, stackParts } from "./chimney.js";
import { flowerParts } from "./flowers.js";
import { furnitureParts } from "./furniture.js";
import { fenceParts } from "./garden.js";
import { recline } from "./lounger.js";
import { rainwater, type Drainage } from "./rainwater.js";
import { carportFrame, isCarport } from "./roof-joinery.js";
import { shrubParts } from "./shrubs.js";
import { skin } from "./skin.js";
import type { SkinLibrary } from "./skins.js";
import type { Form, Point, SitePlan, StyledMaterial, StyledModel, StyledPart, StyledSolid, StyledSurface, StyleName } from "./types.js";

// The styled model's triangles, merged as the plain look's are (viewer.ts), a mesh for each material, storey and kind of
// thing, so the transitions can move a storey's walls, furniture and roof apart (transitions/).

/** What a mesh is of, for the transitions: a storey's floors, its walls and stairs, its furniture, its roof; or what stands outside. */
export type Phase = "backdrop" | "fence" | "roof" | "furnish" | "base" | "shell";

/** Where a solid's part begins in its batch's positions. */
export interface Piece {
  solid: StyledSolid;
  part: StyledPart | StyledSurface | Drainage | undefined;
  start: number;
}

export interface Batch extends MeshSink {
  material: StyledMaterial;
  phase: Phase;
  storey: number;
  ceiling: boolean;
  /** A chimney or another stack, which rises through the roof. */
  stack: boolean;
  /** Something of the plot's, not of a house on it. */
  site: boolean;
  pieces: Piece[];
  /** Texture coordinates given with a surface, from which value on; the rest are laid flat. */
  charts: Array<{ offset: number; uv: number[] }>;
  /** Four values a vertex of a plant: where its part grows from, and its kind plus seed, or -1 (season-look.ts). */
  plants: number[];
}

/**
 * The placed plans of a plot that are houses, with rooms: a carport, a pool or an open pavilion can have a plan too.
 */
export function houseNames(plan: SitePlan | undefined): Set<string> {
  return new Set(plan?.plans?.filter((placed) => placed.plan.rooms.some((room) => room.type === "ROOM")).map((placed) => placed.name));
}

export function isSiteObject(solid: StyledSolid, houses: ReadonlySet<string>): boolean {
  return houses.size > 0 && !houses.has(solid.id.split("/")[0]!);
}

/** A front-facing profile turned about its part's depth axis. */
function lathe(part: StyledPart, profile: Vector2[], sink: MeshSink): void {
  const [a, , c, d] = part.footprint as [Point, Point, Point, Point];
  const geometry = new LatheGeometry(profile, 64);
  geometry.rotateZ(Math.atan2(a.x - d.x, d.y - a.y));
  append(geometry, sink, (a.x + c.x) / 2, (a.y + c.y) / 2, (part.bottom + part.top) / 2);
}

/** Adds a three.js geometry in millimetres to a batch, moved by (x, y, z), and frees it. */
function append(geometry: BufferGeometry, sink: MeshSink, x = 0, y = 0, z = 0): void {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const { index } = geometry;
  for (let j = 0; j < (index?.count ?? position.count); j++) {
    const i = index ? index.getX(j) : j;
    sink.positions.push((x + position.getX(i)) / 1000, (y + position.getY(i)) / 1000, (z + position.getZ(i)) / 1000);
    sink.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
  }
  geometry.dispose();
}

/** A part in its form; false for one of the scene's own forms, which mesh.ts shapes. */
function turned(part: StyledPart, sink: MeshSink): boolean {
  const { form } = part;
  if (form?.shape === "lathe") lathe(part, form.profile, sink);
  else if (form?.shape === "hose") {
    const curve = new CatmullRomCurve3(form.knots.map(({ x, y, z }) => new Vector3(x, y, z)));
    append(new TubeGeometry(curve, 32, form.radius ?? 7, form.radius ? 12 : 8), sink);
  } else if (form?.shape === "rim") {
    const path = (points: readonly Point[]): Vector2[] => points.map(({ x, y }) => new Vector2(x, y));
    const outline = new Shape(path(part.footprint));
    outline.holes.push(new Path(path(form.hole)));
    append(new ExtrudeGeometry(outline, { depth: part.top - part.bottom, bevelEnabled: false }), sink, 0, 0, part.bottom);
  } else if (form?.shape === "skin") skin(form, sink);
  else return false;
  return true;
}

/** The parts of a movable leaf (a wardrobe's, a car's), or any others, as one sink a material, moved by (dx, dy, dz) mm. */
export function partSinks(parts: readonly StyledPart[], index: number, dx: number, dy: number, dz: number): Map<StyledMaterial, MeshSink> {
  const sinks = new Map<StyledMaterial, MeshSink>();
  parts.forEach((part, j) => {
    let sink = sinks.get(part.material);
    if (!sink) sinks.set(part.material, (sink = { positions: [], normals: [] }));
    const footprint = part.footprint.map((point) => ({ x: point.x + dx, y: point.y + dy }));
    shaped(footprint, part.bottom + dz, part.top + dz, part.form as Form | undefined, sink, Math.floor(hash(index, j) * 1e5));
  });
  return sinks;
}

function phaseOf(solid: StyledSolid): Phase {
  if (solid.visualFootprint) return "backdrop";
  if (solid.id.startsWith("fence:")) return "fence";
  if (solid.ceiling) return "roof";
  if (solid.kind === "furniture" || solid.kind === "curtain" || solid.kind === "mat") return "furnish";
  return solid.kind === "slab" ? "base" : "shell";
}

/** The model's triangles in a style, merged. Doors that open and shut are drawn on their own (viewer.ts). */
export function batches(model: StyledModel, style: StyleName, houses: ReadonlySet<string>): Batch[] {
  const groups = new Map<string, Batch>();
  for (const [index, solid] of model.solids.entries()) {
    if (solid.open && solid.parts && solid.grip) continue;
    // Modern blinds run in a track in the window's reveal, not on a rod on the wall.
    if (solid.curtainTrack && style === "modern") continue;
    const stack = isStack(solid);
    const site = isSiteObject(solid, houses);
    const phase = phaseOf(solid);
    const layer = (material: StyledMaterial, part?: Piece["part"]): Batch => {
      const key = [solid.storey, phase, material, site, stack].join("/");
      let batch = groups.get(key);
      if (!batch) {
        batch = {
          material,
          stack,
          phase,
          site,
          storey: solid.storey,
          ceiling: solid.ceiling === true,
          pieces: [],
          positions: [],
          normals: [],
          charts: [],
          plants: []
        };
        groups.set(key, batch);
      }
      const last = batch.pieces.at(-1);
      if (last?.solid !== solid || last.part !== part) batch.pieces.push({ solid, part, start: batch.positions.length });
      return batch;
    };
    if (isCarport(solid)) for (const part of carportFrame(solid, model.solids, style)) triangles(layer(part.material, { ...part, rainwater: true }), part.positions);
    if (stack) {
      for (const part of stackParts(solid, style)) {
        const sink = layer(part.material, part);
        prism(part.footprint, part.bottom, part.top, { caps: sink, sides: sink });
      }
    } else if (phase === "fence" && solid.kind === "railing" && solid.footprint.length === 4) {
      for (const part of fenceParts(solid, style)) {
        const sink = layer(part.material);
        prism(part.footprint, part.bottom, part.top, { caps: sink, sides: sink });
      }
    } else if (solid.parts) {
      const parts = solid.fitting === "BUSH" ? shrubParts(solid) : solid.fitting === "FLOWERS" ? flowerParts(solid, style) : furnitureParts(solid, style);
      for (const [j, part] of parts.entries()) {
        const sink = layer(part.material, part);
        const start = sink.positions.length;
        if (turned(part, sink)) continue;
        if (part.faces) triangles(sink, part.faces);
        else shaped(part.footprint, part.bottom, part.top, part.form as Form | undefined, sink, Math.floor(hash(index, j) * 100000));
        if (part.hinge) recline(sink, start, part.hinge);
        if (!PLANT_ROLES[part.material]) continue;
        const tag = part.plant;
        const values = tag ? [tag.x / 1000, tag.y / 1000, tag.z / 1000, tag.kind + Math.min(0.9999, tag.seed)] : [0, 0, 0, -1];
        for (let i = start; i < sink.positions.length; i += 3) sink.plants.push(...values);
      }
    } else if (solid.surfaces) {
      if (solid.kind === "roof") for (const part of rainwater(solid, model.solids, style)) triangles(layer(part.material, part), part.positions);
      for (const face of solid.displaySurfaces ?? solid.surfaces) {
        const sink = layer(face.material, face.vault ? face : undefined);
        const offset = (sink.positions.length / 3) * 2;
        const uv = triangles(sink, face.positions, face.uvs);
        if (face.uvs) sink.charts.push({ offset, uv });
      }
    } else block(solid, model, layer);
  }
  return [...groups.values()].filter((group) => group.positions.length > 0);
}

/** A solid without parts: its block, with the finishes of its faces. */
function block(solid: StyledSolid, model: StyledModel, layer: (material: StyledMaterial) => Batch): void {
  const side = (a: Point, b: Point): Batch => {
    const near = (middle: Point): boolean => Math.hypot(middle.x - (a.x + b.x) / 2, middle.y - (a.y + b.y) / 2) < 1;
    if (solid.lining && solid.lined?.some(near)) return layer(solid.lining);
    if (solid.inside && !solid.outdoors?.some(near)) return layer(solid.inside);
    return layer(solid.sides ?? solid.material);
  };
  const discard: MeshSink = { positions: [], normals: [] };
  if (solid.regions) {
    for (const [finish, outlines] of [
      ["wood", solid.regions.wood],
      ["tiles", solid.regions.tiles]
    ] as const) {
      for (const outline of outlines)
        prism(outline, solid.bottom, solid.top, { caps: discard, sides: discard, top: layer(finish === "tiles" ? "tile" : "floor") });
    }
  }
  const top = solid.regions ? discard : solid.finish ? layer(solid.finish) : undefined;
  const faces = { caps: layer(solid.material), sides: side, ...(top ? { top } : {}), ...(solid.under ? { bottom: layer(solid.under) } : {}) };
  if (isChimneyBreast(solid)) for (const part of chimneySections(solid, model.solids)) prism(part.footprint, part.bottom, part.top, faces);
  else prism(solid.visualFootprint ?? solid.footprint, solid.bottom, solid.top, faces);
}

/** A mesh of triangles in one of the library's materials. */
export function meshFor(library: SkinLibrary, key: StyledMaterial, sink: MeshSink & { charts?: Batch["charts"] }): Mesh {
  const uv = planarUvs(sink.positions, sink.normals);
  for (const chart of sink.charts ?? []) uv.set(chart.uv, chart.offset);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(sink.positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(sink.normals, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  const mesh = new Mesh(geometry, library.get(key));
  mesh.userData.material = key;
  mesh.castShadow = !NO_SHADOW.has(key);
  mesh.receiveShadow = !SEE_THROUGH.has(key);
  return mesh;
}
