// The land round the model: distant woods and the grass of a plot's lawn, or round a plan without a plot its garden, with
// a paved approach, flower beds, trees and grass. One instanced draw for each shape.
import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D
} from "three";
import type { BufferGeometry, ColorRepresentation, Matrix4, Texture } from "three";
import type { Point } from "@plandl/core";
import type { Entrance } from "../scene.js";
import type { Season } from "../season.js";
import { coastField } from "./beach.js";
import type { Elevations } from "./details.js";
import { borderFlower } from "./flowers.js";
import { grassTuft, seedLawn } from "./groundcover.js";
import { planting } from "./plotless.js";
import type { Planting } from "./plotless.js";
import { borderShrub } from "./shrubs.js";
import { localTree, treeKind } from "./tree-regions.js";
import type { TreeRegion } from "./tree-regions.js";
import { disposeScenery } from "./trees.js";
import type { SeasonalScenery } from "./trees.js";
import type { SitePlan, StyledModel, TreeRoot, TreeSpec } from "./types.js";

export interface LandscapeInput {
  model: StyledModel;
  plan: SitePlan;
  /** How deep the snow lies, 0 to 1: the uniform the season sets. */
  snowDepth: { value: number };
  /** Its front doors, to pave the way to when the plan has no plot. */
  elevation?: Pick<Elevations, "entries"> | undefined;
  /** Whose trees grow here; the temperate ones when it is not given. */
  region?: TreeRegion;
  /** What the soil of the beds round a plan without a plot looks like. It stays the caller's to free. */
  mulch?: Texture | null | undefined;
}

export interface Landscape extends SeasonalScenery {
  /** The trees near a plan without a plot, for a grove; in the group's own place, their z included. */
  readonly near: readonly TreeSpec[];
  /** The slabs of the approach, each a unit box placed in the group; empty with a plot. */
  readonly paving: readonly Matrix4[];
  /** Whether it casts shadows, which only the garden of a plan without a plot ever does. */
  castShadow(on: boolean): void;
  /** Plants the trees of another climate in the same places: `near` changes, and the distant woods. */
  plant(region: TreeRegion): void;
}

type Place = (x: number, y: number, z: number, w: number, d: number, h: number, color: ColorRepresentation, angle?: number, lean?: number) => Matrix4;

/** What a shape is, when the season or the climate changes it. */
interface Shape {
  /** Grass is buried by snow and too fine for ambient occlusion; flowers stand only while they bloom; paving is swept. */
  kind?: "grass" | "flower" | "shrub" | "paving" | "woods";
  map?: Texture | null | undefined;
}

/** One draw of the land. */
interface Part {
  mesh: InstancedMesh;
  material: MeshStandardMaterial;
  kind: Shape["kind"];
}

/** What the land's colours turn towards in autumn. */
const AUTUMN = new Color(0xffbb72);

/** A tree of the distant woods, metres from the group. */
interface DistantTree {
  x: number;
  y: number;
  h: number;
  draw: number;
}

/** The seeds the garden and the distant woods are planted by. */
const GARDEN_SEED = 203;
const WOODS_SEED = 1307;
/** Where the street in front of a plan without a plot begins (neighbourhood/street.ts), metres before the building. */
const STREET = 7.4;

/** Whether a wall stands on the ground where a slab would lie. */
function walled(model: StyledModel, { x, y }: Point, angle: number, width: number): boolean {
  const reachX = Math.max(350, Math.abs(Math.cos(angle)) * width * 500);
  const reachY = Math.max(350, Math.abs(Math.sin(angle)) * width * 500);
  return model.solids.some((s) => {
    if (s.kind !== "wall" || s.bottom > model.ground + 500 || s.top <= model.ground) return false;
    const xs = s.footprint.map((p) => p.x);
    const ys = s.footprint.map((p) => p.y);
    return (
      Math.min(...xs) < x * 1000 + reachX &&
      Math.max(...xs) > x * 1000 - reachX &&
      Math.min(...ys) < y * 1000 + reachY &&
      Math.max(...ys) > y * 1000 - reachY
    );
  });
}

/** Plants a distant tree as a few cones or clumps on a trunk, of the kind the climate has there. */
function distantTree({ x, y, h, draw }: DistantTree, region: TreeRegion, rand: () => number, pine: Place, foliage: Place, trunk: Place): void {
  const type = treeKind(region, "forest", draw);
  const palm = type === "PALM";
  const birch = type === "BIRCH";
  const umbrella = type === "PINE";
  const stem = h * (palm ? 0.81 : umbrella ? 0.78 : 0.56);
  trunk(x, y, stem / 2, h * 0.04, h * 0.04, stem, birch ? 0xd6cec1 : 0x604732);
  if (type === "CONIFER" || type === "CYPRESS") {
    const slender = type === "CYPRESS";
    const green = slender ? 0x213f2d : draw < 0.5 ? 0x315645 : 0x3c6247;
    for (let i = 0; i < 6; i++) {
      const width = h * (slender ? 0.21 - i * 0.018 : 0.52 - i * 0.071);
      pine(x, y, h * (0.34 + 0.094 * i), width, width, h * 0.38, green, rand() * 6, rand() * 0.09 - 0.045);
    }
    return;
  }
  if (palm) {
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4;
      const r = h * 0.105;
      foliage(x + r * Math.sin(a), y - r * Math.cos(a), stem + h * 0.052, h * 0.09, h * 0.36, h * 0.075, 0x547537, a, 0.65 - 0.12 * i);
    }
    return;
  }
  const color = birch ? 0x79964b : umbrella ? 0x466335 : type === "EVERGREEN" ? 0x2e6138 : 0x52733b;
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4 + draw * 6;
    const r = i === 0 ? 0 : h * (birch ? 0.09 : 0.148);
    const w = h * (birch ? 0.24 : 0.38);
    const z = h * ((umbrella ? 0.85 : 0.65) + (i === 0 ? 0.08 : -0.035 * rand()));
    foliage(x + r * Math.cos(a), y + r * Math.sin(a), z, w, w, h * (umbrella ? 0.23 : birch ? 0.57 : 0.45), color, a, 0.22);
  }
}

/**
 * Whether a crown of height `h` would stand before the way in. It can be on any side of the house: the whole of that
 * elevation is kept open with its gable, and the oblique view into a porch at a corner.
 */
function hidesEntrance(entry: Entrance | undefined, { cx, cy, w, d }: Planting, x: number, y: number, h: number): boolean {
  if (!entry) return false;
  const { out } = entry;
  if ((x - cx) * out.x + (y - cy) * out.y <= 0) return false;
  const across = (x - cx) * out.y - (y - cy) * out.x;
  const door = (entry.x / 1000 - cx) * out.y - (entry.y / 1000 - cy) * out.x;
  if (door * across > 0 && Math.abs(door) > Math.min(w, d) * 0.18) return true;
  return Math.abs(across) < (Math.abs(out.y) * w + Math.abs(out.x) * d) * 0.58 + h * 0.5;
}

export function landscape({ model, plan, snowDepth, elevation, region = "temperate", mulch }: LandscapeInput): Landscape {
  const { plot } = plan;
  const group = new Group();
  const ground = model.ground / 1000;
  group.position.z = ground;
  let seed = GARDEN_SEED;
  const rand = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  // Collect transforms by geometry, then upload one instanced draw per shape.
  let batches: { geometry: BufferGeometry; shape: Shape; items: [Matrix4, Color][] }[] = [];
  const dummy = new Object3D();
  function batch(geometry: BufferGeometry, shape: Shape = {}): Place {
    const items: [Matrix4, Color][] = [];
    batches.push({ geometry, shape, items });
    return (x, y, z, w, d, h, color, angle = 0, lean = 0) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(w, d, h);
      dummy.rotation.set(lean, 0, angle);
      dummy.updateMatrix();
      const matrix = dummy.matrix.clone();
      items.push([matrix, new Color(color).multiplyScalar(0.75 + rand() * 0.45)]);
      return matrix;
    };
  }
  const roots: TreeRoot[] = [];
  const far: DistantTree[] = [];
  const paving: Matrix4[] = [];
  const blade = batch(grassTuft(), { kind: "grass" });
  if (plot) {
    // Keep the distant woods well behind the detailed trees and neighbours, and out of a ravine and the sea.
    // The plot itself is planted as the plan says, with only grass on its lawn added here.
    const cliffs = plot.edges.filter((edge) => edge.beyond === "CLIFF");
    const coast = coastField(plot);
    const { minX, maxX, minY, maxY } = plot.bounds;
    const cx = (minX + maxX) / 2000;
    const cy = (minY + maxY) / 2000;
    const radius = Math.hypot(maxX - minX, maxY - minY) / 2000;
    for (let i = 0; i < 480; i++) {
      const a = rand() * Math.PI * 2;
      const r = radius + 32 + rand() * 46;
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      if (coast && coast(x, y) > -2) continue;
      if (cliffs.some(({ inward, start }) => (x - start.x / 1000) * inward.x + (y - start.y / 1000) * inward.y < 0)) continue;
      far.push({ x, y, h: 3 + rand() * 8, draw: rand() });
    }
    seedLawn(model, rand, blade);
  } else {
    const box = batch(new BoxGeometry(), { map: mulch });
    // Keep the approach separate from the snow-covered foundation beds.
    const paver = batch(new BoxGeometry(), { kind: "paving" });
    const shrub = batch(borderShrub(), { kind: "shrub" });
    const flowers = [batch(borderFlower(false), { kind: "flower" }), batch(borderFlower(true), { kind: "flower" })] as const;
    const garden = planting(model);
    const { cx, cy, w, d, clear } = garden;
    const street = model.bounds.min.y / 1000 - STREET;
    for (const entry of elevation?.entries ?? []) {
      for (let j = 0; j < 18; j++) {
        const point = entry.point(entry.face + 0.365 + j * 0.73);
        const width = entry.width + 0.52;
        if (walled(model, point, entry.angle, width) || point.y < street) break;
        paving.push(paver(point.x, point.y, 0.023, width, 0.69, 0.048, 0xbab3a1, entry.angle));
      }
    }
    const radius = Math.hypot(w, d) / 2;
    for (let i = 0; i < 620; i++) {
      const angle = rand() * Math.PI * 2;
      const r = radius * 2.4 + 18 + rand() * 55;
      far.push({ x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle), h: 3 + rand() * 8, draw: rand() });
    }
    for (let i = 0; i < 74; i++) {
      const angle = i * 2.4 + rand() * 0.4;
      const x = cx + (w * 0.66 + 5 + rand() * 9) * Math.cos(angle);
      const y = cy + (d * 0.66 + 5 + rand() * 9) * Math.sin(angle);
      const h = 3 + rand() * 5;
      if (y < street + h * 0.29) continue;
      if (!clear(x, y, h * 0.29) || garden.inside(x, y)) continue;
      const gap = Math.hypot(Math.max(0, Math.abs(x - cx) - w / 2), Math.max(0, Math.abs(y - cy) - d / 2));
      if (gap < h * 0.29 + 2) continue;
      // Keep the default front camera's line of sight open.
      if (y < cy && Math.abs(x - cx) < w * 0.56 + 2) continue;
      if (hidesEntrance(model.entrances[0], garden, x, y, h)) continue;
      roots.push({ x, y, z: ground, r: h * 0.29, h, base: h * 0.31, setting: h < 5 ? "garden" : "forest", draw: rand() });
    }
    // Foundation beds with low shrubs and flowering perennials among them.
    for (const [x, y, w, d] of garden.beds) {
      box(x, y, 0.018, w, d, 0.04, mulch ? 0xffffff : 0x493725);
      for (let i = 0; i < w * d * 8; i++) {
        // Keep foliage, including its full radius, inside the bed.
        const u = x + (rand() - 0.5) * (w - 0.48);
        const v = y + (rand() - 0.5) * (d - 0.48);
        const s = 0.29 + rand() * 0.57;
        shrub(u, v, s * 0.32, s, s, s * 0.79, rand() < 0.5 ? 0x54672d : 0x36512c, rand() * 6);
        if (rand() >= 0.85) continue;
        for (let k = 0; k < 8; k++) {
          const a = rand() * 2 * Math.PI;
          const r = s * (0.08 + 0.23 * rand());
          const h = Math.min(0.94, s * (0.91 + rand() * 0.42) + 0.08);
          const width = Math.min(h, s * 1.09);
          flowers[i % 2 ? 1 : 0](u + Math.cos(a) * r, v + Math.sin(a) * r, 0.038, width, width, h, 0xffffff, a);
        }
      }
    }
    for (let i = 0; i < 22000; i++) {
      const x = cx + (rand() - 0.5) * (w + 22);
      const y = cy + (rand() - 0.5) * (d + 22);
      if (garden.inside(x, y) || !clear(x, y) || y < street) continue;
      const h = 0.04 + rand() ** 3 * 0.19;
      blade(x, y, h * 0.38, 0.028, 0.026, h, rand() < 0.5 ? 0x87964c : 0x647739, rand() * 6, 0.42);
    }
  }

  let parts: Part[] = [];
  let near: TreeSpec[] = [];
  let shadows = true;
  let current: Season | undefined;
  /** Uploads what has been planted since the last time. */
  function finish(): void {
    for (const { geometry, shape, items } of batches) {
      if (!items.length) {
        geometry.dispose();
        continue;
      }
      const { kind, map } = shape;
      const coloured = kind === "grass" || kind === "shrub" || kind === "flower";
      const material = new MeshStandardMaterial({
        roughness: 1,
        flatShading: true,
        map: map ?? null,
        ...(coloured ? { vertexColors: true, side: DoubleSide } : {})
      });
      const mesh = new InstancedMesh(geometry, material, items.length);
      items.forEach(([matrix, color], i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color);
      });
      if (kind) mesh.name = kind;
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      mesh.userData.noAO = kind === "grass";
      if (kind !== "paving") whiten(material, snowDepth);
      const part: Part = { mesh, material, kind };
      if (current) show(part, current);
      parts.push(part);
      group.add(mesh);
    }
    batches = [];
  }
  function show({ mesh, material, kind }: Part, season: Season): void {
    if (kind === "grass") {
      mesh.scale.z = Math.max(0.01, 1 - season.snow);
      // The tufts of a plot stand on its lawn, above this group's own ground: they shrink towards that.
      if (plot) mesh.position.z = -ground * (1 - mesh.scale.z);
    }
    if (kind === "flower") mesh.scale.z = Math.max(0.01, season.bloom * (1 - season.snow));
    mesh.visible = mesh.scale.z > 0.01;
    material.color.setRGB(1, 1, 1).lerp(AUTUMN, season.turn * 0.5);
  }
  // The distant woods keep the same places and a handful of draws. Planting others leaves the lawn, paths and beds alone.
  function plant(climate: TreeRegion): void {
    near = roots.map((root) => localTree(root, climate));
    for (const { mesh, material, kind } of parts) {
      if (kind !== "woods") continue;
      mesh.removeFromParent();
      mesh.dispose();
      mesh.geometry.dispose();
      material.dispose();
    }
    parts = parts.filter(({ kind }) => kind !== "woods");
    seed = WOODS_SEED;
    const pine = batch(new ConeGeometry(0.5, 1, 9).rotateX(Math.PI / 2), { kind: "woods" });
    const foliage = batch(new DodecahedronGeometry(0.5), { kind: "woods" });
    const trunk = batch(new CylinderGeometry(0.33, 0.5, 1, 7).rotateX(Math.PI / 2), { kind: "woods" });
    for (const tree of far) distantTree(tree, climate, rand, pine, foliage, trunk);
    finish();
  }
  finish();
  plant(region);
  return {
    group,
    get near() {
      return near;
    },
    paving,
    season(season) {
      current = season;
      for (const part of parts) show(part, season);
    },
    castShadow(on) {
      shadows = on && !plot;
      for (const { mesh } of parts) mesh.castShadow = shadows;
    },
    plant,
    dispose() {
      // The soil's texture is the caller's.
      for (const { material } of parts) material.map = null;
      disposeScenery(group);
    }
  };
}

/** Snow on whatever faces up, as deep as the season has it. */
function whiten(material: MeshStandardMaterial, snowDepth: { value: number }): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms["coverSnow"] = snowDepth;
    shader.fragmentShader =
      "uniform float coverSnow;\n" +
      shader.fragmentShader.replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
      float upFacing=inverseTransformDirection(normal,viewMatrix).z;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.91,.94,.98),coverSnow*smoothstep(.08,.65,upFacing));`
      );
  };
}
