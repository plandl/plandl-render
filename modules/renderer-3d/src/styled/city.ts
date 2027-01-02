import { CircleGeometry, Color, Group, IcosahedronGeometry, InstancedBufferAttribute, Matrix4, Mesh, MeshStandardMaterial, Vector3, Vector4 } from "three";
import type { Camera, InstancedMesh } from "three";
import type { SceneApartment } from "../apartment.js";
import { copies, cube, disposeAll, far, pitched, place, pole } from "../city-mesh.js";
import type { Copy } from "../city-mesh.js";
import { CITY_STOREY, cityPlan, LAMPS_APART, STREET } from "../city-plan.js";
import type { CityPlan } from "../city-plan.js";
import type { Season } from "../season.js";
import type { StyleName } from "../styles.js";
import { CITY_FACADE, CITY_LAND, CITY_ROOF, CITY_TREE, shaded } from "./city-materials.js";

// The city outside an apartment's windows in a style: its buildings with their windows, lit at night, the streets with
// trees, lamps and cars, and the apartment's own building under, over and beside it. Where everything stands is
// city-plan.ts's; the windows, the roads' paint and the snow are drawn by the shaders in city-materials.ts.

interface Palette {
  walls: readonly number[];
  roofs: readonly number[];
  /** The windows' frames, and the spires. */
  trim: number;
  spire: number;
}

const PALETTES: Record<StyleName, Palette> = {
  modern: { walls: [0xe9e6de, 0xcfd3d3, 0xb9a58d, 0x8d989c, 0xdcd5c8, 0x6f7c83, 0xa8674a], roofs: [0x8b9092], trim: 0x2c3538, spire: 0xb79351 },
  "art-deco": { walls: [0xeadfc4, 0xd9c7a0, 0xe3c6ad, 0xcfd6c6, 0xb98f6d, 0xf0e8d6], roofs: [0x7d8a84], trim: 0x2f4b4d, spire: 0xb79351 },
  country: { walls: [0xf1e2c8, 0xe8cf9e, 0xd9a98a, 0xc9cfb4, 0xb56f50, 0xf4ecdd, 0xdcb7a0], roofs: [0xa3492f, 0x8b4331, 0xb05e3d, 0x5d5a58], trim: 0xf4efe2, spire: 0x4e7a6b }
};
/** The shader's number for each style's windows. */
const KINDS: Record<StyleName, number> = { modern: 0, "art-deco": 1, country: 2 };
/** What is on a roof and has no windows: a chimney, and a lift's housing (CityBox.seed). */
const CHIMNEY = 0x9a5a44;
const HOUSING = 0x9aa0a1;
const LEAVES = [0x4d6e33, 0x5c7a38, 0x3f6133, 0x6b8442] as const;
const PAINT = [0xd8dadb, 0x24282b, 0x8f2f27, 0x2e4d6b, 0xa9aeb0, 0xe9e7e1, 0x5d6b57] as const;

/** One of a list by a number from 0 to 1. */
const of = (list: readonly number[], share: number): number => list[Math.min(list.length - 1, Math.floor(share * list.length))]!;

export class City {
  readonly group = new Group();
  private readonly plan: CityPlan;
  private readonly uniforms;
  private readonly lamps = new MeshStandardMaterial({ color: 0x555a5c, emissive: 0xffc37a, emissiveIntensity: 0 });
  private readonly headlights = new MeshStandardMaterial({ color: 0x999999, emissive: 0xfff0cf, emissiveIntensity: 0 });
  private readonly taillights = new MeshStandardMaterial({ color: 0x5c1410, emissive: 0xff2a14, emissiveIntensity: 0 });
  private readonly carParts: Array<{ mesh: InstancedMesh; ahead: number; up: number; size: readonly [number, number, number]; lamp?: boolean }>;
  private readonly views: Vector3[];
  private readonly looking = new Vector3();
  private moved: number | undefined;

  constructor(apartment: SceneApartment, style: StyleName) {
    const plan = (this.plan = cityPlan(apartment, style));
    const palette = PALETTES[style];
    this.group.position.set(plan.at.x, plan.at.y, plan.base);
    this.group.rotation.z = -plan.turn;
    this.views = plan.views.map(({ x, y }) => new Vector3(x, y, 0).applyAxisAngle(new Vector3(0, 0, 1), -plan.turn));
    this.uniforms = {
      dusk: { value: 0 }, snow: { value: 0 }, leafy: { value: 1 }, autumn: { value: 0 },
      kind: { value: KINDS[style] }, trimColour: { value: new Color(palette.trim) }, storey: { value: CITY_STOREY },
      pitch: { value: new Vector4(plan.pitch.x, plan.pitch.y, plan.street.x, plan.street.y) },
      road: { value: new Vector4(STREET.from, STREET.to, STREET.crossRoad, STREET.crossWalk) }, streetWide: { value: STREET.wide },
      lampRow: { value: new Vector3(plan.lampRow.x, plan.lampRow.y, LAMPS_APART) }
    };
    const { uniforms, group } = this;

    const walls = copies(cube(), shaded(new MeshStandardMaterial({ roughness: 0.85 }), uniforms, CITY_FACADE), plan.buildings.map(({ x, y, z, w, d, h, hue, tone, seed }): Copy => ({
      at: [x, y, z + h / 2], size: [w, d, h],
      colour: new Color(seed === -1 ? CHIMNEY : seed === -2 ? HOUSING : of(palette.walls, hue)).offsetHSL(0, 0, (tone - 0.5) * 0.05)
    })));
    walls.geometry.setAttribute("aSeed", new InstancedBufferAttribute(new Float32Array(plan.buildings.map(({ seed }) => seed)), 1));
    group.add(walls);
    if (plan.roofs.length > 0) {
      group.add(copies(pitched(), shaded(new MeshStandardMaterial({ roughness: 0.9 }), uniforms, CITY_ROOF), plan.roofs.map(({ x, y, z, w, d, h, ridge, hue, tone }): Copy => ({
        at: [x, y, z], size: ridge === "x" ? [w, d, h] : [d, w, h], turn: ridge === "x" ? 0 : Math.PI / 2, colour: new Color(of(palette.roofs, hue)).offsetHSL(0, 0, (tone - 0.5) * 0.05)
      }))));
    }
    if (plan.spires.length > 0) {
      group.add(copies(pole(0.02, 8), new MeshStandardMaterial({ color: palette.spire, roughness: 0.5, metalness: 0.3 }), plan.spires.map(({ x, y, z, h, r }): Copy => ({ at: [x, y, z + h / 2], size: [r, r, h] }))));
    }
    const land = far(new Mesh(new CircleGeometry(plan.reach * 2, 48), shaded(new MeshStandardMaterial({ roughness: 0.95 }), uniforms, CITY_LAND)));
    group.add(land);

    const crowns: Copy[] = [];
    const posts: Copy[] = [];
    for (const { x, y, h, hue } of plan.trees) {
      for (let k = 0; k < 3; k += 1) {
        // Three balls of leaves a tree, each placed and sized by its own digits of the tree's number.
        const share = (n: number): number => (hue * 7919 * (k + 1) + n * 0.37) % 1;
        const r = h * (0.2 + share(1) * 0.1);
        crowns.push({ at: [x + (share(2) - 0.5) * r, y + (share(3) - 0.5) * r, h * (0.55 + 0.17 * k)], size: [r, r, r * 1.05], turn: share(4) * 6, colour: new Color(of(LEAVES, share(5))) });
      }
      posts.push({ at: [x, y, h * 0.25], size: [0.16, 0.16, h * 0.5] });
    }
    const heads: Copy[] = [];
    for (const { x, y, dx, dy } of plan.lamps) {
      posts.push({ at: [x, y, 3.5], size: [0.07, 0.07, 7] });
      heads.push({ at: [x + dx * 0.6, y + dy * 0.6, 7], size: [dx ? 0.5 : 0.26, dy ? 0.5 : 0.26, 0.1] });
    }
    group.add(
      copies(new IcosahedronGeometry(1, 1), shaded(new MeshStandardMaterial({ roughness: 1, flatShading: true }), uniforms, CITY_TREE), crowns),
      copies(pole(), new MeshStandardMaterial({ color: 0x4a4038, roughness: 1 }), posts),
      copies(cube(), this.lamps, heads)
    );

    const cars = plan.cars.map(({ hue }): Copy => ({ at: [0, 0, 0], size: [1, 1, 1], colour: new Color(of(PAINT, hue)) }));
    const bare = cars.map(({ at, size }): Copy => ({ at, size }));
    this.carParts = [
      { mesh: copies(cube(), new MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 }), cars), ahead: 0, up: 0.66, size: [4.4, 1.8, 0.66] },
      { mesh: copies(cube(), new MeshStandardMaterial({ color: 0x0b0c0d, roughness: 1 }), bare), ahead: 0, up: 0.17, size: [4.3, 1.95, 0.3] },
      { mesh: copies(cube(), new MeshStandardMaterial({ color: 0x1c2327, roughness: 0.2 }), bare), ahead: -0.25, up: 1.15, size: [2.4, 1.6, 0.55] },
      { mesh: copies(cube(), this.headlights, bare), ahead: 2.2, up: 0.68, size: [0.08, 1.6, 0.16], lamp: true },
      { mesh: copies(cube(), this.taillights, bare), ahead: -2.2, up: 0.72, size: [0.08, 1.6, 0.14], lamp: true }
    ];
    group.add(...this.carParts.map(({ mesh }) => mesh));
    this.drive(0);
  }

  /** How high over the street the apartment is, m. */
  get height(): number {
    return -this.plan.base;
  }

  /** How far the city goes, m. */
  get reach(): number {
    return this.plan.reach;
  }

  season({ snow, leaves, turn }: Season): void {
    this.uniforms.snow.value = snow;
    this.uniforms.leafy.value = leaves;
    this.uniforms.autumn.value = turn;
  }

  /** Lights the windows, the street lamps and the cars, `dusk` from 0 by day to 1 at night. */
  evening(dusk: number): void {
    this.uniforms.dusk.value = dusk;
    this.lamps.emissiveIntensity = dusk * 3;
    this.headlights.emissiveIntensity = dusk * 4;
    this.taillights.emissiveIntensity = dusk * 2.5;
  }

  /** Whether a camera looks the way the apartment's windows do, so that the street may be in its view. */
  seen(camera: Camera): boolean {
    camera.getWorldDirection(this.looking);
    return this.views.some((view) => view.dot(this.looking) > -0.25);
  }

  /** Puts the cars where they are `seconds` on. */
  drive(seconds: number): void {
    if (this.moved === seconds) return;
    this.moved = seconds;
    const { cars, loop } = this.plan;
    const matrix = new Matrix4();
    cars.forEach(({ x, y, along, way, speed }, index) => {
      const on = (start: number): number => (speed === 0 ? start : ((((start + way * speed * seconds) % loop) + loop * 1.5) % loop) - loop / 2);
      const at = along === "x" ? { x: on(x), y } : { x, y: on(y) };
      for (const { mesh, ahead, up, size, lamp } of this.carParts) {
        const forward = ahead * way;
        mesh.setMatrixAt(index, place(matrix, {
          at: [at.x + (along === "x" ? forward : 0), at.y + (along === "y" ? forward : 0), up],
          // A parked car's lamps are off: nothing is drawn of them.
          size: lamp && speed === 0 ? [0.001, size[1], size[2]] : size, turn: along === "x" ? 0 : Math.PI / 2
        }));
      }
    });
    for (const { mesh } of this.carParts) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    disposeAll(this.group);
  }
}
