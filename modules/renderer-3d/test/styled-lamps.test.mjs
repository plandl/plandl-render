// node --test modules/renderer-3d/test/*.test.mjs (after npm run build): the lamps of a styled house, and where the walls
// let their light go.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MeshStandardMaterial, ShaderLib, Vector3, Vector4 } from "three";
import { fixture, layoutLights, lightingUniforms, lightMaterials } from "../dist/styled/lighting.js";
import { SPILL, wallShadows } from "../dist/styled/wall-shadow.js";
import { finite, styledSite } from "./styled-plot.mjs";
import { example, STYLES } from "./styled.mjs";

/** A lamp in the middle of a room 4m square, whose right wall runs along x = 4m. */
const lamp = { point: new Vector3(2, 2, 2.1), bounds: new Vector4(0, 4, 0, 4), storey: 0, floor: 0 };
const wall = (from, to) => ({
  kind: "wall",
  storey: 0,
  bottom: 0,
  top: 2600,
  footprint: [
    { x: 3940, y: from },
    { x: 4060, y: from },
    { x: 4060, y: to },
    { x: 3940, y: to }
  ]
});

/** How lit and how close to a wall the picture has a spot, metres, 0 to 255 each. */
function sample(texture, x, y, tile = 0) {
  const { data, width } = texture.image;
  const size = width / 8;
  const pixel = (at) => Math.floor(((at + SPILL) * size) / (4 + SPILL * 2));
  const i = 2 * (pixel(x) + size * tile + pixel(y) * width);
  return [data[i], data[i + 1]];
}

test("a lamp's light falls through an open doorway, and stops at the wall and a shut door", () => {
  const model = { solids: [wall(0, 1500), wall(2500, 4000), { ...wall(1500, 2500), bottom: 2000 }] };
  const door = { solid: { ...wall(1500, 2500), kind: "door" }, openness: 1 };
  const texture = wallShadows(model, [lamp, { ...lamp, storey: 1, floor: 3 }], [door]);
  assert.equal(sample(texture, 5, 2)[0], 255);
  assert.equal(sample(texture, 5, 1)[0], 0);
  // The lamp upstairs has no walls here.
  assert.equal(sample(texture, 5, 1, 1)[0], 255);
  // The shade is strongest right by the wall and fades into the room.
  assert.ok(sample(texture, 3.93, 1)[1] > sample(texture, 3.82, 1)[1]);
  assert.equal(sample(texture, 3.5, 1)[1], 0);
  const penumbra = sample(texture, 5, 1.25)[0];
  assert.ok(penumbra > 0 && penumbra < 255);
  const { version } = texture;
  texture.updateDoors();
  assert.equal(texture.version, version);
  door.openness = 0;
  texture.updateDoors();
  assert.ok(texture.version > version);
  assert.equal(sample(texture, 5, 2)[0], 0);
  assert.equal(sample(texture, 5, 2, 1)[0], 255);
  door.openness = 1;
  texture.updateDoors();
  assert.equal(sample(texture, 5, 2)[0], 255);
  texture.dispose();
});

test("a shut glass door lets the light through", () => {
  const door = { solid: { ...wall(1500, 2500), kind: "door", parts: [{ material: "pane" }] }, openness: 0 };
  const texture = wallShadows({ solids: [wall(0, 1500), wall(2500, 4000)] }, [lamp], [door]);
  assert.equal(sample(texture, 5, 2)[0], 255);
  texture.dispose();
});

test("a house's own walls keep most of its lamps' light in their rooms", () => {
  const { plan, model } = styledSite(example("three-bedroom-house"));
  const lamps = layoutLights(plan, model);
  const texture = wallShadows(model, lamps);
  const { data, width } = texture.image;
  const size = width / 8;
  for (const [i, { bounds, point, key }] of lamps.entries()) {
    const at = (x, y) => {
      const px = Math.floor(((x - bounds.x + SPILL) / (bounds.y - bounds.x + 2 * SPILL)) * size);
      const py = Math.floor(((y - bounds.z + SPILL) / (bounds.w - bounds.z + 2 * SPILL)) * size);
      return data[2 * ((i % 8) * size + px + (Math.floor(i / 8) * size + py) * width)];
    };
    assert.equal(at(point.x, point.y), 255, key);
    // Its room's far corners lie behind walls.
    assert.equal(at(bounds.x - 1.5, bounds.z - 1.5), 0, key);
  }
  texture.dispose();
});

test("the walls' and the furniture's shadows are read in the materials' own shader, and the corners darkened", () => {
  const material = new MeshStandardMaterial();
  const uniforms = lightingUniforms();
  lightMaterials([["floor", material]], uniforms);
  const shader = { ...ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.wallShadow, uniforms.wallShadow);
  assert.match(shader.fragmentShader, /texture2D\(wallShadow,/);
  assert.match(shader.fragmentShader, /texture2D\(floorShadow,/);
  assert.match(shader.fragmentShader, /float ceilingEdge=.*outsideRoom/, "a ceiling's shade stays in its own room");
  assert.match(shader.fragmentShader, /const float spill=1\.80;/);
  assert.match(shader.fragmentShader, /reflectedLight\.indirectDiffuse\*=1\.-cornerShade/);
  material.dispose();
});

test("each style has its own fittings, by a bed and under a slope too", () => {
  for (const type of ["BEDSIDE", "LIVING"]) {
    const shapes = new Set();
    for (const style of STYLES) {
      const drop = type === "BEDSIDE" ? 0 : 0.74;
      const { shade, trim } = fixture({ type, radius: 0.21, drop, slope: { dx: 0.42, dy: 0 } }, style);
      for (const geometry of [shade, trim]) {
        const { array } = geometry.getAttribute("position");
        assert.ok(array.length > 0);
        finite(array);
      }
      shapes.add(shade.getAttribute("position").array.join());
      trim.computeBoundingBox();
      // It reaches the ceiling and no further than the plate's own slope.
      if (type === "LIVING") assert.ok(Math.abs(trim.boundingBox.max.z - drop) < 0.04, style);
    }
    assert.equal(shapes.size, STYLES.length);
  }
});
