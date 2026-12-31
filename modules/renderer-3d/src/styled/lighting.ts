import {
  Color,
  CylinderGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PointLight,
  Quaternion,
  SphereGeometry,
  Vector3,
  Vector4
} from "three";
import type { BufferGeometry, Material as ThreeMaterial, Scene, Texture } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { spaceContains } from "@plandl/core/geometry";
import { lightPatches } from "../patches.js";
import type { StyleName } from "../styles.js";
import type { FrontDoor } from "./details.js";
import { furnitureShadows } from "./shadows.js";
import type { SkinLibrary } from "./skins.js";
import type { SitePlan, StyledModel, StyledPart, StyledSolid, Vault } from "./types.js";
import { vaultHeight, vaultPatch } from "./vaults.js";
import { SPILL, wallShadows } from "./wall-shadow.js";
import type { WallDoor, WallShadows } from "./wall-shadow.js";

// The lamps of the styled house: a fitting in every room and on every nightstand, which come on at dusk and by a click.
// Their light is worked out in the materials' shaders in plan coordinates, each lamp's kept to its own storey and by the
// walls to its own room and what is seen of the next through an open door, so a house can have LIMIT of them, and
// switching one never recompiles a material.

// Colour, luminous strength, drop below ceiling and diffuser radius in metres.
const PROFILES = {
  DINING: [0xffc887, 3.7, 0.56, 0.27],
  WC: [0xffe1be, 1.8, 0.12, 0.16],
  OFFICE: [0xffecd5, 3.8, 0.18, 0.23],
  SAUNA: [0xffb776, 1.45, 0.095, 0.15],
  GARAGE: [0xfff0d6, 4.2, 0.11, 0.22],
  BEDROOM: [0xffb56d, 2.7, 0.34, 0.24],
  LIVING: [0xffc080, 4.4, 0.56, 0.31],
  KITCHEN: [0xffe3bc, 3.6, 0.19, 0.19],
  BATHROOM: [0xffecd3, 2.3, 0.11, 0.17],
  CIRCULATION: [0xffcc91, 2.1, 0.14, 0.17],
  UTILITY: [0xffe7c5, 2.5, 0.12, 0.18],
  STORAGE: [0xffd8a7, 1.65, 0.1, 0.14],
  BEDSIDE: [0xff9940, 1.05, 0, 0.125]
} as const satisfies Readonly<Record<string, readonly [number, number, number, number]>>;

type LampType = keyof typeof PROFILES;

const LIMIT = 32;

/** A lamp as the plan has it, metres. */
export interface RoomLight {
  /** What its switch is remembered by: its storey, its room and which of the room's lamps it is. */
  key: string;
  storey: number;
  room: string;
  type: LampType;
  /** The room's sides: least x, greatest x, least y, greatest y. */
  bounds: Vector4;
  floor: number;
  ceiling: number;
  /** Whether it hangs under a pitched roof, and the plane of that roof over it. */
  vaulted: boolean;
  slope: Vault | undefined;
  point: Vector3;
  color: number;
  power: number;
  radius: number;
  /** How far it hangs down. */
  drop: number;
}

/** Where a lamp goes: one in the middle of each room, two in a long living room, and one in each nightstand's shade. */
export function layoutLights(plan: SitePlan, model: StyledModel): RoomLight[] {
  const lights: RoomLight[] = [];
  const storeyOf = (item: { levelIndex?: number | undefined; storey?: string }): number =>
    item.levelIndex ?? model.storeys.findIndex((storey) => storey.name === item.storey);
  for (const room of plan.rooms) {
    const storey = storeyOf(room);
    const level = model.storeys[storey];
    const type = room.roomType as LampType;
    if (!level || !PROFILES[type]) continue;
    const floor = (room.floor ?? level.elevation) / 1000;
    const { minX, maxX, minY, maxY } = room.bounds;
    const bounds = new Vector4(minX, maxX, minY, maxY).multiplyScalar(0.001);
    const ceiling = floor + (room.roomHeight ?? level.height) / 1000 - 0.25;
    const add = (type: LampType, point: Vector3, suffix = ""): void => {
      const [color, power, drop, radius] = PROFILES[type];
      const at = { x: point.x * 1000, y: point.y * 1000 };
      const slope = type === "BEDSIDE" ? undefined : vaultPatch(model.vaults, room.name, at);
      const ridge = slope ? vaultHeight(model.vaults, room.name, at) : undefined;
      let mount = ridge === undefined ? ceiling : slope?.attic ? ridge / 1000 : Math.max(ceiling, ridge / 1000);
      // An attic's roof may come lower than a lamp would hang from a flat ceiling.
      if (slope?.attic) point.z = Math.min(point.z, mount - drop);
      if (type !== "BEDSIDE") {
        // Under a void it hangs from the ceiling over it, its light still at the height for the room it is in.
        for (let i = storey + 1; i < model.storeys.length; i++) {
          const opening = plan.voids?.find((space) => storeyOf(space) === i && spaceContains(space, at));
          if (!opening) break;
          mount += (opening.roomHeight ?? model.storeys[i]!.height) / 1000;
        }
      }
      lights.push({
        key: `${storey}/${room.name}${suffix}`,
        storey,
        room: room.name,
        type,
        bounds,
        floor,
        ceiling: mount,
        vaulted: ridge !== undefined,
        slope,
        point,
        color,
        power,
        radius,
        drop: drop + Math.max(0, mount - ceiling)
      });
    };
    const count = type === "LIVING" && maxX - minX > 6500 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const x = (minX + ((maxX - minX) * (i + 0.5)) / count) / 1000;
      add(type, new Vector3(x, (minY + maxY) / 2000, ceiling - PROFILES[type][2]), count > 1 ? ` ${i + 1}` : "");
    }
    if (type !== "BEDROOM") continue;
    let bedside = 0;
    for (const solid of model.solids) {
      if (solid.storey !== storey || !solid.id.includes(":nightstand:")) continue;
      const shade = solid.parts?.find((part) => part.material === "linen");
      if (!shade) continue;
      const point = new Vector3(0, 0, (shade.top + shade.bottom) / 2000);
      for (const corner of shade.footprint) {
        point.x += corner.x / (1000 * shade.footprint.length);
        point.y += corner.y / (1000 * shade.footprint.length);
      }
      if (point.x > bounds.x && point.x < bounds.y && point.y > bounds.z && point.y < bounds.w) add("BEDSIDE", point, ` · bedside ${++bedside}`);
    }
  }
  return lights;
}

/** What the materials' shaders read of the lamps. */
export interface LightingUniforms {
  lampCount: { value: number };
  /** Each lamp's place, and its floor's height. */
  lampPos: { value: Vector4[] };
  /** Each lamp's light as it burns now, and the height its light reaches to. */
  lampTint: { value: Vector4[] };
  /** Each lamp's room: RoomLight.bounds. */
  lampBox: { value: Vector4[] };
  /** The furniture's shadows on the floor under each lamp (shadows.ts). */
  floorShadow: { value: Texture | null };
  /** Where each lamp's light reaches past the walls, and the shade along them (wall-shadow.ts). */
  wallShadow: { value: WallShadows | null };
  /** How much of the sky the windows reflect. */
  windowGain: { value: number };
}

export function lightingUniforms(): LightingUniforms {
  const vectors = (): Vector4[] => Array.from({ length: LIMIT }, () => new Vector4());
  return {
    lampCount: { value: 0 },
    lampPos: { value: vectors() },
    lampTint: { value: vectors() },
    lampBox: { value: vectors() },
    floorShadow: { value: null },
    wallShadow: { value: null },
    windowGain: { value: 0 }
  };
}

/**
 * Has materials lit by the lamps, and the windows' glass reflect the sky at a grazing angle. A room's rectangle bounds the
 * work, while the walls' picture says what a lamp lights; its other channel darkens the corners, by day too.
 */
export function lightMaterials(materials: Iterable<[string, ThreeMaterial]>, u: LightingUniforms): void {
  for (const [name, m] of materials) {
    const before = m.onBeforeCompile.bind(m);
    const cache = m.customProgramCacheKey.bind(m);
    const pane = name === "pane" || name === "glass";
    const floor = name === "floor" || name === "tile";
    m.customProgramCacheKey = () => `${cache()}|room${pane}${floor}`;
    m.onBeforeCompile = (s, r) => {
      before(s, r);
      Object.assign(s.uniforms, u);
      if (pane) {
        // Keep real surfaces behind the window visible. A lamp lights the
        // furniture and reveal, never the full area of a sheet of glass.
        // Fresnel adds the sky reflection only at a grazing angle.
        s.fragmentShader =
          "uniform float windowGain;\n" +
          s.fragmentShader.replace(
            "#include <opaque_fragment>",
            `float incidence=clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
          float rim=pow(1.-incidence,4.);
          diffuseColor.a=clamp(diffuseColor.a+.62*rim,0.,.89);
          outgoingLight+=vec3(.15,.23,.31)*rim*windowGain;
          #include <opaque_fragment>`
          );
        return;
      }
      s.vertexShader =
        "varying vec3 roomPoint;\n" +
        s.vertexShader.replace(
          "#include <project_vertex>",
          `#include <project_vertex>
        vec4 rp=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          rp=instanceMatrix*rp;
        #endif
        roomPoint=(modelMatrix*rp).xyz;`
        );
      s.fragmentShader =
        `varying vec3 roomPoint;
      uniform int lampCount;
      uniform vec4 lampPos[${LIMIT}], lampTint[${LIMIT}], lampBox[${LIMIT}];
      uniform sampler2D floorShadow,wallShadow;
      ` +
        s.fragmentShader.replace(
          "#include <lights_fragment_end>",
          `#include <lights_fragment_end>
      vec3 rn=inverseTransformDirection(normal,viewMatrix);
      float cornerShade=0.;
      const float spill=${SPILL.toFixed(2)};
      for(int i=0;i<lampCount;i++){
        vec4 p=lampPos[i], c=lampTint[i], b=lampBox[i];
        if(roomPoint.z<p.w-.015 || roomPoint.z>c.w+.02) continue;
        vec2 edge=min(roomPoint.xy-b.xz,b.yw-roomPoint.xy);
        float outsideRoom=max(-edge.x,-edge.y);
        if(outsideRoom>=spill)continue;
        vec2 cell=vec2(float(i%8),float(i/8));
        // Offset the sample towards the visible side of a wall. This keeps
        // the face itself lit without shining through to the opposite side.
        vec2 atRoom=(roomPoint.xy+.04*rn.xy-b.xz+spill)/(b.yw-b.xz+2.*spill);
        vec2 mask=texture2D(wallShadow,(cell+clamp(atRoom,.005,.995))/vec2(8.,4.)).rg;
        float fade=1.-smoothstep(.06,spill,outsideRoom);
        float floorEdge=1.-smoothstep(.02,.28,roomPoint.z-p.w);
        // Only in the room itself: past its walls the ceiling may be higher, and the shade would end there in a line.
        float ceilingEdge=(1.-smoothstep(.02,.18,c.w-roomPoint.z))*(1.-smoothstep(0.,.04,outsideRoom));
        cornerShade=max(cornerShade,mask.y*fade*(.16+.44*floorEdge+.30*ceilingEdge));
        if(mask.x<.001 || dot(c.rgb,c.rgb)<.00001)continue;
        vec3 d=p.xyz-roomPoint;
        float d2=dot(d,d);
        float nd=max(0.,dot(rn,d)*inversesqrt(d2+.001));
          float falloff=mask.x*fade*(.17+.83*nd)/(1.12+d2);
          falloff*=1.-.62*smoothstep(0.,.55,-d.z);
          ${
            floor
              ? `if(roomPoint.z<p.w+.02){
            vec2 uv=clamp((roomPoint.xy-b.xz)/(b.yw-b.xz),vec2(.005),vec2(.995));
            float shadow=texture2D(floorShadow,(cell+uv)/vec2(8.,4.)).a;
            falloff*=1.-.77*shadow*(1.-smoothstep(-.07,.14,outsideRoom));
          }`
              : ""
          }
          reflectedLight.directDiffuse+=diffuseColor.rgb*c.rgb*falloff;
      }
      reflectedLight.indirectDiffuse*=1.-cornerShade;
      reflectedLight.directDiffuse*=1.-.42*cornerShade;`
        );
    };
  }
}

/** A lamp as it is drawn. */
export interface Lamp extends RoomLight {
  group: Group;
  /** The ball round it a click takes hold of: never drawn. */
  grip: Mesh;
  shade: MeshStandardMaterial;
  trim: MeshStandardMaterial;
  /** How brightly it burns now, 0 to 1. */
  level: number;
}

/**
 * A lamp's fitting in a style, metres from the lamp: its glass or shade, and its metal with what it hangs by. The rod and
 * the plate on the ceiling are the same in every style, and the plate lies on a sloping ceiling.
 */
export function fixture(
  { type, radius: r, drop, slope }: Pick<RoomLight, "type" | "radius" | "drop" | "slope">,
  style: StyleName
): { shade: BufferGeometry; trim: BufferGeometry } {
  const bedside = type === "BEDSIDE";
  const h = bedside ? 0.19 : Math.min(drop * 1.2, drop > 0.25 ? 0.18 : 0.083);
  const shade: BufferGeometry[] = [];
  const trim: BufferGeometry[] = [];
  const ring = (parts: BufferGeometry[], top: number, bottom: number, height: number, z: number, sides = 32): void => {
    parts.push(new CylinderGeometry(top, bottom, height, sides).rotateX(Math.PI / 2).translate(0, 0, z));
  };
  if (style === "modern") {
    const t = h * (bedside ? 0.98 : 0.55);
    ring(trim, r, r, t, 0);
    ring(shade, r * 0.92, r * 0.9, t * 0.31, -t * 0.54);
    ring(shade, r * 0.81, r * 0.83, t * 0.19, t * 0.51);
  } else if (style === "art-deco") {
    // Stepped opal glass, bronze waist and a pendant finial.
    for (let i = 0; i < 3; i++) {
      const w = r * (1 - 0.19 * i);
      const z = h * (0.26 - i * 0.32);
      ring(shade, w, w * 0.86, h * 0.32, z, 12);
      ring(trim, w * 1.01, w * 1.01, h * 0.058, z + h * 0.15, 12);
    }
    ring(trim, r * 0.24, r * 0.13, h * 0.16, -h * 0.58, 12);
  } else {
    // Flared shade with a rolled hem and a turned cap.
    ring(shade, r * 0.43, r, h * 0.95, 0);
    ring(trim, r * 1.01, r * 0.99, 0.012, -h * 0.46);
    ring(trim, r * 0.48, r * 0.42, 0.017, h * 0.46);
    ring(trim, r * 0.12, r * 0.22, 0.032, h * 0.56);
  }
  if (!bedside) {
    const plate = new CylinderGeometry(0.075, 0.075, 0.042, 24);
    const normal = new Vector3(-(slope?.dx ?? 0), -(slope?.dy ?? 0), 1).normalize();
    plate.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), normal));
    plate.translate(-normal.x * 0.02, -normal.y * 0.02, drop - normal.z * 0.02);
    trim.push(plate);
    if (drop > 0.04) ring(trim, 0.007, 0.007, drop, drop / 2, 12);
  }
  const merged = (parts: BufferGeometry[]): BufferGeometry => {
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    return geometry;
  };
  return { shade: merged(shade), trim: merged(trim) };
}

/** Where the furniture a click has moved stands now (furniture-motion.ts). */
export interface MovedFurniture {
  transform(solid: StyledSolid, part: StyledPart): StyledPart;
}

const TRIM: Readonly<Record<StyleName, number>> = { modern: 0x303536, "art-deco": 0xd7aa53, country: 0x8a5030 };

export class RoomLights {
  readonly uniforms = lightingUniforms();
  lamps: Lamp[] = [];
  /** The lamps' light through each window on the ground outside. */
  spills: Array<{ mesh: Mesh; material: MeshBasicMaterial; lamps: Lamp[] }> = [];
  private porches: PointLight[] = [];
  /** The lamps switched by a click, on or off; the others follow the dusk. */
  private readonly switches = new Map<string, boolean>();
  private dusk = 0;

  /** `glow`: the light on the ground's own material, copied for each window; `grip`: what is only picked, never drawn. */
  constructor(
    private readonly scene: Scene,
    private readonly library: SkinLibrary,
    private readonly glow: MeshBasicMaterial,
    private readonly grip: ThreeMaterial
  ) {
    lightMaterials(library.materials, this.uniforms);
  }

  /**
   * Hangs a model's lamps, off until `update`. They light nothing until `shadeWalls` has drawn the walls round them. `moved`:
   * the furniture a click has moved, for its shadows.
   */
  build(plan: SitePlan, model: StyledModel, style: StyleName, moved?: MovedFurniture): void {
    this.clear();
    const u = this.uniforms;
    let lights = layoutLights(plan, model);
    if (lights.length > LIMIT) lights = lights.sort((a, b) => b.power - a.power).slice(0, LIMIT);
    u.lampCount.value = lights.length;
    this.lamps = lights.map((light, i) => {
      const { point } = light;
      u.lampPos.value[i]!.set(point.x, point.y, point.z, light.floor);
      u.lampBox.value[i]!.copy(light.bounds);
      return this.fitting(light, style);
    });
    for (const patch of model.glows) {
      const window = model.solids.find((solid) => solid.id === patch.window);
      const mesh = window && lightPatches([patch], this.glow.clone());
      if (!window || !mesh) continue;
      const point = { x: 0, y: 0 };
      for (const corner of window.footprint) {
        point.x += corner.x / (1000 * window.footprint.length);
        point.y += corner.y / (1000 * window.footprint.length);
      }
      const lamps = this.lamps.filter(({ storey, bounds: b }) => {
        return storey === patch.storey && point.x > b.x - 0.32 && point.x < b.y + 0.32 && point.y > b.z - 0.32 && point.y < b.w + 0.32;
      });
      this.scene.add(mesh);
      this.spills.push({ mesh, material: mesh.material as MeshBasicMaterial, lamps });
    }
    this.shade(model, style, moved);
  }

  /** Draws the furniture's shadows under the lamps, again after a click has moved some of it. */
  shade(model: StyledModel, style: StyleName, moved?: MovedFurniture): void {
    this.uniforms.floorShadow.value?.dispose();
    this.uniforms.floorShadow.value = furnitureShadows(this.lamps, model, style, moved && ((solid, part) => moved.transform(solid, part)));
  }

  /**
   * Keeps the lamps' light to what the walls and the shut doors let it reach. Called before every frame: it draws the
   * whole house the first time after `build`, and then only round a door that has opened or shut.
   */
  shadeWalls(model: StyledModel, doors: readonly WallDoor[]): void {
    const { wallShadow } = this.uniforms;
    if (wallShadow.value) wallShadow.value.updateDoors();
    else wallShadow.value = wallShadows(model, this.lamps, doors);
  }

  /** A light over each of the house's outside doors. */
  hangPorches(entries: readonly FrontDoor[]): void {
    this.porches = entries.map((entry) => {
      const light = new PointLight(0xffc474, 0, 6, 2);
      const { x, y } = entry.point(entry.face + 0.5);
      light.position.set(x, y, entry.head + 0.065);
      this.scene.add(light);
      return light;
    });
  }

  private fitting(light: RoomLight, style: StyleName): Lamp {
    const { point, radius } = light;
    const group = new Group();
    group.position.copy(point);
    const shade = new MeshStandardMaterial({ color: 0xfaf3dc, roughness: 0.45, emissive: light.color });
    const trim = new MeshStandardMaterial({ metalness: 0.58, roughness: 0.36, color: TRIM[style] });
    // Separate meshes for the shade and the metal, so a switch only changes the light the shade gives.
    const shapes = fixture(light, style);
    for (const mesh of [new Mesh(shapes.shade, shade), new Mesh(shapes.trim, trim)]) {
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    const grip = new Mesh(new SphereGeometry(radius + 0.085, 12, 8), this.grip);
    grip.visible = false;
    group.add(grip);
    this.scene.add(group);
    return { ...light, group, grip, shade, trim, level: 0 };
  }

  /** Switches a lamp on, or off, until it is switched again. */
  toggle(lamp: Lamp): void {
    this.switches.set(lamp.key, lamp.level < 0.5);
  }

  /**
   * Burns the lamps for the `dusk` (0 by day to 1 at night) and their switches, on the storeys shown up to `cut`. With
   * the ceilings taken off (`roof` false) their fittings go too, while their light stays.
   */
  update(dusk: number, cut: number, roof: boolean, top: number): void {
    this.dusk = dusk;
    const tint = new Color();
    for (const [i, lamp] of this.lamps.entries()) {
      const switched = this.switches.get(lamp.key);
      const shown = lamp.storey <= cut;
      lamp.level = switched === undefined ? dusk : Number(switched);
      lamp.group.visible = shown && (lamp.type === "BEDSIDE" || roof);
      lamp.shade.emissiveIntensity = lamp.level * 1.65;
      tint.set(lamp.color).multiplyScalar(shown ? lamp.level * lamp.power : 0);
      // A pendant halfway up a slope still lights the ridge.
      this.uniforms.lampTint.value[i]!.set(tint.r, tint.g, tint.b, lamp.vaulted ? top : lamp.ceiling);
    }
    for (const { mesh, material, lamps } of this.spills) {
      const flux = lamps.reduce((sum, lamp) => sum + (lamp.storey <= cut ? lamp.level * lamp.power : 0), 0);
      const level = 1 - Math.exp(-0.27 * flux);
      mesh.visible = level > 0;
      material.opacity = level * 0.75;
    }
    for (const light of this.porches) light.intensity = roof ? dusk * 7 : 0;
  }

  /**
   * How the windows' glass looks from where the camera is (metres): it reflects the sky from outside, less at night, and
   * fades to clear over a metre and a half on the way in, whether by walking (`inside`) or flying through a wall.
   */
  glaze(camera: { x: number; y: number; z: number }, plan: SitePlan | undefined, model: StyledModel, inside: boolean): void {
    const point = { x: camera.x * 1000, y: camera.y * 1000 };
    const z = camera.z * 1000;
    let distance = inside ? 0 : 1500;
    for (const room of plan?.rooms ?? []) {
      if (distance === 0) break;
      const level = room.levelIndex === undefined ? model.storeys.find((storey) => storey.name === room.storey) : model.storeys[room.levelIndex];
      if (!level) continue;
      const floor = room.floor ?? level.elevation;
      const top = vaultHeight(model.vaults, room.name, point) ?? floor + (room.roomHeight ?? level.height);
      const { minX, maxX, minY, maxY } = room.bounds;
      distance = Math.min(
        distance,
        Math.hypot(Math.max(0, minX - point.x, point.x - maxX), Math.max(0, minY - point.y, point.y - maxY), Math.max(0, floor - z, z - top))
      );
    }
    const sky = MathUtils.smoothstep(distance, 0, 1500) * (1 - 0.91 * this.dusk);
    this.uniforms.windowGain.value = sky;
    for (const name of ["pane", "glass"] as const) {
      const material = this.library.get(name);
      material.emissiveIntensity = 0;
      material.opacity = 0.19 + 0.105 * sky;
      material.metalness = 0.05;
      material.roughness = 0.12;
    }
  }

  /** Takes the lamps down; what was switched stays so. */
  clear(): void {
    for (const lamp of this.lamps) {
      lamp.group.removeFromParent();
      for (const mesh of lamp.group.children as Mesh[]) mesh.geometry.dispose();
      lamp.trim.dispose();
      lamp.shade.dispose();
    }
    for (const { mesh, material } of this.spills) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
    }
    for (const light of this.porches) {
      light.removeFromParent();
      light.dispose();
    }
    this.lamps = [];
    this.spills = [];
    this.porches = [];
    this.uniforms.lampCount.value = 0;
    this.uniforms.floorShadow.value?.dispose();
    this.uniforms.floorShadow.value = null;
    this.uniforms.wallShadow.value?.dispose();
    this.uniforms.wallShadow.value = null;
  }
}
