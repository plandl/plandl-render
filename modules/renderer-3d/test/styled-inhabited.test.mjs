// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the life inside a styled house, its curtains,
// television, coffee and cat.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera, PointLight, Vector3 } from "three";
import { fireSurface } from "../dist/styled/inhabited/effects.js";
import { inhabited, isDrape } from "../dist/styled/inhabited/index.js";
import { lightingUniforms } from "../dist/styled/lighting.js";
import { finite, styledSite } from "./styled-plot.mjs";
import { example, STYLES } from "./styled.mjs";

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
