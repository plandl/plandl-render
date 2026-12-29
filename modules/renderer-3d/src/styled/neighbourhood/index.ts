// The life of the streets round the model: people with dogs, cars, birds on the fence, and smoke from the chimneys of lit
// fireplaces.
import { Box3, Frustum, Group, Matrix4, Vector3 } from "three";
import type { Camera } from "three";
import type { Weather } from "../../weather.js";
import { disposeScenery } from "../trees.js";
import type { Scenery } from "../trees.js";
import type { StyledModel, StyledSolid } from "../types.js";
import { bird } from "./birds.js";
import { figures, softPatch } from "./figures.js";
import type { Actor } from "./figures.js";
import { plume } from "./smoke.js";
import type { Plume } from "./smoke.js";
import { streets } from "./street.js";
import type { Frontage, Street } from "./street.js";
import { traffic } from "./traffic.js";
import { walker } from "./walk.js";

/** A fireplace the viewer keeps: whether it is lit, and whether its storey is shown. */
export interface Hearth {
  solid: StyledSolid;
  lit: boolean;
  shown: boolean;
}

/** What the streets are drawn in. */
export interface StreetView {
  /** Whether they are in the picture at all: not in a cutaway. */
  outside: boolean;
  playing: boolean;
  /** How dark it is, 0 to 1. */
  dusk: number;
  /** Whether the sun is set by the day and the hour, which leaves the figures without shadows. */
  sun: boolean;
  /** `rain` and `storm` open the umbrellas. */
  weather: Weather;
}

export interface Neighbourhood extends Scenery {
  /** Moves the streets on to `now` (milliseconds) and says whether they want another frame. */
  update(camera: Camera, now: number, view: StreetView): boolean;
}

function centre(solid: StyledSolid): Vector3 {
  const p = new Vector3();
  for (const { x, y } of solid.footprint) {
    p.x += x;
    p.y += y;
  }
  p.divideScalar(solid.footprint.length * 1000);
  p.z = solid.top / 1000;
  return p;
}

interface Lane {
  group: Group;
  update(time: number, frustum: Frustum, view: StreetView): void;
}

function lane(street: Street, posts: readonly Vector3[]): Lane {
  const group = new Group();
  group.applyMatrix4(street.frame);
  const { half, left, right, frame, road } = street;
  const inverse = frame.clone().invert();
  const rig = figures(group);
  const shadow = softPatch(rig, 0.52);
  const actors: Actor[] = [];
  if (right - left > 7) {
    // The walkers keep to the stretch before the house, when there is enough of it.
    if (Math.min(right - 2, half + 10) - Math.max(left + 2, -half - 10) > 2)
      for (const sign of [1, -1]) actors.push(walker(rig, shadow, street, sign));
    if (road) {
      const beam = softPatch(rig, 0, true);
      for (const sign of [-1, 1]) actors.push(traffic(rig, shadow, beam, street, sign));
    }
  }
  const perches = posts
    .map((post) => post.clone().applyMatrix4(inverse))
    .filter((p) => Math.abs(p.y) < 0.03 && Math.abs(p.x) < half - 0.15 && p.x > left && p.x < right)
    .sort((a, b) => a.x - b.x);
  // Reserve disjoint stretches of fence. A gate leaf or terrace rail is
  // never a landing site, even when the gates are open.
  const mid = Math.floor(perches.length / 2);
  const routes = perches.length < 4 ? [perches] : [perches.slice(mid), perches.slice(0, mid)];
  for (const [i, route] of routes.entries()) {
    if (route.length < 2) continue;
    const a = route.at(i ? -1 : 0)!;
    const options = route.filter((p) => Math.abs(p.x - a.x) <= 8 && p !== a);
    const b = options.at(i ? 0 : -1);
    if (b) actors.push(bird(rig, a, b, i));
  }
  const pose = rig.finish();
  const bounds = new Box3(new Vector3(left, road ? -9 : -3, 0), new Vector3(right, 0.4, 4.5)).applyMatrix4(street.frame);
  return {
    group,
    update(time, frustum, { dusk, sun, weather }) {
      group.visible = actors.length > 0 && frustum.intersectsBox(bounds);
      if (!group.visible) return;
      for (const animate of actors) animate(time, dusk, weather);
      pose(sun);
    }
  };
}

/** The chimneys that have fireplaces, each with the smoke it gives when one of them is lit. */
function chimneys(model: StyledModel, fires: readonly Hearth[]): { smoke: Plume; fires: Hearth[] }[] {
  const building = (id: string): string => id.slice(0, id.lastIndexOf("/") + 1);
  const pots = model.solids
    .filter((s) => /(^|\/)chimney@\d+:pot$/.test(s.id))
    .map((s) => ({ point: centre(s), prefix: building(s.id), fires: [] as Hearth[] }));
  // A stack can serve several fireplaces, including on different floors.
  for (const fire of fires) {
    const p = fire.solid.fire?.light;
    if (!p) continue;
    let nearest: (typeof pots)[number] | undefined;
    let best = Infinity;
    for (const pot of pots) {
      if (building(fire.solid.id) !== pot.prefix) continue;
      const d = Math.hypot(p.x - pot.point.x * 1000, p.y - pot.point.y * 1000);
      if (d < best) {
        nearest = pot;
        best = d;
      }
    }
    nearest?.fires.push(fire);
  }
  return pots.filter((p) => p.fires.length).map(({ point, fires }, i) => ({ smoke: plume(point, i), fires }));
}

// One clock per model. A paused tab, hidden canvas or cutaway never causes
// a catch-up jump and we request no frames when the street is out of sight.
export function neighbourhood(plot: Frontage | undefined, model: StyledModel, fires: readonly Hearth[]): Neighbourhood {
  const group = new Group();
  const posts = model.solids.filter((s) => s.kind === "post" && s.id.startsWith("fence:")).map(centre);
  const plumes = chimneys(model, fires);
  const lanes = streets(plot).map((street) => lane(street, posts));
  for (const street of lanes) group.add(street.group);
  for (const { smoke } of plumes) group.add(smoke.mesh);
  const matrix = new Matrix4();
  const frustum = new Frustum();
  let last: number | undefined;
  let elapsed = 0;
  return {
    group,
    update(camera, now, view) {
      const { outside, playing, dusk } = view;
      group.visible = outside;
      if (outside && playing && last !== undefined) elapsed += Math.min(0.1, (now - last) / 1000);
      last = undefined;
      if (!outside || !group.children.length) return false;
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const street of lanes) street.update(elapsed, frustum, view);
      let active = lanes.some((street) => street.group.visible);
      for (const { smoke, fires } of plumes) {
        smoke.mesh.visible = fires.some((f) => f.lit && f.shown) && frustum.intersectsObject(smoke.mesh);
        if (!smoke.mesh.visible) continue;
        smoke.update(elapsed, dusk);
        active = true;
      }
      if (active && playing) last = now;
      return active && playing;
    },
    dispose: () => disposeScenery(group)
  };
}
