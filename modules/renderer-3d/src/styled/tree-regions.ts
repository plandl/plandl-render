// Which trees grow round a place: its climate from where it is on the globe, and for each climate the trees of its gardens
// and of its woods.
import { CITIES } from "../sun.js";
import type { TreeKind, TreeRoot, TreeSpec } from "./types.js";

export type TreeRegion = "temperate" | "northern" | "foothills" | "coastal" | "oasis" | "tropical";
type Setting = TreeRoot["setting"];

/** The kinds of each climate, as often as each is planted. The same draw gives a small tree by a house, and a taller, wilder one beyond the fence. */
const PALETTES: Readonly<Record<TreeRegion, Readonly<Record<Setting, readonly TreeKind[]>>>> = {
  temperate: {
    garden: ["FRUIT", "DECIDUOUS", "BIRCH", "FRUIT", "DECIDUOUS", "CONIFER"],
    forest: ["DECIDUOUS", "BIRCH", "DECIDUOUS", "CONIFER", "DECIDUOUS", "CONIFER"]
  },
  northern: { garden: ["BIRCH", "CONIFER", "BIRCH", "DECIDUOUS", "CONIFER"], forest: ["CONIFER", "CONIFER", "CONIFER", "BIRCH"] },
  foothills: {
    garden: ["FRUIT", "FRUIT", "BIRCH", "CONIFER", "FRUIT", "DECIDUOUS"],
    forest: ["CONIFER", "CONIFER", "BIRCH", "CONIFER", "DECIDUOUS"]
  },
  coastal: { garden: ["CYPRESS", "PALM", "EVERGREEN", "CYPRESS", "FRUIT", "PINE"], forest: ["PINE", "CYPRESS", "PINE", "EVERGREEN", "EVERGREEN"] },
  oasis: { garden: ["PALM", "PALM", "EVERGREEN", "PALM", "CYPRESS"], forest: ["PALM", "EVERGREEN", "PALM", "PALM", "EVERGREEN"] },
  tropical: { garden: ["PALM", "EVERGREEN", "PALM", "EVERGREEN", "PALM"], forest: ["EVERGREEN", "EVERGREEN", "PALM", "EVERGREEN", "EVERGREEN"] }
};

/** The Sun panel's cities whose climate is not the temperate one. */
const CITY_REGIONS: Readonly<Record<Exclude<TreeRegion, "temperate">, readonly string[]>> = {
  northern: ["Reykjavík", "Helsinki", "Moscow", "Vancouver"],
  foothills: ["Almaty", "Denver", "Tashkent", "Mexico City"],
  coastal: ["Los Angeles", "Lisbon", "Madrid", "Rome", "Istanbul", "Cape Town", "Perth", "Sydney", "Auckland", "Buenos Aires"],
  oasis: ["Cairo", "Dubai"],
  tropical: ["Honolulu", "São Paulo", "Lagos", "Nairobi", "Mumbai", "Bangkok", "Singapore"]
};
const REGION_OF = new Map(Object.entries(CITY_REGIONS).flatMap(([region, names]) => names.map((name) => [name, region as TreeRegion] as const)));

/** The climate of a place, in degrees north and east: the nearest listed city's within a degree, else by its latitude. */
export function treeRegion(place?: { latitude: number; longitude: number }): TreeRegion {
  if (!place) return "temperate";
  const { latitude, longitude } = place;
  // A degree of longitude is shorter away from the equator.
  const scale = Math.cos((latitude * Math.PI) / 180);
  const city = CITIES.find((c) => Math.hypot(latitude - c.latitude, scale * (longitude - c.longitude)) < 1);
  if (city) return REGION_OF.get(city.name) ?? "temperate";
  const lat = Math.abs(latitude);
  if (lat >= 55) return "northern";
  if (lat < 24) return "tropical";
  // The deserts from the Sahara to Arabia.
  if (latitude > 15 && latitude < 34 && longitude > -15 && longitude < 60) return "oasis";
  return lat < 38 ? "coastal" : "temperate";
}

export function treeKind(region: TreeRegion, setting: Setting, draw: number): TreeKind {
  const options = PALETTES[region][setting];
  return options[Math.floor(draw * options.length)]!;
}

/** How far up a tree of a kind its crown begins, as a share of its height; the others' where they were planted with it. */
const CROWN_BASE: Readonly<Partial<Record<TreeKind, number>>> = { PALM: 0.57, CYPRESS: 0.14, PINE: 0.57, FRUIT: 0.25, EVERGREEN: 0.33 };

/** The tree a climate grows in a place kept for one: only its kind and where its crown begins differ. */
export function localTree(root: TreeRoot, region: TreeRegion): TreeSpec {
  const type = treeKind(region, root.setting, root.draw);
  const start = CROWN_BASE[type];
  return { ...root, type, base: start ? root.h * start : root.base };
}

/** Whether a kind of tree turns in autumn and is bare in winter. */
export function dropsLeaves(type: TreeKind): boolean {
  return type === "DECIDUOUS" || type === "BIRCH" || type === "FRUIT";
}
