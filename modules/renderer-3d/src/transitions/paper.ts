import { Group, MathUtils, Quaternion, Vector3 } from "three";
import type { InstancedMesh, Object3D, PerspectiveCamera, Scene } from "three";
import type { Scene3D } from "../scene.js";
import type { Phase } from "../styled/geometry.js";
import { ease } from "./ease.js";

// The drawing becoming the model, and the model the drawing: each storey stands up from where it is drawn on the sheet,
// they slide over one another and settle, the roofs come down, and the garden and the trim appear, while the camera goes
// from straight over the sheet to its view. The model's own meshes are never changed: they ride in groups for a while.

/** Where a drawing's storeys lie in the view of the model, whose box the drawing gives its place to. */
export interface PaperLayout {
  /**
   * How far from the middle of the view each storey's drawing has the middle of the model, by the storey's index: metres
   * on the plan, right and up. A storey not drawn joins the others once they have come together.
   */
  at: ReadonlyMap<number, { x: number; y: number }>;
  /** Where every storey is when the sheet draws one for all of them. */
  all?: { x: number; y: number };
  /** How much of the plan the view is tall, metres. */
  span: number;
}

/** Something of the house on a storey, and when it comes up. */
export interface MovingPart {
  node: Object3D;
  storey: number;
  phase: Phase;
}

export interface MovingHouse {
  scene: Scene;
  model: Scene3D;
  parts: readonly MovingPart[];
  /** What only shows once the house stands: the trees, the light on the ground, the mirrors. */
  setting: readonly Object3D[];
  /** The garden, which grows a little before that. */
  garden?: Object3D | undefined;
  /** Window casings and ornaments, each piece growing in its place. */
  joinery: readonly InstancedMesh[];
}

/** How far each part of a storey has come up at `t` of the way from paper to house. */
export function phaseAt(t: number, phase: Phase, storey: number): number {
  const lag = Math.min(5, Math.max(0, storey)) * 0.035;
  if (phase === "base") return ease(t, 0.04, 0.26);
  if (phase === "furnish") return ease(t, 0.24 + lag, 0.48 + lag);
  if (phase === "roof") return ease(t, 0.72, 0.94);
  return ease(t, 0.1 + lag, 0.39 + lag);
}

/** The house between the sheet and standing. `pose` sets it at `t`, 0 to 1; `restore` puts everything back as it was. */
export class PaperHouse {
  private readonly groups = new Map<string, { group: Group; storey: number; phase: Phase }>();
  private readonly homes: Array<{ node: Object3D; parent: Object3D }> = [];
  private readonly shown: Array<{ node: Object3D; visible: boolean }>;
  private readonly pieces: Array<{ mesh: InstancedMesh; rest: ArrayLike<number> }>;
  private readonly gardenHeight: number;

  constructor(
    private readonly house: MovingHouse,
    private readonly layout: PaperLayout
  ) {
    for (const { node, storey, phase } of house.parts) {
      if (!node.parent) continue;
      const key = `${storey}:${phase}`;
      let entry = this.groups.get(key);
      if (!entry) {
        entry = { group: new Group(), storey, phase };
        this.groups.set(key, entry);
        house.scene.add(entry.group);
      }
      this.homes.push({ node, parent: node.parent });
      entry.group.add(node);
    }
    this.shown = [...house.setting, ...(house.garden ? [house.garden] : [])].map((node) => ({ node, visible: node.visible }));
    this.pieces = house.joinery.map((mesh) => ({ mesh, rest: mesh.instanceMatrix.array.slice() }));
    this.gardenHeight = house.garden?.scale.z ?? 1;
  }

  pose(t: number): void {
    const join = ease(t, 0.45, 0.7);
    const { model, garden } = this.house;
    for (const { group, storey, phase } of this.groups.values()) {
      const level = model.storeys[storey];
      const floor = (level?.elevation ?? 0) / 1000;
      const drawn = this.layout.at.get(storey) ?? this.layout.all;
      const up = phaseAt(t, phase, storey);
      group.visible = up > 0 && (drawn !== undefined || join > 0.01);
      const height = Math.max(0.001, up * (drawn ? 1 : join));
      const apart = storey * ease(t, 0.28, 0.47) * (1 - ease(t, 0.63, 0.81)) * 4.15;
      const pivot = phase === "roof" ? floor + (level?.height ?? 3000) / 1000 : floor;
      group.scale.z = height;
      group.position.set(
        (drawn?.x ?? 0) * (1 - join),
        (drawn?.y ?? 0) * (1 - join),
        pivot * (1 - height) - floor * (1 - join) + apart + (phase === "roof" ? 2 * (1 - up) : 0)
      );
    }
    const appear = ease(t, 0.82, 0.95);
    const grown = ease(t, 0.54, 0.85);
    for (const { node, visible } of this.shown) node.visible = visible && (node === garden ? grown : appear) > 0;
    if (garden) garden.scale.z = this.gardenHeight * Math.max(0.001, grown);
    this.grow(appear);
  }

  /** Each casing and ornament at a share of its size, about its own place. */
  private grow(size: number): void {
    for (const { mesh, rest } of this.pieces) {
      const { array } = mesh.instanceMatrix;
      for (let i = 0; i < array.length; i += 16) for (let j = 0; j < 12; j += 1) array[i + j] = rest[i + j]! * size;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  restore(): void {
    for (const { node, parent } of this.homes) parent.add(node);
    for (const { group } of this.groups.values()) group.removeFromParent();
    for (const { node, visible } of this.shown) node.visible = visible;
    if (this.house.garden) this.house.garden.scale.z = this.gardenHeight;
    this.grow(1);
  }
}

/** Puts the camera at `t` of the way from over the sheet to where it stood when this was called, looking at `target`. */
export function paperCamera(camera: PerspectiveCamera, target: Vector3, centre: Vector3, layout: PaperLayout): (t: number) => void {
  const offset = camera.position.clone().sub(target);
  const far = offset.length();
  const over = layout.span / (2 * Math.tan(MathUtils.degToRad(camera.fov) / 2));
  const tiltThere = Math.acos(MathUtils.clamp(offset.z / far, -1, 1));
  const turnThere = Math.abs(offset.x) + Math.abs(offset.y) < 0.01 ? 0 : Math.atan2(offset.x, -offset.y);
  return (t) => {
    // Always tilted a little on the way, to show what rises even when both ends look straight down.
    const tilt = Math.min(1.51, tiltThere * ease(t, 0.1, 0.92) + 0.34 * Math.sin(Math.PI * ease(t, 0.09, 0.89)));
    const turn = turnThere * ease(t, 0.17, 0.88);
    const distance = over + (far - over) * ease(t, 0.38, 0.99);
    const at = centre.clone().lerp(target, ease(t, 0.28, 0.87));
    camera.position
      .set(Math.sin(turn) * Math.sin(tilt), -Math.cos(turn) * Math.sin(tilt) - 0.000001, Math.cos(tilt))
      .multiplyScalar(distance)
      .add(at);
    camera.lookAt(at);
  };
}

/** The camera straight over a storey's drawing, the plan as large as it is drawn. */
export function overPaper(
  centre: Vector3,
  floor: number,
  storey: number,
  fov: number,
  layout: PaperLayout
): { position: Vector3; target: Vector3; fov: number } {
  const drawn = layout.at.get(storey) ?? layout.all ?? { x: 0, y: 0 };
  const target = new Vector3(centre.x - drawn.x, centre.y - drawn.y, floor);
  const distance = layout.span / (2 * Math.tan(MathUtils.degToRad(fov) / 2));
  return { position: new Vector3(target.x, target.y - 0.001, floor + distance), target, fov };
}

interface Pose {
  position: Vector3;
  quaternion: Quaternion;
  fov: number;
}

/**
 * The way up out of a walk to over the drawing: the walker looks down at their feet before moving sideways over the
 * walls, and turns apart from that, so the horizon stays level even for one who faces the foot of the drawing.
 */
export function planLift(from: Pose, top: { position: Vector3; fov: number }): (t: number) => Pose {
  const right = new Vector3(1, 0, 0).applyQuaternion(from.quaternion);
  const yaw = Math.atan2(right.y, right.x);
  const up = new Vector3(0, 0, 1);
  const down = new Quaternion().setFromAxisAngle(up, yaw);
  // Eased in how large the room looks, not in height, which would throw it out of view in the first few metres.
  const height = top.position.z - from.position.z;
  const range = Math.log1p(Math.abs(height) / 3);
  return (t) => {
    const rise = ease(t);
    const position = from.position.clone().lerp(top.position, ease(t, 0.3, 1));
    position.z = t >= 1 ? top.position.z : from.position.z + Math.sign(height) * 3 * Math.expm1(range * rise);
    const quaternion = from.quaternion.clone().slerp(down, ease(t, 0, 0.51));
    quaternion.premultiply(new Quaternion().setFromAxisAngle(up, -yaw * ease(t, 0.18, 1)));
    return { position, quaternion, fov: from.fov + (top.fov - from.fov) * rise };
  };
}
