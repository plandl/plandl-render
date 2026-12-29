// The streets along a plot: where each runs, the pavement and kerb, the road with its markings, and the corners they turn.
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3
} from "three";
import type { ColorRepresentation } from "three";
import type { Point, ResolvedGate } from "@plandl/core";
import { anticlockwise, clipConvex } from "@plandl/core/geometry";
import type { SitePlan, StyledModel } from "../types.js";
import type { Joint, Triple } from "./figures.js";
import { isStreet, neighbourhoodLayout, strip } from "./layout.js";
import type { Land, LandEdge, Zone } from "./layout.js";

/** An edge a street may run along, mm; `z` is the street's height, metres, when it is not the plot's. */
export type StreetEdge = LandEdge & { z?: number };

/** The edges round a plot and its gates, as far as the streets go by them. Without its corners, a road made up for a house on its own. */
export interface Frontage {
  edges: readonly StreetEdge[];
  points?: readonly Point[];
  gates?: readonly Pick<ResolvedGate, "edge" | "start" | "end">[];
}

/** A street in its own frame, metres: x along the kerb from the middle of its edge, y into the property. */
export interface Street {
  index: number;
  /** A road with cars, or else a footpath. */
  road: boolean;
  /** The street's land (layout.ts); none for a road made up for a house on its own. */
  zone?: Zone;
  /** Half the edge's length, and how far people and cars go on either way. */
  half: number;
  left: number;
  right: number;
  frame: Matrix4;
  /** The stretches of the kerb with a gate behind them. */
  gates: [number, number][];
}

/** How far a road made up for a house on its own goes on past either end of it, metres. */
const MADE_UP = 28;

const isLand = (plot: Frontage): plot is Frontage & Land => plot.points !== undefined;

// In this frame +X follows the kerb, +Y points into the property. Centring
// at the edge midpoint keeps the two lanes consistent even after mirroring.
export function streets(plot: Frontage | undefined): Street[] {
  if (!plot) return [];
  const layout = isLand(plot) ? neighbourhoodLayout(plot) : undefined;
  return plot.edges.filter(isStreet).map(({ start, end, inward, length, beyond, index, z = 0 }) => {
    const angle = Math.atan2(-inward.x, inward.y);
    const frame = new Matrix4().makeRotationZ(angle);
    frame.setPosition((start.x + end.x) / 2000, (start.y + end.y) / 2000, z);
    const inverse = frame.clone().invert();
    const local = (p: Point): number => new Vector3(p.x / 1000, p.y / 1000, 0).applyMatrix4(inverse).x;
    const half = length / 2000;
    const zone = layout?.get(index);
    // The zone is measured from the edge's first corner, which is at either end of the frame.
    const direction = local(start) < 0 ? 1 : -1;
    const reach = zone?.clear.map((u) => direction * (u / 1000 - half)) ?? [-half - MADE_UP, half + MADE_UP];
    const gates = (plot.gates ?? [])
      .filter((g) => g.edge === index)
      .map((g): [number, number] => {
        const a = local(g.start);
        const b = local(g.end);
        return [Math.min(a, b), Math.max(a, b)];
      });
    return { index, road: beyond === "ROAD", half, frame, gates, ...(zone ? { zone } : {}), left: Math.min(...reach), right: Math.max(...reach) };
  });
}

/** How wide the pavement is, and how high it and the road lie, metres. */
export const pavement = 2.5;
export const grade = 0.045;
export const asphalt = -0.014;

// A repeatable path in metres, with a short break between journeys.
// Tuck inactive actors below the ground so they cast no stray shadows.
export function passage(actor: Joint, left: number, right: number, direction: number, initial: number, gap: number): (travel: number) => void {
  const start = direction > 0 ? left : right;
  const distance = right - left;
  const cycle = distance + gap;
  const z = actor.position.z;
  const phase = (initial - start) * direction;
  return (travel) => {
    const u = MathUtils.euclideanModulo(travel + phase, cycle);
    const edge = Math.min(u, distance - u);
    actor.presence = MathUtils.smoothstep(edge, 0, Math.min(3, distance / 4));
    actor.position.x = start + direction * Math.min(u, distance);
    actor.position.z = edge <= 0 ? -8 : z;
  };
}

/** A street's paving, and its road under fresh snow or clear of it. */
export interface StreetSurface {
  mesh: Mesh;
  snowstorm(active: boolean): void;
}

// Paint the asphalt and lines on the same surface. Mipmaps average thin
// stripes at flyover distances instead of letting the depth test pick a
// different colour each frame. One repeat is four metres of roadway.
function roadDeck(length: number, geometry: BufferGeometry = new PlaneGeometry(length, 6)): { deck: Mesh; snowstorm(active: boolean): void } {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 384;
  const g = canvas.getContext("2d")!;
  g.scale(64, 64);
  g.fillStyle = "#51565a";
  g.fillRect(0, 0, 4, 6);
  g.fillStyle = "#eae6cc";
  g.fillRect(0.675, 3 - 0.0425, 1.85, 0.085);
  g.fillStyle = "#e4ded2";
  for (const d of [0.26, 5.74]) g.fillRect(0, d - 0.031, 4, 0.062);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = RepeatWrapping;
  map.repeat.x = length / 4;
  map.anisotropy = 4;
  const deck = new Mesh(geometry, new MeshStandardMaterial({ map, roughness: 0.95 }));
  deck.receiveShadow = true;
  // Soft tyre tracks are all that stays visible through fresh road snow.
  // Restore the exact dry markings without allocating another GPU texture.
  let dry: ImageData | undefined;
  function snowstorm(active: boolean): void {
    if (active === !!dry) return;
    if (dry) {
      g.putImageData(dry, 0, 0);
      dry = undefined;
    } else {
      dry = g.getImageData(0, 0, canvas.width, canvas.height);
      const snow = g.createLinearGradient(0, 0, 0, 6);
      snow.addColorStop(0, "#ecf3fa");
      for (const y of [0.76, 2.24, 3.76, 5.24]) {
        snow.addColorStop((y - 0.31) / 6, "#e1eaf3f0");
        snow.addColorStop(y / 6, "#c2cfe0a0");
        snow.addColorStop((y + 0.31) / 6, "#e1eaf3f0");
      }
      snow.addColorStop(1, "#ecf3fa");
      g.fillStyle = snow;
      g.fillRect(0, 0, 4, 6);
    }
    map.needsUpdate = true;
  }
  return { deck, snowstorm };
}

const SLABS = [0xc9c5ba, 0xc4bfb5, 0xcec9bd];

/** Triangles with one more attribute, `size` numbers a corner. */
function triangles(positions: number[], name: "color" | "uv", values: number[], size: number): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute(name, new Float32BufferAttribute(values, size));
  geometry.computeVertexNormals();
  return geometry;
}

// On a clipped run, intersect each paving course and the carriageway
// with the same finite allocation. World-space UVs keep the road paint
// and tyre tracks continuous across the resulting triangles.
function clippedSurface({ edge, start, end, pieces }: Zone, { road, frame }: Street): StreetSurface {
  const paving: number[] = [];
  const colors: number[] = [];
  const lane: number[] = [];
  const uv: number[] = [];
  const inverse = frame.clone().invert();
  const length = (end - start) / 1000;
  /** A course from `near` to `far` out from the edge, mm: the carriageway when it has no colour. */
  function band(near: number, far: number, z: number, paint?: ColorRepresentation): void {
    const outline = strip(edge, start, end, near, far);
    const c = paint === undefined ? undefined : new Color(paint);
    for (const piece of pieces) {
      const ring = anticlockwise(clipConvex(piece, outline));
      for (let i = 2; i < ring.length; i++) {
        for (const p of [ring[0]!, ring[i - 1]!, ring[i]!]) {
          const x = p.x / 1000;
          const y = p.y / 1000;
          if (c) {
            paving.push(x, y, z);
            colors.push(c.r, c.g, c.b);
          } else {
            const local = new Vector3(x, y, 0).applyMatrix4(inverse);
            lane.push(x, y, z);
            uv.push((local.x + length / 2) / length, (local.y + 8.5) / 6);
          }
        }
      }
    }
  }
  band(0, road ? 2320 : 2820, grade, 0xc9c5ba);
  band(road ? 2320 : 2820, road ? 2500 : 3000, grade + 0.022, 0xdad6ca);
  if (road) {
    band(2500, 8500, asphalt);
    band(8500, 8700, grade + 0.022, 0xc9c4b9);
    band(8700, 10400, grade, 0xbcb8ad);
  }
  const mesh = new Mesh(triangles(paving, "color", colors, 3), new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  mesh.receiveShadow = true;
  if (!lane.length) return { mesh, snowstorm: () => {} };
  const { deck, snowstorm } = roadDeck(length, triangles(lane, "uv", uv, 2));
  mesh.add(deck);
  return { mesh, snowstorm };
}

// One static batch for paving and kerbs. Driveway crossovers get a flush kerb.
export function surface(street: Street): StreetSurface {
  const { road, left, right, gates, frame, half, zone } = street;
  if (zone?.clipped) return clippedSurface(zone, street);
  const items: [Matrix4, Color][] = [];
  const part = new Object3D();
  // The road made up for a house on its own takes its vanishing point beyond
  // the busy part. A plot's road stops where its land does.
  const start = !zone && road && left < -half ? left - 125 : left;
  const end = !zone && road && right > half ? right + 125 : right;
  const length = end - start;
  const mid = (start + end) / 2;
  function slab(x: number, d: number, top: number, w: number, b: number, h: number, color: ColorRepresentation): void {
    part.position.set(x, -d, top - h / 2);
    part.scale.set(w, b, h);
    part.updateMatrix();
    items.push([part.matrix.clone(), new Color(color)]);
  }
  const width = road ? pavement : 3;
  const n = Math.ceil((right - left) / 1.15);
  const step = (right - left) / n;
  slab(mid, width / 2, grade - 0.012, length, width, 0.31, 0x968f84);
  for (let i = 0; i < n; i++) {
    const x = left + (i + 0.5) * step;
    const drive = gates.some(([a, b]) => x + step / 2 > a && x - step / 2 < b);
    for (let row = 0; row < 2; row++) {
      const b = (width - 0.18) / 2;
      slab(x, b * (row + 0.5), grade, step - 0.012, b - 0.012, 0.025, drive ? 0xafa99f : SLABS[(i + row) % 3]!);
    }
    slab(x, width - 0.09, drive ? grade : grade + 0.022, step - 0.01, 0.17, 0.12, 0xdad6ca);
  }
  if (road) {
    slab(mid, width + 3, asphalt - 0.08, length, 6, 0.17, 0x51565a);
    slab(mid, width + 6.1, grade + 0.022, length, 0.2, 0.34, 0xc9c4b9);
    slab(mid, width + 7.05, grade, length, 1.7, 0.32, 0xbcb8ad);
  }
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial({ roughness: 0.95 }), items.length);
  items.forEach(([matrix, color], i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color);
  });
  mesh.applyMatrix4(frame);
  mesh.receiveShadow = true;
  if (!road) return { mesh, snowstorm: () => {} };
  const { deck, snowstorm } = roadDeck(length);
  deck.position.set(mid, -width - 3, asphalt);
  mesh.add(deck);
  return { mesh, snowstorm };
}

/**
 * What the streets run along: the plot, or for a house on its own a road made up beyond its approach. That one is kept
 * out of the model, and a plot's own edges are used as they are. None for a site without a plot or a way in.
 */
export function frontage(plan: SitePlan, model: StyledModel): Frontage | undefined {
  if (plan.plot || plan.plans?.length || !model.entrances.length) return plan.plot;
  const { min, max } = model.bounds;
  const y = min.y - 7400;
  return {
    edges: [
      {
        start: { x: min.x - 4000, y },
        end: { x: max.x + 4000, y },
        inward: { x: 0, y: 1 },
        index: 1,
        beyond: "ROAD",
        length: max.x - min.x + 8000,
        z: model.ground / 1000 + 0.05
      }
    ]
  };
}

/**
 * Two streets' outer corner: the same kerbs, pavement and carriageway carried round the arc from one straight run to the
 * other, for a plot wound either way. None where the plot turns inwards or one of the edges has no street.
 */
export function streetCorner(edge: LandEdge, next: LandEdge): Mesh | undefined {
  if (!isStreet(edge) || !isStreet(next)) return undefined;
  const a = edge.inward;
  const b = next.inward;
  const turn = Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
  if (Math.abs(turn) < 0.001 || (next.end.x - edge.end.x) * a.x + (next.end.y - edge.end.y) * a.y <= 0) return undefined;
  const start = Math.atan2(-a.y, -a.x);
  const steps = Math.ceil(18 * Math.abs(turn));
  const positions: number[] = [];
  const colors: number[] = [];
  const point = (r: number, z: number, t: number): Triple => [r * Math.cos(start + turn * t), r * Math.sin(start + turn * t), z];
  /** A course between two radii, or a kerb's upright face where they are the same. */
  function course(from: number, to: number, z: number, paint: ColorRepresentation, bottom = z, first = 0, last = steps): void {
    const c = new Color(paint);
    for (let i = first; i < last; i++) {
      const A = point(from, bottom, i / steps);
      const B = point(to, z, i / steps);
      const C = point(to, z, (i + 1) / steps);
      const D = point(from, bottom, (i + 1) / steps);
      for (const p of turn > 0 ? [A, B, C, A, C, D] : [A, C, B, A, D, C]) {
        positions.push(...p);
        colors.push(c.r, c.g, c.b);
      }
    }
  }
  if (edge.beyond === "ROAD" && next.beyond === "ROAD") {
    course(0, 2.32, grade, 0xc9c5ba);
    course(2.32, 2.5, grade + 0.022, 0xdad6ca);
    course(2.5, 2.5, asphalt, 0xdad6ca, grade + 0.022);
    course(2.5, 8.5, asphalt, 0x51565a);
    course(8.5, 8.5, grade + 0.022, 0xc9c4b9, asphalt);
    course(8.5, 8.7, grade + 0.022, 0xc9c4b9);
    course(8.7, 10.4, grade, 0xbcb8ad);
    course(10.4, 10.4, -0.3, 0xbcb8ad, grade);
    const line = asphalt + 0.006;
    for (let i = 2; i < steps; i += 13) course(5.45, 5.55, line, 0xeae6cc, line, i, Math.min(i + 6, steps));
  } else {
    // A footpath joins the near pavement, never the traffic lanes.
    const end = edge.beyond === next.beyond ? 3 : pavement;
    course(0, end, grade, 0xc9c5ba);
    course(end, end, -0.3, 0xbcb8ad, grade);
  }
  const mesh = new Mesh(
    triangles(positions, "color", colors, 3),
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: DoubleSide })
  );
  mesh.position.set(edge.end.x / 1000, edge.end.y / 1000, 0);
  mesh.receiveShadow = true;
  mesh.name = "Street corner";
  return mesh;
}
