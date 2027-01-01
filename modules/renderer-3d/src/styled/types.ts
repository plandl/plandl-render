// The model as the styles draw it: PlanDL's scene (scene.ts) with notes on it for the furniture and finishes to go by.
// The scene itself is never changed; each pass that adds notes copies the solids it marks.
import type { CutEnds, Point, ResolvedFurniture, ResolvedOpening, ResolvedPlan, ResolvedRoom, ResolvedWall } from "@plandl/core";
import type { treeType } from "@plandl/core/geometry";
import type { Form, LoftSection, Material, Part, Scene3D, Solid, Surface } from "../scene.js";
import type { StyleName } from "../styles.js";
import type { SkinPoint } from "./skin.js";
import type { Vanity } from "./vanity.js";

export type { Point, StyleName };

/** The materials only the styles have, besides the scene's. */
export type StyledMaterial =
  | Material
  | "fence"
  | "roof-tile"
  | "flashing"
  | "flue"
  | "clay"
  | "path"
  | "shower-glass"
  | "shower-tile"
  | "smoked"
  | "black-glass"
  | "cast-iron"
  | "copper"
  | "deck"
  | "door-lining"
  | "stalk"
  | "pollen"
  | "coping";

/** A part's form: the scene's, or a turned profile, a hose through knots, a rim round a hole, or a skin through outlines (skin.ts). */
export type StyledForm =
  | Form
  | { shape: "lathe"; profile: import("three").Vector2[] }
  | { shape: "hose"; knots: { x: number; y: number; z: number }[]; radius?: number }
  | { shape: "rim"; hole: Point[] }
  | { shape: "skin"; rings: SkinPoint[][] };

/** A lounger's back, turned up about a line across it. */
export interface Recline {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  angle: number;
}

/** Which way a cupboard's front opens: the hinge it turns about, in plan, and the turn, anticlockwise, radians. */
export interface CabinetDoor {
  side: "left" | "right";
  hinge: Point;
  angle: number;
}

export interface StyledPart extends Omit<Part, "material" | "form"> {
  material: StyledMaterial;
  form?: StyledForm;
  hinge?: Recline;
  /** On a cupboard's front that opens; one object for all the parts of a front. */
  cabinetDoor?: CabinetDoor;
  /** While a shower is drawn: a piece of its curve, to join to the next. */
  facet?: boolean;
  /** A shower's pane that is its door. */
  door?: boolean;
  /** Triangles drawn as they are in place of the footprint, mm, three values a corner: a leaf, a petal, a twig. */
  faces?: number[];
}

/** A shower's tray, the walls behind it that can be tiled, as spans along its back and its two sides, and its glass that does not move. */
export interface ShowerLayout {
  w: number;
  d: number;
  shape: string | undefined;
  back: [number, number][];
  sides: [number, number][][];
  panes: StyledPart[];
  /** The rails its sliding doors hang from. */
  tracks: StyledPart[];
  /** Whether its doors are solids of their own. */
  doored: boolean;
}

/** Triangles of a surface; `vault` marks the lining under a pitched roof over a room open to it. */
export interface StyledSurface extends Omit<Surface, "material"> {
  material: StyledMaterial;
  vault?: boolean;
}

export interface StyledSolid extends Omit<Solid, "parts" | "open" | "surfaces" | "material" | "sides" | "finish" | "lining" | "inside" | "under" | "whole"> {
  material: StyledMaterial;
  sides?: StyledMaterial;
  finish?: StyledMaterial;
  lining?: StyledMaterial;
  inside?: StyledMaterial;
  under?: StyledMaterial;
  parts?: StyledPart[];
  open?: StyledPart[];
  surfaces?: StyledSurface[];
  /** What is drawn of a roof over an attic in place of `surfaces`, its underside plastered in the rooms. */
  displaySurfaces?: StyledSurface[];
  /** A piece cut down to what is over it, before: see Solid. */
  whole?: { parts: StyledPart[]; top: number };
  /** A floor's top in two finishes, where a kitchen's tiles meet a room's boards. */
  regions?: { wood: Point[][]; tiles: Point[][] };
  /** The lawn or wood past the plot's edge, drawn further out than it is walked on. */
  visualFootprint?: Point[];
  /** The TYPE in the plan of a piece of furniture, and of a bush its species. */
  fitting?: string;
  plantType?: string;
  /** A cabinet with a sink set in it, and an island whose stools stand at its front. */
  underSink?: boolean | undefined;
  reverseBase?: boolean;
  /** What a piece of furniture is, for the style's own shape of it. */
  bathFixture?: string;
  shower?: ShowerLayout | undefined;
  /** The appliance of a kitchen: OVEN, COOKTOP, HOOD or SINK. */
  kitchen?: string;
  hob?: boolean;
  reversed?: boolean;
  /** A cabinet or a sink across a corner, a base unit of its own: its footprint is that unit's outline. */
  cornerUnit?: boolean;
  /** A wardrobe or a cabinet with an end cut: which, and how. Its footprint is its outline. */
  cutEnds?: CutEnds;
  /** A bathroom's cabinet, a basin with a cabinet of its own or set into one, or the mirror over them. */
  vanity?: Vanity;
  table?: boolean;
  desk?: boolean;
  bench?: boolean;
  washer?: boolean;
  wardrobe?: boolean;
  /** A shower's door. */
  showerDoor?: boolean;
  lounger?: boolean;
}

/** A solid that is drawn as parts: furniture, a mat, a door. */
export interface Furnished extends StyledSolid {
  parts: StyledPart[];
}

/** A plane of a sloped ceiling over one room: its outline, and its height `z` at (x, y) rising by dx and dy. */
export interface Vault {
  room: string;
  /** Under an attic's roof, which PlanDL itself slopes the walls to. */
  attic?: true;
  outline: Point[];
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
}

/** A kind of tree: those a plan can have, and more that the styles plant round it by its climate (tree-regions.ts). */
export type TreeKind = ReturnType<typeof treeType> | "CYPRESS" | "PINE" | "EVERGREEN";

/** A tree, metres: where it stands, the crown's radius `r`, its height `h` and the height `base` its crown begins at. */
export interface TreeSpec {
  id?: string;
  storey?: number;
  x: number;
  y: number;
  z: number;
  r: number;
  h: number;
  base: number;
  type: TreeKind;
}

/** A place for a tree before the climate says which kind grows there: `draw`, 0 to 1, picks it from those of its setting. */
export interface TreeRoot extends Omit<TreeSpec, "type"> {
  setting: "garden" | "forest";
  draw: number;
}

/** Flowers on a table or a rug under it, metres. */
export type Decor =
  | { type: "bouquet"; position: import("three").Vector3; storey: number; scale: number }
  | { type: "rug"; position: import("three").Vector3; storey: number; angle: number; width: number; depth: number };

/** A picture on a wall, metres. */
export interface Artwork {
  x: number;
  y: number;
  z: number;
  w: number;
  angle: number;
  storey: number;
  /** The id of the bed it hangs over, twice as wide as it is high; else it stands upright. */
  bed?: string;
}

export interface StyledModel extends Omit<Scene3D, "solids"> {
  solids: StyledSolid[];
  trees?: TreeSpec[];
  decor?: Decor[];
  artwork?: Artwork[];
  vaults?: Vault[];
  /** The panes in the gables of rooms open to the roof, as vaults.ts makes them. */
  gableWindows?: GableWindow[];
}

/** A window in the gable over a window of a room open to the roof, mm: its bottom and top, and its middle on the wall's grid line. */
export interface GableWindow {
  room: string;
  base: number;
  top: number;
  width: number;
  centre: Point;
}

/** A group with geometry and materials of its own, freed with it. */
export type DisposableGroup = import("three").Group & { dispose(): void };

/** What an item of a building on a plot gains when the plot's plans are laid out as one (site-plan.ts). */
export interface Placed {
  /** `NAME/` of the building it is in. */
  prefix?: string;
  /** The storey of the model it is on, lowest first. */
  levelIndex?: number;
}
export type PlacedRoom = ResolvedRoom & Placed & { floor?: number | undefined; roomHeight?: number | undefined };
export type PlacedWall = ResolvedWall & Placed;
export type PlacedOpening = ResolvedOpening & Placed;
export type PlacedFurniture = ResolvedFurniture & Placed;

/** A resolved plan, or a plot with its buildings' rooms, walls, openings and furniture brought up into it. */
export interface SitePlan extends Omit<ResolvedPlan, "rooms" | "walls" | "openings" | "furniture" | "terraces" | "voids" | "stairs"> {
  rooms: PlacedRoom[];
  walls: PlacedWall[];
  openings: PlacedOpening[];
  furniture: PlacedFurniture[];
  terraces: PlacedRoom[];
  voids: PlacedRoom[];
  stairs: PlacedRoom[];
}

export type { Form, LoftSection, Material, Part, ResolvedPlan, Scene3D, Solid };
