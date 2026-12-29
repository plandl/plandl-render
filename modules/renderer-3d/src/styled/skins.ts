import { animateWater, poolMap, poolColors } from "./pool.js";
import { gardenColors } from "./garden.js";
import { designs, finishes, finishRelief } from "./styles.js";
import { CanvasTexture, DoubleSide, FrontSide, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from "three";
import type { Color, Texture } from "three";
import { textureFor } from "../textures.js";
import { addSnow } from "../season-look.js";
import type { SeasonUniforms } from "../season-look.js";
import type { StyleName } from "../styles.js";
import type { Finish, SurfaceName } from "./styles.js";
import type { Material, StyledMaterial } from "./types.js";
import { LOOKS, PLANT_ROLES, NO_SNOW, FACETED, SEE_THROUGH } from "./catalog.js";

// The materials of the styled model, and how a style paints them: one library a viewer, its textures made once a style.

/** The materials each finish of a style goes on. */
export const surfaces: Readonly<Record<SurfaceName, readonly StyledMaterial[]>> = {
  Walls: ["outer-wall"],
  Roof: ["roof-tile", "roof"],
  Frames: ["frame"],
  Doors: ["door"],
  Interior: ["inner-wall"],
  Floor: ["floor"],
  Tile: ["tile"],
  Shower: ["shower-tile"],
  Fabric: ["soft", "linen"],
  Timber: ["wood", "panel"]
};
/** Colours that differ from the plain look before a style paints. */
const trim: Partial<Record<StyledMaterial, string>> = {
  frame: "#253233",
  soffit: "#855b3b",
  fascia: "#2b3030",
  door: "#8c4727",
  pane: "#4c7186",
  glass: "#8eb9c9",
  "inner-wall": "#fff4df",
  ceiling: "#fff9ed",
  soft: "#778e84"
};

/** Cedar boards for the walls, or standing seams for the roof: the modern style's, which the others paint over. */
function boards(metal: boolean): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 1024;
  const g = c.getContext("2d")!;
  let seed = 109;
  const random = (): number => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  const step = metal ? 256 : 64;
  for (let x = 0; x < 1024; x += step) {
    g.fillStyle = metal ? "#364148" : ["#b57142", "#b67849", "#c18152", "#aa6a42", "#ca925e"][Math.floor(random() * 5)]!;
    g.fillRect(x, 0, step, 1024);
    for (let j = 0; j < (metal ? 120 : 740); j++) {
      g.fillStyle = random() < 0.55 ? "#180a0412" : "#ffebbd14";
      g.fillRect(x + random() * step, random() * 1230 - 210, random() * 1.8, random() * 240);
    }
    g.fillStyle = metal ? "#192126" : "#58321f";
    g.fillRect(x, 0, metal ? 7 : 3, 1024);
    g.fillStyle = metal ? "#7d8588" : "#d59766";
    g.fillRect(x + (metal ? 7 : 3), 0, metal ? 4 : 2, 1024);
  }
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.setScalar(1 / 1.92);
  map.anisotropy = 8;
  return map;
}

/** Fine soil under chips of bark, at a garden's scale. */
function mulch(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const g = canvas.getContext("2d")!;
  let seed = 611;
  const random = (): number => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  g.fillStyle = "#402a21";
  g.fillRect(0, 0, 512, 512);
  const chips = ["#281b18", "#4d3425", "#39221a", "#654834", "#75533b", "#563622"];
  for (let i = 0; i < 6500; i++) {
    const length = 2 + random() ** 3 * 19;
    g.setTransform(1, 0, 0, 1, 512 * random(), 512 * random());
    g.rotate(random() * Math.PI);
    g.fillStyle = chips[Math.floor(random() * chips.length)]!;
    g.fillRect(-length * 0.5, 0, length, 1 + length * 0.26);
    g.fillStyle = "#daa86848";
    g.fillRect(-length * 0.38, 0, length * 0.74, 0.94);
  }
  const map = new CanvasTexture(canvas);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.setScalar(1 / 0.74);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** What a material is without a style's finish. */
interface Plain {
  color: Color;
  map: Texture | null;
  roughness: number;
  metalness: number;
}

type Relief = Partial<Record<SurfaceName, Texture>>;

export class SkinLibrary {
  readonly materials = new Map<StyledMaterial, MeshStandardMaterial>();
  private readonly plain = new Map<StyledMaterial, Plain>();
  /** Each style's textures and its relief, made when it is first shown and kept, so going back to it is quick. */
  private readonly finishes = new Map<StyleName, { finish: Partial<Record<SurfaceName, Finish>>; relief: Relief }>();

  constructor(season: SeasonUniforms) {
    for (const [key, look] of Object.entries(LOOKS) as Array<[StyledMaterial, (typeof LOOKS)[StyledMaterial]]>) {
      const map =
        key === "water" || key === "deck"
          ? poolMap(key === "water")
          : key === "soil"
            ? mulch()
            : key === "outer-wall"
              ? boards(false)
              : key === "roof-tile"
                ? boards(true)
                : (textureFor((key === "path" ? "terrace" : key) as Material) ?? null);
      const transparent = SEE_THROUGH.has(key);
      const role = PLANT_ROLES[key];
      const material = new MeshStandardMaterial({
        name: key,
        map,
        transparent,
        depthWrite: !transparent,
        opacity: look.opacity ?? 1,
        color: trim[key] ?? (map || (role && role !== "bloom") ? "white" : look.colour),
        roughness: key === "roof-tile" ? 0.5 : look.roughness,
        metalness: key === "roof-tile" ? 0.32 : (look.metalness ?? 0),
        flatShading: FACETED.has(key),
        // Leaves and petals are single faces, seen from below too.
        side: FACETED.has(key) ? DoubleSide : FrontSide,
        vertexColors: role !== undefined
      });
      if (key === "soil") {
        material.bumpMap = map;
        material.bumpScale = 0.005;
      }
      if (!NO_SNOW.has(key)) addSnow(material, season, { grass: key === "lawn" });
      if (key === "water") {
        animateWater(material);
        material.bumpMap = map;
        material.bumpScale = 0.024;
        material.roughness = 0.17;
        material.metalness = 0.09;
        material.opacity = 0.93;
      }
      if (key === "pane") material.emissive.set("#ffbc72");
      if (key === "lens") material.emissive.set("#eef4ff");
      if (key === "shower-glass") {
        // A clear face and a stronger reflection at grazing angles, whatever the light outside does to the windows.
        material.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <opaque_fragment>",
            `float rim = pow(1. - clamp(dot(normal,normalize(vViewPosition)),0.,1.), 4.);
             diffuseColor.a += 0.42 * rim;
             outgoingLight += vec3(.16,.23,.25)*rim;
             #include <opaque_fragment>`
          );
        };
        material.customProgramCacheKey = () => "shower-glass";
      }
      this.materials.set(key, material);
      this.plain.set(key, { color: material.color.clone(), map, roughness: material.roughness, metalness: material.metalness });
    }
  }

  /** A material of the library, which has them all. */
  get(key: StyledMaterial): MeshStandardMaterial {
    return this.materials.get(key)!;
  }

  /** Paints the materials as a style has them. */
  style(name: StyleName): void {
    let own = this.finishes.get(name);
    if (!own) {
      own = { finish: finishes(name), relief: { Walls: finishRelief(name, false), Roof: finishRelief(name, true) } };
      this.finishes.set(name, own);
    }
    this.apply(own.finish, own.relief);
    // Narrow LED strips stay red under the night's exposure.
    this.get("brake").emissive.set(name === "art-deco" ? "#960019" : "#ff2a12");
    const { colors } = designs[name];
    const painted = { ...gardenColors(name), ...poolColors(name), ...colors, "door-lining": name === "modern" ? colors.lacquer : colors.frame };
    for (const [key, colour] of Object.entries(painted) as Array<[StyledMaterial, string]>) this.get(key).color.set(colour);
    // These are painted in some styles only: back to their own colour in the others.
    for (const key of ["metal", "dark", "floor"] as const) if (!colors[key]) this.get(key).color.copy(this.plain.get(key)!.color);
    if (name === "country") this.get("floor").color.set("#b78961");
  }

  private apply(finish: Partial<Record<SurfaceName, Finish>>, relief: Relief): void {
    for (const [name, keys] of Object.entries(surfaces) as Array<[SurfaceName, readonly StyledMaterial[]]>) {
      for (const key of keys) {
        const material = this.get(key);
        const spec: Finish | Plain = finish[name] ?? this.plain.get(key)!;
        const detail = spec.map ? relief[name] : undefined;
        material.map = spec.map;
        material.bumpMap = detail ?? spec.map;
        material.roughnessMap = detail ?? null;
        material.bumpScale = name === "Roof" ? 0.018 : name === "Walls" ? 0.009 : 0.002;
        material.color.set(spec.color ?? 0xffffff);
        material.roughness = spec.roughness;
        material.metalness = spec.metalness ?? 0;
        material.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    for (const { finish, relief } of this.finishes.values()) {
      for (const texture of Object.values(relief)) texture.dispose();
      for (const { map } of Object.values(finish)) map.dispose();
    }
    for (const { map } of this.plain.values()) map?.dispose();
    for (const material of this.materials.values()) material.dispose();
  }
}
