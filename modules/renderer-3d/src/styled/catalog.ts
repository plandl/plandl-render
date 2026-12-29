import type { PlantRole } from "../season-look.js";
import type { StyledMaterial } from "./types.js";

// The materials the styles draw with, before a style paints them (styles.ts): the plain look's (viewer.ts LOOKS) with
// some of their own. Colours that stay white come from a texture.

export interface MaterialLook {
  colour: string;
  roughness: number;
  metalness?: number;
  opacity?: number;
}

export const LOOKS: Readonly<Record<StyledMaterial, MaterialLook>> = {
  fence: { colour: "#494f50", roughness: 0.66 },
  "wall-top": { colour: "#3d434d", roughness: 0.9 },
  "outer-wall": { colour: "#ffffff", roughness: 0.92 },
  "inner-wall": { colour: "#ffffff", roughness: 0.92 },
  floor: { colour: "#ffffff", roughness: 0.6 },
  tile: { colour: "#ffffff", roughness: 0.35 },
  concrete: { colour: "#ffffff", roughness: 0.85 },
  roof: { colour: "#ffffff", roughness: 0.9 },
  "roof-tile": { colour: "#ffffff", roughness: 0.8 },
  fascia: { colour: "#f4f2ee", roughness: 0.6 },
  flashing: { colour: "#9ba6a8", roughness: 0.32, metalness: 0.78 },
  flue: { colour: "#12191c", roughness: 0.8 },
  clay: { colour: "#af5031", roughness: 0.88 },
  soffit: { colour: "#e8e2d6", roughness: 0.9 },
  terrace: { colour: "#ffffff", roughness: 0.85 },
  path: { colour: "#ffffff", roughness: 0.85 },
  carport: { colour: "#ffffff", roughness: 0.8 },
  glass: { colour: "#cfe6f5", roughness: 0.05, opacity: 0.25 },
  "shower-glass": { colour: "#b7dedc", roughness: 0.12, opacity: 0.12 },
  "shower-tile": { colour: "#ffffff", roughness: 0.32 },
  smoked: { colour: "#1b2936", roughness: 0.08, opacity: 0.72, metalness: 0.54 },
  pane: { colour: "#cfe6f5", roughness: 0.05, opacity: 0.25 },
  "door-lining": { colour: "#e2ded4", roughness: 0.45 },
  door: { colour: "#f1ede6", roughness: 0.55 },
  frame: { colour: "#f7f7f4", roughness: 0.5 },
  stair: { colour: "#ffffff", roughness: 0.6 },
  railing: { colour: "#9fb3c4", roughness: 0.2, opacity: 0.4 },
  post: { colour: "#4a5568", roughness: 0.6, metalness: 0.3 },
  wood: { colour: "#ffffff", roughness: 0.6 },
  soft: { colour: "#ffffff", roughness: 0.95 },
  linen: { colour: "#ffffff", roughness: 0.95 },
  sanitary: { colour: "#fbfcfd", roughness: 0.2 },
  appliance: { colour: "#d5dbe1", roughness: 0.35, metalness: 0.2 },
  "black-glass": { colour: "#141e25", roughness: 0.12, metalness: 0.32 },
  "cast-iron": { colour: "#272526", roughness: 0.74, metalness: 0.38 },
  copper: { colour: "#ce8958", roughness: 0.31, metalness: 0.74 },
  lacquer: { colour: "#f3f1ec", roughness: 0.45 },
  stone: { colour: "#ffffff", roughness: 0.6 },
  metal: { colour: "#c9cdd2", roughness: 0.3, metalness: 0.85 },
  dark: { colour: "#2b2f35", roughness: 0.45, metalness: 0.1 },
  // Black paint: hardly a colour of its own, all reflection, so it reads by the sky on its tops and the ground on its sides.
  car: { colour: "#43474d", roughness: 0.26, metalness: 0.54 },
  brake: { colour: "#b3261e", roughness: 0.25 },
  tint: { colour: "#48505a", roughness: 0.19, metalness: 0.58 },
  trim: { colour: "#d3d6da", roughness: 0.3, metalness: 0.65 },
  lens: { colour: "#eef2f5", roughness: 0.12, metalness: 0.2 },
  deck: { colour: "#eeeeee", roughness: 0.82 },
  coping: { colour: "#ffffff", roughness: 0.46 },
  water: { colour: "#3f93c4", roughness: 0.05, opacity: 0.85 },
  foliage: { colour: "#5e8a46", roughness: 0.9 },
  leaf: { colour: "#76a052", roughness: 0.9 },
  bark: { colour: "#6b5340", roughness: 0.95 },
  lawn: { colour: "#ffffff", roughness: 0.95 },
  ceiling: { colour: "#f6f5f1", roughness: 0.9 },
  soil: { colour: "#5a4636", roughness: 1 },
  sand: { colour: "#e7cb96", roughness: 0.96 },
  bloom: { colour: "#d9546e", roughness: 0.8 },
  petal: { colour: "#f2d65c", roughness: 0.8 },
  stalk: { colour: "#527335", roughness: 0.94 },
  pollen: { colour: "#ef9923", roughness: 0.86 },
  evergreen: { colour: "#3f6b3c", roughness: 0.9 },
  blossom: { colour: "#ffffff", roughness: 0.8 },
  litter: { colour: "#ffffff", roughness: 1 },
  birch: { colour: "#ebe7df", roughness: 0.75 },
  // Silvered glass: from outside and from above it shows the soft studio light; walking, the room (MIRROR_LIMIT).
  mirror: { colour: "#e4eaee", roughness: 0.04, metalness: 1 },
  // A sauna's tongue-and-groove softwood boards (textures.ts), pale and matt; they throw back less light than paint.
  panel: { colour: "#ffffff", roughness: 0.75 },
  duckboard: { colour: "#ffffff", roughness: 0.8 },
  brick: { colour: "#ffffff", roughness: 0.85 },
  // A fire's flames glow by themselves (the viewer draws them unlit) and cast no shadow.
  flame: { colour: "#ff6a1c", roughness: 1 },
  coir: { colour: "#ffffff", roughness: 1 },
  potted: { colour: "#4d7f45", roughness: 0.75 },
  "potted-light": { colour: "#77a657", roughness: 0.75 },
  pot: { colour: "#e6ddcf", roughness: 0.6 },
  compost: { colour: "#4b3a2d", roughness: 1 },
  flower: { colour: "#e0607c", roughness: 0.8 },
  "flower-eye": { colour: "#e9b93f", roughness: 0.8 },
  "flower-light": { colour: "#fbf3e4", roughness: 0.8 }
};
/** The plant materials and what of the plant they are, as it changes with the season (season-look.ts). */
export const PLANT_ROLES: Readonly<Partial<Record<StyledMaterial, PlantRole>>> = {
  foliage: "leaves",
  leaf: "leaves",
  blossom: "blossom",
  bloom: "bloom",
  petal: "bloom",
  stalk: "bloom",
  pollen: "bloom",
  litter: "fallen"
};
/** Materials that are never outdoors, or are a cut through a wall: no snow on them, so they need no cover test. */
export const NO_SNOW: ReadonlySet<StyledMaterial> = new Set<StyledMaterial>([
  "door-lining",
  "shower-glass",
  "shower-tile",
  "path",
  "potted",
  "potted-light",
  "pot",
  "compost",
  "flower",
  "flower-eye",
  "flower-light",
  "wall-top",
  "inner-wall",
  "floor",
  "tile",
  "ceiling",
  "linen",
  "sanitary",
  "glass",
  "smoked",
  "pane",
  "railing",
  "water",
  "blossom",
  "litter",
  "bloom",
  "petal",
  "stalk",
  "pollen",
  "brake",
  "lens",
  "tint",
  "trim",
  "soffit",
  "mirror",
  "panel",
  "duckboard",
  "flame",
  "coir"
]);
/** Faceted, like clumps of leaves. */
export const FACETED: ReadonlySet<StyledMaterial> = new Set<StyledMaterial>(["foliage", "leaf", "evergreen", "blossom", "petal", "bloom", "pollen", "stalk"]);
export const SEE_THROUGH: ReadonlySet<StyledMaterial> = new Set<StyledMaterial>(["shower-glass", "glass", "smoked", "pane", "railing", "water"]);
export const NO_SHADOW: ReadonlySet<StyledMaterial> = new Set<StyledMaterial>([...SEE_THROUGH, "flame"]);
