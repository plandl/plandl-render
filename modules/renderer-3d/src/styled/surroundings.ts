// What lies past the edges of a plot: the neighbours' houses, fields, woods, ravines and the sea, the trees (plot-trees.ts) and the
// paved streets; for a plan without a plot, the street in front of it.
import { Group } from "three";
import type { Camera, Mesh, Vector4 } from "three";
import type { Season } from "../season.js";
import { beach } from "./beach.js";
import { neighbourHouse } from "./neighbour-house.js";
import type { NeighbourHouse } from "./neighbour-house.js";
import { neighbourhoodLayout } from "./neighbourhood/layout.js";
import { frontage, streetCorner, streets, surface } from "./neighbourhood/street.js";
import { plotTrees } from "./plot-trees.js";
import { cornerLandscape, terrain } from "./terrain.js";
import type { Terrain } from "./terrain.js";
import { localTree } from "./tree-regions.js";
import type { TreeRegion } from "./tree-regions.js";
import { disposeScenery, grove } from "./trees.js";
import type { Grove, SeasonalScenery } from "./trees.js";
import type { SitePlan, StyledModel, StyleName, TreeRoot, TreeSpec } from "./types.js";

export interface Surroundings extends SeasonalScenery {
  /** Lights the neighbours' windows, `dusk` from 0 by day to 1 at night. */
  evening(dusk: number): void;
  /** Covers the roads in fresh snow with tyre tracks, or clears them. */
  snowstorm(active: boolean): void;
  /** Plants the trees of another climate in the same places; the land, the houses and the streets stay. */
  plant(region: TreeRegion): void;
  /** Whether the trees cast shadows, which they do in a soft light but not in the Sun panel's. */
  setTreeShadows(enabled: boolean): void;
  /** The trees standing now, whose leaves fall in autumn (falling-leaves.ts). */
  readonly leafSources: readonly TreeSpec[];
  /** The shore, on a plot with a beach beyond it, and whether its surf is in the camera's view. */
  readonly shore: Mesh | undefined;
  surfSeen(camera: Camera): boolean;
  /** Lights the shore, if there is one, by a low sun: the direction towards it and how much (coastal-sunset.ts). */
  sunset(sun: Vector4): void;
}

/** `waves` is the clock, in seconds, that the surf moves with. */
export function surroundings(
  plan: SitePlan,
  style: StyleName,
  model: StyledModel,
  region: TreeRegion = "temperate",
  waves?: { value: number }
): Surroundings {
  const group = new Group();
  const land: Terrain[] = [];
  const houses: NeighbourHouse[] = [];
  const beds: TreeRoot[][] = [];
  const coast = beach(plan.plot, model.ground, waves);
  if (coast) group.add(coast.mesh);
  const roads = streets(frontage(plan, model)).map(surface);
  for (const { mesh } of roads) group.add(mesh);
  if (plan.plot) {
    const { plot } = plan;
    const zones = neighbourhoodLayout(plot);
    const sides = plotTrees(plan, model);
    for (const [i, side] of sides.entries()) {
      const { edge, lot, trees, garden } = side;
      const next = sides[(i + 1) % sides.length]!.edge;
      const bend = zones.get(edge.index)?.bend && streetCorner(edge, next);
      if (bend) group.add(bend);
      const corner = cornerLandscape(edge, next, plot, model.ground);
      if (corner) land.push(corner);
      beds.push(corner ? [...trees, ...corner.trees] : trees, garden);
      if (lot) houses.push(neighbourHouse(side, lot, style));
      else if (edge.beyond === "FIELD" || edge.beyond === "CLIFF" || edge.beyond === "FOREST") land.push(terrain(edge, model.ground, plot, trees));
    }
  }
  for (const { mesh } of [...land, ...houses]) group.add(mesh);
  let groves: Grove[] = [];
  let leafSources: TreeSpec[] = [];
  let shadows = false;
  let current: Season | undefined;
  function plant(climate: TreeRegion): void {
    for (const old of groves) old.dispose();
    groves = [];
    leafSources = [];
    for (const bed of beds) {
      if (!bed.length) continue;
      const trees = bed.map((root) => localTree(root, climate));
      const stand = grove(trees, style, "plot");
      if (current) stand.season(current);
      groves.push(stand);
      leafSources.push(...trees);
      group.add(stand.group);
    }
    castShadows(shadows);
  }
  function castShadows(enabled: boolean): void {
    shadows = enabled;
    for (const stand of groves) for (const mesh of stand.group.children) mesh.castShadow = enabled;
  }
  plant(region);
  return {
    group,
    season(season) {
      current = season;
      for (const changing of [...groves, ...land, ...houses, ...(coast ? [coast] : [])]) changing.season(season);
    },
    evening(dusk) {
      for (const house of houses) house.evening(dusk);
    },
    snowstorm(active) {
      for (const road of roads) road.snowstorm(active);
    },
    plant,
    setTreeShadows: castShadows,
    get leafSources() {
      return leafSources;
    },
    shore: coast?.mesh,
    sunset: (sun) => coast?.sunset(sun),
    surfSeen: (camera) => coast?.seen(camera) ?? false,
    dispose: () => disposeScenery(group)
  };
}
