// The streets along a plot: where each runs, the pavement and kerb, and the road with its markings.
import {
  BoxGeometry,
  CanvasTexture,
  Color,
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
import type { Point, ResolvedGate, ResolvedPlotEdge } from "@plandl/core";
import type { SitePlan, StyledModel } from "../types.js";
import type { Joint } from "./figures.js";

/** An edge a street may run along, mm; `z` is the street's height, metres, when it is not the plot's. */
export type StreetEdge = Pick<ResolvedPlotEdge, "index" | "start" | "end" | "length" | "inward" | "beyond"> & { z?: number };

/** The edges round a plot and its gates, as far as the streets go by them. */
export interface Frontage {
  edges: readonly StreetEdge[];
  gates?: readonly Pick<ResolvedGate, "edge" | "start" | "end">[];
}

/** A street in its own frame, metres: x along the kerb from the middle of its edge, y into the property. */
export interface Street {
  index: number;
  /** A road with cars, or else a footpath. */
  road: boolean;
  /** Half the edge's length, and how far the street goes on either way. */
  half: number;
  left: number;
  right: number;
  frame: Matrix4;
  /** The stretches of the kerb with a gate behind them. */
  gates: [number, number][];
}

// In this frame +X follows the kerb, +Y points into the property. Centring
// at the edge midpoint keeps the two lanes consistent even after mirroring.
export function streets(plot: Frontage | undefined): Street[] {
  const edges = plot?.edges ?? [];
  const paths = edges.filter((e) => e.beyond === "ROAD" || e.beyond === "FOOTPATH");
  return paths.map(({ start, end, inward, length, beyond, index, z = 0 }) => {
    const angle = Math.atan2(-inward.x, inward.y);
    const frame = new Matrix4().makeRotationZ(angle);
    frame.setPosition((start.x + end.x) / 2000, (start.y + end.y) / 2000, z);
    const inverse = frame.clone().invert();
    const local = (p: Point): Vector3 => new Vector3(p.x / 1000, p.y / 1000, 0).applyMatrix4(inverse);
    const road = beyond === "ROAD";
    const half = length / 2000;
    // Continue the scene past the lot so people enter from out of shot.
    // Stop at adjoining streets and never extend back across a concave lot.
    const clear = edges.every((e) => local(e.start).y >= -0.001);
    function extent(sign: number): number {
      const corner = paths.some(
        (e) =>
          e.index !== index &&
          [e.start, e.end].some((p) => {
            const v = local(p);
            return Math.abs(v.x - sign * half) < 0.001 && Math.abs(v.y) < 0.001;
          })
      );
      return half + (clear && !corner ? (road ? 28 : 15) : 0);
    }
    const gates = (plot?.gates ?? [])
      .filter((g) => g.edge === index)
      .map((g): [number, number] => {
        const a = local(g.start).x;
        const b = local(g.end).x;
        return [Math.min(a, b), Math.max(a, b)];
      });
    return { index, road, half, frame, gates, left: -extent(-1), right: extent(1) };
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
  mesh: InstancedMesh;
  snowstorm(active: boolean): void;
}

// Paint the asphalt and lines on the same surface. Mipmaps average thin
// stripes at flyover distances instead of letting the depth test pick a
// different colour each frame. One repeat is four metres of roadway.
function roadDeck(length: number): { deck: Mesh; snowstorm(active: boolean): void } {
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
  const deck = new Mesh(new PlaneGeometry(length, 6), new MeshStandardMaterial({ map, roughness: 0.95 }));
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

// One static batch for paving and kerbs. Driveway crossovers get a flush kerb.
export function surface({ road, left, right, gates, frame, half }: Street): StreetSurface {
  const items: [Matrix4, Color][] = [];
  const part = new Object3D();
  // A plain continuation takes the vanishing point beyond the busy part
  // of the street. At a corner, the surface stops with its route.
  const start = road && left < -half ? left - 125 : left;
  const end = road && right > half ? right + 125 : right;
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
