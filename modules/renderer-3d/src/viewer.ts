import {
  NeutralToneMapping,
  AdditiveBlending,
  AmbientLight,
  CircleGeometry,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Frustum,
  FrontSide,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  PMREMGenerator,
  Quaternion,
  Raycaster,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer
} from "three";
import type { Material as ThreeMaterial, Object3D, Texture } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { hash, planarUvs, prism, shaped, triangles } from "./mesh.js";
import type { MeshSink } from "./mesh.js";
import type { Point } from "@plandl/core";
import type { Material, MirrorGlass, Part, Scene3D, Solid } from "./scene.js";
import { DOOR_SWING, DoorStates, doorGroup, doorKey, opensForWalkers, swing, swingEase } from "./doors.js";
import { kelvinColour, LAMP_TEMPERATURE, lampsOn, skyLight, sunColour, sunStrength } from "./daylight.js";
import type { SkyLight } from "./daylight.js";
import { northInView, sunVector } from "./sun.js";
import { GROUND_REACH, GroundMaterial, groundGeometry } from "./ground.js";
import { OVAL_MIRROR_SEGMENTS } from "./furniture.js";
import { cutStorey, solidShown } from "./cut.js";
import { strongGraphics } from "./device.js";
import { SkyDome } from "./sky.js";
import { textureFor } from "./textures.js";
import { FestiveLights } from "./festive.js";
import { addSnow, PlantMesh, SeasonUniforms } from "./season-look.js";
import type { PlantRole } from "./season-look.js";
import { coverGrid, SUMMER } from "./season.js";
import type { Cover, Season } from "./season.js";
import { EYE_HEIGHT, STEP_UP, WalkWorld } from "./walk.js";
import { flyoverAt } from "./flyover.js";
import type { Walking } from "./walk.js";
import { HANDOVER, handover, walkFlight } from "./flight.js";
import type { FlightPose } from "./flight.js";
import type { Walker } from "./walk.js";
import { arc, walkEntry, walkingEntrances } from "./course.js";
import { glowTexture, lightPatches } from "./patches.js";
import type { Style } from "./styles.js";
import type { Lamp } from "./styled/lighting.js";
import type { Detail, LookHost, StyledLook } from "./styled/look.js";
import type { StyledMaterial, StyledSolid } from "./styled/types.js";
import type { Weather } from "./weather.js";
import { overPaper, paperCamera, PaperHouse, planLift } from "./transitions/paper.js";
import type { Phase } from "./styled/geometry.js";
import type { PaperLayout } from "./transitions/paper.js";
import { languageAround } from "@plandl/svg/internal";
import { modelSpeech } from "./words.js";
import type { ModelSpeech, ModelWords } from "./words.js";
import { ease } from "./transitions/ease.js";
import { RoofChange } from "./transitions/roof.js";
import { TurningHouse, TURN_TIME } from "./transitions/turn.js";
import type { Turn } from "./transitions/turn.js";
import { still } from "./transitions/still.js";

// The three.js view of a Scene3D: drag to orbit, right-drag (or two fingers) to pan, pinch to zoom, or scroll once the
// model has been clicked. Walk mode puts the camera at eye height inside the house instead (walk.ts moves it): drag
// to look round, W A S D or the arrow keys to walk, click the floor to walk there, Esc to stop. Clicking a door's
// handle shuts it or opens it again, from outside as while walking (doors.ts keeps which). Walking is free by default,
// through furniture, inner walls and shut doors but not out through an outer wall, or solid, stopped by them all
// (setWalking, walk.ts); a free walk that ends with the eyes in something glides to the nearest clear spot.
// It draws only when something changes. The world is in metres with Z up, the plan's X and Y as drawn.
// Ideas from @chanmeng666/archlang-3d (MIT): cut the building away above a chosen storey, and keep a view button that
// puts the camera back.
// The look: soft light from a studio environment (three.js RoomEnvironment) and the sun, neutral tone mapping, textures
// drawn in code (textures.ts), and furniture drawn from its parts (furniture.ts, mesh.ts). Behind it, a sky lit by the
// same sun (sky.ts) over grass out to the horizon (ground.ts). That is the plain look, style "off" (styles.ts); the other
// styles draw the same model with a scene of their own (setStyle, styled/look.ts), loaded when one is first chosen.

/**
 * At night: how many room lamps are lit at most (point lights cost every pixel a little, so fewer on a phone), and how
 * bright one is for a room of LAMP_ROOM mm from its middle to its far corner, in candela.
 */
const LAMP_LIMIT = { desktop: 12, phone: 8 };
const LAMP_CANDELA = 7;
const LAMP_ROOM = 4000;
/**
 * The colour of a room lamp's light, K: whiter than the glow of a lit window seen from outside (LAMP_TEMPERATURE), as an
 * eye inside gets used to it, so a white wall looks cream and not brown.
 */
const LAMP_LIGHT_TEMPERATURE = 3500;
/**
 * At night, walking, the light the lamps throw back off the walls and the ceiling onto everything, so the ceiling and
 * the sides turned from a lamp are not a muddy brown: an ambient light of the lamps' colour, this strong at full night.
 */
const LAMP_FILL = 0.7;
/** How far past an upright face clicked while walking to look for the tread it is the riser of, mm: half a going. */
const STEP_PROBE = 130;

/**
 * A lit fire: its light's colour, strength (candela) and reach (m); and how its light
 * and flames flicker, a share either way, a new flicker every FIRE_FLICKER.step ms.
 */
const FIRE = { colour: "#ff7426", candela: 6.5, reach: 6.5, flicker: 0.25, step: 70 };
/** The same in a style, whose exposure is brighter. */
const STYLED_FIRE = { colour: "#ff8539", candela: 0.9, reach: 4.2 };
/** A lit window pane's glow, and how much of the pane shows, by day and at night. */
const PANE_GLOW = 1.6;
/** How strong the window light on the ground is at night, at its brightest by the wall. */
const GLOW_STRENGTH = 0.65;
const PANE_OPACITY = { day: 0.25, night: 0.75 };
/** How strong a headlight's light on the floor ahead is at night, at its brightest by the nose. */
const BEAM_STRENGTH = 0.6;
/** How much brighter a car's reflections are at night with the lamps on, added to the environment light: black paint shows by nothing else. */
const NIGHT_GLOSS = { inside: 0.1, outside: 0.03 };
/** A car's lamps at night: its headlights' cool white and its tail lights' red, and how brightly each glows. */
const CAR_LAMPS = { lens: { colour: "#eef4ff", glow: 2.4 }, brake: { colour: "#ff2a12", glow: 1.8 } } as const;

/** The field of view from outside and while walking, degrees; and how long the camera takes between views, ms. */
const VIEW_FOV = 40;
const WALK_FOV = 70;
const VIEW_FLIGHT = 1450;
const WALK_FLIGHT = 2200;
/** How long the drawing takes to become the model or the other way, and a walker to rise from the model to the drawing, ms. */
const ASSEMBLY = 2600;
const LIFT = 1550;

/**
 * The exposure inside, while walking: under the roof the rooms get no sun, and the eye opens up to the dimmer light,
 * so white walls look white and not grey.
 */
const WALK_EXPOSURE = 1.3;

/** The sun light's intensity with the sun overhead; daylight.ts scales it down towards the horizon. */
const SUN_INTENSITY = 3.5;

/**
 * How each material looks: its colour (white under a texture, which brings its own), and how rough or shiny it is.
 * `bounce` strengthens the soft environment light on it: white paint indoors catches the light every white wall round
 * it throws back, which the renderer does not trace, so the room's walls, ceiling, doors and painted furniture read white and not grey.
 * `sky` has it reflect an open sky over the ground (skySurround) and not the studio: a car's paint, glass and trim. It
 * needs a `bounce`.
 */
const LOOKS: Readonly<Record<Material, { colour: string; roughness: number; metalness?: number; opacity?: number; bounce?: number; sky?: boolean }>> = {
  "wall-top": { colour: "#3d434d", roughness: 0.9 },
  "outer-wall": { colour: "#ffffff", roughness: 0.92 },
  "inner-wall": { colour: "#ffffff", roughness: 0.92, bounce: 2.4 },
  floor: { colour: "#ffffff", roughness: 0.6 },
  tile: { colour: "#ffffff", roughness: 0.35 },
  concrete: { colour: "#ffffff", roughness: 0.85 },
  roof: { colour: "#ffffff", roughness: 0.9 },
  "roof-tile": { colour: "#ffffff", roughness: 0.8 },
  fascia: { colour: "#f4f2ee", roughness: 0.6 },
  soffit: { colour: "#e8e2d6", roughness: 0.9 },
  terrace: { colour: "#ffffff", roughness: 0.85 },
  carport: { colour: "#ffffff", roughness: 0.8 },
  glass: { colour: "#cfe6f5", roughness: 0.05, opacity: 0.25 },
  pane: { colour: "#cfe6f5", roughness: 0.05, opacity: 0.25 },
  door: { colour: "#f1ede6", roughness: 0.55, bounce: 2 },
  frame: { colour: "#f7f7f4", roughness: 0.5, bounce: 2 },
  stair: { colour: "#ffffff", roughness: 0.6 },
  railing: { colour: "#9fb3c4", roughness: 0.2, opacity: 0.4 },
  post: { colour: "#4a5568", roughness: 0.6, metalness: 0.3 },
  wood: { colour: "#ffffff", roughness: 0.6 },
  soft: { colour: "#ffffff", roughness: 0.95 },
  linen: { colour: "#ffffff", roughness: 0.95 },
  sanitary: { colour: "#fbfcfd", roughness: 0.2 },
  appliance: { colour: "#d5dbe1", roughness: 0.35, metalness: 0.2 },
  lacquer: { colour: "#f3f1ec", roughness: 0.45, bounce: 2 },
  stone: { colour: "#ffffff", roughness: 0.6 },
  metal: { colour: "#c9cdd2", roughness: 0.3, metalness: 0.85 },
  dark: { colour: "#2b2f35", roughness: 0.45, metalness: 0.1 },
  // Black paint: hardly a colour of its own, all reflection, so it reads by the sky on its tops and the ground on its sides.
  car: { colour: "#43474d", roughness: 0.12, metalness: 1, bounce: 2.4, sky: true },
  brake: { colour: "#b3261e", roughness: 0.25 },
  tint: { colour: "#48505a", roughness: 0.06, metalness: 1, bounce: 2.4, sky: true },
  trim: { colour: "#d3d6da", roughness: 0.3, metalness: 0.65, bounce: 1.8, sky: true },
  lens: { colour: "#eef2f5", roughness: 0.12, metalness: 0.2 },
  sand: { colour: "#e7cb96", roughness: 0.96 },
  water: { colour: "#3f93c4", roughness: 0.05, opacity: 0.85 },
  foliage: { colour: "#5e8a46", roughness: 0.9 },
  leaf: { colour: "#76a052", roughness: 0.9 },
  bark: { colour: "#6b5340", roughness: 0.95 },
  lawn: { colour: "#ffffff", roughness: 0.95 },
  ceiling: { colour: "#f6f5f1", roughness: 0.9, bounce: 2.6 },
  soil: { colour: "#5a4636", roughness: 1 },
  bloom: { colour: "#d9546e", roughness: 0.8 },
  petal: { colour: "#f2d65c", roughness: 0.8 },
  evergreen: { colour: "#3f6b3c", roughness: 0.9 },
  blossom: { colour: "#ffffff", roughness: 0.8 },
  litter: { colour: "#ffffff", roughness: 1 },
  birch: { colour: "#ebe7df", roughness: 0.75 },
  // Silvered glass: from outside and from above it shows the soft studio light; walking, the room (MIRROR_LIMIT).
  mirror: { colour: "#e4eaee", roughness: 0.04, metalness: 1, bounce: 1.6 },
  // A sauna's tongue-and-groove softwood boards (textures.ts), pale and matt; they throw back less light than paint.
  panel: { colour: "#ffffff", roughness: 0.75, bounce: 1.8 },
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

/**
 * What a car reflects: a pale sky, brightest at the horizon, over dark ground, all grey so that black stays black. Drawn
 * once into an environment map, Y up. The edge between the two runs along the car's sides as a line of light.
 */
function skySurround(): Scene {
  const geometry = new SphereGeometry(10, 16, 48);
  const position = geometry.getAttribute("position");
  const shades = new Float32Array(position.count * 3);
  for (let k = 0; k < position.count; k += 1) {
    const up = position.getY(k) / 10;
    const shade = up > 0.03 ? 0.72 + 0.35 * Math.pow(1 - up, 3) : up > -0.05 ? 0.7 : 0.16 + 0.12 * Math.pow(1 + up, 4);
    shades.fill(shade, k * 3, k * 3 + 3);
  }
  geometry.setAttribute("color", new BufferAttribute(shades, 3));
  const surround = new Scene();
  surround.add(new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: BackSide, toneMapped: false })));
  return surround;
}

/** Parts of plants that change with the seasons (season-look.ts), by material. */
const PLANT_ROLES: Readonly<Partial<Record<Material, PlantRole>>> = {
  foliage: "leaves",
  leaf: "leaves",
  blossom: "blossom",
  bloom: "bloom",
  petal: "bloom",
  litter: "fallen"
};

/** Materials that are never outdoors, or are a cut through a wall: no snow on them, so they need no cover test. */
const NO_SNOW: ReadonlySet<Material> = new Set(["potted", "potted-light", "pot", "compost", "flower", "flower-eye", "flower-light", "wall-top", "inner-wall", "floor", "tile", "ceiling", "linen", "sanitary", "glass", "pane", "railing", "water", "blossom", "litter", "bloom", "petal", "brake", "lens", "tint", "trim", "soffit", "mirror", "panel", "duckboard", "flame", "coir"]);
/** Faceted, like clumps of leaves. */
const FACETED: ReadonlySet<Material> = new Set(["foliage", "leaf", "evergreen", "blossom"]);

/**
 * Mirrors while walking: each one near enough and facing the walker shows the room, drawn again from behind its glass
 * (three.js Reflector), at most this many at once, the nearest in view first, as a share of the canvas's resolution.
 * Each costs a second drawing of the scene, so a phone reflects one, at half the resolution. The rest, and every mirror
 * seen from outside or from above, show the studio light on silvered glass (the "mirror" material).
 */
const MIRROR_LIMIT = { desktop: 2, phone: 1 };
const MIRROR_RESOLUTION = { desktop: 0.75, phone: 0.5 };
/** How far away a mirror still reflects, and how far above or below the eyes it may hang, m. */
const MIRROR_RANGE = 9;
const MIRROR_LEVEL = 1.2;
/** The glass's tint: a mirror gives back about 90% of the light, a little green as silvered float glass is. */
const MIRROR_TINT = new Color(0.88, 0.91, 0.9);

/** The Reflector's shader with its reflection only tinted: the stock one's overlay blend washes out light colours. */
const MIRROR_SHADER = {
  name: "MirrorShader",
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    varying vec4 vUv;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec4 base = texture2DProj(tDiffuse, vUv);
      gl_FragColor = vec4(base.rgb * color, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
};

/** One mirror's reflection, drawn only while it is among the nearest in view (aimMirrors). */
interface Reflection {
  glass: MirrorGlass;
  mesh: Reflector;
  centre: Vector3;
  normal: Vector3;
}

/** True while a mirror draws its reflection: a mirror seen in another keeps the reflection it last drew. */
let reflecting = false;

const SEE_THROUGH: ReadonlySet<Material> = new Set(["glass", "pane", "railing", "water"]);

/** A cold winter sun's colour, which it leans to in the cold (Season.cold). */
const WINTER_SUN = new Color().setRGB(0.82, 0.88, 1, SRGBColorSpace);

/** Mixes two colours written #rrggbb. */
function blend(a: string, b: string, t: number): string {
  return `#${new Color(a).lerp(new Color(b), Math.min(1, Math.max(0, t))).getHexString()}`;
}

/**
 * The sky's light in a season: in the cold a paler, greyer sky and dimmer light from it; over snow, brighter light from
 * the ground. Summer leaves it as it is.
 */
function wintry(sky: SkyLight, season: Season): SkyLight {
  if (season.cold === 0 && season.snow === 0) return sky;
  return {
    background: blend(sky.background, "#dfe4ea", 0.45 * season.cold),
    sky: blend(sky.sky, "#e4e9ef", 0.5 * season.cold),
    ground: blend(sky.ground, "#d9dfe6", 0.75 * season.snow),
    hemisphere: sky.hemisphere * (1 + 0.25 * season.snow),
    environment: sky.environment * (1 - 0.1 * season.cold)
  };
}
/** Glass and guards let light through; a pool's water lies below the deck and shades nothing. */
const NO_SHADOW: ReadonlySet<Material> = new Set([...SEE_THROUGH, "flame"]);

/** Whether the reader's system asks for reduced motion: the camera then moves at once instead of gliding or turning. */
function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Walking to a clicked spot: how fast the walker turns to face it (radians a second), and the distance over which it slows to a stop (mm). */
const WALK_TURN_RATE = 4;
const WALK_EASE = 600;
/** How fast a walker at rest glides out of something its eyes are in (WalkWorld.settle), mm a second. */
const SETTLE_SPEED = 900;

/** Where the sun is, and which way north points on the drawing (degrees clockwise from its top). */
export type { PaperLayout, Turn };
export type { ModelWords } from "./words.js";

export interface ViewSun {
  azimuth: number;
  altitude: number;
  north: number;
}

/** A point in the model: plan millimetres, z up from the ground the plan stands on. */
export interface ModelPoint {
  x: number;
  y: number;
  z: number;
}

/** A camera looking at the model from outside: where it stands, the point it turns round, its field of view (degrees). */
export interface CameraView {
  position: ModelPoint;
  target: ModelPoint;
  fov: number;
}

/**
 * Someone walking through the model: where they stand (plan millimetres) on a storey (index, lowest first), which way
 * they face (degrees anticlockwise from the drawing's +X, to the right) and how far they look up (degrees).
 */
export interface WalkView {
  storey: number;
  x: number;
  y: number;
  heading: number;
  pitch: number;
}

/**
 * How the model is seen, for a link that opens it the same way: the camera, or the walker while walking, and the doors
 * the reader opened (true) or shut (false), by key. Doors left alone stand as the view has them.
 */
export interface ModelView {
  camera?: CameraView;
  walk?: WalkView;
  doors?: Record<string, boolean>;
}

export interface ViewOptions {
  /** Show the storeys up to this one (index, lowest first); higher storeys are cut away. Default: all. */
  storey?: number;
  /** Show every roof and ceiling over the storeys shown. Off by default, so their rooms can be seen from above. */
  roof?: boolean;
  /** Light the model by the sun from here; without it a soft fixed light. Below the horizon nothing is sunlit. */
  sun?: ViewSun;
  /**
   * The season the garden is in (season.ts seasonAt, from the sun's day and latitude): snow, bare or turning trees,
   * blossom, and the winter light. Without it, summer.
   */
  season?: Season;
  /** The weather round the house, in a style other than "off": shown with the roof on, falling as snow in winter. Clear without it. */
  weather?: Weather;
  /** Where the house stands, in degrees, which decides the trees that grow round it in a style. A temperate place without it. */
  place?: { latitude: number; longitude: number };
}

/**
 * The styles' look, loaded when one is first chosen and kept for every viewer on the page: a page that never leaves the
 * plain look never loads it, where a bundle can be split.
 */
let styles: typeof import("./styled/look.js") | undefined;

/** A merged mesh as it is drawn: all of a material on a storey. */
interface ShownBucket {
  material: StyledMaterial;
  storey: number;
  ceiling: boolean;
  mesh: Mesh;
  /** In a style: when it comes up in a transition. */
  phase?: Phase;
}

/** The triangles of one while the plain look is built. */
interface Bucket extends MeshSink {
  material: Material;
  storey: number;
  ceiling: boolean;
  /** Texture coordinates given with a surface, from its first corner on; the rest are laid flat (planarUvs). */
  uvs?: Array<{ at: number; uvs: number[] }>;
  /** For a plant material: four values a vertex, the point its part grows from (metres) and its kind plus seed, or -1. */
  plants?: number[];
}

/**
 * A door that opens and shuts, drawn apart from the merged buckets so it can move: its leaf and handles in a group
 * that turns about the hinge or slides along the wall, or a garage door's panel in one that rolls up into its head, with the panel as it
 * stands open beside it. The rest of the model stays merged by material.
 */
interface DoorView {
  solid: Solid;
  key: string;
  leaf: Group;
  /** A garage door as it stands open: shown once it is all the way up. */
  raised?: Group;
  /** The box a click takes hold of: never drawn, only picked. */
  grip: Mesh;
  meshes: Mesh[];
  /** 0 shut to 1 open, and where it is heading. */
  openness: number;
  target: number;
  /** Whether its storey is shown: a cut-away door only casts its shadow, and cannot be clicked. */
  shown: boolean;
}

/**
 * A fireplace's fire, drawn apart from the merged buckets so it can be lit: its flames in a group standing on their
 * base, which flickers, and its warm light, both hidden until a reader clicks the fireplace.
 */
interface FireView {
  solid: Solid;
  flames: Object3D;
  light: PointLight;
  /** The box round the whole fireplace that a click takes hold of: never drawn, only picked. */
  grip: Mesh;
  /** How bright its light is, candela. */
  power: number;
  lit: boolean;
  /** Whether its storey is shown: a cut-away fireplace cannot be clicked, and its fire does not show. */
  shown: boolean;
}

/** A solid's triangles: its parts in their forms, or its block, with the floor finish on top. */
function draw(solid: Solid, index: number, bucket: (material: Material) => Bucket): void {
  if (solid.parts) {
    solid.parts.forEach((part, partIndex) => {
      const sink = bucket(part.material);
      const before = sink.positions.length;
      shaped(part.footprint, part.bottom, part.top, part.form, sink, Math.floor(hash(index, partIndex) * 1e5));
      if (!PLANT_ROLES[part.material]) return;
      const tag = part.plant;
      const values = tag ? [tag.x / 1000, tag.y / 1000, tag.z / 1000, tag.kind + Math.min(tag.seed, 0.9999)] : [0, 0, 0, -1];
      const plants = (sink.plants ??= []);
      for (let k = before; k < sink.positions.length; k += 3) plants.push(...values);
    });
    return;
  }
  if (solid.surfaces) {
    for (const surface of solid.surfaces) {
      const sink = bucket(surface.material);
      const at = sink.positions.length / 3;
      const uvs = triangles(sink, surface.positions, surface.uvs);
      if (surface.uvs) (sink.uvs ??= []).push({ at, uvs });
    }
    return;
  }
  const sides = bucket(solid.sides ?? solid.material);
  const inside = solid.inside ? bucket(solid.inside) : undefined;
  const lining = solid.lining ? bucket(solid.lining) : undefined;
  const outdoors = solid.outdoors ?? [];
  const lined = solid.lined ?? [];
  const at = (middles: readonly Point[], p: Point, q: Point): boolean => middles.some((m) => Math.hypot(m.x - (p.x + q.x) / 2, m.y - (p.y + q.y) / 2) < 1);
  prism(solid.footprint, solid.bottom, solid.top, {
    caps: bucket(solid.material),
    ...(solid.finish ? { top: bucket(solid.finish) } : {}),
    ...(solid.under ? { bottom: bucket(solid.under) } : {}),
    sides: inside || lining ? (p, q) => (lining && at(lined, p, q) ? lining : inside && !at(outdoors, p, q) ? inside : sides) : sides
  });
}

export class PlanViewer3D {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  /** What is drawn: the plain look's scene, or the styled one's. */
  private scene = new Scene();
  private readonly camera = new PerspectiveCamera(40, 4 / 3, 0.05, 500);
  private readonly controls: OrbitControls;
  private readonly hemisphere = new HemisphereLight("#eef4fb", "#a39a88", 0.9);
  private readonly ambient = new AmbientLight("#ffffff", 0.05);
  private readonly light = new DirectionalLight("#ffffff", 2.2);
  private ground: Mesh;
  /** The storey whose deep cut the ground is laid for, -1 for the ground as it lies; undefined before it is laid. */
  private groundCut: number | undefined;
  private readonly groundTexture?: Texture;
  private readonly groundMaterial: GroundMaterial;
  private readonly environment: Texture;
  /** What a car's paint, glass and trim reflect (skySurround). */
  private readonly skyEnvironment: Texture;
  private readonly sky = new SkyDome();
  private readonly materials = new Map<Material, MeshStandardMaterial>();
  /** The plain look's scene and ground, to go back to; the style shown, and the one last asked for; and its look. */
  private readonly plain: { scene: Scene; ground: Mesh };
  private shownStyle: Style = "off";
  private wantedStyle: Style = "off";
  private look?: StyledLook;
  /** The scene as it was given, which a look adds to for itself. */
  private source?: Scene3D;
  private closed = false;
  /** The roof going on or coming off (set's `animated`). */
  private roofChange?: RoofChange;
  /** A transition that has the model or the camera: `frame` poses it before each frame, `finish` puts all back at once. */
  private transition?: { frame(now: number): void; finish(): void };
  /** Where the middle of the model was before its plan turned (turn), for the camera to stay by the house. */
  private turnedFrom?: { x: number; y: number };
  /**
   * Draws nothing but still casts shadows: cut-away storeys keep shading the ones below. Its shadows are cast from the
   * faces towards the light (three.js uses the far faces by default): the far faces of a hidden roof sit just above the
   * wall tops, and left patches of shadow on them wherever two pieces met, at the joins. From the near faces, every
   * wall top under the hidden roof is in its shade, as the floors are.
   */
  /** The room lamps, brightest rooms first, lit at night; and the window light on the ground outside. */
  private lamps: Array<{ light: PointLight; storey: number }> = [];
  /** The Christmas lights and the front door's garland, shown in their season (festive.ts). */
  private festive?: FestiveLights;
  private glow?: Mesh;
  /** Cars' headlights on the floor ahead of them, at night. */
  private beams?: Mesh;
  private readonly beamMaterial: MeshBasicMaterial;
  private readonly glowMaterial: MeshBasicMaterial;
  private readonly lampLimit = strongGraphics() ? LAMP_LIMIT.desktop : LAMP_LIMIT.phone;
  private readonly mirrorLimit = strongGraphics() ? MIRROR_LIMIT.desktop : MIRROR_LIMIT.phone;
  private readonly mirrorResolution = strongGraphics() ? MIRROR_RESOLUTION.desktop : MIRROR_RESOLUTION.phone;
  private reflections: Reflection[] = [];
  private readonly ghost = new MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: FrontSide });
  private buckets: ShownBucket[] = [];
  /** The plants' leaves, blossom and flowers, which change with the season; and the season they show. */
  private plantMeshes: PlantMesh[] = [];
  private readonly seasonUniforms = new SeasonUniforms();
  private shownSeason?: Season;
  /** The doors that open and shut, which the reader left open or shut, and the frame that moves them while they swing. */
  private doors: DoorView[] = [];
  private readonly doorStates = new DoorStates();
  private swinging = 0;
  /**
   * A fire's flames glow by day and by night alike, by themselves: no light falls on them. Their own fire's light,
   * standing in them, made even a matt flame shine almost white.
   */
  private readonly flameMaterial = new MeshBasicMaterial({ color: new Color(LOOKS.flame.colour) });
  /** A room lamp's light (LAMP_LIGHT_TEMPERATURE). */
  private readonly lampColour = (() => {
    const colour = kelvinColour(LAMP_LIGHT_TEMPERATURE);
    return new Color().setRGB(colour.r, colour.g, colour.b, SRGBColorSpace);
  })();
  /** A grip is never drawn: it only catches clicks. */
  private readonly gripMaterial = new MeshBasicMaterial({ visible: false });
  /** The fireplaces' fires, lit and put out by a click; and the frame that makes the lit ones flicker. */
  private fires: FireView[] = [];
  private flickering = 0;
  /** Where a press began, to tell a click from a drag; and the pointer to look under for a door on the next frame. */
  private press?: { x: number; y: number };
  private hover?: { x: number; y: number };
  private hoverFrame = 0;
  private model?: Scene3D;
  private options: ViewOptions = {};
  private frame = 0;
  private readonly resize: ResizeObserver;
  private walking?: {
    world: WalkWorld;
    walker: Walker;
    keys: Set<string>;
    target?: { x: number; y: number };
    /** Where the walker glides to, without turning, so the eyes are in nothing at rest (WalkWorld.settle). */
    nudge?: { x: number; y: number };
    last: number;
    loop: number;
    drag?: { x: number; y: number; moved: boolean };
    /** True while the camera flies in from outside: the model is shown as from outside until it lands. */
    arriving?: boolean;
    /** True while the camera flies to another storey or house chosen while walking: the model stays as walking shows it. */
    switching?: boolean;
    /** On a site, the placed plan walking started in: another storey goes there when the walker stands in none. */
    plan?: string;
  };
  /** The camera's move from one view to another, while it lasts: its next frame, and where it has the camera when. */
  private flight?: number;
  private course?: (now: number) => CameraPose;
  private readonly raycaster = new Raycaster();
  /** How walking meets walls and furniture: free through all but the house's envelope, or solid (setWalking). */
  private walkingMode: Walking = "free";
  /** Whether one view moves into the next (setTransitions). */
  private transitions = true;
  /** Whether the plain wheel zooms the model, as it does where there is no page to scroll; else only with Ctrl or ⌘. */
  wheelZooms = false;
  /** What the pointer says over a curtain, a cupboard or a chair (setLanguage). */
  private speech: ModelSpeech;
  /** The view the camera was last put in by itself, from the top or from outside, and where that has it. */
  private rest?: { view: "home" | "top"; position: Vector3; target: Vector3 };
  /** The frame of the camera's slow turn round the house, from Outside until the reader takes hold (spin). */
  private spinning = 0;
  /** Called when walk mode starts or stops, so the host can show it. */
  onWalkChange?: (walking: boolean) => void;

  /**
   * Puts the view in `container`. `language` and `words` are what the pointer says over the things that move: a language
   * whose words are loaded ("@plandl/3d/lang/de"), else that of the nearest `lang` attribute if it is, else English.
   */
  constructor(private readonly container: HTMLElement, options: { language?: string; words?: Partial<ModelWords> } = {}) {
    this.speech = modelSpeech({ ...options, around: languageAround(container) });
    this.canvas = document.createElement("canvas");
    this.canvas.className = "plandl-3d-canvas";
    container.append(this.canvas);
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.plainRenderer();
    // Soft light from every side, as from a bright room: it gives shiny things something to reflect and fills the
    // shade. The environment is drawn with Y up; the model has Z up.
    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    const surround = skySurround();
    this.skyEnvironment = pmrem.fromScene(surround, 0.01).texture;
    for (const dome of surround.children as Mesh[]) {
      dome.geometry.dispose();
      (dome.material as MeshBasicMaterial).dispose();
    }
    pmrem.dispose();
    this.scene.environment = this.environment;
    this.scene.environmentRotation.set(Math.PI / 2, 0, 0);
    this.scene.environmentIntensity = 0.5;
    this.scene.background = new Color("#eef2f6");
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.screenSpacePanning = true;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.addEventListener("change", () => this.render());
    // A press, the wheel or a key stops the camera spinning round the house, before the controls take it.
    for (const type of ["pointerdown", "wheel", "keydown"] as const) {
      this.canvas.addEventListener(type, () => this.stopSpin(), { capture: true, passive: true });
    }
    // In a page the plain wheel scrolls it, and with Ctrl or ⌘, or a trackpad's pinch, which comes as that, it zooms the
    // model; where the model fills the screen the plain wheel zooms (wheelZooms). Asked before the controls hear of it.
    this.canvas.addEventListener("wheel", (event) => {
      this.controls.enableZoom = this.wheelZooms || event.ctrlKey || event.metaKey;
    }, { capture: true, passive: true });
    // Two fingers zoom by the same switch, so it goes back on.
    this.canvas.addEventListener("wheel", () => (this.controls.enableZoom = true), { passive: true });
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(4096, 4096);
    this.light.shadow.bias = -0.0004;
    this.light.shadow.normalBias = 0.02;
    this.light.shadow.radius = 3;
    this.scene.add(this.hemisphere, this.ambient, this.light, this.light.target, this.sky.mesh);
    this.groundTexture = textureFor("ground");
    this.groundMaterial = new GroundMaterial(this.groundTexture);
    addSnow(this.groundMaterial, this.seasonUniforms, { ground: true });
    this.ground = new Mesh(new PlaneGeometry(1, 1), this.groundMaterial);
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
    this.plain = { scene: this.scene, ground: this.ground };
    for (const [name, look] of Object.entries(LOOKS) as Array<[Material, (typeof LOOKS)[Material]]>) {
      const seeThrough = SEE_THROUGH.has(name);
      const map = textureFor(name);
      this.materials.set(name, new MeshStandardMaterial({
        color: map ? "#ffffff" : look.colour,
        ...(map ? { map } : {}),
        roughness: look.roughness,
        metalness: look.metalness ?? 0,
        transparent: seeThrough,
        opacity: look.opacity ?? 1,
        depthWrite: !seeThrough,
        flatShading: FACETED.has(name)
      }));
      const material = this.materials.get(name)!;
      // A plant's leaves and flowers take their colours from the season, as vertex colours (season-look.ts).
      if (PLANT_ROLES[name] && PLANT_ROLES[name] !== "bloom") material.color.set("#ffffff");
      if (PLANT_ROLES[name]) material.vertexColors = true;
      if (!NO_SNOW.has(name)) addSnow(material, this.seasonUniforms, { grass: name === "lawn" });
    }
    // Three.js gives every material the scene's environment strength, so the white paint takes the environment as its own.
    for (const [name, look] of Object.entries(LOOKS) as Array<[Material, (typeof LOOKS)[Material]]>) {
      if (look.bounce === undefined) continue;
      const material = this.materials.get(name)!;
      material.envMap = look.sky ? this.skyEnvironment : this.environment;
      material.envMapRotation.copy(this.scene.environmentRotation);
    }
    const warm = kelvinColour(LAMP_TEMPERATURE);
    const pane = this.materials.get("pane")!;
    pane.emissive.setRGB(warm.r, warm.g, warm.b, SRGBColorSpace);
    pane.emissiveIntensity = 0;
    for (const [name, lamp] of Object.entries(CAR_LAMPS) as Array<[keyof typeof CAR_LAMPS, (typeof CAR_LAMPS)[keyof typeof CAR_LAMPS]]>) {
      const material = this.materials.get(name)!;
      material.emissive.set(lamp.colour);
      material.emissiveIntensity = 0;
    }
    this.glowMaterial = new MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 });
    this.glowMaterial.color.setRGB(warm.r, warm.g, warm.b, SRGBColorSpace);
    this.beamMaterial = this.glowMaterial.clone();
    this.beamMaterial.side = DoubleSide;
    this.beamMaterial.color.set(CAR_LAMPS.lens.colour);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(this.canvas);
    this.canvas.tabIndex = 0;
    this.canvas.addEventListener("pointerdown", (event) => this.walkPointerDown(event));
    this.canvas.addEventListener("pointermove", (event) => this.walkPointerMove(event));
    this.canvas.addEventListener("pointerup", (event) => this.walkPointerUp(event));
    // From outside, a click without a drag on a door's handle shuts or opens it; the orbit controls take the drags.
    this.canvas.addEventListener("pointerdown", (event) => {
      if (!this.walking) this.press = { x: event.clientX, y: event.clientY };
    });
    this.canvas.addEventListener("pointerup", (event) => {
      const press = this.press;
      this.press = undefined;
      if (this.walking || !press || Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 4) return;
      this.work(event);
    });
    this.canvas.addEventListener("pointermove", (event) => this.hoverDoor(event));
    this.canvas.addEventListener("pointerleave", () => {
      this.hover = undefined;
      this.canvas.style.cursor = "";
      this.canvas.title = "";
    });
    this.canvas.addEventListener("keydown", (event) => this.walkKey(event, true));
    this.canvas.addEventListener("keyup", (event) => this.walkKey(event, false));
    this.canvas.addEventListener("blur", () => this.walking?.keys.clear());
  }

  /** Whether walk mode is on. */
  get isWalking(): boolean {
    return this.walking !== undefined;
  }

  /** Whether the model has a fireplace to light with a click. */
  get hasFires(): boolean {
    return this.fires.length > 0;
  }

  /** On a site, the house walked into or to last (its PLAN line's NAME); else undefined. */
  get walkingHouse(): string | undefined {
    return this.walking?.plan;
  }

  /** Whether the walker stands out of doors: on the ground, a lawn, a walkway or a terrace (WalkWorld.outdoors). */
  get isOutdoors(): boolean {
    const walking = this.walking;
    return walking !== undefined && walking.world.outdoors(walking.walker.x, walking.walker.y, walking.walker.z);
  }

  /**
   * Walks into the model on a storey (index, lowest first), every storey and the roof shown and the doors open: from
   * outside to the ground storey, down to the front door and in through it; else the camera goes to eye height in the
   * storey's biggest room. On a site, `plan` names the placed plan to walk into (its PLAN
   * line's NAME), on its ground floor when it has no such storey; without it, while walking, you stay in the house you
   * are in, and otherwise go into the biggest room among the houses. While walking, the camera flies to the new
   * walker (flyWalk). `at` puts the walker at a point of that storey instead (plan millimetres), facing `heading`
   * (radians anticlockwise from the drawing's +X), where WalkWorld.standAt finds a floor with the doors open, as they
   * are once walking (on a site's open ground too, given its outline as `ground`); elsewhere it starts as without it.
   * False when there is no floor to stand on.
   */
  startWalk(storey = this.model?.groundStorey ?? 0, plan?: string, at?: { x: number; y: number; heading: number; ground?: readonly Point[] }): boolean {
    if (!this.model) return false;
    const ground = this.model.groundStorey ?? 0;
    const approach = !this.walking && !at && plan === undefined && storey === ground ? walkEntry(this.model, this.openWorld(this.model)) : undefined;
    if (approach) return this.walkTo(this.walkWorld(this.model), approach.spot, approach.spot.house, approach.entry);
    const world = this.walkWorld(this.model);
    const current = this.walking;
    const house = plan ?? (current ? world.planAt(current.walker.x, current.walker.y) ?? current.plan : undefined);
    const floor = at ? new WalkWorld(this.model).standAt(at.x, at.y, storey, at.ground) : undefined;
    const walker = (at && floor !== undefined ? { x: at.x, y: at.y, z: floor, heading: at.heading, pitch: 0 } : undefined)
      ?? (house !== undefined ? world.start(storey, house) ?? world.start(ground, house) : undefined) ?? world.start(storey) ?? world.start(ground);
    return walker ? this.walkTo(world, walker, house) : false;
  }

  /**
   * Walks in from outside: on the ground a few metres in front of the house's way in, facing it (WalkWorld.entrance).
   * On a site, `plan` names the house (its PLAN line's NAME); without it, the site's gate, or the most fitting way into
   * any house. While walking, the camera flies there, as startWalk's does. False when there is nowhere outside to stand.
   */
  walkOutside(plan?: string): boolean {
    if (!this.model) return false;
    const world = this.walkWorld(this.model);
    // The way in is found with every door open, as they are once walking.
    const spot = this.openWorld(this.model).entrance(plan);
    if (!spot) return false;
    const { house, ...walker } = spot;
    return this.walkTo(world, walker, plan ?? house);
  }

  /** The model to find the way in by: its doors open, and the way through a plot's gate for people before the one for cars. */
  private openWorld(model: Scene3D): WalkWorld {
    return new WalkWorld({ ...model, entrances: walkingEntrances(model) });
  }

  /**
   * Puts the walker down in `world` (in placed plan `house`, on a site), flying there from the view or the walk now, and
   * then on to `entry`, through the front door: there at once for a reader who asks for reduced motion.
   */
  private walkTo(world: WalkWorld, walker: Walker, house: string | undefined, entry?: { x: number; y: number }): boolean {
    if (!this.model) return false;
    this.endTransition();
    const current = this.walking;
    if (current) cancelAnimationFrame(current.loop);
    // Chosen while still flying in from outside, the model stays as it was until the camera lands.
    const arriving = !current || current.arriving === true;
    this.walking = { world, walker, keys: new Set(), last: 0, loop: 0, arriving, switching: !arriving, ...(house !== undefined ? { plan: house } : {}) };
    this.controls.enabled = false;
    this.canvas.focus({ preventScroll: true });
    const walking = this.walking;
    const land = (): void => {
      if (this.walking !== walking) return;
      walking.arriving = false;
      walking.switching = false;
      this.set(this.options);
      if (entry && this.atOnce) Object.assign(walker, world.move(walker, entry.x - walker.x, entry.y - walker.y));
      this.place();
      if (!entry || this.atOnce) return;
      walking.target = entry;
      this.walkLoop();
    };
    if (current) {
      // Already inside: fly to the other storey, up and over the roofs to another house, or straight there with
      // reduced motion. From the house walked in or flown to so far.
      // Between indoors and out, over the roofs too, rather than through a wall.
      const from = world.planAt(current.walker.x, current.walker.y) ?? current.plan;
      const over = from !== house || world.outdoors(current.walker.x, current.walker.y, current.walker.z) !== world.outdoors(walker.x, walker.y, walker.z);
      if (this.atOnce) {
        this.cancelFlight();
        this.camera.fov = WALK_FOV;
        this.camera.updateProjectionMatrix();
        land();
      } else this.flyWalk(walker, over ? { top: this.model.bounds.max.z / 1000 } : undefined, land);
      return true;
    }
    // From outside: fly down to the walker's eyes with the model as it was, then put the roof on and open the doors.
    const eye = this.eye(walker);
    this.fly({ position: eye.position, target: eye.target, fov: WALK_FOV }, WALK_FLIGHT, land);
    this.onWalkChange?.(true);
    return true;
  }

  /** Leaves walk mode and flies back out: to the first view, or to the view from the top; then runs `done`. */
  stopWalk(to: "home" | "top" = "home", done?: () => void): void {
    if (!this.walking) return;
    this.leaveWalk();
    this.set(this.options);
    this.fly(this.restAt(to), WALK_FLIGHT, done);
    this.onWalkChange?.(false);
  }

  private leaveWalk(): void {
    if (this.walking) cancelAnimationFrame(this.walking.loop);
    this.walking = undefined;
    this.cancelFlight();
  }

  /** Where the camera is and what it looks at from the walker's eyes. */
  private eye(walker: Walker): { position: Vector3; target: Vector3 } {
    const { x, y, z, heading, pitch } = walker;
    const position = new Vector3(x / 1000, y / 1000, (z + EYE_HEIGHT) / 1000);
    const target = position.clone().add(new Vector3(Math.cos(heading) * Math.cos(pitch), Math.sin(heading) * Math.cos(pitch), Math.sin(pitch)));
    return { position, target };
  }

  /** Puts the camera at the walker's eyes, unless it is still flying there. */
  private place(): void {
    const walking = this.walking;
    if (!walking || landing(walking)) return;
    const { position, target } = this.eye(walking.walker);
    this.camera.position.copy(position);
    this.camera.lookAt(target);
    this.render();
  }

  /**
   * Moves the camera smoothly to a view: its position, the point it looks at and its field of view, eased in and out
   * over `duration` ms; at once for a reader who asks for reduced motion. `done` runs when it is there.
   * It goes round what it looks at rather than through it, rising over the roofs where the way round is long (course.ts),
   * and looks at the house on the way. Its heading and pitch turn on their own, so it keeps level: aiming it at a point
   * moving between the two would leave its roll undefined when it looks almost straight down.
   */
  private fly(to: { position: Vector3; target: Vector3; fov: number }, duration: number, done?: () => void): void {
    const from = this.cameraPose();
    const turned = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(to.position, to.target, this.camera.up));
    const instant = duration <= 0 || this.atOnce;
    const start = performance.now();
    const { min, max } = this.model!.bounds;
    const focus = new Vector3((min.x + max.x) / 2000, (min.y + max.y) / 2000, 0);
    const path = arc(from.position, to.position, focus, max.z / 1000);
    const a = poseOf(from);
    const b = poseOf({ ...to, quaternion: turned });
    const yaw = Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading));
    const course = (now: number): CameraPose => {
      if (instant || now >= start + duration) return { position: to.position, quaternion: turned, fov: to.fov };
      const t = Math.max(0, (now - start) / duration);
      const eased = t * t * (3 - 2 * t);
      const position = path(eased);
      const level = a.pitch + (b.pitch - a.pitch) * eased;
      const atHouse = Math.atan2(1.5 - position.z, Math.hypot(position.x - focus.x, position.y - focus.y));
      const pitch = level + (atHouse - level) * Math.sin(Math.PI * eased) ** 2;
      const pose = cameraAt({ x: position.x, y: position.y, z: position.z, heading: a.heading + yaw * eased, pitch }, this.camera.up);
      return { ...pose, fov: from.fov + (to.fov - from.fov) * eased };
    };
    this.follow(course, instant ? start : start + duration, () => {
      if (!this.walking) {
        this.controls.target.copy(to.target);
        this.controls.enabled = true;
        this.controls.update();
      }
      done?.();
    });
  }

  /**
   * Flies the camera, while walking, to a walker on another storey or in another house (`over` the roofs to it, with
   * the top of the highest, metres): along walkFlight's path, which turns the camera from where it looks to where the
   * walker will. Chosen again while it flies, the new flight takes over from the old one over HANDOVER ms, so the camera
   * neither jumps nor stops dead. `done` runs when it is at the walker's eyes.
   */
  private flyWalk(walker: Walker, over: { top: number } | undefined, done: () => void): void {
    const start = performance.now();
    const previous = this.flight !== undefined ? this.course : undefined;
    const from = previous?.(start) ?? this.cameraPose();
    const eye = this.eye(walker);
    const flight = walkFlight(poseOf(from), { x: eye.position.x, y: eye.position.y, z: eye.position.z, heading: walker.heading, pitch: walker.pitch }, over);
    const fresh = (now: number): CameraPose => {
      const t = Math.min(1, Math.max(0, (now - start) / flight.duration));
      const pose = flight.at(t);
      const eased = t * t * (3 - 2 * t);
      return { ...cameraAt(pose, this.camera.up), fov: from.fov + (WALK_FOV - from.fov) * eased };
    };
    const course = previous
      ? (now: number): CameraPose => {
          if (now >= start + HANDOVER) return fresh(now);
          const old = previous(now);
          const next = fresh(now);
          const share = handover((now - start) / HANDOVER);
          return { position: old.position.lerp(next.position, share), quaternion: old.quaternion.slerp(next.quaternion, share), fov: old.fov + (next.fov - old.fov) * share };
        }
      : fresh;
    this.follow(course, start + Math.max(flight.duration, previous ? HANDOVER : 0), done);
  }

  /** Where the camera is now, as a pose a flight can start from. */
  private cameraPose(): CameraPose {
    return { position: this.camera.position.clone(), quaternion: this.camera.quaternion.clone(), fov: this.camera.fov };
  }

  /** Moves the camera along `course` every frame until `end` (performance.now() ms), then runs `done`. */
  private follow(course: (now: number) => CameraPose, end: number, done: () => void): void {
    this.cancelFlight();
    this.stopSpin();
    this.controls.enabled = false;
    this.course = course;
    const step = (now: number): void => {
      const pose = course(Math.min(now, end));
      this.camera.position.copy(pose.position);
      this.camera.quaternion.copy(pose.quaternion);
      this.camera.fov = pose.fov;
      this.camera.updateProjectionMatrix();
      if (now < end) {
        this.flight = requestAnimationFrame(step);
        this.render();
        return;
      }
      this.flight = undefined;
      this.course = undefined;
      this.render();
      done();
    };
    const now = performance.now();
    if (now >= end) step(now);
    else this.flight = requestAnimationFrame(step);
  }

  private cancelFlight(): void {
    if (this.flight === undefined) return;
    cancelAnimationFrame(this.flight);
    this.flight = undefined;
    this.course = undefined;
    if (!this.walking) this.controls.enabled = true;
  }

  private walkPointerDown(event: PointerEvent): void {
    // Flying to the walker's eyes, the view is not turned.
    if (!this.walking || landing(this.walking)) return;
    this.walking.drag = { x: event.clientX, y: event.clientY, moved: false };
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.focus({ preventScroll: true });
  }

  private walkPointerMove(event: PointerEvent): void {
    const walking = this.walking;
    if (!walking?.drag) return;
    const dx = event.clientX - walking.drag.x;
    const dy = event.clientY - walking.drag.y;
    if (!walking.drag.moved && Math.hypot(dx, dy) < 4) return;
    walking.drag = { x: event.clientX, y: event.clientY, moved: true };
    // Drag the view: right turns left, as if pulling the scene round.
    walking.walker.heading += dx * 0.005;
    walking.walker.pitch = Math.max(-1.1, Math.min(1.1, walking.walker.pitch + dy * 0.004));
    walking.target = undefined;
    this.place();
  }

  /** A click without a drag on a floor walks there. */
  private walkPointerUp(event: PointerEvent): void {
    const walking = this.walking;
    if (!walking?.drag) return;
    const clicked = !walking.drag.moved;
    walking.drag = undefined;
    if (!clicked) return;
    if (this.work(event)) return;
    this.aim(event);
    const meshes = [...this.drawnMeshes(), this.ground];
    const hit = this.raycaster.intersectObjects(meshes, false).find((candidate) => Number.isFinite(candidate.distance));
    if (!hit || !hit.face) return;
    const to = hit.face.normal.z >= 0.7 ? hit.point : hit.face.normal.z <= -0.5 ? undefined : this.stepBeyond(hit.point, meshes);
    if (!to) return;
    walking.target = { x: to.x * 1000, y: to.y * 1000 };
    walking.nudge = undefined;
    this.walkLoop();
  }

  /**
   * Where a click on an upright face takes the walker: a stair's riser or its side, or a kerb, to the tread or the top
   * just beyond it, if one lies there within a step's height above the point clicked; a wall, or a ceiling or the
   * underside of a stair, nowhere.
   */
  private stepBeyond(point: Vector3, meshes: Object3D[]): Vector3 | undefined {
    const ahead = new Vector3(this.raycaster.ray.direction.x, this.raycaster.ray.direction.y, 0);
    if (ahead.lengthSq() < 1e-9) return undefined;
    ahead.normalize().multiplyScalar(STEP_PROBE / 1000);
    const step = STEP_UP / 1000;
    const from = new Vector3(point.x + ahead.x, point.y + ahead.y, point.z + step);
    // Only as far down as the point clicked: past a thin wall, the floor of the next room lies below it and is no tread.
    const down = new Raycaster(from, new Vector3(0, 0, -1), 0, step + 0.001);
    const tread = down.intersectObjects(meshes, false).find((candidate) => Number.isFinite(candidate.distance));
    return tread?.face && tread.face.normal.z >= 0.7 ? tread.point : undefined;
  }

  /** Points the raycaster from the camera through the pointer. */
  private aim(event: { clientX: number; clientY: number }): void {
    const box = this.canvas.getBoundingClientRect();
    const pointer = new Vector2(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
    this.raycaster.setFromCamera(pointer, this.camera);
  }

  /** The meshes drawn as they are: the merged buckets and the doors, not what is cut away or the other state of a door. */
  private drawnMeshes(): Mesh[] {
    const meshes = this.buckets.map((bucket) => bucket.mesh);
    for (const door of this.doors) meshes.push(...door.meshes.filter((mesh) => mesh.parent!.visible));
    return meshes.filter((mesh) => mesh.visible && mesh.material !== this.ghost);
  }

  /**
   * The door under the pointer, unless something drawn stands in front of it: its leaf anywhere, or the box round its
   * handles, which is larger than they are so they are easy to hit (or a garage door's panel). The leaves and grips are
   * a few hundred meshes at most (unhidden). See-through glass and guards are clicked through.
   */
  private pickDoor(event: { clientX: number; clientY: number }): DoorView | undefined {
    if (!this.model || this.flight !== undefined || this.walking?.arriving) return undefined;
    const grips = new Map<Mesh, DoorView>();
    for (const door of this.doors) {
      if (!door.shown) continue;
      if (door.leaf.visible) for (const child of door.leaf.children) grips.set(child as Mesh, door);
      // A garage door that is up is taken hold of where it lies under the head.
      if (door.raised?.visible) for (const child of door.raised.children) grips.set(child as Mesh, door);
    }
    if (grips.size === 0) return undefined;
    this.aim(event);
    return this.unhidden(grips, (mesh) => !this.seeThrough(mesh) && !grips.has(mesh));
  }

  /** The fireplace under the pointer, unless something drawn stands in front of it: anywhere in the box round it. */
  private pickFire(event: { clientX: number; clientY: number }): FireView | undefined {
    if (!this.model || this.flight !== undefined || this.walking?.arriving) return undefined;
    const grips = new Map(this.fires.filter((fire) => fire.shown).map((fire) => [fire.grip, fire] as const));
    if (grips.size === 0) return undefined;
    this.aim(event);
    return this.unhidden(grips, (mesh) => !this.seeThrough(mesh));
  }

  /** The styled look's lamp under the pointer, unless something drawn stands in front of it. */
  private pickLamp(event: { clientX: number; clientY: number }): Lamp | undefined {
    if (!this.look || this.flight !== undefined || this.walking?.arriving || this.transition) return undefined;
    const grips = new Map(this.look.lamps.map((lamp) => [lamp.grip, lamp] as const));
    if (grips.size === 0) return undefined;
    this.aim(event);
    return this.unhidden(grips, (mesh) => !this.seeThrough(mesh));
  }

  /** What small thing of the styled look a click would work: a chair, a cupboard, a curtain. */
  private pickDetail(event: { clientX: number; clientY: number }): Detail | undefined {
    if (!this.look || this.flight !== undefined || this.walking?.arriving || this.transition) return undefined;
    this.aim(event);
    const detail = this.look.detail(this.raycaster);
    if (!detail) return undefined;
    // It is one of the drawn meshes itself, so only what stands clear of it is in front.
    this.raycaster.far = detail.distance - 0.0005;
    const blocks = this.drawnMeshes().filter((mesh) => !this.seeThrough(mesh));
    const nearer = this.raycaster.intersectObjects(blocks, false).some((other) => Number.isFinite(other.distance));
    this.raycaster.far = Infinity;
    return nearer ? undefined : detail;
  }

  /**
   * Which of `grips` the pointer (aimed) is over, unless one of the drawn meshes that `blocks` stands in front of it. The
   * grips are few, so they are tried first, and only over one is the whole model tried, only as far as it.
   */
  private unhidden<T>(grips: ReadonlyMap<Mesh, T>, blocks: (mesh: Mesh) => boolean): T | undefined {
    const hit = this.raycaster.intersectObjects([...grips.keys()], false)[0];
    if (!hit) return undefined;
    this.raycaster.far = hit.distance;
    // Only a real hit stands in front: a part drawn with a broken corner gives no distance, and must not block the click.
    const nearer = this.raycaster.intersectObjects([...this.drawnMeshes().filter(blocks), this.ground], false).find((other) => Number.isFinite(other.distance));
    this.raycaster.far = Infinity;
    return nearer ? undefined : grips.get(hit.object as Mesh);
  }

  /**
   * Works what is under the pointer: moves a chair or a curtain, switches a lamp, opens or shuts a door, lights a fire or
   * puts it out. False over none of them.
   */
  private work(event: { clientX: number; clientY: number }): boolean {
    const detail = this.pickDetail(event);
    if (detail) {
      detail.click(reducedMotion());
      // What a click there does next: the pointer has not moved.
      if (this.canvas.title) this.canvas.title = this.detailTitle(this.pickDetail(event));
      this.render();
      return true;
    }
    const lamp = this.pickLamp(event);
    const door = lamp ? undefined : this.pickDoor(event);
    const fire = lamp || door ? undefined : this.pickFire(event);
    if (lamp) {
      this.look!.lights.toggle(lamp);
      this.set(this.options);
    } else if (door) this.toggleDoor(door);
    else if (fire) this.toggleFire(fire);
    return lamp !== undefined || door !== undefined || fire !== undefined;
  }

  /** Lights a fire, or puts it out. */
  private toggleFire(fire: FireView): void {
    fire.lit = !fire.lit;
    this.showFires();
    this.render();
  }

  /** Shows the lit fires on the storeys shown, their flames and their light, and keeps them flickering. */
  private showFires(): void {
    for (const fire of this.fires) {
      const on = fire.lit && fire.shown;
      fire.flames.visible = on;
      fire.light.visible = on;
      fire.light.intensity = on ? fire.power : 0;
      fire.flames.scale.set(1, 1, 1);
    }
    // In a style the fire burns by itself (styled/inhabited).
    if (this.look || !this.fires.some((fire) => fire.lit && fire.shown) || reducedMotion() || this.flickering) return;
    let last = 0;
    const tick = (now: number): void => {
      this.flickering = 0;
      const burning = this.fires.filter((fire) => fire.lit && fire.shown);
      if (burning.length === 0) return;
      if (now - last >= FIRE.step) {
        last = now;
        for (const fire of burning) {
          const flicker = (Math.random() * 2 - 1) * FIRE.flicker;
          fire.light.intensity = FIRE.candela * (1 + flicker);
          fire.flames.scale.set(1 + flicker * 0.15, 1 + flicker * 0.15, 1 + flicker * 0.6);
        }
        this.render();
      }
      this.flickering = requestAnimationFrame(tick);
    };
    this.flickering = requestAnimationFrame(tick);
  }

  /** Draws each fireplace's fire, unlit, and the box round the fireplace a click takes hold of. */
  private buildFires(model: Scene3D, lit: ReadonlySet<string>): void {
    model.solids.forEach((solid, index) => {
      if (!solid.fire || solid.fire.flames.length === 0) return;
      const { flames: parts, light: at } = solid.fire;
      const flames = this.look ? this.look.flames(solid) : this.plainFlames(parts, index);
      flames.visible = false;
      this.scene.add(flames);
      const power = this.look ? STYLED_FIRE : FIRE;
      const light = new PointLight(power.colour, 0, power.reach, 1.6);
      light.position.set(at.x / 1000, at.y / 1000, at.z / 1000);
      light.visible = false;
      this.scene.add(light);
      // The box round all its parts, a little larger, so a click anywhere on it lights it.
      const all = [...(solid.parts ?? []), ...parts];
      const px = all.flatMap((part) => part.footprint.map((point) => point.x));
      const py = all.flatMap((part) => part.footprint.map((point) => point.y));
      const grow = 20;
      const box = [
        { x: Math.min(...px) - grow, y: Math.min(...py) - grow },
        { x: Math.max(...px) + grow, y: Math.min(...py) - grow },
        { x: Math.max(...px) + grow, y: Math.max(...py) + grow },
        { x: Math.min(...px) - grow, y: Math.max(...py) + grow }
      ];
      const sink: MeshSink = { positions: [], normals: [] };
      prism(box, Math.min(...all.map((part) => part.bottom)) - grow, Math.max(...all.map((part) => part.top)) + grow, { caps: sink, sides: sink });
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(new Float32Array(sink.positions), 3));
      geometry.computeBoundingSphere();
      const grip = new Mesh(geometry, this.gripMaterial);
      grip.visible = false;
      this.scene.add(grip);
      this.fires.push({ solid, flames, light, grip, power: power.candela, lit: lit.has(solid.id), shown: true });
    });
  }

  /** A fire's flames, standing on their base, which they flicker up from. */
  private plainFlames(parts: readonly Part[], index: number): Group {
    const xs = parts.flatMap((part) => part.footprint.map((point) => point.x));
    const ys = parts.flatMap((part) => part.footprint.map((point) => point.y));
    const base = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, z: Math.min(...parts.map((part) => part.bottom)) };
    const flames = this.partsGroup(parts, index, -base.x, -base.y, -base.z);
    flames.position.set(base.x / 1000, base.y / 1000, base.z / 1000);
    for (const mesh of flames.children as Mesh[]) mesh.material = this.flameMaterial;
    return flames;
  }

  /** Takes the fires away, their meshes and lights. */
  private dropFires(): void {
    cancelAnimationFrame(this.flickering);
    this.flickering = 0;
    for (const fire of this.fires) {
      this.scene.remove(fire.flames, fire.light, fire.grip);
      fire.flames.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        if (object.material !== this.flameMaterial) (object.material as ThreeMaterial).dispose();
      });
      fire.grip.geometry.dispose();
      fire.light.dispose();
    }
    this.fires = [];
  }

  /** The material a mesh is drawn in, whether it is drawn now or cut away. */
  private materialOf(mesh: Mesh): StyledMaterial {
    return mesh.userData.material as StyledMaterial;
  }

  /** A material as the look shown has it. */
  private surface(material: StyledMaterial): MeshStandardMaterial {
    return this.look ? this.look.library.get(material) : this.materials.get(material as Material)!;
  }

  private seeThrough(mesh: Mesh): boolean {
    const material = this.materialOf(mesh);
    return SEE_THROUGH.has(material as Material) || material === "shower-glass" || material === "smoked";
  }

  /** Says what the pointer says in another language, as the constructor's `language` and `words` do. */
  setLanguage(language?: string, words?: Partial<ModelWords>): void {
    this.speech = modelSpeech({ language, words, around: languageAround(this.container) });
    this.canvas.title = "";
  }

  private detailTitle(detail: { label: string } | undefined): string {
    return detail ? this.speech.detail(detail.label) : "";
  }

  /** Shows a pointer over a door, looking on the next frame so a fast move costs one look a frame. */
  private hoverDoor(event: PointerEvent): void {
    if (event.pointerType === "touch") return;
    // Dragging the model or the view: no door to point at.
    if (event.buttons !== 0) {
      this.canvas.style.cursor = "";
      this.canvas.title = "";
      return;
    }
    this.hover = { x: event.clientX, y: event.clientY };
    if (this.hoverFrame) return;
    this.hoverFrame = requestAnimationFrame(() => {
      this.hoverFrame = 0;
      if (!this.hover) return;
      const at = { clientX: this.hover.x, clientY: this.hover.y };
      const detail = this.pickDetail(at);
      this.canvas.title = this.detailTitle(detail);
      this.canvas.style.cursor = detail || this.pickLamp(at) || this.pickDoor(at) || this.pickFire(at) ? "pointer" : "";
    });
  }

  /**
   * Shuts a door, or opens it again, swinging it there, with the doors it goes with (doorGroup): a car's four together,
   * a wardrobe's leaves together.
   * Walking, a door is not shut on someone standing in its way: its leaf would close round them.
   */
  private toggleDoor(door: DoorView): void {
    const open = door.target < 1;
    const walking = this.walking;
    const group = doorGroup(door.solid);
    const together = this.doors.filter((other) => doorGroup(other.solid) === group);
    if (!open && walking && together.some((other) => walking.world.inTheWay(other.solid, walking.walker.x, walking.walker.y, walking.walker.z))) return;
    for (const other of together) {
      this.doorStates.set(other.key, open);
      other.target = open ? 1 : 0;
      walking?.world.shut(other.solid, !open);
    }
    this.swingDoors();
  }

  /** A walking world with the doors shut that stand shut now, walked as the reader chose. */
  private walkWorld(model: Scene3D): WalkWorld {
    const shut = new Set(this.doors.filter((door) => door.target < 1).map((door) => door.solid));
    const world = new WalkWorld(model, (solid) => shut.has(solid));
    world.walking = this.walkingMode;
    return world;
  }

  /**
   * Walking free, through furniture, inner walls and shut doors, with only the house's outer walls, windows, railings
   * and a plot's fence in the way; or solid, stopped by them all and sliding along them. While walking it applies at
   * once, and a walker left inside something glides out of it (WalkWorld.settle).
   */
  setWalking(walking: Walking): void {
    if (walking === this.walkingMode) return;
    this.walkingMode = walking;
    if (!this.walking) return;
    this.walking.world.walking = walking;
    // At rest, a walker now inside something glides out of it; one flying in is put down clear of everything.
    if (!landing(this.walking)) this.walkLoop();
  }

  /**
   * Whether one view moves into the next: the camera's flights, the slow round of the house, and what fades, folds and turns
   * between views, storeys and styles. Off, each shows at once, as for a reader who asks for reduced motion. What moves by
   * itself or at a click (doors, a walk, the weather) is not touched.
   */
  setTransitions(on: boolean): void {
    this.transitions = on;
    if (on) return;
    this.endTransition();
    this.stopSpin();
  }

  /** Whether views change at once: transitions are off, or the reader's system asks for reduced motion. */
  private get atOnce(): boolean {
    return !this.transitions || reducedMotion();
  }

  /** How walking meets walls and furniture now. */
  get walkingThrough(): Walking {
    return this.walkingMode;
  }

  /**
   * Sets where each door is heading: as the reader left it, else a house's open while walking and shut from outside,
   * and a car's shut. `instant` puts it there at once (a new model); otherwise it swings there.
   */
  private aimDoors(walking: boolean, instant: boolean): void {
    for (const door of this.doors) {
      door.target = this.doorStates.isOpen(door.key, walking && opensForWalkers(door.solid)) ? 1 : 0;
      this.walking?.world.shut(door.solid, door.target < 1);
      if (instant) {
        door.openness = door.target;
        this.poseDoor(door);
      }
    }
    if (!instant) this.swingDoors();
  }

  /** Turns a door's leaf about its hinge as far as it is open, slides it along its wall, or rolls a garage door up into its head. */
  private poseDoor(door: DoorView): void {
    const turned = swingEase(door.openness);
    const hinge = door.solid.hinge;
    if (hinge) {
      door.leaf.rotation.z = hinge.angle * turned;
      return;
    }
    const slide = door.solid.slide;
    if (slide) {
      door.leaf.position.set(slide.x * turned / 1000, slide.y * turned / 1000, 0);
      return;
    }
    door.leaf.scale.z = Math.max(0.02, 1 - turned);
    door.leaf.visible = door.openness < 1;
    if (door.raised) door.raised.visible = door.openness >= 1;
  }

  /** Moves every door that is not where it is heading, a frame at a time, drawing each frame. */
  private swingDoors(): void {
    if (this.swinging) return;
    let last = performance.now();
    const tick = (now: number): void => {
      this.swinging = 0;
      const ms = Math.min(100, now - last);
      last = now;
      const duration = reducedMotion() ? 0 : DOOR_SWING;
      let moving = false;
      for (const door of this.doors) {
        if (door.openness === door.target) continue;
        door.openness = swing(door.openness, door.target, ms, duration);
        this.poseDoor(door);
        if (door.openness !== door.target) moving = true;
      }
      this.render();
      if (moving) this.swinging = requestAnimationFrame(tick);
    };
    this.swinging = requestAnimationFrame(tick);
  }

  /** A mesh of triangles in one material, as the buckets and doors are drawn. */
  private meshOf(material: Material, sink: MeshSink & { uvs?: Array<{ at: number; uvs: number[] }> }): Mesh {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(sink.positions), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(sink.normals), 3));
    const uvs = planarUvs(sink.positions, sink.normals);
    for (const given of sink.uvs ?? []) uvs.set(given.uvs, given.at * 2);
    geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, this.materials.get(material)!);
    mesh.userData.material = material;
    mesh.castShadow = !NO_SHADOW.has(material);
    mesh.receiveShadow = !SEE_THROUGH.has(material);
    return mesh;
  }

  /** Parts drawn into a group, one mesh a material, moved by (dx, dy, dz) mm: to the group's origin at a hinge or a head. */
  private partsGroup(parts: readonly Part[], index: number, dx: number, dy: number, dz: number): Group {
    if (this.look) return new Group().add(...this.look.partMeshes(parts, index, dx, dy, dz));
    const sinks = new Map<Material, MeshSink>();
    parts.forEach((part, partIndex) => {
      let sink = sinks.get(part.material);
      if (!sink) sinks.set(part.material, (sink = { positions: [], normals: [] }));
      const footprint = part.footprint.map((point) => ({ x: point.x + dx, y: point.y + dy }));
      shaped(footprint, part.bottom + dz, part.top + dz, part.form, sink, Math.floor(hash(index, partIndex) * 1e5));
    });
    const group = new Group();
    for (const [material, sink] of sinks) group.add(this.meshOf(material, sink));
    return group;
  }

  /** Draws each door that opens and shuts on its own, standing as it stood (or as the reader left it). */
  private buildDoors(model: Scene3D): void {
    model.solids.forEach((solid, index) => {
      if (!solid.open || !solid.parts || !solid.grip) return;
      // A hinged leaf is drawn about its hinge, which the group stands on and turns about; a sliding leaf where it
      // stands shut, for the group to move; a garage door's panel hangs
      // from its head, which the group shrinks it up into.
      const origin = solid.hinge ? { x: solid.hinge.pivot.x, y: solid.hinge.pivot.y, z: 0 } : { x: 0, y: 0, z: solid.slide ? 0 : solid.top };
      const leaf = this.partsGroup(this.look ? this.look.doorParts(solid as StyledSolid) as readonly Part[] : solid.parts, index, -origin.x, -origin.y, -origin.z);
      leaf.position.set(origin.x / 1000, origin.y / 1000, origin.z / 1000);
      const sink: MeshSink = { positions: [], normals: [] };
      const grip = solid.grip.footprint.map((point) => ({ x: point.x - origin.x, y: point.y - origin.y }));
      prism(grip, solid.grip.bottom - origin.z, solid.grip.top - origin.z, { caps: sink, sides: sink });
      const gripGeometry = new BufferGeometry();
      gripGeometry.setAttribute("position", new BufferAttribute(new Float32Array(sink.positions), 3));
      gripGeometry.computeBoundingSphere();
      const gripMesh = new Mesh(gripGeometry, this.gripMaterial);
      gripMesh.visible = false;
      const meshes = [...leaf.children] as Mesh[];
      leaf.add(gripMesh);
      this.scene.add(leaf);
      const raised = solid.hinge || solid.slide ? undefined : this.partsGroup(solid.open, index, 0, 0, 0);
      if (raised) this.scene.add(raised);
      this.doors.push({ solid, key: doorKey(solid), leaf, ...(raised ? { raised } : {}), grip: gripMesh, meshes: [...meshes, ...(raised?.children as Mesh[] ?? [])], openness: 0, target: 0, shown: true });
    });
  }

  private walkKey(event: KeyboardEvent, down: boolean): void {
    const walking = this.walking;
    if (!walking || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Escape") {
      if (down) this.stopWalk();
      event.preventDefault();
      return;
    }
    const key = { ArrowUp: "forward", w: "forward", W: "forward", ArrowDown: "back", s: "back", S: "back", ArrowLeft: "left", ArrowRight: "right", a: "strafe-left", A: "strafe-left", d: "strafe-right", D: "strafe-right", Shift: "run" }[event.key];
    if (!key) return;
    event.preventDefault();
    // Flying to the walker's eyes, the walker waits for the camera: keys pressed meanwhile are let go.
    if (landing(walking)) {
      walking.keys.clear();
      return;
    }
    if (down) walking.keys.add(key);
    else walking.keys.delete(key);
    if (down && key !== "run") walking.target = walking.nudge = undefined;
    this.walkLoop();
  }

  /** Moves the walker every frame while a key is held or it walks to a clicked spot. */
  private walkLoop(): void {
    const walking = this.walking;
    if (!walking || walking.loop) return;
    walking.last = performance.now();
    const tick = (now: number): void => {
      if (this.walking !== walking) return;
      walking.loop = 0;
      const seconds = Math.min(0.1, (now - walking.last) / 1000);
      walking.last = now;
      const { keys } = walking;
      let walker = walking.walker;
      const speed = (keys.has("run") ? 3000 : 1400) * seconds;
      const turn = 1.8 * seconds;
      if (keys.has("left")) walker = { ...walker, heading: walker.heading + turn };
      if (keys.has("right")) walker = { ...walker, heading: walker.heading - turn };
      const nudged = walking.nudge !== undefined;
      let forward = (keys.has("forward") ? 1 : 0) - (keys.has("back") ? 1 : 0);
      let side = (keys.has("strafe-left") ? 1 : 0) - (keys.has("strafe-right") ? 1 : 0);
      if (walking.target) {
        const dx = walking.target.x - walker.x;
        const dy = walking.target.y - walker.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 50) {
          walking.target = undefined;
        } else {
          // Turn towards the spot at a steady rate rather than snapping round in one frame, and walk only as fast as
          // the walker faces it: it turns on the spot first when the spot is to the side or behind. It slows down
          // over the last WALK_EASE so it does not stop dead. With reduced motion it faces the spot at once.
          const towards = Math.atan2(dy, dx);
          const off = Math.atan2(Math.sin(towards - walker.heading), Math.cos(towards - walker.heading));
          const turning = reducedMotion() ? off : Math.sign(off) * Math.min(Math.abs(off), WALK_TURN_RATE * seconds);
          const facing = Math.max(0, Math.cos(off - turning));
          const step = Math.min(distance, speed * facing * Math.max(0.3, Math.min(1, distance / WALK_EASE)));
          walker = { ...walker, heading: walker.heading + turning };
          if (step > 0) {
            const moved = walking.world.move(walker, (dx / distance) * step, (dy / distance) * step);
            // Stuck against something: give up rather than push at it.
            if (Math.hypot(moved.x - walker.x, moved.y - walker.y) < step * 0.2) walking.target = undefined;
            walker = { ...moved, heading: walker.heading };
          }
          forward = side = 0;
        }
      }
      if (forward || side) {
        const length = Math.hypot(forward, side);
        const cos = Math.cos(walker.heading);
        const sin = Math.sin(walker.heading);
        const dx = ((forward * cos - side * sin) / length) * speed;
        const dy = ((forward * sin + side * cos) / length) * speed;
        walker = walking.world.move(walker, dx, dy);
      } else if (walking.nudge && !walking.target) {
        // Out of whatever the eyes stopped in, straight to the clear spot settle() found, facing the same way.
        const dx = walking.nudge.x - walker.x;
        const dy = walking.nudge.y - walker.y;
        const distance = Math.hypot(dx, dy);
        const step = reducedMotion() ? distance : Math.min(distance, SETTLE_SPEED * seconds);
        const moved = step > 0 ? walking.world.move(walker, (dx / distance) * step, (dy / distance) * step) : walker;
        if (step >= distance || Math.hypot(moved.x - walker.x, moved.y - walker.y) < step * 0.2) walking.nudge = undefined;
        walker = { ...moved, heading: walker.heading };
      }
      walking.walker = walker;
      this.place();
      let busy = walking.target !== undefined || walking.nudge !== undefined || [...keys].some((key) => key !== "run");
      if (!busy && !nudged) {
        // At rest: if the eyes are in a wall or a tall cupboard, glide to the nearest spot where they are not. Once,
        // after a walk: a glide that ends short is not tried again until the walker moves.
        const settled = walking.world.settle(walker);
        if (settled.x !== walker.x || settled.y !== walker.y) {
          walking.nudge = { x: settled.x, y: settled.y };
          busy = true;
        }
      }
      if (busy) walking.loop = requestAnimationFrame(tick);
    };
    walking.loop = requestAnimationFrame(tick);
  }

  /** Shows a new model. The camera stays where it is unless `resetCamera` or this is the first model. */
  show(scene: Scene3D, options: ViewOptions = this.options, resetCamera = false): void {
    this.endTransition();
    const first = !this.model;
    const lit = new Set(this.fires.filter((fire) => fire.lit).map((fire) => fire.solid.id));
    this.source = scene;
    this.takeDown();
    let model = scene;
    if (this.look && this.shownStyle !== "off") {
      // What a style adds to a solid is for its own drawing; walking and the doors read the rest of it as ever.
      model = this.look.prepare(scene) as Scene3D;
      this.look.build(this.shownStyle, options);
      this.buckets = this.look.buckets;
    } else this.build(model);
    this.model = model;
    this.buildMirrors(model);
    this.buildDoors(model);
    this.buildFires(model, lit);
    this.look?.furnish(this.fires);
    this.aimDoors(this.walking !== undefined && !this.walking.arriving, true);
    if (this.walking) {
      // The plan changed while walking: keep walking from the same spot if it is still free, else start again.
      const world = this.walkWorld(model);
      const { walker } = this.walking;
      const floor = world.floorAt(walker.x, walker.y, walker.z);
      if (Math.abs(floor - walker.z) <= 1 && world.clear(walker.x, walker.y, floor)) this.walking.world = world;
      else if (!this.startWalk()) this.stopWalk();
    } else if (first || resetCamera) this.fly(this.restAt("home"), 0);
    else if (this.turnedFrom) this.stayBy(model, this.turnedFrom);
    delete this.turnedFrom;
    this.set(options);
  }

  /** Takes away all that is drawn of the model: a new one comes, or another look. */
  private takeDown(): void {
    this.roofChange?.dispose();
    this.roofChange = undefined;
    if (!this.look) {
      for (const { mesh } of this.buckets) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
      }
    }
    this.buckets = [];
    for (const plant of this.plantMeshes) plant.mesh.geometry.dispose();
    this.plantMeshes = [];
    for (const door of this.doors) {
      this.scene.remove(door.leaf);
      if (door.raised) this.scene.remove(door.raised);
      for (const mesh of [...door.meshes, door.grip]) mesh.geometry.dispose();
    }
    this.doors = [];
    this.dropFires();
    this.dropMirrors();
    for (const { light } of this.lamps) {
      this.scene.remove(light);
      light.dispose();
    }
    this.lamps = [];
    for (const mesh of [this.glow, this.beams]) {
      if (!mesh) continue;
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    this.glow = this.beams = undefined;
    this.look?.clear();
  }

  /** Builds the plain look of a model. */
  private build(model: Scene3D): void {
    const buckets = new Map<string, Bucket>();
    const bucketFor = (material: Material, solid: Solid): Bucket => {
      const name = `${material}|${solid.storey}|${solid.ceiling ? 1 : 0}`;
      let bucket = buckets.get(name);
      if (!bucket) {
        bucket = { material, storey: solid.storey, ceiling: solid.ceiling === true, positions: [], normals: [] };
        buckets.set(name, bucket);
      }
      return bucket;
    };
    // Snow lies where nothing covers: roofs, carports' roofs and floor slabs are what cover (season.ts coverGrid).
    const covers: Cover[] = model.solids.filter((solid) => solid.kind === "roof" || solid.kind === "carport-roof" || solid.kind === "slab");
    this.seasonUniforms.setCovers(coverGrid(covers, model.bounds));
    // Doors that open and shut are drawn on their own (buildDoors); everything else merged, a mesh a material and storey.
    model.solids.forEach((solid, index) => {
      if (!(solid.open && solid.parts && solid.grip)) draw(solid, index, (material) => bucketFor(material, solid));
    });
    this.buckets = [...buckets.values()].map((bucket) => {
      const mesh = this.meshOf(bucket.material, bucket);
      const role = PLANT_ROLES[bucket.material];
      if (role && bucket.plants) this.plantMeshes.push(new PlantMesh(mesh, new Float32Array(bucket.plants), role, new Color(LOOKS[bucket.material].colour)));
      this.scene.add(mesh);
      return { material: bucket.material, storey: bucket.storey, ceiling: bucket.ceiling, mesh };
    });
    this.shownSeason = undefined;
    this.buildLights(model);
    if (!this.festive) {
      this.festive = new FestiveLights(this.materials.get("evergreen")!);
      this.scene.add(this.festive.group);
    }
    this.festive.build(model.festive);
    const { min, max } = model.bounds;
    // Grass out to the horizon (ground.ts), its texture repeated at its real size.
    this.ground.scale.set(2 * GROUND_REACH, 2 * GROUND_REACH, 1);
    this.ground.position.set((min.x + max.x) / 2000, (min.y + max.y) / 2000, 0);
    this.groundCut = undefined;
  }

  /** Shows the season: the shared snow and grass uniforms, and the plants grown, shrunk and coloured for it. */
  private showSeason(season: Season): void {
    if (this.shownSeason === season) return;
    this.shownSeason = season;
    this.seasonUniforms.setSeason(season);
    for (const plant of this.plantMeshes) plant.apply(season);
    // An evergreen's needles darken a little in the cold.
    const evergreen = new Color(LOOKS.evergreen.colour);
    this.materials.get("evergreen")!.color.copy(evergreen.multiplyScalar(1 - 0.18 * season.cold));
  }

  /**
   * Lays the ground for the storeys shown: dug away over a basement and its window wells, where there are any, and
   * taken away down to the ceiling of a deeper basement the model is cut to.
   */
  private layGround(model: Scene3D, cut: number): void {
    const deep = model.groundCuts?.[cut];
    const key = deep ? cut : -1;
    if (this.groundCut === key) return;
    this.groundCut = key;
    this.ground.position.z = (deep?.level ?? model.ground) / 1000 - 0.002;
    this.ground.geometry.dispose();
    this.ground.geometry = groundGeometry(deep?.holes ?? model.groundHoles, { x: this.ground.position.x, y: this.ground.position.y });
  }

  /** Changes what is shown and how it is lit. `animated` lifts the roof on or off where that changed, for a reader who chose it. */
  set(options: ViewOptions, animated = false): void {
    this.endTransition();
    const { model, options: before } = this;
    this.options = options;
    if (!model) return;
    // Walking, the whole house stands round you, roofed, with its doors open.
    const walking = this.walking !== undefined && !this.walking.arriving;
    const cut = cutStorey(model.storeys.length, options.storey, walking);
    const roof = options.roof === true;
    if (walking || this.atOnce || (this.roofChange && this.roofChange.on !== roof && !animated)) this.endRoofChange();
    else if (animated && roof !== (before.roof === true)) {
      const from = this.roofChange?.closed ?? Number(!roof);
      this.endRoofChange();
      const cutBefore = cutStorey(model.storeys.length, before.storey);
      this.roofChange = new RoofChange({ model, buckets: this.buckets, surface: (material) => this.surface(material) }, roof, roof ? cut : cutBefore, from, VIEW_FLIGHT);
    }
    // Another storey dissolves in over the one shown.
    const seen = animated && !walking && !this.atOnce && roof === (before.roof === true) && cut !== cutStorey(model.storeys.length, before.storey) ? this.stillHere() : undefined;
    // Each door as the reader left it, else open while walking and shut from outside, swinging there from where it is.
    for (const door of this.doors) {
      door.shown = door.solid.storey <= cut;
      for (const mesh of door.meshes) mesh.material = door.shown ? this.surface(this.materialOf(mesh)) : this.ghost;
    }
    this.aimDoors(walking, this.atOnce);
    for (const fire of this.fires) fire.shown = fire.solid.storey <= cut;
    this.showFires();
    if (this.look) this.look.set(options, cut, walking);
    else this.setPlain(model, options, cut, walking);
    this.render();
    void seen?.();
  }

  /** A still of the view as it stands, to fade into what comes next (transitions/still.ts); in `over` rather than the view's own box. */
  private stillHere(over?: HTMLElement): (() => Promise<void>) | undefined {
    if (!this.model || this.canvas.clientWidth === 0) return undefined;
    return still(this.canvas, () => this.paint(performance.now()), over);
  }

  /** Moves the camera as far as the middle of the model moved from `before`, the plan having turned. */
  private stayBy(model: Scene3D, before: { x: number; y: number }): void {
    const { min, max } = model.bounds;
    const by = new Vector3((min.x + max.x) / 2000 - before.x, (min.y + max.y) / 2000 - before.y, 0);
    for (const point of [this.camera.position, this.controls.target, ...(this.rest ? [this.rest.position, this.rest.target] : [])]) point.add(by);
    this.controls.update();
  }

  private endRoofChange(): void {
    this.roofChange?.dispose();
    this.roofChange = undefined;
  }

  /** The storeys shown and the light, in the plain look. */
  private setPlain(model: Scene3D, options: ViewOptions, cut: number, walking: boolean): void {
    this.layGround(model, cut);
    // Cut to a basement, the house is gone from the ground, and so is its shadow there.
    this.ground.receiveShadow = cut >= (model.groundStorey ?? 0);
    for (const bucket of this.buckets) {
      const shown = solidShown(bucket, cut, options.roof === true || walking);
      // A cut-away solid still shades what is below it; those that cast no shadow simply go.
      bucket.mesh.material = shown ? this.surface(bucket.material) : this.ghost;
      bucket.mesh.visible = shown || !NO_SHADOW.has(bucket.material as Material);
    }
    this.renderer.toneMappingExposure = walking ? WALK_EXPOSURE : 1;
    this.light.visible = true;
    const sun = options.sun;
    const season = options.season ?? SUMMER;
    this.showSeason(season);
    let direction: { x: number; y: number; z: number };
    // The sky's light follows the sun's altitude (daylight.ts): day, a warm low sun, dusk, then a dark blue night. A
    // winter's is paler and colder, and snow throws light back up from the ground.
    const sky = wintry(skyLight(sun ? sun.altitude : 48), season);
    this.hemisphere.color.set(sky.sky);
    this.hemisphere.groundColor.set(sky.ground);
    this.hemisphere.intensity = sky.hemisphere;
    this.ambient.intensity = 0;
    this.scene.environmentIntensity = sky.environment;
    // At night a car has the house's lamps to reflect, brighter in a lit garage than out of doors.
    const lamplit = sun ? lampsOn(sun.altitude) * (walking ? NIGHT_GLOSS.inside : NIGHT_GLOSS.outside) : 0;
    for (const [name, look] of Object.entries(LOOKS) as Array<[Material, (typeof LOOKS)[Material]]>) {
      if (look.bounce !== undefined) this.materials.get(name)!.envMapIntensity = (sky.environment + (look.sky ? lamplit : 0)) * look.bounce;
    }
    (this.scene.background as Color).set(sun ? sky.background : "#eef2f6");
    // The sky is lit by the same sun as the model, or by the fixed light's direction without one.
    this.groundMaterial.setHaze(sun ? sky.background : "#dbe8f4");
    this.sky.setHaze(season.cold);
    this.sky.update(sunVector(sun ?? { azimuth: 215, altitude: 48 }, sun ? sun.north : 0), sun ? sun.altitude : 48, sky.background);
    if (!sun) {
      direction = sunVector({ azimuth: 215, altitude: 48 }, 0);
      this.light.color.set("#fff8ec");
      this.light.intensity = 3;
    } else if (sun.altitude <= 0) {
      direction = { x: 0, y: 0, z: 1 };
      this.light.visible = false;
    } else {
      direction = sunVector(sun, sun.north);
      // The sun's own colour and strength follow its altitude (daylight.ts): white high up, golden then orange-red
      // near the horizon, and weaker through the longer path in the air. A floor keeps its shadows readable at sunset.
      const colour = sunColour(sun.altitude);
      this.light.color.setRGB(colour.r, colour.g, colour.b, SRGBColorSpace);
      this.light.intensity = SUN_INTENSITY * (0.4 + 0.6 * sunStrength(sun.altitude));
      // A winter sun is weaker through the haze, and its light a little colder.
      this.light.color.lerp(WINTER_SUN, 0.25 * season.cold);
      this.light.intensity *= 1 - 0.2 * season.cold;
    }
    this.lightHouse(sun ? lampsOn(sun.altitude) : 0, cut, walking);
    this.festive?.show(season.festive, sun ? lampsOn(sun.altitude) : 0, cut, options.roof === true || walking);
    this.aimLight(direction);
  }

  /** The model's room lamps, brightest first, and one mesh of the window light on the ground outside. */
  private buildLights(model: Scene3D): void {
    const order = model.lamps.map((lamp, index) => ({ lamp, index })).sort((a, b) => b.lamp.reach - a.lamp.reach || a.index - b.index);
    this.lamps = order.map(({ lamp }) => {
      const light = new PointLight("#ffffff", 0, (lamp.reach / 1000) * 1.2, 1.6);
      light.color.copy(this.lampColour);
      light.position.set(lamp.x / 1000, lamp.y / 1000, lamp.z / 1000);
      light.userData.strength = LAMP_CANDELA * Math.pow(lamp.reach / LAMP_ROOM, 1.6);
      light.visible = false;
      this.scene.add(light);
      return { light, storey: lamp.storey };
    });
    this.glow = lightPatches(model.glows, this.glowMaterial);
    this.beams = lightPatches(model.beams, this.beamMaterial);
    for (const mesh of [this.glow, this.beams]) if (mesh) this.scene.add(mesh);
  }

  /**
   * A reflection in front of each mirror's glass, hidden until walking brings the mirror near (aimMirrors). Its plane
   * faces into the room, 1mm proud of the glass.
   */
  private buildMirrors(model: Scene3D): void {
    const size = this.mirrorSize();
    this.reflections = model.mirrors.map((glass) => {
      const width = Math.hypot(glass.end.x - glass.start.x, glass.end.y - glass.start.y) / 1000;
      const height = (glass.top - glass.bottom) / 1000;
      const pane = glass.oval ? new CircleGeometry(0.5, OVAL_MIRROR_SEGMENTS).scale(width, height, 1) : new PlaneGeometry(width, height);
      const mesh = new Reflector(pane, { textureWidth: size.x, textureHeight: size.y, color: MIRROR_TINT, shader: MIRROR_SHADER, multisample: 0 });
      const normal = new Vector3(glass.normal.x, glass.normal.y, 0);
      const centre = new Vector3((glass.start.x + glass.end.x) / 2000, (glass.start.y + glass.end.y) / 2000, (glass.bottom + glass.top) / 2000).addScaledVector(normal, 0.001);
      mesh.position.copy(centre);
      mesh.up.set(0, 0, 1);
      mesh.lookAt(centre.clone().add(normal));
      mesh.userData.reflection = true;
      mesh.visible = false;
      const render = mesh.onBeforeRender;
      mesh.onBeforeRender = (...args) => {
        if (reflecting) return;
        reflecting = true;
        try {
          render.apply(mesh, args);
        } finally {
          reflecting = false;
        }
      };
      this.scene.add(mesh);
      return { glass, mesh, centre, normal };
    });
  }

  private dropMirrors(): void {
    for (const { mesh } of this.reflections) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.reflections = [];
  }

  /** The resolution a reflection is drawn at: a share of the canvas's. */
  private mirrorSize(): Vector2 {
    const size = this.renderer.getDrawingBufferSize(new Vector2());
    return new Vector2(Math.max(64, Math.round(size.x * this.mirrorResolution)), Math.max(64, Math.round(size.y * this.mirrorResolution)));
  }

  /**
   * Walking, shows the reflection of the nearest mirrors in view that face the walker, on their level, up to the
   * limit; hides every other one, and all of them from outside, where the glass shows the studio light instead.
   */
  private aimMirrors(): void {
    if (this.reflections.length === 0) return;
    const walking = this.walking !== undefined && !landing(this.walking);
    const eye = this.camera.position;
    let chosen: Reflection[] = [];
    if (walking) {
      this.camera.updateMatrixWorld();
      const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
      chosen = this.reflections
        .filter((reflection) => {
          const { glass, centre, normal } = reflection;
          const facing = eye.clone().sub(centre).dot(normal) > 0.05;
          const level = eye.z > glass.bottom / 1000 - MIRROR_LEVEL && eye.z < glass.top / 1000 + MIRROR_LEVEL;
          if (!reflection.mesh.geometry.boundingSphere) reflection.mesh.geometry.computeBoundingSphere();
          const sphere = reflection.mesh.geometry.boundingSphere!.clone().applyMatrix4(reflection.mesh.matrixWorld);
          return facing && level && eye.distanceTo(centre) < MIRROR_RANGE && frustum.intersectsSphere(sphere);
        })
        .sort((a, b) => eye.distanceTo(a.centre) - eye.distanceTo(b.centre))
        .slice(0, this.mirrorLimit);
    }
    for (const reflection of this.reflections) reflection.mesh.visible = chosen.includes(reflection);
  }

  /**
   * The house lit from inside, `on` from 0 by day to 1 at night: the window panes glow, light falls on the ground
   * outside them, and a lamp lights each room on the storeys shown, the largest rooms first up to the lamp limit.
   * The glow is the lamplight seen from outside. From inside, `walking`, a window at night shows the dark outside,
   * so its panes stay as clear as by day and do not glow: both faces of a pane share one material. A car's lamps come
   * on with the house's, seen from outside and inside alike.
   */
  private lightHouse(on: number, cut: number, walking: boolean): void {
    for (const [name, lamp] of Object.entries(CAR_LAMPS) as Array<[keyof typeof CAR_LAMPS, (typeof CAR_LAMPS)[keyof typeof CAR_LAMPS]]>) {
      this.materials.get(name)!.emissiveIntensity = on * lamp.glow;
    }
    const pane = this.materials.get("pane")!;
    const glow = walking ? 0 : on;
    pane.emissiveIntensity = glow * PANE_GLOW;
    pane.opacity = PANE_OPACITY.day + (PANE_OPACITY.night - PANE_OPACITY.day) * glow;
    if (this.beams) {
      this.beams.visible = on > 0.01;
      this.beamMaterial.opacity = on * BEAM_STRENGTH;
    }
    if (this.glow) {
      this.glow.visible = on > 0.01;
      this.glowMaterial.opacity = on * GLOW_STRENGTH;
    }
    this.ambient.color.copy(this.lampColour);
    this.ambient.intensity = walking ? on * LAMP_FILL : 0;
    let lit = 0;
    for (const { light, storey } of this.lamps) {
      const shown = on > 0.01 && storey <= cut && lit < this.lampLimit;
      // Switching lights on or off recompiles the materials, so a lamp stays on, dimmed, until night is over.
      light.visible = shown;
      light.intensity = shown ? on * (light.userData.strength as number) : 0;
      if (shown) lit += 1;
    }
  }

  /** Points the light at the model, its shadow camera wide enough for the longest shadow (capped for a sun near the horizon). */
  private aimLight(direction: { x: number; y: number; z: number }): void {
    const { min, max } = this.model!.bounds;
    const centre = new Vector3((min.x + max.x) / 2000, (min.y + max.y) / 2000, (min.z + max.z) / 2000);
    const flat = Math.hypot(direction.x, direction.y);
    const shadow = direction.z > 0 ? Math.min(((max.z - this.model!.ground) / 1000) * flat / direction.z, 60) : 0;
    const radius = Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2000 + 0.5 + shadow;
    this.light.target.position.copy(centre);
    this.light.position.copy(centre).addScaledVector(new Vector3(direction.x, direction.y, direction.z).normalize(), radius * 2);
    const camera = this.light.shadow.camera;
    camera.left = -radius;
    camera.right = radius;
    camera.top = radius;
    camera.bottom = -radius;
    camera.near = 0.1;
    camera.far = radius * 4;
    camera.updateProjectionMatrix();
    this.light.target.updateMatrixWorld();
  }

  /**
   * Puts the camera back, smoothly: looking at the whole plan from the front left, above it. With `spin`, once there it
   * goes on slowly round the house until the reader presses on the model, turns the wheel or a key, or the camera is
   * sent anywhere else; not for a reader who asks for reduced motion.
   */
  resetView(spin = false, instant = false): void {
    if (!this.model) return;
    const turn = (): void => {
      if (spin) this.spin();
    };
    if (this.walking) this.stopWalk("home", turn);
    else this.fly(this.restAt("home"), instant ? 0 : VIEW_FLIGHT, turn);
  }

  /** Whether the camera is turning round the house by itself (resetView's spin). */
  get isSpinning(): boolean {
    return this.spinning !== 0;
  }

  /**
   * Flies the camera round what it looks at, from where it is, every frame until stopSpin: once round in
   * FLYOVER.orbit s, low behind the house and nearer beside it (flyover.ts).
   */
  private spin(): void {
    this.stopSpin();
    if (!this.model || this.walking || this.atOnce) return;
    const target = this.controls.target.clone();
    const offset = this.camera.position.clone().sub(target);
    const distance = offset.length();
    if (!(distance > 0)) return;
    const from = { distance, elevation: Math.asin(Math.min(1, offset.z / distance)), azimuth: Math.atan2(offset.y, offset.x) };
    const start = performance.now();
    const step = (now: number): void => {
      this.spinning = requestAnimationFrame(step);
      const at = flyoverAt(from, (now - start) / 1000);
      const level = at.distance * Math.cos(at.elevation);
      this.camera.position.set(target.x + level * Math.cos(at.azimuth), target.y + level * Math.sin(at.azimuth), target.z + at.distance * Math.sin(at.elevation));
      this.camera.lookAt(target);
      this.render();
    };
    this.spinning = requestAnimationFrame(step);
  }

  /** Stops the camera turning round the house, where it is. */
  private stopSpin(): void {
    if (this.spinning === 0) return;
    cancelAnimationFrame(this.spinning);
    this.spinning = 0;
    // The controls take over from where the flyover left the camera.
    this.controls.update();
  }

  /** Looks straight down on the plan, top of the drawing up, moving there smoothly, or at once when `instant`. */
  topView(instant = false): void {
    if (!this.model) return;
    if (this.walking) this.stopWalk("top");
    else this.fly(this.restAt("top"), instant ? 0 : VIEW_FLIGHT);
  }

  /** The camera for a view, noted as where it rests until the reader moves it (atRest). */
  private restAt(view: "home" | "top"): { position: Vector3; target: Vector3; fov: number } {
    const camera = view === "top" ? this.topCamera() : this.homeCamera();
    this.rest = { view, position: camera.position.clone(), target: camera.target.clone() };
    return camera;
  }

  /** Whether the camera stands where topView or resetView put it, or is on its way: the reader has not moved it since. */
  get atRest(): boolean {
    if (this.flight !== undefined) return true;
    const rest = this.rest;
    if (!rest || this.walking) return false;
    const slack = Math.max(0.01, rest.position.distanceTo(rest.target) * 0.002);
    return this.camera.position.distanceTo(rest.position) < slack && this.controls.target.distanceTo(rest.target) < slack;
  }

  /** Moves the camera towards what it looks at (`factor` over 1) or away from it; not while walking. */
  zoomBy(factor: number): void {
    if (!this.model || this.walking || !(factor > 0)) return;
    this.cancelFlight();
    this.stopSpin();
    const { min, max } = this.model.bounds;
    const size = Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 1000;
    const away = this.camera.position.clone().sub(this.controls.target);
    away.setLength(Math.min(size * 12, Math.max(1, away.length() / factor)));
    this.camera.position.copy(this.controls.target).add(away);
    this.controls.update();
    this.render();
  }

  /**
   * How the model is seen now: the camera, or the walker while walking, and the doors the reader opened or shut. Read
   * while the camera flies somewhere, it is where the camera is on its way.
   */
  get modelView(): ModelView {
    // Only doors this model has: a door's key is its place, which turning or editing the plan can leave behind.
    const doors = Object.fromEntries(Object.entries(this.doorStates.chosen()).filter(([key]) => this.doors.some((door) => door.key === key)));
    const view: ModelView = Object.keys(doors).length > 0 ? { doors } : {};
    const walking = this.walking;
    if (walking && !walking.arriving) {
      const { walker } = walking;
      const level = this.model?.storeys.findIndex((storey, index, all) => walker.z < (all[index + 1]?.elevation ?? Infinity) - 1) ?? 0;
      return {
        ...view,
        walk: { storey: Math.max(0, level), x: Math.round(walker.x), y: Math.round(walker.y), heading: degrees(walker.heading), pitch: degrees(walker.pitch) }
      };
    }
    const target = walking ? this.camera.position.clone().add(this.camera.getWorldDirection(new Vector3())) : this.controls.target;
    return { ...view, camera: { position: millimetres(this.camera.position), target: millimetres(target), fov: this.camera.fov } };
  }

  /**
   * Shows the model as `view` says, at once: from its camera, or walking where its walker stands (on the floor there,
   * or where walking starts on that storey when the spot is not free), with its doors opened or shut (keys as doorKey
   * makes them: storey, x and y of the door's middle). Without a camera or a walker the camera, or the walk, stays as
   * it is. A door key the model does not have is passed over.
   */
  setModelView(view: ModelView): void {
    if (!this.model) return;
    if (view.camera || view.walk) this.stopSpin();
    if (view.doors) {
      this.doorStates.clear();
      for (const [key, open] of Object.entries(view.doors)) if (this.doors.some((door) => door.key === key)) this.doorStates.set(key, open);
    }
    if (!view.camera && !view.walk) {
      this.aimDoors(this.walking !== undefined && !this.walking.arriving, true);
      this.render();
      return;
    }
    if (view.walk) {
      const world = this.walkWorld(this.model);
      const level = this.model.storeys[view.walk.storey]?.elevation ?? this.model.storeys[this.model.groundStorey ?? 0]?.elevation ?? 0;
      const floor = world.floorAt(view.walk.x, view.walk.y, level);
      // On that storey's floor, or outside on the ground round the ground storey, in the yard.
      const outside = view.walk.storey === (this.model.groundStorey ?? 0) && floor === this.model.ground && world.inYard(view.walk.x, view.walk.y);
      const free = (Math.abs(floor - level) <= 1 || outside) && world.clear(view.walk.x, view.walk.y, floor);
      const start = free ? { x: view.walk.x, y: view.walk.y, z: floor } : world.start(view.walk.storey) ?? world.start();
      if (start) {
        const was = this.walking !== undefined;
        if (this.walking) cancelAnimationFrame(this.walking.loop);
        this.cancelFlight();
        const walker: Walker = { x: start.x, y: start.y, z: start.z, heading: radians(view.walk.heading), pitch: radians(view.walk.pitch) };
        this.walking = { world, walker, keys: new Set(), last: 0, loop: 0, arriving: false };
        this.controls.enabled = false;
        this.camera.fov = WALK_FOV;
        this.camera.updateProjectionMatrix();
        this.set(this.options);
        this.aimDoors(true, true);
        this.place();
        if (!was) this.onWalkChange?.(true);
        return;
      }
    }
    if (this.walking) {
      cancelAnimationFrame(this.walking.loop);
      this.walking = undefined;
      this.controls.enabled = true;
      this.set(this.options);
      this.onWalkChange?.(false);
    }
    this.aimDoors(false, true);
    if (view.camera) {
      const { position, target, fov } = view.camera;
      this.fly({ position: new Vector3(position.x / 1000, position.y / 1000, position.z / 1000), target: new Vector3(target.x / 1000, target.y / 1000, target.z / 1000), fov }, 0);
    } else this.render();
  }

  /** The first view: the whole plan from the front left, above it. */
  private homeCamera(): { position: Vector3; target: Vector3; fov: number } {
    const house = this.options.roof && this.look?.houseBounds;
    if (house) return this.houseCamera(house);
    const { min, max } = this.model!.bounds;
    const centre = new Vector3((min.x + max.x) / 2000, (min.y + max.y) / 2000, (min.z + max.z) / 4000);
    const radius = Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2000;
    // Further off in a view narrower than it is tall, as on a phone, so that the plan's sides stay in it.
    const distance = (radius / Math.sin((VIEW_FOV * Math.PI) / 360) * 1.05) / Math.min(1, this.camera.aspect);
    return { position: centre.clone().addScaledVector(new Vector3(-0.45, -1, 1.05).normalize(), distance), target: centre, fov: VIEW_FOV };
  }

  /**
   * The one house of a plot from outside, in a style, with the planting next to it: from the left of its front door, low
   * enough to see its walls. The whole plot is for the view from above.
   */
  private houseCamera({ min, max }: Scene3D["bounds"]): { position: Vector3; target: Vector3; fov: number } {
    const target = new Vector3((min.x + max.x) / 2000, (min.y + max.y) / 2000, (min.z + max.z) / 2000);
    const out = this.model!.entrances[0]?.out ?? { x: 0, y: -1 };
    const direction = new Vector3(out.x - 0.62 * out.y, out.y + 0.62 * out.x, 0.68).normalize();
    const right = direction.clone().cross(this.camera.up).normalize();
    const up = right.clone().cross(direction);
    const tan = Math.tan((VIEW_FOV * Math.PI) / 360);
    let distance = 1;
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of [min.z, max.z]) {
          const corner = new Vector3(x / 1000, y / 1000, z / 1000).sub(target);
          const across = Math.max(Math.abs(corner.dot(up)), Math.abs(corner.dot(right)) / this.camera.aspect);
          distance = Math.max(distance, corner.dot(direction) + (1.24 * across) / tan);
        }
    return { position: target.clone().addScaledVector(direction, distance), target, fov: VIEW_FOV };
  }

  /** Straight down on the plan, the top of the drawing up. */
  private topCamera(): { position: Vector3; target: Vector3; fov: number } {
    const { min, max } = this.model!.bounds;
    const centre = new Vector3((min.x + max.x) / 2000, (min.y + max.y) / 2000, 0);
    const radius = Math.max(max.x - min.x, (max.y - min.y) * this.camera.aspect) / 2000;
    const distance = radius / Math.tan((VIEW_FOV * Math.PI) / 360) / this.camera.aspect * 1.1 + max.z / 1000;
    return { position: new Vector3(centre.x, centre.y - 0.001, distance), target: centre, fov: VIEW_FOV };
  }

  private fit(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height, false);
    this.look?.setSize(width, height);
    const mirror = this.mirrorSize();
    for (const { mesh } of this.reflections) mesh.getRenderTarget().setSize(mirror.x, mirror.y);
    // A camera the reader has not moved fits the plan to the new shape, as on going full screen.
    const refit = this.model && !this.walking && this.flight === undefined && this.atRest && this.camera.aspect !== width / height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (refit) this.fly(this.restAt(this.rest!.view), 0);
    this.render();
  }

  /** Called after each frame is drawn, for overlays that follow the camera (the compass). */
  onRender?: () => void;

  /** Draws on the next frame. */
  render(): void {
    if (this.frame || this.closed) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      this.transition?.frame(now);
      this.paint(now);
      this.onRender?.();
    });
  }

  /** Draws a frame, with the roof as far on or off as it is at `now` (ms). */
  private paint(now: number): void {
    this.aimMirrors();
    const draw = (): void => {
      if (this.look) this.look.draw();
      else {
        this.sky.follow(this.camera.position);
        this.renderer.render(this.scene, this.camera);
      }
    };
    const roofed = (): void => {
      if (!this.roofChange) draw();
      else if (this.roofChange.draw(now, draw)) this.render();
      else {
        this.endRoofChange();
        draw();
      }
    };
    if (this.look) this.look.frame(now, roofed);
    else roofed();
  }

  /** The style shown: "off" for the plain look. */
  get style(): Style {
    return this.shownStyle;
  }

  /**
   * Shows the model in a style: "off", the plain look, or one of the furnished ones, which loads what they are drawn with
   * the first time. The new look fades in over the old, at once for a reader who asks for reduced motion. The camera, the
   * walk, the doors and the fires stay as they are. Resolves once it is shown, or another style was asked for since;
   * rejects, with the look as it was, when it cannot be loaded.
   */
  async setStyle(style: Style): Promise<void> {
    this.wantedStyle = style;
    if (style !== this.shownStyle) this.endTransition();
    if (style !== "off" && !styles) {
      const loaded = await import("./styled/look.js");
      styles = loaded;
    }
    if (this.closed || this.wantedStyle !== style || this.shownStyle === style) return;
    const seen = this.atOnce ? undefined : this.stillHere();
    this.takeDown();
    this.shownStyle = style;
    if (style === "off") this.dropLook();
    else if (!this.look) this.useLook(new styles!.StyledLook(this.lookHost()));
    if (this.source) this.show(this.source, this.options);
    if (!seen) return;
    // Drawn before the old picture goes, so the page never shows through while the shaders compile.
    this.paint(performance.now());
    await seen();
  }

  /**
   * Plays a transition over `duration` ms: `pose` sets it at 0 to 1 before each frame, and `restore` puts all back at the
   * end, or at once when something else wants the model. `last`, if given, is called with the last pose still standing.
   */
  private play(duration: number, pose: (t: number) => void, restore: () => void, last?: () => void): Promise<void> {
    this.endTransition();
    this.endRoofChange();
    this.cancelFlight();
    this.stopSpin();
    this.controls.enabled = false;
    if (this.look) this.look.moving = true;
    return new Promise((resolve) => {
      let drawn = false;
      let start: number | undefined;
      const transition = {
        frame: (now: number): void => {
          // The clock starts after the first frame, which may wait for shaders to compile.
          if (drawn) start ??= now;
          const t = start === undefined ? 0 : (now - start) / duration;
          drawn = true;
          if (t < 1) {
            pose(t);
            this.render();
            return;
          }
          if (last) {
            pose(1);
            last();
          }
          transition.finish();
        },
        finish: (): void => {
          if (this.transition !== transition) return;
          delete this.transition;
          restore();
          this.controls.enabled = !this.walking;
          if (this.look) this.look.moving = false;
          this.render();
          resolve();
        }
      };
      this.transition = transition;
      this.render();
    });
  }

  /** Ends the transition under way, if any, with the model and the camera where it was taking them. */
  endTransition(): void {
    this.transition?.finish();
  }

  /**
   * Stands the model up out of its drawing, whose storeys lie in the view as `paper` says, the camera ending where it is
   * now (topView or resetView, instantly); or `backwards`, lays it down into the drawing. `fade` hears how clearly the
   * drawing shows over the model, 1 to 0, for the host to draw it so. At once for a reader who asks for reduced motion.
   * Resolves when it is done, or something else took the model over.
   */
  async assemble(paper: PaperLayout, backwards = false, fade?: (opacity: number) => void): Promise<void> {
    const { model, look } = this;
    if (!model || this.walking || this.atOnce) return;
    // A flight still under way would leave the camera on its course.
    if (this.flight !== undefined) this.fly(this.restAt(this.rest?.view ?? "top"), 0);
    this.endTransition();
    const position = this.camera.position.clone();
    const quaternion = this.camera.quaternion.clone();
    const { min, max } = model.bounds;
    const camera = paperCamera(this.camera, this.controls.target.clone(), new Vector3((min.x + max.x) / 2000, (min.y + max.y) / 2000, 0), paper);
    const house = new PaperHouse({
      scene: this.scene,
      model,
      parts: [
        ...(look?.parts ?? []),
        ...this.fires.flatMap((fire) => [fire.flames, fire.light].map((node) => ({ node, storey: fire.solid.storey, phase: "furnish" as const }))),
        ...this.doors.flatMap((door) => [door.leaf, ...(door.raised ? [door.raised] : [])].map((node) => ({ node, storey: door.solid.storey, phase: "shell" as const }))),
        ...this.buckets.map((bucket) => ({ node: bucket.mesh, storey: bucket.storey, phase: bucket.phase ?? (bucket.ceiling ? "roof" as const : "shell" as const) }))
      ],
      setting: [...(look?.setting ?? [this.glow, this.beams, this.festive?.group].filter((node) => node !== undefined)), ...this.reflections.map((reflection) => reflection.mesh)],
      garden: look?.garden?.group,
      joinery: look?.joinery ?? []
    }, paper);
    await this.play(ASSEMBLY, (share) => {
      const t = backwards ? 1 - share : share;
      house.pose(t);
      camera(t);
      fade?.(1 - ease(t, 0.055, 0.225));
    }, () => {
      house.restore();
      this.camera.position.copy(position);
      this.camera.quaternion.copy(quaternion);
      this.camera.updateMatrixWorld();
    });
  }

  /**
   * Leaves a walk for the drawing: the roofs and the storeys above go, and the camera rises from the walker's eyes to
   * over the storey they are on, as large as its drawing. Returns what fades the last picture away over the drawing,
   * once the host has put that in the model's place in `stage`; undefined where nothing moved.
   */
  async liftToPaper(paper: PaperLayout, stage: HTMLElement): Promise<(() => Promise<void>) | undefined> {
    const { model, walking } = this;
    if (!model || !walking || this.atOnce) return undefined;
    const from = this.cameraPose();
    const storey = this.modelView.walk?.storey ?? model.groundStorey ?? 0;
    const { min, max } = model.bounds;
    const top = overPaper(new Vector3((min.x + max.x) / 2000, (min.y + max.y) / 2000, 0), (model.storeys[storey]?.elevation ?? 0) / 1000, storey, VIEW_FOV, paper);
    const lift = planLift(from, top);
    const { options } = this;
    this.leaveWalk();
    this.onWalkChange?.(false);
    this.set({ ...options, roof: false, storey });
    let seen: (() => Promise<void>) | undefined;
    await this.play(LIFT, (t) => {
      const pose = lift(t);
      this.camera.position.copy(pose.position);
      this.camera.quaternion.copy(pose.quaternion);
      this.camera.fov = pose.fov;
      this.camera.updateProjectionMatrix();
    }, () => {
      this.set(options);
      this.fly(this.restAt("top"), 0);
    }, () => (seen = this.stillHere(stage)));
    return seen;
  }

  /**
   * Turns the house on its ground as Rotate or Mirror turns its plan. The host then shows the turned plan's model, with
   * the camera kept by the house, and calls what this returns, which fades the turned house into it; undefined where
   * nothing moved.
   */
  async turn(turn: Turn): Promise<(() => Promise<void>) | undefined> {
    const { model, look } = this;
    if (!model || this.walking) return undefined;
    const { min, max } = model.bounds;
    const middle = { x: (min.x + max.x) / 2000, y: (min.y + max.y) / 2000 };
    if (this.atOnce || this.canvas.clientWidth === 0) {
      this.turnedFrom = middle;
      return undefined;
    }
    this.endTransition();
    const fixed = look?.fixed ?? [this.hemisphere, this.ambient, this.light, this.light.target, this.sky.mesh, this.ground];
    const house = new TurningHouse(this.scene, new Set<Object3D>(fixed), middle.x, middle.y);
    let seen: (() => Promise<void>) | undefined;
    await this.play(TURN_TIME[turn], (t) => house.pose(turn, ease(t)), () => house.restore(), () => (seen = this.stillHere()));
    this.turnedFrom = middle;
    return seen;
  }

  private lookHost(): LookHost {
    const viewer = this;
    return {
      renderer: this.renderer,
      camera: this.camera,
      ghost: this.ghost,
      grip: this.gripMaterial,
      get mirrors() {
        return viewer.reflections.map((reflection) => reflection.mesh);
      },
      get doors() {
        return viewer.doors;
      },
      get doorsMoving() {
        return viewer.swinging !== 0;
      },
      get inside() {
        return viewer.walking !== undefined && !viewer.walking.arriving;
      },
      get still() {
        return reducedMotion();
      },
      render: () => this.render()
    };
  }

  private useLook(look: StyledLook): void {
    this.look = look;
    this.scene = look.scene;
    this.ground = look.ground;
    look.use();
    this.fit();
  }

  /** Back to the plain look, the styled one's textures and materials freed. */
  private dropLook(): void {
    this.look?.dispose();
    delete this.look;
    this.scene = this.plain.scene;
    this.ground = this.plain.ground;
    this.plainRenderer();
    this.fit();
  }

  private plainRenderer(): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.type = PCFShadowMap;
  }

  /**
   * Which way the compass's needle points, in degrees clockwise from straight up, when north is `north` degrees clockwise
   * from the top of the drawing: up is the way the camera looks, however it is tilted (northInView).
   */
  northOnScreen(north: number): number {
    const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    return northInView(north, right);
  }

  dispose(): void {
    this.endTransition();
    this.closed = true;
    if (this.walking) cancelAnimationFrame(this.walking.loop);
    this.cancelFlight();
    this.stopSpin();
    this.resize.disconnect();
    cancelAnimationFrame(this.frame);
    this.controls.dispose();
    this.takeDown();
    this.look?.dispose();
    this.seasonUniforms.dispose();
    this.festive?.dispose();
    cancelAnimationFrame(this.swinging);
    cancelAnimationFrame(this.hoverFrame);
    this.gripMaterial.dispose();
    this.flameMaterial.dispose();
    for (const material of this.materials.values()) {
      material.map?.dispose();
      material.dispose();
    }
    this.groundTexture?.dispose();
    this.groundMaterial.dispose();
    this.beamMaterial.dispose();
    this.glowMaterial.map?.dispose();
    this.glowMaterial.dispose();
    this.environment.dispose();
    this.skyEnvironment.dispose();
    this.sky.dispose();
    this.ghost.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}

/** A point of the scene (metres) in plan millimetres, rounded to the millimetre. */
function millimetres(point: Vector3): ModelPoint {
  return { x: Math.round(point.x * 1000), y: Math.round(point.y * 1000), z: Math.round(point.z * 1000) };
}

function degrees(value: number): number {
  return Math.round(((value * 180) / Math.PI) * 10) / 10;
}

function radians(value: number): number {
  return (value * Math.PI) / 180;
}

/** A camera's place, orientation and field of view, as a flight has it at a moment. */
interface CameraPose {
  position: Vector3;
  quaternion: Quaternion;
  fov: number;
}

/** Whether the camera is still flying to the walker's eyes, in from outside or to another storey or house. */
function landing(walking: { arriving?: boolean; switching?: boolean }): boolean {
  return walking.arriving === true || walking.switching === true;
}

/** A camera pose as walkFlight takes it: where it is, and the heading and pitch it looks along (it never rolls). */
function poseOf(camera: CameraPose): FlightPose {
  const look = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  return { x: camera.position.x, y: camera.position.y, z: camera.position.z, heading: Math.atan2(look.y, look.x), pitch: Math.asin(Math.max(-1, Math.min(1, look.z))) };
}

/** The camera's place and orientation for a pose of walkFlight's, its up `up`. */
function cameraAt(pose: FlightPose, up: Vector3): { position: Vector3; quaternion: Quaternion } {
  const position = new Vector3(pose.x, pose.y, pose.z);
  const target = position.clone().add(new Vector3(Math.cos(pose.heading) * Math.cos(pose.pitch), Math.sin(pose.heading) * Math.cos(pose.pitch), Math.sin(pose.pitch)));
  return { position, quaternion: new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(position, target, up)) };
}
