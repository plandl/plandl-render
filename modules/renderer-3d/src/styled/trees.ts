// Trees with real branches: a tapered trunk and stems, and on them cards of leaves, needles or fronds, one instanced draw
// for each kind over all the trees of a grove. Also takes down what the scenery's modules build.
import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3
} from "three";
import type { ColorRepresentation, Material, Texture } from "three";
import { treeType } from "@plandl/core/geometry";
import type { FestiveString } from "../scene.js";
import type { Season } from "../season.js";
import { blossomSpray, canopy } from "./foliage.js";
import { dropsLeaves } from "./tree-regions.js";
import type { SitePlan, StyledModel, StyleName, TreeKind, TreeSpec } from "./types.js";

/** What the garden and the land round it are built as: a group to add to the scene, and to take down again. */
export interface Scenery {
  readonly group: Group;
  /** Takes the group off the scene and frees all it holds. */
  dispose(): void;
}

/** Scenery that changes with the season. */
export interface SeasonalScenery extends Scenery {
  season(season: Season): void;
}

export interface Grove extends SeasonalScenery {
  /** The Christmas lights wound on the garden's own trees; empty for the trees round it. */
  readonly lights: readonly FestiveString[];
}

/** Takes a group off its scene and frees the geometry, materials and textures of every mesh in it. */
export function disposeScenery(group: Object3D): void {
  group.removeFromParent();
  group.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    if (object instanceof InstancedMesh) object.dispose();
    object.geometry.dispose();
    const material = object.material as Material & { map?: Texture | null };
    material.map?.dispose();
    material.dispose();
  });
}

/** The plan's trees as the scene stands them, in metres. */
export function treeSpecs(plan: SitePlan, model: StyledModel): TreeSpec[] {
  const byId = new Map(model.solids.map((s) => [s.id, s]));
  const trees: TreeSpec[] = [];
  for (const item of plan.furniture) {
    if (item.type !== "TREE") continue;
    const id = (item.prefix ?? "") + "furniture@" + item.location.line;
    const crown = byId.get(id);
    const base = byId.get(id + ":trunk");
    if (!base || !crown) continue;
    const xs = crown.footprint.map((p) => p.x);
    const ys = crown.footprint.map((p) => p.y);
    trees.push({
      id,
      storey: base.storey,
      x: (Math.min(...xs) + Math.max(...xs)) / 2000,
      y: (Math.min(...ys) + Math.max(...ys)) / 2000,
      z: base.bottom / 1000,
      r: (Math.max(...xs) - Math.min(...xs)) / 2000,
      h: (crown.top - base.bottom) / 1000,
      base: (crown.bottom - base.bottom) / 1000,
      type: treeType(item)
    });
  }
  return trees;
}

// The alpha mask is a spray of individual leaves. Mipmaps keep the distant
// silhouette soft and the same cutout also casts the sun shadow.
function spray(needle: boolean): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d")!;
  function stem(x: number, y: number, u: number, v: number, width: number): void {
    c.strokeStyle = "#8c8963";
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  }
  const greens = ["#c2d091", "#f7f6c0", "#abb784", "#e4ebbb"];
  stem(128, 256, 128, 12, 4);
  for (let i = 0; i < 16; i++) {
    const sign = i % 2 ? 1 : -1;
    const y = 246 - 14 * i;
    const w = (0.37 + 0.63 * Math.sin(i * 0.21)) * 92 * sign;
    stem(128, y, 128 + w, y - 45, 2);
    for (let j = 1; j <= 15; j++) {
      const t = j / 16;
      c.fillStyle = greens[j % 4]!;
      c.beginPath();
      c.ellipse(128 + t * w, y - 45 * t, needle ? 2.4 : 7, needle ? 18 : 14, sign * (j % 2 ? 0.22 : 1.4), 0, 2 * Math.PI);
      c.fill();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const up = new Vector3(0, 0, 1);
/** How much narrower a stem's far end is. */
const taper = 0.48;

// Place the bulb on the stem just drawn, in its unit cylinder coordinates.
// The seven-sided trunk narrows towards the top. Leave the lens exposed.
function bulb(bulbs: number[], stem: Object3D, t: number, angle: number): void {
  const r = 0.95 * (1 - (1 - taper) * t) + 0.012 / stem.scale.x;
  const p = new Vector3(r * Math.cos(angle), r * Math.sin(angle), t - 0.5).applyMatrix4(stem.matrix);
  bulbs.push(p.x * 1000, p.y * 1000, p.z * 1000);
}

function leafColour(type: TreeKind, style: StyleName): number {
  if (type === "CYPRESS") return 0x274734;
  if (type === "PINE") return 0x607b3c;
  if (type === "EVERGREEN") return 0x387844;
  if (type === "CONIFER") return 0x38604c;
  if (type === "PALM") return 0x659140;
  if (type === "BIRCH") return 0x94b858;
  if (type === "FRUIT") return 0x699448;
  return style === "country" ? 0x7b993f : style === "modern" ? 0x578247 : 0x417354;
}

type Batch = "wood" | "needles" | "fronds" | "evergreen" | "leaves" | "blossoms";

/** How far the branch `t` up a crown, 0 to 1, reaches, as a share of the crown's radius: the kind's silhouette. */
function crownReach(type: TreeKind, t: number): number {
  const arch = Math.sqrt(1 - (2 * t - 1) ** 2);
  if (type === "CYPRESS") return 0.43 * arch ** 0.65;
  if (type === "PINE") return Math.sqrt(1 - t);
  if (type === "BIRCH") return 0.72 * arch;
  if (type === "CONIFER") return (1 - t) * 0.97;
  if (type === "PALM") return 1 - 0.66 * t;
  return arch * (type === "FRUIT" ? 0.96 : 0.83);
}

/** How long a spray of leaves is on a branch `t` up a crown of radius `r` and height `depth`. */
function spraySize(type: TreeKind, t: number, r: number, depth: number): number {
  if (type === "CYPRESS") return r * 0.35 * (1 - t * 0.55);
  if (type === "PINE") return r * 0.54;
  if (type === "CONIFER") return Math.min(r * 0.8, depth * 0.2) * (1 - t * 0.69);
  if (type === "PALM") return r * 0.43;
  return Math.min(r * 0.55, depth * 0.37);
}

/**
 * The trees given, in a style's greens. Without a context they are the plan's own; `plot` is for those round a plot,
 * seen from further off, and `near` for those the renderer plants round a plan that has no plot.
 */
export function grove(trees: readonly TreeSpec[], style: StyleName, context?: "plot" | "near"): Grove {
  const compact = context === "plot";
  const group = new Group();
  const batches = new Map<Batch, [Matrix4, Color][]>();
  const dummy = new Object3D();
  const leafTypes: TreeKind[] = [];
  const flowerTypes: TreeKind[] = [];
  const updates: ((season: Season) => void)[] = [];
  const lights: FestiveString[] = [];
  function add(key: Batch, p: Vector3, q: Vector3, w: number, h: number, color: ColorRepresentation, roll = 0): void {
    const dir = q.clone().sub(p);
    dummy.position.lerpVectors(p, q, 0.5);
    dummy.quaternion.setFromUnitVectors(up, dir.clone().normalize());
    dummy.rotateZ(roll);
    dummy.scale.set(w, h, dir.length());
    dummy.updateMatrix();
    let items = batches.get(key);
    if (!items) batches.set(key, (items = []));
    items.push([dummy.matrix.clone(), new Color(color)]);
  }
  for (const { x, y, z, h, r, base, type, storey } of trees) {
    let seed = Math.round(x * 99991 + y * 3347 + h * 359);
    const rand = (): number => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const birch = type === "BIRCH";
    const cypress = type === "CYPRESS";
    // A pine of the coast, bare below and spread like an umbrella on top.
    const umbrella = type === "PINE";
    const pine = type === "CONIFER" || cypress || umbrella;
    const palm = type === "PALM";
    const bark = birch ? 0xded9c8 : palm ? 0x937054 : 0x604935;
    const green = leafColour(type, style);
    const at = (a: number, d: number, v: number): Vector3 => new Vector3(x + Math.cos(a) * d, y + Math.sin(a) * d, z + v);
    const stem = (p: Vector3, q: Vector3, d: number): void => add("wood", p, q, d, d, bark);
    const thick = Math.min(0.21, h * (birch ? 0.013 : 0.023));
    const depth = h - base;
    const trunk = at(0, 0, base + (palm ? depth * 0.42 : 0));
    // Only declared garden trees receive lights. Conifers retain the
    // scene's coloured spiral and star. The other trees lose their
    // foliage in winter or have fronds that follow the individual stems.
    const bulbs: number[] | null = !context && !pine ? [] : null;
    stem(at(0, 0, 0), trunk, thick);
    if (bulbs) {
      lights.push({ kind: "garden", storey: storey ?? 0, bulbs });
      const height = trunk.z - z;
      for (let i = 0; 0.4 + i * 0.095 < height; i++) bulb(bulbs, dummy, (0.4 + i * 0.095) / height, i * 0.95);
    }
    if (!palm) stem(trunk, at(0, 0, h - 0.12), thick * 0.53);
    // Trees round a plot have the same silhouette and leaf cards, with fewer
    // branches and open-ended stems at neighbourhood distances.
    const n = pine ? (compact ? 48 : 76) : palm ? 20 : 24;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const a = i * 2.4 + rand() * 0.48;
      const reach = crownReach(type, t);
      const origin = at(0, 0, base + depth * (palm ? 0.42 : pine ? t : t * 0.74));
      const tip = at(
        a,
        r * reach * (0.74 + rand() * 0.24),
        base + depth * (umbrella ? 0.64 + t * 0.3 : pine ? t * 0.92 : palm ? 0.1 + t * 0.85 : 0.14 + t * 0.69)
      );
      const elbow = origin.clone().lerp(tip, 0.48);
      elbow.z += (palm ? 0.31 : pine ? -0.025 : 0.045) * depth;
      stem(origin, elbow, thick * (pine ? 0.18 : 0.34));
      stem(elbow, tip, thick * 0.16);
      if (bulbs) {
        const count = Math.ceil(elbow.distanceTo(tip) / 0.4);
        for (let k = 0; k < count; k++) bulb(bulbs, dummy, (k + 0.8) / count, a);
      }
      const count = pine ? 9 : palm ? 10 : context ? 8 : 24;
      for (let j = 0; j < count; j++) {
        const b = a + rand() * 2.6 - 1.3;
        const k = j / count;
        // A palm's leaflets grow all along the frond, the others' leaves on its outer half.
        const start = !palm ? elbow.clone().lerp(tip, k) : k < 0.4 ? origin.clone().lerp(elbow, k / 0.4) : elbow.clone().lerp(tip, (k - 0.4) / 0.6);
        const size = spraySize(type, t, r, depth);
        const rise = pine ? 0.65 : palm ? -0.28 : rand() * 1.85 - 0.45;
        const end = start.clone().add(new Vector3(Math.cos(b), Math.sin(b), rise).multiplyScalar(size * (0.45 + 0.55 * rand())));
        const radial = Math.hypot(end.x - x, end.y - y);
        if (radial > r) {
          end.x = x + ((end.x - x) * r) / radial;
          end.y = y + ((end.y - y) * r) / radial;
        }
        end.z = MathUtils.clamp(end.z, z + base, z + h);
        if (j % 4 === 0 && !pine && !palm) stem(start, end, thick * 0.079);
        const tint = new Color(green).multiplyScalar((0.65 + rand() * 0.63) * (0.75 + t * 0.5));
        const roll = rand() * Math.PI;
        add(
          pine ? "needles" : palm ? "fronds" : type === "EVERGREEN" ? "evergreen" : "leaves",
          start,
          end,
          size * (context ? 1.2 : 0.83),
          1,
          tint,
          roll
        );
        if (dropsLeaves(type)) leafTypes.push(type);
        // The plan's own fruit trees already carry PlanDL's blossom geometry.
        if (context && type === "FRUIT" && j % 2 === 0) {
          add("blossoms", start, end, size * 0.88, 1, j % 3 ? 0xffbfd6 : 0xffeced, roll);
          flowerTypes.push(type);
        }
      }
    }
  }
  for (const [key, items] of batches) {
    const wood = key === "wood";
    const geometry = wood
      ? new CylinderGeometry(taper, 1, 1, compact ? 5 : 7, 1, compact).rotateX(Math.PI / 2)
      : new PlaneGeometry().rotateX(Math.PI / 2);
    const material = new MeshStandardMaterial(
      wood
        ? { roughness: 1 }
        : {
            map: typeof document === "undefined" ? null : key === "blossoms" ? blossomSpray() : spray(key === "needles" || key === "fronds"),
            side: DoubleSide,
            alphaTest: 0.34,
            roughness: 1,
            emissive: 0x101907
          }
    );
    const mesh = new InstancedMesh(geometry, material, items.length);
    mesh.name = key;
    items.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = !context;
    mesh.receiveShadow = true;
    if (key === "needles") updates.push(frosting(mesh));
    if (key === "leaves") updates.push(canopy(mesh, leafTypes));
    if (key === "blossoms") updates.push(canopy(mesh, flowerTypes));
    group.add(mesh);
  }
  return {
    group,
    lights,
    season(season) {
      for (const update of updates) update(season);
    },
    dispose: () => disposeScenery(group)
  };
}

/** Snow on a conifer's needles, more on some sprays than on others. */
function frosting(mesh: InstancedMesh): (season: Season) => void {
  const frost = new Color(0xe4edf3);
  const tint = new Color();
  const greens = mesh.instanceColor!.array.slice();
  let previous = 0;
  return ({ snow }) => {
    if (previous === snow) return;
    previous = snow;
    for (let i = 0; i < mesh.count; i++) {
      const load = 0.14 + 0.66 * Math.max(0, Math.sin(i * 23.7));
      mesh.setColorAt(i, tint.fromArray(greens, i * 3).lerp(frost, snow * load));
    }
    mesh.instanceColor!.needsUpdate = true;
  };
}
