// The life inside the house: curtains that stir at the windows, a picture on the television, a cup of coffee on its table
// and a cat asleep on the sofa. They move only while somebody is near enough to see them.
import {
  Box3,
  CircleGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Sphere,
  Vector3
} from "three";
import type { BufferGeometry, Camera, Material, Object3D, PointLight } from "three";
import type { Point, WallSide } from "@plandl/core";
import { lightMaterials } from "../lighting.js";
import type { LightingUniforms } from "../lighting.js";
import { designs } from "../styles.js";
import type { Scenery } from "../trees.js";
import type { SitePlan, StyledModel, StyledPart, StyledSolid, StyleName } from "../types.js";
import { sleepingCat } from "./cat.js";
import { coffee } from "./coffee.js";
import { seascape, surface } from "./effects.js";
import type { EffectMaterial } from "./effects.js";

/** Something that moves: what is drawn, and how it stands at a time in seconds. */
export interface Detail {
  mesh: Object3D;
  update(time: number): void;
}

/** A detail with a design for each style. */
interface StyledDetail extends Detail {
  style(name: StyleName): void;
}

/** A fire the viewer keeps, as far as it flickers: its flames (effects.ts fireSurface), its light and how bright that is. */
export interface Fire {
  flames: Mesh<BufferGeometry, EffectMaterial>;
  light: PointLight;
  /** The light's intensity when the fire burns steadily, candela. */
  power: number;
}

export interface Inhabited extends Scenery {
  style(name: StyleName): void;
  /** Shows what is on the storeys up to `cut`. */
  show(cut: number): void;
  /** Moves on to `now` (milliseconds) what the camera sees, and says whether it wants another frame. */
  frame(camera: Camera, animate: boolean, now: number): boolean;
}

/** Whether a solid is a curtain drawn here, hanging in folds, rather than as the scene has it. */
export const isDrape = (s: StyledSolid): boolean => s.kind === "curtain" && s.material === "linen" && s.footprint.length === 4;

type Corners = [Point, Point, Point, Point];

/** The middle of a part, metres, at its top or a height given in millimetres. */
function center(part: { footprint: Point[]; top: number }, z = part.top): Vector3 {
  const p = new Vector3();
  for (const v of part.footprint) {
    p.x += v.x;
    p.y += v.y;
  }
  p.divideScalar(part.footprint.length);
  p.z = z;
  return p.multiplyScalar(0.001);
}

// Local front is -Y. Use the depth edge of the compiled footprint, so
// placement works on mirrored plans and on translated, prefixed site solids.
function heading(s: { footprint: Point[] }): number {
  const [a, , , b] = s.footprint as Corners;
  return Math.atan2(b.x - a.x, a.y - b.y);
}

function curtain(s: StyledSolid, fabric: Material): Detail {
  const [a, b] = s.footprint as Corners;
  const w = Math.hypot(b.x - a.x, b.y - a.y) / 1000;
  const h = (s.top - s.bottom) / 1000;
  const folds = Math.max(2, Math.round(w / 0.09));
  const across = folds * 12;
  const rows = 32;
  const geometry = new PlaneGeometry(1, 1, across, rows);
  const pos = geometry.getAttribute("position");
  const colors: number[] = [];
  const mesh = new Mesh(geometry, fabric);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.position.copy(center(s));
  mesh.rotation.z = heading(s);
  const phase = a.x * 0.006 + a.y * 0.003;
  for (let k = 0; k < pos.count; k++) {
    const i = k % (across + 1);
    const j = Math.floor(k / (across + 1));
    const f = 0.86 + 0.14 * Math.cos((2 * Math.PI * folds * i) / across);
    const trim = j === rows - 1 || i === 1 || i === across - 1;
    colors.push(f, f * (trim ? 0.79 : 1), f * (trim ? 0.52 : 1));
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  // Pins at the rod stay still. The lower fabric opens into the window,
  // with a slightly different delay at each fold and a lifted hem.
  const side = s.id.endsWith(":start") ? 1 : -1;
  const along = (b.x - a.x) * Math.cos(mesh.rotation.z) + (b.y - a.y) * Math.sin(mesh.rotation.z);
  const sign = along > 0 ? side : -side;
  function update(t: number): void {
    const breeze = t * 1.28 + phase;
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      const wave = breeze - 3 * v;
      const sway = v * v * (0.047 + 0.04 * Math.sin(wave) + 0.007 * Math.sin(2.6 * wave));
      for (let i = 0; i <= across; i++) {
        const u = i / across;
        const edge = 0.5 + sign * (u - 0.5);
        const fold = 2 * Math.PI * folds * u;
        const x = w * (u - 0.5) + sign * edge * sway;
        const y = 0.039 * Math.sin(fold + 0.3 * v * Math.sin(wave + u)) - 0.019 * v * (1 + Math.sin(wave + u * 3));
        const tab = j === 0 ? 0.024 * Math.pow(Math.cos(fold), 6) : 0;
        const z = tab - h * v + v * v * (0.008 + 0.006 * Math.sin(fold) + 0.012 * edge * Math.sin(wave));
        pos.setXYZ(j * (across + 1) + i, x, y, z);
      }
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  }
  update(0);
  geometry.computeBoundingSphere();
  // Room for the fabric to move in.
  geometry.boundingSphere!.radius += 0.12;
  return { mesh, update };
}

// A soft contact patch also grounds small objects when screen AO is disabled.
function contact(parent: Object3D, rx: number, ry: number): void {
  const g = new CircleGeometry(1, 48);
  const colors = [1, 1, 1, 0.55];
  for (let i = 1; i < g.getAttribute("position").count; i++) colors.push(1, 1, 1, 0);
  g.setAttribute("color", new Float32BufferAttribute(colors, 4));
  const shadow = new Mesh(g, new MeshBasicMaterial({ color: 0x200e05, vertexColors: true, transparent: true, depthWrite: false }));
  shadow.position.z = 1;
  shadow.scale.set(rx, ry, 1);
  parent.add(shadow);
}

/** The picture on a stand's television; none when the stand has no television of the usual shape. */
function television(s: StyledSolid, parts: readonly StyledPart[]): Detail | undefined {
  const panel = parts.find((p) => p.material === "dark" && p.bottom > s.top && p.top - p.bottom > 100);
  if (!panel || panel.footprint.length !== 4) return undefined;
  const [a, b, , d] = panel.footprint as Corners;
  const w = Math.hypot(b.x - a.x, b.y - a.y) / 1000;
  const h = (panel.top - panel.bottom) / 1000;
  if (Math.abs(w / h - 16 / 9) > 0.05) return undefined;
  const mesh = surface(w - 0.027, h - 0.027, seascape);
  mesh.rotation.set(Math.PI / 2, 0, heading(s), "ZXY");
  mesh.position.copy(center(panel, (panel.bottom + panel.top) / 2));
  mesh.translateZ(Math.hypot(d.x - a.x, d.y - a.y) / 2000 + 0.001);
  return {
    mesh,
    update(t) {
      mesh.material.seconds.value = t;
    }
  };
}

// Keep the contact shadow and placement on a stable group. Only the style's own
// model shows and moves. All of them are registered with the same lighting and
// disposal passes as the rest of the room.
function styledDetail(make: (name: StyleName) => Detail): StyledDetail {
  const mesh = new Group();
  mesh.scale.setScalar(0.001);
  const variants = (Object.keys(designs) as StyleName[]).map((name) => {
    const item = make(name);
    item.mesh.name = name;
    mesh.add(item.mesh);
    return { name, item };
  });
  let current: Detail | undefined;
  function style(name: StyleName): void {
    for (const variant of variants) {
      variant.item.mesh.visible = variant.name === name;
      if (variant.name === name) current = variant.item;
    }
  }
  style("modern");
  return { mesh, style, update: (t) => current?.update(t) };
}

/** Which way somebody at a table by each wall faces it from. */
const TABLE_TURN: Record<WallSide, number> = { TOP: 0, RIGHT: -Math.PI / 2, BOTTOM: Math.PI, LEFT: Math.PI / 2 };

/** The middle seat of a sofa, when it is large enough for a cat. */
function catSeat(s: StyledSolid, parts: readonly StyledPart[]): StyledPart | undefined {
  const seats = parts.filter((p) => p.material === "soft" && p.bottom > s.bottom + 200 && p.top - p.bottom < 200 && p.footprint.length === 4);
  const seat = seats[Math.floor(seats.length / 2)];
  if (!seat) return undefined;
  const [a, b, , d] = seat.footprint as Corners;
  return Math.min(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(d.x - a.x, d.y - a.y)) < 420 ? undefined : seat;
}

interface Living {
  detail: Detail;
  style?: (name: StyleName) => void;
  storey: number;
  /** How near the camera must be for it to move, metres, and the ball it moves in. */
  range: number;
  bounds: Sphere;
}

export function inhabited(plan: SitePlan, model: StyledModel, lighting?: LightingUniforms, fires: readonly Fire[] = []): Inhabited {
  const group = new Group();
  const live: Living[] = [];
  const fabric = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 1 });
  const coat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.98 });
  const furniture = new Map(plan.furniture.map((f) => [(f.prefix ?? "") + "furniture@" + f.location.line, f]));
  const rooms = new Set(plan.rooms.filter((r) => r.roomType === "LIVING" || r.roomType === "KITCHEN").map((r) => r.storey + "/" + r.name));
  /** The buildings that have their cat. */
  const cats = new Set<string | undefined>();
  function add(s: StyledSolid, name: string, detail: Detail | StyledDetail, range: number): void {
    detail.mesh.name = name;
    group.add(detail.mesh);
    const bounds = new Box3().setFromObject(detail.mesh).getBoundingSphere(new Sphere());
    bounds.radius += 0.12;
    live.push({ detail, storey: s.storey, range, bounds, ...("style" in detail ? { style: detail.style } : {}) });
  }
  for (const s of model.solids) {
    if (isDrape(s)) add(s, "Curtain", curtain(s, fabric), 9);
    const f = furniture.get(s.id);
    if (!f || !s.parts?.length) continue;
    if (f.type === "TV_STAND" && s.footprint.length === 4) {
      const picture = television(s, s.parts);
      if (picture) add(s, "Television", picture, 9);
    }
    if (!rooms.has(f.storey + "/" + f.room)) continue;
    if (f.tableType === "COFFEE" && Math.min(f.width, f.depth) >= 330) {
      // A small table with flowers has no room for a cup.
      if (f.width < 720 && f.flowers) continue;
      const cup = styledDetail(coffee);
      cup.mesh.position.copy(center(s));
      cup.mesh.rotation.z = TABLE_TURN[f.side];
      if (f.width >= 720) cup.mesh.translateX((-0.19 * f.width) / 1000);
      cup.mesh.rotation.z -= 0.32;
      contact(cup.mesh, 105, 104);
      add(s, "Coffee", cup, 4);
    }
    if (f.type === "SOFA" && !cats.has(f.prefix) && s.footprint.length === 4) {
      const seat = catSeat(s, s.parts);
      if (!seat) continue;
      const cat = styledDetail((name) => sleepingCat(coat, name));
      cat.mesh.position.copy(center(seat));
      cat.mesh.rotation.z = heading(s);
      cat.mesh.translateY(-0.045);
      cat.mesh.rotation.z -= 0.59;
      contact(cat.mesh, 245, 196);
      cats.add(f.prefix);
      add(s, "Sleeping cat", cat, 5);
    }
  }

  const frustum = new Frustum();
  const projection = new Matrix4();
  let elapsed = 0;
  let previous: number | undefined;
  const materials = new Set<Material>([fabric, coat]);
  group.traverse((o) => {
    if (o instanceof Mesh) materials.add(o.material as Material);
  });
  if (lighting) {
    const lit: [string, MeshStandardMaterial][] = [];
    for (const m of materials) if (m instanceof MeshStandardMaterial) lit.push([m.uuid, m]);
    lightMaterials(lit, lighting);
  }
  return {
    group,
    style(name) {
      const { linen } = designs[name].colors;
      if (linen) fabric.color.set(linen);
      for (const item of live) item.style?.(name);
    },
    show(cut) {
      for (const { detail, storey } of live) detail.mesh.visible = storey <= cut;
    },
    // Only request another frame for nearby, visible subjects. A lit hearth
    // can still illuminate the room just behind the observer.
    frame(camera, animate, now) {
      if (!animate) {
        previous = undefined;
        return false;
      }
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      elapsed += previous === undefined ? 0 : Math.min(0.1, (now - previous) / 1000);
      previous = now;
      let active = false;
      for (const { detail, range, bounds } of live) {
        if (!detail.mesh.visible || camera.position.distanceTo(detail.mesh.position) > range) continue;
        if (!frustum.intersectsSphere(bounds)) continue;
        detail.update(elapsed);
        active = true;
      }
      for (const { flames, light, power } of fires) {
        if (!light.visible || camera.position.distanceTo(light.position) > 7) continue;
        const t = elapsed + flames.position.x;
        light.intensity = power * (1 + 0.085 * Math.sin(7 * t) + 0.053 * Math.sin(15 * t) + 0.034 * Math.sin(24 * t));
        flames.material.seconds.value = t;
        active = true;
      }
      return active;
    },
    dispose() {
      group.removeFromParent();
      group.traverse((o) => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      for (const m of materials) m.dispose();
    }
  };
}
