import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  Color,
  DirectionalLight,
  DoubleSide,
  FogExp2,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector4
} from "three";
import type {
  BufferGeometry,
  Group,
  InstancedMesh,
  Material as ThreeMaterial,
  Object3D,
  PerspectiveCamera,
  Raycaster,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { solidShown } from "../cut.js";
import { lampsOn, skyLight, sunColour, sunStrength } from "../daylight.js";
import { GROUND_REACH, groundGeometry, GroundMaterial } from "../ground.js";
import type { MeshSink } from "../mesh.js";
import { glowTexture, lightPatches } from "../patches.js";
import type { Scene3D } from "../scene.js";
import { addSnow, PlantMesh, SeasonUniforms } from "../season-look.js";
import { coverGrid, SUMMER } from "../season.js";
import type { CoverGrid, Season } from "../season.js";
import { strongGraphics } from "../device.js";
import type { StyleName } from "../styles.js";
import { sunVector } from "../sun.js";
import { textureFor } from "../textures.js";
import type { MovingPart } from "../transitions/paper.js";
import type { ViewOptions, ViewSun } from "../viewer.js";
import { cityHaze, corridorLamps, dropLamps, lightCorridor } from "../city-mesh.js";
import { boundary } from "./boundary.js";
import { bathroomModel } from "./bathroom.js";
import { City } from "./city.js";
import { LOOKS, NO_SHADOW, PLANT_ROLES } from "./catalog.js";
import { coastLight } from "./coastal-sunset.js";
import { elevations, exteriorWindows, reveals } from "./details.js";
import { diningDecor, diningModel } from "./dining.js";
import { roomDoorParts } from "./door-panels.js";
import { FallingLeaves, leavesFall } from "./falling-leaves.js";
import { SpruceLights } from "./festive.js";
import { Film } from "./film.js";
import { furnitureMotion } from "./furniture-motion.js";
import type { FurnitureMotion } from "./furniture-motion.js";
import { batches, houseNames, isSiteObject, meshFor, partSinks } from "./geometry.js";
import type { Batch } from "./geometry.js";
import { inhabited, isDrape } from "./inhabited/index.js";
import type { Fire, HouseholdState, Inhabited } from "./inhabited/index.js";
import { fireSurface } from "./inhabited/effects.js";
import { interior } from "./interior.js";
import { landscape } from "./landscape.js";
import type { Landscape } from "./landscape.js";
import { RoomLights } from "./lighting.js";
import type { Lamp } from "./lighting.js";
import { neighbourhood } from "./neighbourhood/index.js";
import type { Hearth, Neighbourhood } from "./neighbourhood/index.js";
import { frontage } from "./neighbourhood/street.js";
import { ornaments } from "./ornaments.js";
import { siteFeatures } from "./site-features.js";
import { sitePlan } from "./site-plan.js";
import { SkinLibrary } from "./skins.js";
import { StarrySky } from "./sky.js";
import { surroundings } from "./surroundings.js";
import type { Surroundings } from "./surroundings.js";
import { ravines } from "./terrain.js";
import { treeRegion } from "./tree-regions.js";
import type { TreeRegion } from "./tree-regions.js";
import { grove } from "./trees.js";
import type { Grove } from "./trees.js";
import type { DisposableGroup, Furnished, SitePlan, StyledMaterial, StyledModel, StyledPart, StyledSolid } from "./types.js";
import { shelterVaults } from "./vaults.js";
import type { WallDoor } from "./wall-shadow.js";
import { vehicleDoorParts } from "./vehicles.js";
import { furnitureParts } from "./furniture.js";
import { weatherDusk, WeatherEffects, weatherSun } from "./weather.js";

// How a house looks in a style: its own scene, light, materials, furniture and garden, which the viewer (viewer.ts) shows
// in place of the plain look. The viewer keeps the camera, walking, the doors, the fires and the mirrors, and says what is
// shown; this draws it. One look serves all three styles, so going from one to another keeps its textures.

/** What the look needs of the viewer it draws for. */
export interface LookHost {
  readonly renderer: WebGLRenderer;
  readonly camera: PerspectiveCamera;
  /** Draws nothing but casts shadows, for storeys cut away. */
  readonly ghost: ThreeMaterial;
  /** For what is only picked, never drawn. */
  readonly grip: ThreeMaterial;
  /** The mirrors' reflections. */
  readonly mirrors: readonly Mesh[];
  /** The doors that open and shut, and how far open each is. */
  readonly doors: readonly WallDoor[];
  /** Whether a door is swinging. */
  readonly doorsMoving: boolean;
  /** Whether the camera is at a walker's eyes. */
  readonly inside: boolean;
  /** Whether the reader asks for reduced motion. */
  readonly still: boolean;
  /** Draws on the next frame. */
  render(): void;
}

/** A fire as the viewer keeps it: its flames are those `flames` gave it. */
export type LookFire = Omit<Fire, "flames"> & Hearth & { flames: Object3D };

/** Something small a click works: a chair, a cupboard's door, a curtain, a lamp's neighbour the television. */
export interface Detail {
  distance: number;
  /** What a click does, in a few words. */
  label: string;
  /** `still`: at once, for a reader who asks for reduced motion. */
  click(still: boolean): void;
}

/** One of the model's merged meshes. */
export interface StyledBucket extends Pick<Batch, "material" | "phase" | "storey" | "ceiling" | "stack" | "site" | "pieces"> {
  mesh: Mesh;
  plant: PlantMesh | undefined;
}

export class StyledLook {
  readonly scene = new Scene();
  readonly sky = new StarrySky();
  readonly fill = new HemisphereLight();
  readonly key = new DirectionalLight();
  readonly ground: Mesh<BufferGeometry, GroundMaterial>;
  readonly masks = new SeasonUniforms();
  readonly library = new SkinLibrary(this.masks);
  readonly lights: RoomLights;
  readonly weather: WeatherEffects;
  readonly festive = new SpruceLights(this.library.get("evergreen"));
  /** While a transition moves the model about (transitions/), it is drawn without what hangs in the air round it. */
  moving = false;

  buckets: StyledBucket[] = [];
  model: StyledModel | undefined;
  plan: SitePlan | undefined;
  style: StyleName = "modern";
  season: Season = SUMMER;
  /** How dark it is, from 0 by day to 1 at night. */
  dusk = 0;

  garden: Landscape | undefined;
  /** The trees of the garden, those near a house without a plot, and what stands round the plot. */
  trees: Grove | undefined;
  near: Grove | undefined;
  context: Surroundings | undefined;
  /** Skirtings, cornices and curtains; the dining tables' flowers and rugs with the pictures; and what is on the walls outside. */
  trim: DisposableGroup | undefined;
  decor: DisposableGroup | undefined;
  ornaments: Group | undefined;
  reveals: InstancedMesh | undefined;
  life: Inhabited | undefined;
  street: Neighbourhood | undefined;
  /** For an apartment: the city a walker sees from it, and the lamps of the corridor outside its door. */
  city: City | undefined;
  private corridor: ReturnType<typeof corridorLamps> = [];
  beams: Mesh | undefined;
  leaves: FallingLeaves | undefined;
  /** The chairs and cupboard doors a click moves, and those of the look before this one, of the same scene. */
  motion: FurnitureMotion | undefined;
  private moved: FurnitureMotion | undefined;
  /** What the reader switched in the house: the cat, the television, the curtains. */
  private household: HouseholdState = new Map();
  private source: Scene3D | undefined;
  /** Whether a chair or a cupboard's door is on its way. */
  private furnitureMoving = false;
  /** Which trees grow round the house, by where it stands. */
  private region: TreeRegion = treeRegion();

  private covers: CoverGrid | undefined;
  private readonly probe: WebGLRenderTarget;
  private readonly glow: MeshBasicMaterial;
  private readonly beam: MeshBasicMaterial;
  private film: Film | undefined;
  private readonly shaded = strongGraphics();
  private groundCut: number | undefined;
  private shownSeason: Season | undefined;
  private options: ViewOptions = {};
  /** Whether the pool or the surf was in the last frame, and so its water moves. */
  private waterSeen = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Whether the canvas is on the screen: nothing moves for nobody. */
  private onScreen = true;
  private readonly watcher: IntersectionObserver | undefined;
  private readonly wake = (): void => this.host.render();

  constructor(readonly host: LookHost) {
    const { renderer } = host;
    this.key.castShadow = true;
    this.key.shadow.mapSize.setScalar(Math.min(4096, renderer.capabilities.maxTextureSize));
    Object.assign(this.key.shadow, { bias: -0.00012, normalBias: 0.012, radius: 3.8 });
    const generator = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    this.probe = generator.fromScene(room, 0.035);
    room.dispose();
    generator.dispose();
    this.scene.environment = this.probe.texture;
    this.scene.environmentRotation.x = Math.PI / 2;
    this.scene.background = new Color();
    this.ground = new Mesh<BufferGeometry, GroundMaterial>(new PlaneGeometry(), new GroundMaterial(textureFor("ground")));
    this.ground.scale.set(2 * GROUND_REACH, 2 * GROUND_REACH, 1);
    addSnow(this.ground.material, this.masks, { ground: true });
    const map = glowTexture();
    this.glow = new MeshBasicMaterial({
      color: 0xffbf79,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      ...(map ? { map } : {}),
      polygonOffset: true,
      polygonOffsetFactor: -2
    });
    this.beam = this.glow.clone();
    this.beam.side = DoubleSide;
    this.beam.color.set(0xeefaff);
    this.lights = new RoomLights(this.scene, this.library, this.glow, host.grip);
    this.scene.add(this.fill, this.key, this.key.target, this.sky.mesh, this.ground, this.festive.group);
    this.weather = new WeatherEffects(this);
    document.addEventListener("visibilitychange", this.wake);
    if (typeof IntersectionObserver === "function") {
      this.watcher = new IntersectionObserver((entries) => {
        const seen = entries.at(-1)!.isIntersecting;
        if (seen && !this.onScreen) this.wake();
        this.onScreen = seen;
      });
      this.watcher.observe(renderer.domElement);
    }
  }

  get camera(): PerspectiveCamera {
    return this.host.camera;
  }

  /** Sets the renderer up for this look; the viewer sets it back (viewer.ts plainRenderer). */
  use(): void {
    const { renderer } = this.host;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.shadowMap.type = PCFShadowMap;
  }

  /** The model as the styles draw it: the scene with notes for the furniture and finishes, and a fence's gates, pools and vaults. */
  prepare(scene: Scene3D): StyledModel {
    // Chairs and cupboards stay as the reader left them from one style to the next, not from one plan to the next.
    if (this.source !== scene) {
      this.moved = undefined;
      this.household = new Map();
    }
    this.source = scene;
    const model = scene as StyledModel;
    this.plan = scene.plan && sitePlan(scene.plan, model);
    this.model = this.plan ? siteFeatures(diningModel(bathroomModel(boundary(model, this.plan), this.plan), this.plan), this.plan) : model;
    return this.model;
  }

  /**
   * Builds the prepared model in a style, with the trees of the place in `options`. The viewer then adds its doors, fires
   * and mirrors, and calls `furnish`.
   */
  build(style: StyleName, options: ViewOptions = this.options): void {
    const model = this.model!;
    this.clear();
    this.style = style;
    this.region = treeRegion(options.place);
    this.library.style(style);
    const covers = coverGrid(
      model.solids.filter((solid) => solid.kind === "slab" || solid.kind === "roof" || solid.kind === "carport-roof"),
      model.bounds
    );
    shelterVaults(covers, model.vaults);
    this.covers = covers;
    this.masks.setCovers(covers);
    // With the plan known, the curtains are hung by `inhabited`, which draws them in the wind.
    const solids = this.plan ? model.solids.filter((solid) => !isDrape(solid)) : model.solids;
    this.buckets = batches({ ...model, solids }, style, houseNames(this.plan)).map((batch) => this.bucket(batch));
    this.motion = furnitureMotion({ buckets: this.buckets, model, ghost: this.host.ghost }, this.moved);
    this.beams = lightPatches(model.beams, this.beam);
    if (this.beams) this.scene.add(this.beams);
    const { min, max } = model.bounds;
    this.ground.position.set((min.x + max.x) / 2000, (min.y + max.y) / 2000, 0);
    this.groundCut = undefined;
    this.shownSeason = undefined;
    this.ground.material.setPlain(model.apartment !== undefined);
    if (model.apartment) {
      this.city = new City(model.apartment, style);
      this.corridor = corridorLamps(model.apartment);
      this.scene.add(this.city.group, ...this.corridor.flatMap(({ light, fitting }) => [light, fitting]));
    }
    if (this.plan) this.dress(this.plan, model);
    // The styles' own trees carry the garden's lights on their own branches.
    const wound = this.trees?.lights ?? [];
    this.festive.dress(wound.length > 0 ? [...model.festive.filter((string) => string.kind !== "garden"), ...wound] : model.festive, style);
  }

  /** What a plan adds to its scene: lamps, joinery, pictures, the garden and what stands round it. */
  private dress(plan: SitePlan, model: StyledModel): void {
    const { style, scene } = this;
    this.lights.build(plan, model, style, this.motion);
    const elevation = elevations(plan, model);
    // An apartment has no porch, garden or street of its own: only the city.
    const house = model.apartment === undefined;
    if (house) this.lights.hangPorches(elevation.entries);
    if (house && (plan.plot || !plan.plans?.length)) {
      this.garden = landscape({ model, plan, snowDepth: this.masks.snowDepth, elevation, region: this.region, mulch: this.library.get("soil").map });
      this.near = grove(this.garden.near, style, "near");
    }
    const windows = exteriorWindows(plan, model);
    this.reveals = reveals(windows, this.library.get("frame"));
    if (house) {
      const context = (this.context = surroundings(plan, style, model, this.region, this.library.get("water").userData.waveTime as { value: number }));
      if (context.shore) {
        context.shore.onAfterRender = (_renderer, _scene, camera, _geometry, material) => {
          if (camera === this.camera && material === context.shore!.material && context.surfSeen(camera)) this.waterSeen = true;
        };
      }
      scene.add(context.group);
      this.ornaments = ornaments(windows, style, elevation);
      scene.add(this.ornaments);
    }
    this.trees = grove(model.trees ?? [], style);
    this.decor = diningDecor(style, this.lights.uniforms, model.decor ?? [], model.artwork ?? []);
    this.trim = interior(plan, model, style, this.lights.uniforms);
    scene.add(this.reveals, this.trees.group, this.decor, this.trim);
    if (this.garden && this.near) scene.add(this.garden.group, this.near.group);
  }

  /** Brings the house to life round the viewer's fires: curtains, steam, a cat, and the street outside. */
  furnish(fires: readonly LookFire[]): void {
    if (!this.plan || !this.model) return;
    this.life = inhabited(this.plan, this.model, this.lights.uniforms, fires as unknown as readonly Fire[], this.household);
    this.life.style(this.style);
    this.scene.add(this.life.group);
    if (this.model.apartment) return;
    this.street = neighbourhood(frontage(this.plan, this.model), this.model, fires);
    this.scene.add(this.street.group);
  }

  /** Plants the trees of another place, round a house already built. */
  private replant(region: TreeRegion): void {
    if (region === this.region) return;
    this.region = region;
    this.leaves?.dispose();
    this.leaves = undefined;
    this.context?.plant(region);
    if (this.garden && this.near) {
      this.garden.plant(region);
      this.near.dispose();
      this.near = grove(this.garden.near, this.style, "near");
      this.scene.add(this.near.group);
    }
    this.shownSeason = undefined;
  }

  private bucket(batch: Batch): StyledBucket {
    const { material, phase, storey, ceiling, stack, site, pieces, plants } = batch;
    const mesh = meshFor(this.library, material, batch);
    const role = PLANT_ROLES[material];
    const plant = role && plants.length > 0 ? new PlantMesh(mesh, new Float32Array(plants), role, new Color(LOOKS[material].colour)) : undefined;
    if (material === "water") {
      mesh.onAfterRender = (_renderer, _scene, camera) => {
        if (camera === this.camera && mesh.material !== this.host.ghost) this.waterSeen = true;
      };
    }
    this.scene.add(mesh);
    return { mesh, plant, material, phase, storey, ceiling, stack, site, pieces };
  }

  /** The parts of a door that opens and shuts, in the style. */
  doorParts(solid: StyledSolid): readonly StyledPart[] {
    const door = solid as Furnished;
    if (solid.wardrobe || solid.showerDoor) return furnitureParts(solid, this.style);
    if (solid.material === "car") return vehicleDoorParts(door, this.style);
    return roomDoorParts(door, this.style, this.model!.entrances);
  }

  /** What the ray points at that a click works, nearest first; not what stands in front of it. */
  detail(ray: Raycaster): Detail | undefined {
    const prop = this.life?.pick(ray);
    const fitting = this.motion?.pick(ray);
    if (!fitting || (prop && prop.distance <= fitting.distance)) return prop;
    return {
      ...fitting,
      click: (still) => {
        fitting.click(still);
        this.furnitureMoving = true;
      }
    };
  }

  /** The flames of a fireplace, which `life` keeps burning. */
  flames(solid: StyledSolid): Mesh {
    return fireSurface(solid.fire!, solid.parts);
  }

  /** Meshes for parts, one a material, moved by (dx, dy, dz) mm. */
  partMeshes(parts: readonly StyledPart[], index: number, dx: number, dy: number, dz: number): Mesh[] {
    return [...partSinks(parts, index, dx, dy, dz)].map(([material, sink]) => this.meshOf(material, sink));
  }

  meshOf(material: StyledMaterial, sink: MeshSink): Mesh {
    return meshFor(this.library, material, sink);
  }

  /** Whether a door is the plot's rather than a house's. */
  onSite(solid: StyledSolid): boolean {
    return isSiteObject(solid, houseNames(this.plan));
  }

  /** Shows the storeys up to `cut`, with the roof or without, in the light and the weather of `options`. `walking`: from a walker's eyes. */
  set(options: ViewOptions, cut: number, walking: boolean): void {
    this.options = options;
    const model = this.model!;
    const roof = walking || options.roof === true;
    const { host } = this;
    const level = model.groundStorey ?? 0;
    this.layGround(cut);
    this.ground.receiveShadow = cut >= level;
    this.replant(treeRegion(options.place));
    const season = options.season ?? SUMMER;
    this.season = season;
    this.masks.setSeason(season);
    const changed = this.shownSeason !== season;
    this.shownSeason = season;
    for (const bucket of this.buckets) {
      const shown = solidShown(bucket, cut, roof);
      bucket.mesh.material = shown ? this.library.get(bucket.material) : host.ghost;
      bucket.mesh.visible = shown || !NO_SHADOW.has(bucket.material);
      if (changed) bucket.plant?.apply(season);
    }
    if (changed) for (const scenery of [this.trees, this.near, this.context, this.garden, this.city]) scenery?.season(season);
    this.life?.show(cut);
    // From outside the whole house is seen, with what is round it; cut away, it stands alone, or in its garden on a plot.
    const whole = roof && cut >= model.storeys.length - 1;
    const soft = !options.sun;
    // The city is for whoever stands inside: from above an apartment is laid on plain ground.
    if (this.city) this.city.group.visible = walking;
    this.ground.visible = !(this.city && walking);
    if (this.trees) this.trees.group.visible = cut >= level;
    for (const mesh of this.trim?.children ?? []) {
      mesh.visible = (roof || !mesh.userData.fixture) && solidShown(mesh.userData as { storey: number; ceiling?: boolean }, cut, roof);
    }
    for (const group of this.decor?.children ?? []) group.visible = (group.userData.storey as number) <= cut;
    if (this.reveals) {
      this.reveals.visible = whole;
      this.reveals.castShadow = soft;
    }
    if (this.ornaments) {
      this.ornaments.visible = whole;
      for (const mesh of this.ornaments.children) mesh.castShadow = soft;
    }
    if (this.garden && this.near) {
      const shown = whole || (this.plan?.plot !== undefined && cut >= level);
      this.garden.group.visible = shown;
      this.near.group.visible = shown;
      this.garden.castShadow(soft);
    }
    const weather = whole ? (options.weather ?? "clear") : "clear";
    const sun = options.sun ?? weatherSun(weather);
    this.dusk = lampsOn(sun.altitude);
    const dusk = weatherDusk(weather, this.dusk);
    this.festive.show(season.festive, dusk, cut, roof);
    this.library.get("lens").emissiveIntensity = dusk * 2.4;
    this.library.get("brake").emissiveIntensity = dusk * 1.8;
    if (this.beams) {
      this.beams.visible = dusk > 0.01;
      this.beam.opacity = dusk * 0.6;
    }
    this.context?.evening(dusk);
    this.city?.evening(dusk);
    lightCorridor(this.corridor, walking, dusk);
    this.context?.setTreeShadows(soft);
    this.lights.update(dusk, cut, roof, model.bounds.max.z / 1000);
    this.light(sun, walking, roof);
    this.weather.light(weather, whole);
  }

  /** The ground for the storeys shown: dug away over a basement, and down to a deeper one the model is cut to. */
  private layGround(cut: number): void {
    const model = this.model!;
    const deep = model.groundCuts?.[cut];
    const key = deep ? cut : -1;
    if (this.groundCut === key) return;
    this.groundCut = key;
    this.ground.position.z = (deep?.level ?? model.ground) / 1000 - 0.002;
    this.ground.geometry.dispose();
    this.ground.geometry = groundGeometry([...(deep?.holes ?? model.groundHoles ?? []), ...ravines(this.plan?.plot)], this.ground.position);
  }

  /** The sun or the moon, the sky and the exposure. */
  private light(sun: ViewSun, walking: boolean, roof: boolean): void {
    const { scene, key, fill, dusk } = this;
    const { renderer } = this.host;
    const { min, max } = this.model!.bounds;
    const { cold } = this.season;
    const sky = skyLight(sun.altitude);
    const sunward = sunVector(sun, sun.north);
    this.sky.setHaze(cold);
    this.sky.update(sunward, sun.altitude, sky.background);
    const coast = roof && this.context?.shore ? coastLight(sun.altitude, this.options.weather ?? "clear") : 0;
    const coastSun = new Vector4(sunward.x, sunward.y, sunward.z, coast);
    this.sky.sunset(coastSun);
    this.context?.sunset(coastSun);
    (scene.background as Color).set(sky.background);
    this.ground.material.setHaze(sky.background);
    const { city } = this;
    const haze = city ? cityHaze(city.height) : Math.min(0.0065, 140 / Math.max(1, max.x - min.x, max.y - min.y));
    scene.fog = roof ? new FogExp2(sky.background, haze) : null;
    renderer.toneMappingExposure = (walking ? 1.21 : roof ? 0.91 : 1.07) + (walking ? 0.23 : 0.32) * dusk;
    scene.environmentIntensity = sky.environment * (walking ? 1.45 : 1.07);
    fill.color
      .set(sky.sky)
      .lerp(new Color(0xc8dcff), cold * 0.15)
      .lerp(new Color(0x91b8ff), dusk);
    fill.groundColor.set(sky.ground);
    fill.intensity = sky.hemisphere * (roof ? 0.83 : 1.14) + 0.26 * dusk;
    const colour = sunColour(sun.altitude);
    key.color.setRGB(colour.r, colour.g, colour.b, SRGBColorSpace).lerp(new Color(0xcadeff), cold * 0.28);
    key.intensity = (1.4 + 2.8 * sunStrength(sun.altitude)) * (1 - cold * 0.22);
    let from = sunward;
    if (sun.altitude <= 0) {
      // A moon rises over the drawing as the light goes.
      key.color.set(0x89b6ff);
      key.intensity = 0.86 * MathUtils.smoothstep(-sun.altitude, 0, 10);
      from = sunVector({ azimuth: 131, altitude: 36 }, 0);
    }
    const radius = Math.max(5, Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2000);
    // Neighbouring houses throw shadows on the plot, and one another.
    const beside = this.plan?.plot?.edges.some((edge) => edge.beyond === "NEIGHBOUR") ? 20 : 0;
    const span = radius + beside + Math.min(24, (max.z - this.model!.ground) / 2000 / Math.max(0.05, from.z)) * 0.62;
    const focus: Vector3 = key.target.position.set((min.x + max.x) / 2000, (min.y + max.y) / 2000, (min.z + max.z) / 2000);
    key.position
      .set(from.x, from.y, from.z)
      .multiplyScalar(span * 2)
      .add(focus);
    Object.assign(key.shadow.camera, { left: -span, right: span, bottom: -span, top: span, near: 0.05, far: span * 4 });
    key.shadow.camera.updateProjectionMatrix();
  }

  /** The walls and roofs of a plot's house, mm, if it has one house. */
  get houseBounds(): Scene3D["bounds"] | undefined {
    const { model, plan } = this;
    const houses = houseNames(plan);
    if (!model || !plan?.plot || houses.size !== 1) return undefined;
    const min = { x: Infinity, y: Infinity, z: model.ground },
      max = { x: -Infinity, y: -Infinity, z: model.ground };
    for (const solid of model.solids) {
      if ((solid.kind !== "roof" && solid.kind !== "wall") || solid.top <= model.ground || isSiteObject(solid, houses)) continue;
      max.z = Math.max(max.z, solid.top);
      for (const { x, y } of solid.footprint) {
        min.x = Math.min(min.x, x);
        min.y = Math.min(min.y, y);
        max.x = Math.max(max.x, x);
        max.y = Math.max(max.y, y);
      }
    }
    return max.x > min.x && max.y > min.y ? { min, max } : undefined;
  }

  /** The lamp whose fitting a click can switch, by the ball round it. */
  get lamps(): readonly Lamp[] {
    return this.lights.lamps.filter((lamp) => lamp.group.visible);
  }

  /** Moves what moves by itself on to `now` (ms), before the frame is drawn, and says whether it wants another. */
  private advance(now: number): { wants: boolean; rain: boolean } {
    const { host, options } = this;
    const still = host.still;
    const playing = !still && !document.hidden && !this.moving;
    const water = this.library.get("water").userData.waveTime as { value: number };
    if (!still) water.value = now / 1000;
    this.camera.updateMatrixWorld();
    const alive = this.life?.frame(this.camera, playing, now) ?? false;
    const street =
      this.street?.update(this.camera, now, {
        outside: !this.moving && (host.inside || options.roof === true),
        playing,
        dusk: this.dusk,
        weather: options.weather ?? "clear",
        sun: options.sun !== undefined
      }) ?? false;
    const traffic = this.city !== undefined && host.inside && !this.moving && this.city.seen(this.camera);
    if (traffic && !still) this.city!.drive(now / 1000);
    const rain = this.weather.frame(water.value, still, this.moving);
    const twinkle = this.festive.frame(water.value, playing);
    const drifting = this.drift(water.value, still);
    if (this.furnitureMoving && !this.moving) {
      this.furnitureMoving = this.motion?.animate(now) ?? false;
      if (this.furnitureMoving) host.render();
      else if (this.model) this.lights.shade(this.model, this.style, this.motion);
    }
    return { wants: playing && (alive || street || traffic || rain || twinkle || drifting), rain };
  }

  /** The autumn's leaves, seen from outside and by a walker; true while any is falling. */
  private drift(seconds: number, still: boolean): boolean {
    const { season, options, host, context, model } = this;
    const shown = !this.moving && (host.inside || options.roof === true) && context !== undefined && leavesFall(season);
    if (shown && !this.leaves && model && this.covers) {
      this.leaves = new FallingLeaves([...(this.garden?.near ?? []), ...(model.trees ?? []), ...context.leafSources], this.covers);
      this.scene.add(this.leaves.group);
    }
    if (!this.leaves) return false;
    this.leaves.group.visible = shown;
    return shown && this.leaves.update(season, seconds, still);
  }

  /** Draws a frame at `now` (ms), and asks for the next while something in it moves by itself. */
  frame(now: number, draw: () => void = () => this.draw()): void {
    this.waterSeen = false;
    const { wants, rain } = this.advance(now);
    draw();
    const water = this.waterSeen && !this.host.still && !document.hidden && !this.moving;
    if (!(wants || water) || this.timer !== undefined || !this.onScreen) return;
    this.timer = setTimeout(
      () => {
        this.timer = undefined;
        if (this.onScreen && this.host.renderer.domElement.getClientRects().length > 0) this.host.render();
      },
      rain ? 16 : 35
    );
  }

  /** Draws the scene as it stands. */
  draw(): void {
    const { renderer } = this.host;
    if (this.model) {
      this.lights.shadeWalls(this.model, this.host.doors);
      this.lights.glaze(this.camera.position, this.plan, this.model, this.host.inside);
    }
    this.sky.follow(this.camera.position);
    if (this.shaded && !this.moving) {
      this.film ??= new Film(renderer, this.scene, this.camera);
      this.film.render(this.dusk > 0.02 || this.weather.wet);
    } else renderer.render(this.scene, this.camera);
  }

  /** What a storey carries besides the viewer's meshes, for a transition that takes the house apart (transitions/paper.ts). */
  get parts(): MovingPart[] {
    const of = (group: Object3D | undefined, phase: MovingPart["phase"]): MovingPart[] =>
      (group?.children ?? []).map((node) => ({ node, storey: node.userData.storey as number, phase }));
    return [...of(this.trim, "shell"), ...of(this.decor, "furnish"), ...of(this.life?.group, "furnish")];
  }

  /** What stands round the house or hangs in it, which shows once the house stands. */
  get setting(): Object3D[] {
    const { trees, context, reveals, ornaments, near, street, city, festive, beams, lights, leaves } = this;
    const objects = [city?.group, trees?.group, context?.group, reveals, ornaments, near?.group, street?.group, festive.group, beams, leaves?.group];
    return [...objects, ...lights.spills.map((spill) => spill.mesh), ...lights.lamps.map((lamp) => lamp.group)].filter(
      (object) => object !== undefined
    );
  }

  /** The casings and ornaments, whose pieces grow in their places. */
  get joinery(): InstancedMesh[] {
    return [...(this.reveals ? [this.reveals] : []), ...((this.ornaments?.children ?? []) as InstancedMesh[])];
  }

  /** What stays where it is when the house turns. */
  get fixed(): Object3D[] {
    const { sky, fill, key, ground, garden, near, trees, context, street, weather, leaves } = this;
    return [sky.mesh, fill, key, key.target, ground, garden?.group, near?.group, trees?.group, context?.group, street?.group, leaves?.group, weather.drops].filter(
      (object) => object !== undefined
    );
  }

  setSize(width: number, height: number): void {
    this.film?.setSize(width, height);
  }

  /** Takes the model down, its textures and materials kept for the next. */
  clear(): void {
    this.lights.clear();
    this.weather.clear();
    for (const { mesh } of this.buckets) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.buckets = [];
    this.moved = this.motion ?? this.moved;
    this.motion = undefined;
    this.furnitureMoving = false;
    this.leaves?.dispose();
    this.leaves = undefined;
    this.beams?.removeFromParent();
    this.beams?.geometry.dispose();
    for (const scenery of [this.life, this.street, this.garden, this.near, this.trees, this.context, this.decor, this.trim]) scenery?.dispose();
    this.ornaments?.removeFromParent();
    for (const mesh of (this.ornaments?.children ?? []) as InstancedMesh[]) {
      mesh.dispose();
      mesh.geometry.dispose();
      (mesh.material as ThreeMaterial).dispose();
    }
    if (this.reveals) {
      this.reveals.removeFromParent();
      this.reveals.dispose();
      this.reveals.geometry.dispose();
    }
    dropLamps(this.corridor);
    this.corridor = [];
    this.city?.dispose();
    this.city = undefined;
    this.life = this.street = this.garden = this.near = this.trees = this.context = undefined;
    this.decor = this.trim = this.ornaments = this.reveals = this.beams = undefined;
  }

  dispose(): void {
    clearTimeout(this.timer);
    document.removeEventListener("visibilitychange", this.wake);
    this.watcher?.disconnect();
    this.clear();
    this.film?.dispose();
    this.weather.dispose();
    this.festive.dispose();
    this.library.dispose();
    this.masks.dispose();
    this.sky.dispose();
    this.probe.dispose();
    this.key.dispose();
    this.fill.dispose();
    this.ground.geometry.dispose();
    this.ground.material.map?.dispose();
    this.ground.material.dispose();
    this.glow.map?.dispose();
    this.glow.dispose();
    this.beam.dispose();
  }
}
