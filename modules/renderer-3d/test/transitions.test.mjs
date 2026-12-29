// node --test modules/renderer-3d/test/*.test.mjs (after npm run build) — the animated transitions leave everything
// exactly as it was, so that what one ends in is what drawing it directly gives.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3
} from "three";
import { buildScene, WalkWorld } from "@plandl/3d";
import { arc, walkEntry } from "../dist/course.js";
import { batches } from "../dist/styled/geometry.js";
import { overPaper, paperCamera, PaperHouse, phaseAt, planLift } from "../dist/transitions/paper.js";
import { RoofChange } from "../dist/transitions/roof.js";
import { TurningHouse } from "../dist/transitions/turn.js";
import { example, styledScene } from "./styled.mjs";
import { resolveAny } from "../../../test/plans.mjs";

/** Everything of a scene that is drawn, as text: what hangs where, how it is placed, and its points. */
function drawn(scene) {
  scene.updateMatrixWorld(true);
  const all = [];
  scene.traverse((node) => {
    const { geometry } = node;
    all.push([
      node.name,
      node.parent?.name,
      node.visible,
      node.matrixWorld.toArray(),
      node.instanceMatrix ? [...node.instanceMatrix.array] : null,
      geometry ? [geometry.uuid, [...geometry.getAttribute("position").array]] : null,
      node.material?.uuid,
      node.frustumCulled
    ]);
  });
  // The scene lists its children in the order they were last put in it, which changes nothing.
  return all.sort((a, b) => a[0].localeCompare(b[0]));
}

const named = (node, name) => Object.assign(node, { name });

/** A plan's model in a style as meshes, as the viewer has them. */
function house(name, style = "modern") {
  const { scene: model, solids } = styledScene(example(name));
  const material = new MeshBasicMaterial();
  const scene = named(new Scene(), "scene");
  const buckets = batches({ ...model, solids }, style, new Set()).map((batch, index) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(batch.positions), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(batch.normals), 3));
    const mesh = named(new Mesh(geometry, material), `bucket ${index}`);
    mesh.visible = !batch.ceiling;
    scene.add(mesh);
    return { ...batch, mesh };
  });
  return { model: { ...model, solids }, scene, buckets };
}

test("a house laid down to its drawing and stood up again is as it was", () => {
  const { model, scene, buckets } = house("two-storey");
  const box = new BoxGeometry(),
    material = new MeshBasicMaterial();
  const garden = named(new Group(), "garden"),
    hidden = named(new Group(), "hidden"),
    joinery = named(new InstancedMesh(box, material, 2), "joinery");
  hidden.visible = false;
  garden.scale.z = 0.7;
  joinery.setMatrixAt(0, new Matrix4().makeScale(0.3, 0.7, 1.1).setPosition(1, 2, 3));
  joinery.setMatrixAt(1, new Matrix4().makeRotationZ(0.37).setPosition(-4, 0.1, 5));
  scene.add(garden, hidden, joinery);
  const before = drawn(scene);
  const parts = buckets.map(({ mesh, storey, phase }) => ({ node: mesh, storey, phase }));
  const paper = new PaperHouse(
    { scene, model, parts, setting: [hidden], garden, joinery: [joinery] },
    {
      at: new Map([
        [0, { x: -8, y: 0 }],
        [1, { x: 8, y: 0 }]
      ]),
      span: 20
    }
  );
  for (const t of [0, 0.1, 0.3, 0.55, 0.8, 0.97]) {
    paper.pose(t);
    assert.notDeepEqual(drawn(scene), before);
    assert.equal(hidden.visible, false, "what was hidden stays so");
  }
  // Up to the end it comes to where the house stands by itself, without a jump at the last frame.
  paper.pose(1);
  scene.updateMatrixWorld(true);
  for (const { mesh } of buckets)
    mesh.matrixWorld.toArray().forEach((value, i) => assert.ok(Math.abs(value - (i % 5 === 0 ? 1 : 0)) < 1e-9, mesh.name));
  paper.restore();
  assert.deepEqual(drawn(scene), before);
});

test("on paper each storey lies where it is drawn, and all have come up by the end", () => {
  const { model, scene, buckets } = house("two-storey");
  const parts = buckets.map(({ mesh, storey, phase }) => ({ node: mesh, storey, phase }));
  const paper = new PaperHouse(
    { scene, model, parts, setting: [], joinery: [] },
    {
      at: new Map([
        [0, { x: -8, y: 1 }],
        [1, { x: 8, y: 1 }]
      ]),
      span: 20
    }
  );
  paper.pose(0.25);
  scene.updateMatrixWorld(true);
  for (const { mesh, storey, phase } of buckets.filter((bucket) => bucket.phase === "shell")) {
    const at = new Vector3().setFromMatrixPosition(mesh.matrixWorld);
    assert.deepEqual([at.x, at.y], [storey ? 8 : -8, 1], `${mesh.name} ${phase}`);
    assert.ok(at.z < 0.001, "and on the ground");
  }
  for (const phase of ["base", "furnish", "roof", "shell"])
    for (const storey of [-1, 0, 1, 2, 9]) assert.deepEqual([phaseAt(0, phase, storey), phaseAt(1, phase, storey)], [0, 1]);
  paper.restore();
});

test("the camera goes from straight over the sheet to where it was", () => {
  const camera = new PerspectiveCamera(40, 1.5),
    target = new Vector3(4, 5, 1.5),
    layout = { at: new Map([[0, { x: 3, y: -2 }]]), span: 20 };
  camera.position.set(-9, -14, 12);
  camera.lookAt(target);
  const from = camera.position.clone(),
    facing = camera.quaternion.clone();
  const at = paperCamera(camera, target, new Vector3(5, 4, 0), layout);
  at(0);
  assert.ok(Math.hypot(camera.position.x - 5, camera.position.y - 4) < 1e-4);
  assert.ok(Math.abs(2 * camera.position.z * Math.tan((20 * Math.PI) / 180) - 20) < 1e-6, "as large as it is drawn");
  at(1);
  assert.ok(camera.position.distanceTo(from) < 1e-4);
  assert.ok(camera.quaternion.angleTo(facing) < 1e-3);
  const over = overPaper(new Vector3(5, 4, 0), 3, 0, 40, layout);
  assert.deepEqual(over.target.toArray(), [2, 6, 3]);
  const eyes = { position: new Vector3(1, 1, 1.6), quaternion: facing.clone(), fov: 60 };
  const lift = planLift(eyes, over);
  assert.ok(lift(0).position.distanceTo(eyes.position) < 1e-9 && lift(0).quaternion.angleTo(eyes.quaternion) < 1e-6);
  assert.ok(lift(1).position.distanceTo(over.position) < 1e-9 && lift(1).quaternion.angleTo(new Quaternion()) < 1e-6 && lift(1).fov === 40);
});

test("a gutter comes down in one piece with its slope, and the pipes grow once the slopes are down", () => {
  const { model, buckets } = house("two-storey", "country");
  const pieces = buckets.flatMap(({ mesh, pieces }) =>
    pieces.flatMap(({ part, start }, i) => (part?.rainwater ? [{ mesh, part, start, end: pieces[i + 1]?.start }] : []))
  );
  const pipes = pieces.filter(({ part }) => part.downpipe);
  const gutters = pieces.filter(({ part }) => !part.downpipe && part.ridge === undefined);
  assert.ok(pipes.length > 0 && gutters.length > 0);
  const corners = ({ mesh, start, end }) => {
    const values = mesh.geometry.getAttribute("position").array.slice(start, end);
    return Array.from({ length: values.length / 3 }, (_, i) => new Vector3().fromArray(values, i * 3));
  };
  const lengths = (points) => points.slice(1).map((point, i) => point.distanceTo(points[i]));
  const rest = new Map(gutters.map((piece) => [piece, corners(piece)]));
  const roof = new RoofChange({ model, buckets, surface: () => new MeshBasicMaterial() }, true, 9, 0, 1000);
  roof.draw(0, () => {});
  roof.draw(600, () => {
    for (const pipe of pipes)
      assert.ok(
        corners(pipe).every((point) => point.length() === 0),
        "no pipe yet"
      );
    for (const [gutter, before] of rest) {
      const now = corners(gutter);
      assert.ok(
        now.some((point, i) => point.distanceTo(before[i]) > 0.05),
        "the gutter is on its way"
      );
      const was = lengths(before);
      const scale = lengths(now)[0] / was[0];
      lengths(now).forEach((length, i) => assert.ok(Math.abs(length - was[i] * scale) < 1e-3));
    }
  });
  roof.draw(990, () => {
    for (const pipe of pipes) assert.ok(corners(pipe).some((point) => point.length() > 0));
  });
  roof.dispose();
});

test("a roof going on or off never changes the model, and a change of mind goes on from there", () => {
  for (const name of ["two-storey", "three-bedroom-house"]) {
    const { model, scene, buckets } = house(name);
    const before = drawn(scene);
    const roof = { model, buckets, surface: () => new MeshBasicMaterial() };
    const on = new RoofChange(roof, true, 9, 0, 1000);
    let last;
    let frames = 0;
    const draw = () => {
      frames += 1;
      const now = drawn(scene);
      assert.notDeepEqual(now, last);
      last = now;
    };
    for (const now of [100, 350, 600]) assert.equal(on.draw(now, draw), true);
    assert.equal(frames, 3);
    assert.equal(on.closed, 0.5);
    on.dispose();
    assert.deepEqual(drawn(scene), before, name);
    const off = new RoofChange(roof, false, 9, on.closed, 1000);
    assert.equal(
      off.draw(0, () => {}),
      true
    );
    assert.equal(off.closed, 0.5);
    assert.equal(
      off.draw(500, () => assert.fail("it is off by then")),
      false
    );
    off.dispose();
    assert.deepEqual(drawn(scene), before, name);
  }
});

test("a roof that is nearly on lies where the finished one does", () => {
  const { model, scene, buckets } = house("two-storey");
  const roofs = buckets.filter((bucket) => bucket.phase === "roof" && bucket.ceiling);
  assert.ok(roofs.length > 0);
  const rest = roofs.map(({ mesh }) => [...mesh.geometry.getAttribute("position").array]);
  const change = new RoofChange({ model, buckets, surface: () => new MeshBasicMaterial() }, true, 9, 0, 1000);
  change.draw(0, () => {});
  change.draw(999.99, () => {
    scene.updateMatrixWorld(true);
    roofs.forEach(({ mesh }, n) => {
      const { array } = mesh.geometry.getAttribute("position");
      const point = new Vector3();
      for (let i = 0; i < array.length; i += 3) {
        // A flat ceiling under slopes stays folded away, out of sight, until they are down.
        if (array[i] === 0 && array[i + 1] === 0 && array[i + 2] === 0) continue;
        point.set(array[i], array[i + 1], array[i + 2]).applyMatrix4(mesh.matrixWorld);
        assert.ok(point.distanceTo(new Vector3(...rest[n].slice(i, i + 3))) < 0.02, `${mesh.name} ${i}`);
      }
    });
  });
  change.dispose();
});

test("a house that turned is put back as it stood, and the ground never turns", () => {
  const { scene } = house("two-storey");
  const ground = named(new Group(), "ground");
  scene.add(ground);
  const before = drawn(scene);
  for (const turn of ["rotate", "mirror"]) {
    const turning = new TurningHouse(scene, new Set([ground]), 5, 4);
    turning.pose(turn, 1);
    scene.updateMatrixWorld(true);
    const at = new Vector3(7, 4, 2).applyMatrix4(scene.getObjectByName("bucket 0").matrixWorld);
    // East of the middle is south of it after a quarter turn clockwise, and west of it mirrored.
    assert.ok(at.distanceTo(turn === "rotate" ? new Vector3(5, 2, 2) : new Vector3(3, 4, 2)) < 1e-9);
    assert.equal(ground.parent, scene);
    turning.restore();
    assert.deepEqual(drawn(scene), before);
  }
});

test("the camera's way round a house starts and ends at its views, and goes over the roof when it turns far", () => {
  const from = new Vector3(-10, -10, 3),
    to = new Vector3(10, 10, 4),
    focus = new Vector3(0, 0, 1);
  const way = arc(from, to, focus, 8);
  assert.ok(way(0).distanceTo(from) < 1e-9 && way(1).distanceTo(to) < 1e-9);
  assert.ok(way(0.5).z > 10);
  for (let t = 0; t <= 1; t += 0.05) assert.ok(Math.hypot(way(t).x, way(t).y) > 14, "round the house, not through it");
});

test("walking in starts outside and ends just inside the front door", () => {
  for (const name of ["three-bedroom-house", "two-storey", "sauna-pool-garage", "plot-and-garden"]) {
    const model = buildScene(resolveAny(example(name)).plan);
    const world = new WalkWorld(model);
    const start = walkEntry(model, world);
    assert.ok(start, name);
    assert.ok(world.outdoors(start.spot.x, start.spot.y, start.spot.z), name);
    if (!start.entry) continue;
    const end = world.move(start.spot, start.entry.x - start.spot.x, start.entry.y - start.spot.y);
    assert.ok(Math.hypot(end.x - start.entry.x, end.y - start.entry.y) < 1, `${name}: nothing in the way`);
  }
});
