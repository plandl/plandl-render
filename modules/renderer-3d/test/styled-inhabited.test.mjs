// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the life inside a styled house, its curtains,
// television, coffee and cat.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Box3, PerspectiveCamera, PointLight, Raycaster, Vector3 } from "three";
import { fireSurface } from "../dist/styled/inhabited/effects.js";
import { inhabited, isDrape } from "../dist/styled/inhabited/index.js";
import { lightingUniforms } from "../dist/styled/lighting.js";
import { finite, styledSite } from "./styled-plot.mjs";
import { example, STYLES } from "./styled.mjs";

const rectangle = (x, y, w, d) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + d },
  { x, y: y + d }
];

/** A camera a step away from an object, looking at it. */
function near({ position }) {
  const camera = new PerspectiveCamera(60, 1.5, 0.05, 100);
  camera.up.set(0, 0, 1);
  camera.position.copy(position).add(new Vector3(0.6, -1.4, 0.7));
  camera.lookAt(position);
  return camera;
}

test("a living room has a picture, coffee and a cat, the last two in the style's own design", () => {
  const { plan, model } = styledSite(example("courtyard-house"));
  const life = inhabited(plan, model, lightingUniforms());
  assert.deepEqual(life.group.children.map((child) => child.name).sort(), ["Coffee", "Sleeping cat", "Television"]);
  for (const style of STYLES) {
    life.style(style);
    for (const name of ["Sleeping cat", "Coffee"]) {
      const designs = life.group.getObjectByName(name).children.filter((child) => STYLES.includes(child.name));
      assert.equal(designs.length, 3);
      assert.deepEqual(
        designs.filter((child) => child.visible).map((child) => child.name),
        [style],
        name
      );
    }
  }
  life.group.traverse(({ geometry }) => {
    if (geometry) finite(geometry.getAttribute("position").array);
  });
  life.dispose();
});

test("only what the camera is near moves, and nothing does when the motion is off", () => {
  const { plan, model } = styledSite(example("courtyard-house"));
  const life = inhabited(plan, model);
  const cat = life.group.getObjectByName("Sleeping cat");
  const camera = near(cat);
  const breath = () => cat.getObjectByName("modern").children[0].scale.z;
  assert.equal(life.frame(camera, true, 0), true);
  const start = breath();
  assert.equal(life.frame(camera, true, 100), true);
  assert.notEqual(breath(), start);
  assert.equal(life.frame(camera, false, 200), false);
  camera.position.z += 60;
  assert.equal(life.frame(camera, true, 300), false);
  life.dispose();
});

test("curtains hang from their rods, stir below them and go with their storey", () => {
  const { plan, model } = styledSite(example("two-storey"));
  const drapes = model.solids.filter(isDrape);
  assert.ok(drapes.length > 0);
  const life = inhabited(plan, model);
  const curtains = life.group.children.filter((child) => child.name === "Curtain");
  assert.equal(curtains.length, drapes.length);
  const [curtain] = curtains;
  const [drape] = drapes;
  const position = curtain.geometry.getAttribute("position");
  const row = curtain.geometry.parameters.widthSegments + 1;
  const camera = near(curtain);
  life.frame(camera, true, 0);
  const before = position.array.slice();
  life.frame(camera, true, 100);
  // The top row stays pinned; the hem moves, and stays close to the length the curtain has in the plan.
  assert.deepEqual(position.array.slice(0, 3 * row), before.slice(0, 3 * row));
  assert.notDeepEqual(position.array.slice(-3 * row), before.slice(-3 * row));
  assert.ok(Math.abs(position.getZ(position.count - 1) + (drape.top - drape.bottom) / 1000) < 0.03);
  life.show(0);
  assert.deepEqual(
    curtains.map((child) => child.visible),
    drapes.map((solid) => solid.storey === 0)
  );
  life.show(1);
  assert.ok(curtains.every((child) => child.visible));
  life.dispose();
});

test("a fire fills its hearth, flickers with its logs and leaves the light near its power", () => {
  const { plan, model } = styledSite(example("fireplaces"));
  const solid = model.solids.find(({ fire }) => fire?.flames.length);
  const flames = fireSurface(solid.fire, solid.parts);
  finite(flames.position.toArray());
  const light = new PointLight();
  light.position.copy(flames.position);
  const life = inhabited(plan, model, undefined, [{ flames, light, power: 0.9 }]);
  life.frame(near(flames), true, 0);
  assert.equal(life.frame(near(flames), true, 100), true);
  assert.ok(light.intensity > 0.7 && light.intensity < 1.1);
  const seconds = flames.material.uniforms.seconds.value;
  assert.ok(Math.abs(seconds - 0.1 - flames.position.x) < 1e-9);
  assert.ok(flames.children.length > 0);
  for (const log of flames.children) assert.equal(log.material.uniforms.seconds.value, seconds);
  life.dispose();
});

/** Two open curtains on a rod 3m long from `x`, on the window written at line `line`. */
const pair = (x, line) =>
  [
    ["rod", 0, 3000],
    ["start", 0, 260],
    ["end", 2740, 260]
  ].map(([part, along, width]) => ({
    id: `curtains@${line}:${part}`,
    kind: "curtain",
    material: part === "rod" ? "dark" : "linen",
    storey: 0,
    bottom: 15,
    top: 2200,
    footprint: rectangle(x + along, 0, width, 150)
  }));

test("a click on either curtain draws its own pair across the whole rod", () => {
  const life = inhabited({ rooms: [], furniture: [] }, { solids: [...pair(0, 1), ...pair(4000, 2)] });
  life.group.updateMatrixWorld();
  const tap = (x) => life.pick(new Raycaster(new Vector3(x, 1, 1), new Vector3(0, -1, 0)));
  assert.equal(tap(0.8), undefined);
  assert.equal(tap(0.12).label, "Draw curtains");
  tap(0.12).click(true);
  const [start, end] = life.group.children.map((curtain) => new Box3().setFromObject(curtain, true));
  assert.ok(Math.abs(start.max.x - 1.5) < 0.001 && Math.abs(end.min.x - 1.5) < 0.001);
  assert.equal(tap(2.1).label, "Open curtains");
  assert.equal(tap(4.8), undefined);
  tap(2.1).click(true);
  assert.equal(tap(0.8), undefined);
  assert.equal(tap(2.1), undefined);
  life.show(-1);
  assert.equal(tap(0.12), undefined);
  life.dispose();
});

test("a click draws the curtains bit by bit, both alike, from however far away", () => {
  const life = inhabited({ rooms: [], furniture: [] }, { solids: pair(0, 1) });
  life.group.updateMatrixWorld();
  const camera = new PerspectiveCamera();
  camera.position.set(0, 80, 30);
  assert.equal(life.frame(camera, true, 0), false);
  life.pick(new Raycaster(new Vector3(0.12, 1, 1), new Vector3(0, -1, 0))).click(false);
  // The open cloth stirs in the wind, by a few centimetres.
  const width = () => {
    const [start, end] = life.group.children.map((curtain) => new Box3().setFromObject(curtain, true).getSize(new Vector3()).x);
    assert.ok(Math.abs(start - end) < 0.1);
    return start;
  };
  let last = width();
  let frames = 0;
  for (let now = 100; life.frame(camera, true, now); now += 100) {
    assert.ok(width() > last);
    last = width();
    assert.ok(++frames < 40);
  }
  assert.ok(frames > 5);
  assert.ok(Math.abs(last - 1.5) < 0.002);
  life.dispose();
});

/** The courtyard house's life, and a click on one of its things from in front of it and above. */
function household(state) {
  const { plan, model } = styledSite(example("courtyard-house"));
  const life = inhabited(plan, model, undefined, [], state);
  life.group.updateMatrixWorld();
  const tap = (name) => {
    const thing = life.group.getObjectByName(name);
    const target = new Box3().setFromObject(thing, true).getCenter(new Vector3());
    const from =
      name === "Television" ? target.clone().add(new Vector3(0, 0, 1).applyQuaternion(thing.quaternion)) : target.clone().setZ(target.z + 1);
    return life.pick(new Raycaster(from, target.sub(from).normalize()));
  };
  return { life, tap };
}

test("a television is dark until it is switched on, and stays on from one style to the next", () => {
  const state = new Map();
  const { life, tap } = household(state);
  const set = life.group.getObjectByName("Television");
  const light = set.getObjectByName("Standby");
  assert.equal(set.material.uniforms.power.value, 0);
  assert.ok(light.visible);
  // Dark, it asks for no frames.
  const camera = near(set);
  camera.position.copy(set.position).add(new Vector3(0, 0, 0.7).applyQuaternion(set.quaternion));
  camera.lookAt(set.position);
  assert.equal(tap("Television").label, "Turn TV on");
  tap("Television").click(false);
  assert.equal(set.material.uniforms.power.value, 1);
  assert.ok(!light.visible);
  assert.equal(life.frame(camera, true, 0), true);
  life.style("art-deco");
  assert.equal(set.material.uniforms.power.value, 1);
  life.dispose();
  const again = household(state);
  assert.equal(again.life.group.getObjectByName("Television").material.uniforms.power.value, 1);
  assert.equal(again.tap("Television").label, "Turn TV off");
  again.tap("Television").click(true);
  assert.equal(again.life.group.getObjectByName("Television").material.uniforms.power.value, 0);
  again.life.dispose();
});

test("a petted cat looks up for a while; for a reader who asks for reduced motion, until the next click", () => {
  const { life, tap } = household();
  const cat = life.group.getObjectByName("Sleeping cat");
  const head = cat.getObjectByName("modern").children.reduce((a, b) => (b.rotation.z > a.rotation.z ? b : a));
  const asleep = head.rotation.z;
  const camera = near(cat);
  life.frame(camera, true, 0);
  assert.equal(tap("Sleeping cat").label, "Pet the cat");
  tap("Sleeping cat").click(false);
  assert.equal(head.rotation.z, asleep);
  for (let now = 100; now <= 1500; now += 100) life.frame(camera, true, now);
  assert.ok(head.rotation.z > asleep + 0.6);
  for (let now = 1600; now <= 4000; now += 100) life.frame(camera, true, now);
  assert.ok(Math.abs(head.rotation.z - asleep) < 1e-6);
  tap("Sleeping cat").click(true);
  assert.ok(Math.abs(head.rotation.z - asleep - 0.66) < 1e-6);
  tap("Sleeping cat").click(true);
  assert.ok(Math.abs(head.rotation.z - asleep) < 1e-6);
  life.dispose();
});

test("a cup turns half round on its saucer, and back", () => {
  for (const style of STYLES) {
    const { life, tap } = household();
    life.style(style);
    const design = life.group.getObjectByName("Coffee").getObjectByName(style);
    const cup = design.children.find((child) => child.isGroup);
    const saucer = design.children.filter((child) => child !== cup && !child.material.transparent);
    assert.equal(saucer.length, style === "art-deco" ? 3 : 1);
    assert.equal(tap("Coffee").label, "Turn the cup");
    tap("Coffee").click(true);
    assert.equal(cup.rotation.z, Math.PI);
    assert.equal(tap("Coffee").label, "Turn the cup back");
    tap("Coffee").click(true);
    assert.equal(cup.rotation.z, 0);
    life.dispose();
  }
});
