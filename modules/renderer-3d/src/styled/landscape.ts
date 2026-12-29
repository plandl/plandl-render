// The land round the model: distant woods, and round a plan without a plot its garden too, with a paved approach,
// flower beds, trees and blades of grass. One instanced draw for each shape.
import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D
} from "three";
import type { BufferGeometry, ColorRepresentation, Matrix4 } from "three";
import type { Point } from "@plandl/core";
import type { Elevations } from "./details.js";
import { planting } from "./plotless.js";
import { disposeScenery } from "./trees.js";
import type { SeasonalScenery } from "./trees.js";
import type { SitePlan, StyledModel, TreeSpec } from "./types.js";

export interface LandscapeInput {
  model: StyledModel;
  plan: SitePlan;
  /** How deep the snow lies, 0 to 1: the uniform the season sets. */
  snowDepth: { value: number };
  /** Its front doors, to pave the way to when the plan has no plot. */
  elevation?: Pick<Elevations, "entries"> | undefined;
}

export interface Landscape extends SeasonalScenery {
  /** The trees near a plan without a plot, for a grove; in the group's own place, their z included. */
  readonly near: readonly TreeSpec[];
  /** The slabs of the approach, each a unit box placed in the group; empty with a plot. */
  readonly paving: readonly Matrix4[];
  /** Whether it casts shadows, which only the garden of a plan without a plot ever does. */
  castShadow(on: boolean): void;
}

type Place = (x: number, y: number, z: number, w: number, d: number, h: number, color: ColorRepresentation, angle?: number, lean?: number) => Matrix4;

/** How many of a shape make it the grass, which snow covers and which is too fine for ambient occlusion. */
const GRASS_COUNT = 15000;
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

export function landscape({ model, plan, snowDepth, elevation }: LandscapeInput): Landscape {
  const { plot } = plan;
  const group = new Group();
  const ground = model.ground / 1000;
  group.position.z = ground;
  let seed = 203;
  const rand = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  // Collect transforms by geometry, then upload one instanced draw per shape.
  const batches = new Map<BufferGeometry, [Matrix4, Color][]>();
  const dummy = new Object3D();
  function batch(geometry: BufferGeometry): Place {
    const items: [Matrix4, Color][] = [];
    batches.set(geometry, items);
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
  const pine = batch(new ConeGeometry(0.5, 1, 10).rotateX(Math.PI / 2));
  const trunk = batch(new CylinderGeometry(0.36, 0.5, 1, 8).rotateX(Math.PI / 2));
  const greens = [0x23483f, 0x315645, 0x365745, 0x45674d];
  // A distant pine: a trunk and a stack of cones.
  function distantTree(x: number, y: number, h: number): void {
    trunk(x, y, h * 0.27, h * 0.045, h * 0.045, h * 0.54, 0x614b38);
    const color = greens[Math.floor(rand() * 4)]!;
    for (let j = 0; j < 8; j++) {
      const width = h * (0.49 - j * 0.046);
      pine(x, y, h * (0.32 + j * 0.084), width, width, h * 0.34, color, rand() * 6, rand() * 0.12 - 0.06);
    }
  }
  const near: TreeSpec[] = [];
  const paving: Matrix4[] = [];
  let paved: BufferGeometry | undefined;
  if (plot) {
    // Keep the simple pines well behind the detailed trees and neighbours.
    // The plot itself is planted as the plan says, with nothing added here.
    const { minX, maxX, minY, maxY } = plot.bounds;
    const cx = (minX + maxX) / 2000;
    const cy = (minY + maxY) / 2000;
    const radius = Math.hypot(maxX - minX, maxY - minY) / 2000;
    for (let i = 0; i < 480; i++) {
      const a = rand() * Math.PI * 2;
      const r = radius + 32 + rand() * 46;
      distantTree(cx + r * Math.cos(a), cy + r * Math.sin(a), 3 + rand() * 8);
    }
  } else {
    const garden = planting(model);
    const { cx, cy, w, d, clear } = garden;
    const street = model.bounds.min.y / 1000 - STREET;
    const box = batch(new BoxGeometry());
    // Keep the approach separate from the snow-covered foundation beds.
    paved = new BoxGeometry();
    const paver = batch(paved);
    const leaf = batch(new DodecahedronGeometry(0.5, 0));
    const blade = batch(new ConeGeometry(0.5, 1, 4).rotateX(Math.PI / 2));
    for (const entry of elevation?.entries ?? []) {
      for (let j = 0; j < 18; j++) {
        const point = entry.point(entry.face + 0.365 + j * 0.73);
        const width = entry.width + 0.52;
        if (walled(model, point, entry.angle, width) || point.y < street) break;
        paving.push(paver(point.x, point.y, 0.022, width, 0.69, 0.05, 0xbab3a1, entry.angle));
      }
    }
    const radius = Math.hypot(w, d) / 2;
    for (let i = 0; i < 620; i++) {
      const angle = rand() * Math.PI * 2;
      const r = radius * 2.4 + 18 + rand() * 55;
      distantTree(cx + r * Math.cos(angle), cy + r * Math.sin(angle), 3 + rand() * 8);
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
      near.push({ x, y, z: ground, r: h * 0.29, h, base: h * 0.31, type: h > 6 ? "DECIDUOUS" : "CONIFER" });
    }
    // Foundation beds with flowering perennials, low shrubs and ornamental grasses.
    for (const [x, y, w, d] of garden.beds) {
      box(x, y, 0.018, w, d, 0.04, 0x493725);
      for (let i = 0; i < w * d * 8; i++) {
        // Keep foliage, including its full radius, inside the bed.
        const u = x + (rand() - 0.5) * (w - 0.48);
        const v = y + (rand() - 0.5) * (d - 0.48);
        const s = 0.29 + rand() * 0.57;
        leaf(u, v, s * 0.32, s, s, s * 0.79, rand() < 0.5 ? 0x54672d : 0x36512c, rand() * 6);
        if (rand() >= 0.55) continue;
        for (let k = 0; k < 14; k++) {
          const a = rand() * 6.28;
          const r = rand() * s * 0.42;
          const f = u + Math.cos(a) * r;
          const g = v + Math.sin(a) * r;
          const h = s * (0.64 + rand() * 0.35);
          blade(f, g, h * 0.5, 0.035, 0.035, h, 0x68803c);
          leaf(f, g, h, 0.049, 0.049, 0.13, i % 3 ? 0x9978c2 : 0xffebbf, a, 0.2);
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

  const parts: { mesh: InstancedMesh; material: MeshStandardMaterial; grass: boolean }[] = [];
  for (const [geometry, items] of batches) {
    const material = new MeshStandardMaterial({ roughness: 1, flatShading: true });
    const mesh = new InstancedMesh(geometry, material, items.length);
    items.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    const grass = items.length > GRASS_COUNT;
    mesh.userData.noAO = grass;
    if (geometry !== paved) whiten(material, snowDepth);
    parts.push({ mesh, material, grass });
    group.add(mesh);
  }
  const autumn = new Color(0xffbb72);
  return {
    group,
    near,
    paving,
    season(season) {
      for (const { mesh, material, grass } of parts) {
        // Snow buries the grass.
        if (grass) mesh.scale.z = Math.max(0.01, 1 - season.snow);
        mesh.visible = mesh.scale.z > 0.01;
        material.color.setRGB(1, 1, 1).lerp(autumn, season.turn * 0.5);
      }
    },
    castShadow(on) {
      for (const { mesh } of parts) mesh.castShadow = on && !plot;
    },
    dispose: () => disposeScenery(group)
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
