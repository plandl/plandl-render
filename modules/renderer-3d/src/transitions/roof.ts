import { DynamicDrawUsage, Matrix4, Vector3 } from "three";
import type { BufferAttribute, Material as ThreeMaterial, Mesh } from "three";
import type { Scene3D, SceneStorey } from "../scene.js";
import type { Batch } from "../styled/geometry.js";
import type { Point, StyledMaterial, StyledSolid } from "../styled/types.js";
import { ease } from "./ease.js";

// The roof going on or coming off as the view goes outside or back in: its slabs grow from the top of their storey, and in
// a style, which knows its pieces apart, the gables fold up, the slopes swing down from the ridge and the chimneys rise.
// The model's own geometry is never changed: the moving pieces are drawn from copies, kept only as long as this lasts.

/** The part of the motion's clock a roof takes: the slabs all of it, the gables, slopes and stacks their own shares. */
export const ROOF_START = 0.65;
export const ROOF_END = 0.92;

export interface RoofBucket {
  mesh: Mesh;
  material: StyledMaterial;
  storey: number;
  ceiling: boolean;
  /** In a style: whether it is a chimney, and where each solid's part begins in it. */
  stack?: boolean;
  phase?: Batch["phase"];
  pieces?: Batch["pieces"];
}

export interface RoofModel {
  model: Scene3D;
  buckets: readonly RoofBucket[];
  surface(material: StyledMaterial): ThreeMaterial;
}

const IDENTITY = new Matrix4();
const NOTHING = new Matrix4().makeScale(0, 0, 0);

/** `matrix` with the point it turns and scales about kept where it is. */
function about(matrix: Matrix4, point: Vector3): Matrix4 {
  const moved = point.clone().applyMatrix4(matrix);
  return matrix.setPosition(point.x - moved.x, point.y - moved.y, point.z - moved.z);
}

function fold(axis: "x" | "y", angle: number): Matrix4 {
  return axis === "x" ? new Matrix4().makeRotationY(angle) : new Matrix4().makeRotationX(-angle);
}

type Pose = (t: number) => Matrix4;

/** How each triangle of a pitched roof moves: its gables fold up from the eaves, its slopes come down on to the ridge. */
export function pitchMotion(model: Scene3D, roof: StyledSolid): (material: StyledMaterial, positions: ArrayLike<number>, start: number) => Pose {
  const tiles = roof.surfaces?.find((face) => face.material === "roof-tile");
  if (!tiles) return () => (t) => new Matrix4().makeTranslation(0, 0, 2 * (1 - ease(t, ROOF_START, ROOF_END)));
  // The ridge runs along the axis the highest corners are spread on.
  const { positions: p } = tiles;
  let least = Infinity;
  let most = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 2] !== roof.top) continue;
    least = Math.min(least, p[i]!);
    most = Math.max(most, p[i]!);
  }
  const across = least === most ? "x" : "y";
  const along = across === "x" ? "y" : "x";
  const ridge = middle(roof.footprint, roof.top);
  const deck = model.storeys[roof.storey]!;
  const eaves = (deck.elevation + deck.height) / 1000;
  return (material, a, start) => {
    const gable = material === "outer-wall";
    const axis = gable ? along : across;
    const i = start + (axis === "x" ? 0 : 1);
    const side = (a[i]! + a[i + 3]! + a[i + 6]!) / 3 < ridge[axis] ? -1 : 1;
    if (gable) {
      const foot = ridge.clone();
      foot[axis] = a[i]!;
      foot.z = eaves;
      return (t) => {
        const f = ease(t, 0.694, 0.801);
        return about(fold(axis, side * 1.49 * (1 - f)).scale(new Vector3(1, 1, ease(f, 0, 0.45))), foot);
      };
    }
    const begin = side < 0 ? 0.755 : 0.719;
    return (t) => {
      const f = ease(t, begin, begin + 0.165);
      const m = about(fold(axis, -side * 0.73 * (1 - f)).scale(new Vector3().setScalar(ease(f, 0, 0.36))), ridge);
      m.elements[axis === "x" ? 12 : 13] += side * 2.7 * (1 - f);
      m.elements[14] += 2.1 * (1 - f);
      return m;
    };
  };
}

function middle(footprint: readonly Point[], z: number): Vector3 {
  const sum = footprint.reduce((total, point) => ({ x: total.x + point.x, y: total.y + point.y }), { x: 0, y: 0 });
  return new Vector3(sum.x / footprint.length / 1000, sum.y / footprint.length / 1000, z / 1000);
}

/** Writes values `start` to `end` of `source`, three a point, moved by `m`. */
function move(source: ArrayLike<number>, target: Float32Array, start: number, end: number, m: readonly number[]): void {
  const [a, b, c, , d, e, f, , g, h, i, , x0, y0, z0] = m as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number
  ];
  for (let k = start; k < end; k += 3) {
    const x = source[k]!;
    const y = source[k + 1]!;
    const z = source[k + 2]!;
    target[k] = a * x + d * y + g * z + x0;
    target[k + 1] = b * x + e * y + h * z + y0;
    target[k + 2] = c * x + f * y + i * z + z0;
  }
}

interface Span {
  start: number;
  end: number;
  pose: Pose;
  last?: Matrix4;
}

/** A roof's mesh with its pieces moving apart, drawn from a copy of its triangles. */
class MovingRoof {
  private readonly rest;
  private readonly moving;
  private readonly culled: boolean;

  constructor(
    private readonly mesh: Mesh,
    private readonly spans: Span[]
  ) {
    this.rest = mesh.geometry;
    this.moving = mesh.geometry.clone();
    this.culled = mesh.frustumCulled;
    for (const name of ["position", "normal"] as const) (this.moving.getAttribute(name) as BufferAttribute).setUsage(DynamicDrawUsage);
    mesh.geometry = this.moving;
    mesh.frustumCulled = false;
  }

  pose(t: number): void {
    const normal = new Matrix4();
    for (const span of this.spans) {
      const m = span.pose(t);
      if (span.last?.equals(m)) continue;
      span.last = m;
      normal.copy(m).invert().transpose();
      for (const [name, matrix] of [
        ["position", m],
        ["normal", normal]
      ] as const) {
        const source = this.rest.getAttribute(name).array;
        const target = this.moving.getAttribute(name) as BufferAttribute;
        // What has settled is copied as it was, to the bit.
        if (m.equals(IDENTITY)) (target.array as Float32Array).set(source.subarray(span.start, span.end), span.start);
        else move(source, target.array as Float32Array, span.start, span.end, matrix.elements);
        target.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.mesh.geometry = this.rest;
    this.mesh.frustumCulled = this.culled;
    this.moving.dispose();
  }
}

/** The pieces of a styled model's roofs that move by themselves. */
function movingRoofs({ model, buckets }: RoofModel): MovingRoof[] {
  // A pitched roof has a flat ceiling under it, whose triangles can lie in one mesh with a terrace's: those under a slope
  // stay out of sight until the slopes are down.
  const key = (solid: StyledSolid): string => solid.id.slice(0, solid.id.lastIndexOf("/") + 1) + solid.storey;
  const pitched = new Set(
    (model.solids as StyledSolid[]).filter((solid) => solid.ceiling && solid.surfaces && /(^|\/)roof:/.test(solid.id)).map(key)
  );
  const under = (solid: StyledSolid): boolean => solid.kind === "roof" && !solid.surfaces && pitched.has(key(solid));
  const motions = new Map<StyledSolid, ReturnType<typeof pitchMotion>>();
  return buckets.flatMap(({ mesh, material, storey, stack, phase, pieces }) => {
    if (phase !== "roof" || !pieces?.length || !(stack || pieces.some(({ solid }) => solid.surfaces || under(solid)))) return [];
    const positions = mesh.geometry.getAttribute("position").array;
    const level = model.storeys[storey]!;
    const top = (level.elevation + level.height) / 1000;
    const spans: Span[] = [];
    for (const [j, { solid, part, start }] of pieces.entries()) {
      const end = pieces[j + 1]?.start ?? positions.length;
      if (end <= start) continue;
      const water = part && "rainwater" in part ? part : undefined;
      const lining = part !== undefined && "vault" in part && part.vault === true && material !== "outer-wall" && material !== "ceiling";
      if (under(solid) || lining) spans.push({ start, end, pose: (t) => (t < ROOF_END ? NOTHING : IDENTITY) });
      else if (stack) {
        spans.push({
          start,
          end,
          pose: (t) => {
            const f = ease(t, 0.864, ROOF_END);
            return new Matrix4().makeScale(1, 1, f).setPosition(0, 0, top * (1 - f));
          }
        });
      } else if (water && (water.downpipe || water.ridge !== undefined)) {
        // The ridge's cover and the pipes come once the slopes are down, a pipe from the gutter it hangs from.
        const from = (water.anchor ?? water.ridge!) / 1000;
        spans.push({
          start,
          end,
          pose: (t) => {
            const f = ease(t, 0.858, ROOF_END);
            return f ? new Matrix4().makeScale(1, 1, f).setPosition(0, 0, from * (1 - f)) : NOTHING;
          }
        });
      } else if (solid.surfaces) {
        let motion = motions.get(solid);
        if (!motion) motions.set(solid, (motion = pitchMotion(model, solid)));
        // A gutter swings down with its slope in one piece.
        if (water) spans.push({ start, end, pose: motion(material, positions, start) });
        else for (let i = start; i < end; i += 9) spans.push({ start: i, end: i + 9, pose: motion(material, positions, i) });
      }
    }
    return [new MovingRoof(mesh, spans)];
  });
}

/** Grows a roof's mesh out of the top of its storey. */
function growSlab(mesh: Mesh, level: SceneStorey, t: number): void {
  const deck = ease(t, ROOF_START, ROOF_END);
  const thickness = ease(deck, 0, 0.18);
  mesh.visible = deck > 0;
  mesh.scale.z = thickness;
  mesh.position.z = ((level.elevation + level.height) / 1000) * (1 - thickness);
}

export class RoofChange {
  private readonly roofs: MovingRoof[];
  private start: number | undefined;
  /** How far on the roof is, from 0 off to 1 on: where a change the other way takes over. */
  closed: number;

  /** The roof goes `on` or off over the storeys up to `cut`, from `closed` so far, a whole change taking `duration` ms. */
  constructor(
    private readonly house: RoofModel,
    readonly on: boolean,
    private readonly cut: number,
    private readonly from: number,
    private readonly duration: number
  ) {
    this.closed = from;
    this.roofs = movingRoofs(house);
  }

  /** Draws the frame at `now` (ms) with the roof on its way; false, nothing drawn, once it is there. */
  draw(now: number, draw: () => void): boolean {
    this.start ??= now;
    const share = (now - this.start) / this.duration;
    if (share >= Math.abs(Number(this.on) - this.from)) return false;
    this.closed = this.from + (this.on ? share : -share);
    const t = ROOF_START + (ROOF_END - ROOF_START) * this.closed;
    for (const roof of this.roofs) roof.pose(t);
    const saved: Array<() => void> = [];
    for (const { mesh, material, storey, ceiling } of this.house.buckets) {
      if (!ceiling || storey > this.cut) continue;
      const { material: shown, visible } = mesh;
      saved.push(() => {
        mesh.material = shown;
        mesh.visible = visible;
        mesh.position.z = 0;
        mesh.scale.z = 1;
      });
      mesh.material = this.house.surface(material);
      growSlab(mesh, this.house.model.storeys[storey]!, t);
    }
    try {
      draw();
    } finally {
      for (const restore of saved) restore();
    }
    return true;
  }

  dispose(): void {
    for (const roof of this.roofs) roof.dispose();
  }
}
