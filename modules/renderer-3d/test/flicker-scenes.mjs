// The faces of a plan's scene, as the viewer draws them in the plain look and in the styles, for flicker.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parsePlan, placementOptions, resolvePlan, resolveSource } from "@plandl/core";
import { planFinder } from "plandl/node";
import { DoubleSide, Group, Matrix4, Mesh, MeshStandardMaterial } from "three";
import { buildScene } from "@plandl/3d";
import { GROUND_REACH, groundGeometry } from "../dist/ground.js";
import { shaped } from "../dist/mesh.js";
import { drawSolid, PLANT_ROLES, SEE_THROUGH as PLAIN_CLEAR } from "../dist/plain.js";
import { SeasonUniforms } from "../dist/season-look.js";
import { bathroomModel } from "../dist/styled/bathroom.js";
import { boundary } from "../dist/styled/boundary.js";
import { PLANT_ROLES as STYLED_PLANTS, SEE_THROUGH as STYLED_CLEAR } from "../dist/styled/catalog.js";
import { elevations, exteriorWindows, reveals } from "../dist/styled/details.js";
import { diningDecor, diningModel } from "../dist/styled/dining.js";
import { roomDoorParts } from "../dist/styled/door-panels.js";
import { batches, houseNames } from "../dist/styled/geometry.js";
import { inhabited, isDrape } from "../dist/styled/inhabited/index.js";
import { interior } from "../dist/styled/interior.js";
import { landscape } from "../dist/styled/landscape.js";
import { fixture, layoutLights, lightingUniforms } from "../dist/styled/lighting.js";
import { ornaments } from "../dist/styled/ornaments.js";
import { showerDoorParts } from "../dist/styled/shower.js";
import { siteFeatures } from "../dist/styled/site-features.js";
import { sitePlan } from "../dist/styled/site-plan.js";
import { SkinLibrary } from "../dist/styled/skins.js";
import { surroundings } from "../dist/styled/surroundings.js";
import { ravines } from "../dist/styled/terrain.js";
import { vehicleDoorParts } from "../dist/styled/vehicles.js";
import { wardrobeParts } from "../dist/styled/wardrobe.js";
import { Faces } from "./flicker.mjs";

/** What shows less than this through a face that fades out, 0 to 1, is not seen to flicker. */
const FAINT = 0.05;

/** A canvas that draws nothing: the materials' textures are told apart, never looked at. */
function blankCanvas() {
  const context = new Proxy({}, { get: (_, name) => (width, height) => ({ addColorStop() {}, ...(name === "createImageData" ? { data: new Uint8ClampedArray(4 * width * height) } : {}) }), set: () => true });
  globalThis.document ??= { createElement: () => ({ getContext: () => context }) };
}

/** What a three.js material looks like, as text: two of one paint may lie in one plane. */
const paintOf = (material) => `${material.map ? material.map.uuid : ""}#${material.color?.getHexString() ?? material.uuid}/${material.roughness}/${material.metalness}/${material.opacity}`;

let library;
/** Each material of a style, as text that is the same for two that look the same. */
function paints(style) {
  blankCanvas();
  library ??= new SkinLibrary(new SeasonUniforms());
  library.style(style);
  return new Map([...library.materials].map(([key, material]) => [key, paintOf(material)]));
}

/** Adds the meshes of a group, each instance a thing of its own. */
function addGroup(faces, name, group, { storey = 0, ceiling = false, plants = () => false } = {}) {
  if (!group) return;
  group.updateMatrixWorld(true);
  const placed = new Matrix4(), instance = new Matrix4();
  group.traverse((mesh) => {
    if (!mesh.isMesh || mesh.isPoints) return;
    const { material, geometry } = mesh;
    if (!material.colorWrite || plants(mesh)) return;
    const position = geometry.getAttribute("position");
    const { index } = geometry;
    const count = index ? index.count : position.count;
    const owner = {
      look: `#${material.color?.getHexString() ?? "effect"}`,
      paint: paintOf(material),
      storey: mesh.userData.storey ?? mesh.parent?.userData.storey ?? storey,
      ceiling: mesh.userData.ceiling ?? ceiling,
      clear: material.depthWrite === false,
      offset: material.polygonOffset
    };
    for (let k = 0; k < (mesh.isInstancedMesh ? mesh.count : 1); k += 1) {
      placed.copy(mesh.matrixWorld);
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(k, instance);
        placed.multiply(instance);
      }
      const e = placed.elements;
      const flipped = placed.determinant() < 0;
      const corners = [];
      for (let j = 0; j < count; j += 1) {
        const at = flipped ? j - (j % 3) + [0, 2, 1][j % 3] : j;
        const i = index ? index.getX(at) : at;
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        corners.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      }
      const id = `${name}:${mesh.name || mesh.id}${mesh.isInstancedMesh ? `#${k}` : ""}`;
      const colours = material.vertexColors && geometry.getAttribute("color");
      const own = new Map();
      for (let j = 0; j < count; j += 3) {
        // A mesh coloured corner by corner is a thing of each colour.
        const i = colours ? (index ? index.getX(j) : j) : 0;
        // What fades out into the ground is not seen to flicker where it is all but clear.
        if (colours?.itemSize === 4 && material.transparent && [0, 1, 2].every((k) => colours.getW(index ? index.getX(j + k) : j + k) < FAINT)) continue;
        const colour = colours ? [colours.getX(i), colours.getY(i), colours.getZ(i)].map((v) => v.toFixed(2)).join(" ") : "";
        let one = own.get(colour);
        if (!one) own.set(colour, (one = { ...owner, id, body: id, look: `${owner.look}${colour && ` ${colour}`}`, paint: `${owner.paint} ${colour}` }));
        const at = j * 3;
        faces.add(corners, one, at, at + 9);
        if (material.side === DoubleSide) faces.add([...corners.slice(at, at + 3), ...corners.slice(at + 6, at + 9), ...corners.slice(at + 3, at + 6)], one);
      }
    }
  });
}

/** The parts of a door that opens, shut and as it stands open. */
function addDoor(faces, solid, index, parts, owner, sinks) {
  const { hinge, slide } = solid;
  for (const [j, part] of parts.entries()) {
    const sink = { positions: [], normals: [] };
    shaped(part.footprint, part.bottom, part.top, part.form, sink, 0);
    const own = owner(solid, part, j);
    if (!hinge && !slide) {
      faces.add(sink.positions, { ...own, state: "shut" });
      continue;
    }
    faces.add(sink.positions, { ...own, state: "shut" });
    const open = [];
    const c = Math.cos(hinge?.angle ?? 0), s = Math.sin(hinge?.angle ?? 0);
    for (let i = 0; i < sink.positions.length; i += 3) {
      const [x, y, z] = sink.positions.slice(i, i + 3);
      if (hinge) {
        const px = hinge.pivot.x / 1000, py = hinge.pivot.y / 1000;
        open.push(px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c, z);
      } else open.push(x + slide.x / 1000, y + slide.y / 1000, z);
    }
    faces.add(open, { ...own, state: "open" });
  }
  if (hinge || slide) return;
  // A garage door hangs under its head while it is open.
  for (const [j, part] of solid.open.entries()) {
    const sink = { positions: [], normals: [] };
    shaped(part.footprint, part.bottom, part.top, part.form, sink, 0);
    faces.add(sink.positions, { ...owner(solid, part, `open ${j}`), state: "open" });
  }
}

const moves = (solid) => solid.open && solid.parts && solid.grip;

function addGround(faces, scene, holes) {
  const { min, max } = scene.bounds;
  const centre = { x: (min.x + max.x) / 2000, y: (min.y + max.y) / 2000 };
  const geometry = groundGeometry(holes, centre).toNonIndexed().getAttribute("position").array;
  const positions = Array.from(geometry, (v, i) => (i % 3 === 2 ? scene.ground / 1000 - 0.002 : v * 2 * GROUND_REACH + (i % 3 === 0 ? centre.x : centre.y)));
  faces.add(positions, { id: "ground", look: "ground", paint: "ground", storey: 0, ceiling: false, body: "ground" });
}

/** The faces of a scene's solids in the plain look. */
export function plainFaces(scene, { ground = true } = {}) {
  const faces = new Faces();
  let index = 0;
  const owner = (solid, part, j, material = part.material) => ({
    id: solid.id, part: j, look: material, paint: material, storey: solid.storey, ceiling: solid.ceiling === true,
    clear: PLAIN_CLEAR.has(material), plant: PLANT_ROLES[material] !== undefined || material === "evergreen", solid, body: part ?? `${index}/${j}`
  });
  scene.solids.forEach((solid, at) => {
    index = at;
    if (moves(solid)) {
      addDoor(faces, solid, index, solid.parts, owner);
      return;
    }
    const pieces = solid.parts ? solid.parts.map((part, j) => [{ ...solid, parts: [part] }, j]) : [[solid, undefined]];
    for (const [piece, j] of pieces) {
      const sinks = new Map();
      drawSolid(piece, index, (material) => {
        let sink = sinks.get(material);
        if (!sink) sinks.set(material, (sink = { positions: [], normals: [], material }));
        return sink;
      });
      for (const [material, { positions }] of sinks) faces.add(positions, owner(solid, undefined, j, material));
    }
  });
  if (ground) addGround(faces, scene, scene.groundHoles);
  return faces;
}

/** The faces of solids as a style draws them. */
function styledSolids(faces, model, style, houses, entrances = []) {
  const paint = paints(style);
  const owner = (solid, part, j, material = part.material) => ({
    id: solid.id, part: j, look: material, paint: paint.get(material), storey: solid.storey, ceiling: solid.ceiling === true,
    clear: STYLED_CLEAR.has(material), plant: STYLED_PLANTS[material] !== undefined || material === "evergreen", solid, body: part ?? solid
  });
  for (const batch of batches(model, style, houses)) {
    batch.pieces.forEach(({ solid, part, start }, i) => {
      const end = batch.pieces[i + 1]?.start ?? batch.positions.length;
      faces.add(batch.positions, { ...owner(solid, undefined, part?.material ? describePart(solid, part) : undefined, batch.material), body: part ?? solid }, start, end);
    });
  }
  model.solids.forEach((solid, index) => {
    if (!moves(solid)) return;
    const parts = solid.wardrobe ? wardrobeParts(solid, style) : solid.showerDoor ? showerDoorParts(solid, style) : solid.material === "car" ? vehicleDoorParts(solid, style) : roomDoorParts(solid, style, entrances);
    addDoor(faces, solid, index, parts, owner);
  });
}

/** Where a part stands on its solid, to find it by. */
function describePart(solid, part) {
  return part.bottom === undefined ? undefined : `${Math.round((part.bottom - solid.bottom) * 10) / 10}–${Math.round((part.top - solid.bottom) * 10) / 10}`;
}

export function styledPieces(solids, style) {
  const faces = new Faces();
  styledSolids(faces, { solids }, style, new Set());
  return faces;
}

/** A plan and its scene: of a file, with the plans of its buildings beside it, or of a plan's JSON. */
export async function resolved(source) {
  let plan;
  if (typeof source === "string") {
    const { document, diagnostics } = parsePlan(readFileSync(source, "utf8"));
    const finder = await planFinder(source, document, { offline: true });
    plan = resolvePlan(document, diagnostics, finder && placementOptions(finder));
  } else plan = resolveSource(JSON.stringify(source)).plan;
  assert.deepEqual(plan.diagnostics.filter(({ severity }) => severity === "error"), []);
  return { plan, scene: buildScene(plan) };
}

/** The faces of a whole scene in a style: the house, its trim, what hangs on its walls, and the garden and the land round it. */
export function styledFaces({ plan: raw, scene }, style) {
  const faces = new Faces();
  const plan = sitePlan(raw, scene);
  const model = siteFeatures(diningModel(bathroomModel(boundary(scene, plan), plan), plan), plan);
  const houses = houseNames(plan);
  blankCanvas();
  styledSolids(faces, { ...model, solids: model.solids.filter((solid) => !isDrape(solid)) }, style, houses, model.entrances);
  const lighting = lightingUniforms();
  addGroup(faces, "trim", interior(plan, model, style, lighting));
  addGroup(faces, "decor", diningDecor(style, lighting, model.decor ?? [], model.artwork ?? []));
  for (const light of layoutLights(plan, model)) {
    const lamp = new Group();
    lamp.position.copy(light.point);
    const { shade, trim } = fixture(light, style);
    lamp.add(new Mesh(shade, new MeshStandardMaterial({ color: "white" })), new Mesh(trim, new MeshStandardMaterial({ color: "black" })));
    addGroup(faces, "lamp", lamp, { storey: light.storey, ceiling: light.type !== "BEDSIDE" });
  }
  const elevation = elevations(plan, model);
  const windows = exteriorWindows(plan, model);
  const top = model.storeys.length - 1;
  addGroup(faces, "ornament", ornaments(windows, style, elevation), { storey: top, ceiling: true });
  const casing = reveals(windows, library.get("frame"));
  addGroup(faces, "casing", casing, { storey: top, ceiling: true });
  const life = inhabited(plan, model, lighting);
  life.style(style);
  life.group.traverse((mesh) => { if (["modern", "art-deco", "country"].includes(mesh.name) && mesh.name !== style) mesh.clear(); });
  addGroup(faces, "life", life.group);
  const context = surroundings(plan, style, model);
  addGroup(faces, "land", context.group, { plants: (mesh) => mesh.parent !== context.group });
  if (plan.plot || !plan.plans?.length) {
    const garden = landscape({ model, plan, snowDepth: { value: 0 }, elevation });
    addGroup(faces, "garden", garden.group, { ceiling: !plan.plot, storey: top, plants: (mesh) => mesh.geometry.type !== "BoxGeometry" });
  }
  addGround(faces, model, [...(model.groundHoles ?? []), ...ravines(plan.plot)]);
  return faces;
}
