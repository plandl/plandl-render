// Furniture of every kind under a stair's flight, its landing and an attic's roof, and how far what is drawn of it reaches
// through what is over it, for under-slopes.test.mjs and
// under-<where>-<n>.test.mjs, whose share of the sweep runs side by side.
import assert from "node:assert/strict";
import test from "node:test";
import { lowCeilings, undersideAt } from "@plandl/core/geometry";
import { buildScene } from "@plandl/3d";
import { drawSolid } from "../dist/plain.js";
import { bathroomModel } from "../dist/styled/bathroom.js";
import { diningDecor, diningModel } from "../dist/styled/dining.js";
import { furnitureParts } from "../dist/styled/furniture.js";
import { batches, partSinks } from "../dist/styled/geometry.js";
import { inhabited } from "../dist/styled/inhabited/index.js";
import { lightingUniforms } from "../dist/styled/lighting.js";
import { siteFeatures } from "../dist/styled/site-features.js";
import { sitePlan } from "../dist/styled/site-plan.js";
import { describe, flicker } from "./flicker.mjs";
import { pieces } from "./flicker-furniture.mjs";
import { blankCanvas, plainFaces, styledPieces } from "./flicker-scenes.mjs";
import { resolveAny } from "../../../test/plans.mjs";

const door = (between, rest = {}) => ({ between, width: 900, ...rest });
const upper = (stair) => ({ level: 1, height: 2700, "room:Landing": { type: "circulation", x: [1, 2], y: [0, 3] }, "room:Above": { type: "living", x: [0, 1], y: [2, 3] }, ...stair });
/** A house with a room `Under` of this type under something low, and these things in it. */
const HOUSES = {
  // A straight flight 3.2 m wide, 1.05 m up at the room's bottom wall and 2.7 m at its top one.
  flight: (type, room, height = 3000) => ({
    grid: { lines_x: [3200, 7000], lines_y: [2000, 4600, 7000] },
    "storey:Ground": {
      level: 0, height,
      "stair:Stair": { x: [0, 1], y: [0, 2], up: "top" },
      "room:Under": { type, x: [0, 1], y: [1, 2], ...room },
      "room:Hall": { type: "circulation", x: [1, 2], y: [0, 3] },
      "room:Back": { type: "living", x: [0, 1], y: [2, 3] },
      "door:Hall-Under": door(["Hall", "Under"], { at: "end" }),
      "door:outside-Hall": door(["outside", "Hall"])
    },
    "storey:Upper": upper()
  }),
  // The landing of a U stair, 4.2 m by 2 m and level.
  landing: (type, room, height = 3000) => ({
    grid: { lines_x: [4200, 8000], lines_y: [2600, 4600, 7000] },
    "storey:Ground": {
      level: 0, height,
      "stair:Stair": { x: [0, 1], y: [0, 2], up: "top", shape: "u", turn: "right" },
      "room:Under": { type, x: [0, 1], y: [1, 2], ...room },
      "room:Hall": { type: "circulation", x: [1, 2], y: [0, 3] },
      "room:Back": { type: "living", x: [0, 1], y: [2, 3] },
      "door:Hall-Under": door(["Hall", "Under"], { at: "end" }),
      "door:outside-Hall": door(["outside", "Hall"])
    },
    "storey:Upper": upper()
  }),
  // A room under a gable roof, 1.1 m up at its bottom and top walls.
  attic: (type, room) => ({
    grid: { lines_x: [4500, 7000], lines_y: [6000] },
    "storey:Ground": { level: 0, "room:Hall": { type: "circulation", x: [0, 1], y: [0, 1] }, "stair:Stair": { x: [1, 2], y: [0, 1], up: "top" } },
    "storey:Attic": { level: 1, height: 3000, roof: { type: "gable", pitch: 38, knee_wall: 1100 }, "room:Under": { type, x: [0, 1], y: [0, 1], ...room } }
  })
};

/** A plan's scene, and the scene as the styles draw it. */
export function scenes(house) {
  const { plan } = resolveAny(JSON.stringify({ version: "1.0", "plan:House": house }));
  const errors = plan.diagnostics.filter(({ severity }) => severity === "error");
  if (errors.length) return { errors };
  const scene = buildScene(plan);
  const site = sitePlan(plan, scene);
  return { plan, scene, site, model: siteFeatures(diningModel(bathroomModel(scene, site), site), site) };
}
export const houseUnder = (over, type, room, ...rest) => HOUSES[over](type, room, ...rest);

/** What is over the rooms: level or sloping planes, each over a convex outline, `height` up over a point, mm. */
export function ceilings(plan, scene) {
  const planes = [];
  for (const { part, box } of lowCeilings(plan)) {
    const along = part.toward === "LEFT" || part.toward === "RIGHT" ? "X" : "Y";
    const [low, high] = [box[`min${along}`], box[`max${along}`]];
    const stops = [low, ...(part.toward && part.span ? part.span.filter((at) => at > low + 1 && at < high - 1) : []), high].sort((a, b) => a - b);
    for (let k = 1; k < stops.length; k += 1) {
      const { minX, maxX, minY, maxY } = { ...box, [`min${along}`]: stops[k - 1], [`max${along}`]: stops[k] };
      const outline = [{ x: minX, y: minY }, { x: maxX, y: minY }, { x: maxX, y: maxY }, { x: minX, y: maxY }];
      const at = outline.map((point) => undersideAt(part, point));
      planes.push({ outline, height: ({ x, y }) => at[0] + ((at[1] - at[0]) * (x - minX)) / (maxX - minX) + ((at[3] - at[0]) * (y - minY)) / (maxY - minY) });
    }
  }
  for (const { positions } of scene.solids.filter(({ attic }) => attic).flatMap(({ surfaces }) => surfaces.filter(({ material }) => material === "soffit"))) {
    for (let k = 0; k < positions.length; k += 9) {
      const [a, b, c] = [0, 3, 6].map((i) => ({ x: positions[k + i], y: positions[k + i + 1], z: positions[k + i + 2] }));
      const det = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      if (Math.abs(det) < 2) continue;
      const outline = det > 0 ? [a, b, c] : [a, c, b];
      planes.push({ outline, height: ({ x, y }) => a.z + (((x - a.x) * (c.y - a.y) - (c.x - a.x) * (y - a.y)) * (b.z - a.z) + ((b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y)) * (c.z - a.z)) / det });
    }
  }
  return planes;
}

/** How far triangles reach over the planes, mm, and where: three values a corner, metres. */
export function reach(positions, planes) {
  let most = { over: -Infinity };
  for (let k = 0; k < positions.length; k += 9) {
    const triangle = [0, 3, 6].map((i) => ({ x: positions[k + i] * 1000, y: positions[k + i + 1] * 1000, z: positions[k + i + 2] * 1000 }));
    for (const { outline, height } of planes) {
      let piece = triangle;
      for (let i = 0; i < outline.length && piece.length; i += 1) {
        const p = outline[i], q = outline[(i + 1) % outline.length];
        const side = (v) => (q.x - p.x) * (v.y - p.y) - (q.y - p.y) * (v.x - p.x);
        piece = piece.flatMap((v, j) => {
          const w = piece[(j + 1) % piece.length];
          const [sv, sw] = [side(v), side(w)];
          const kept = sv >= 0 ? [v] : [];
          if (sv >= 0 === sw >= 0) return kept;
          const t = sv / (sv - sw);
          return [...kept, { x: v.x + (w.x - v.x) * t, y: v.y + (w.y - v.y) * t, z: v.z + (w.z - v.z) * t }];
        });
      }
      for (const point of piece) {
        const over = point.z - height(point);
        if (over > most.over) most = { over, at: point };
      }
    }
  }
  return most;
}

const moves = (solid) => solid.open && solid.parts && solid.grip;

/** A door's triangles as it stands open. */
function opened({ hinge, slide }, positions) {
  if (slide) return positions.map((v, i) => v + (i % 3 === 2 ? 0 : slide[i % 3 ? "y" : "x"] / 1000));
  if (!hinge) return [];
  return turned(positions, hinge.pivot, hinge.angle);
}

function turned(positions, { x, y }, angle) {
  const [cos, sin, px, py] = [Math.cos(angle), Math.sin(angle), x / 1000, y / 1000];
  return positions.map((v, i) => {
    if (i % 3 === 2) return v;
    const [dx, dy] = [positions[i - (i % 3)] - px, positions[i - (i % 3) + 1] - py];
    return i % 3 ? py + dx * sin + dy * cos : px + dx * cos - dy * sin;
  });
}

/** The triangles drawn of the furniture, by solid and material: the plain look's without a style. */
export function drawn({ scene, model, site }, style) {
  const pieces = [];
  const add = (name, positions) => void (positions.length && pieces.push({ name, positions }));
  // The glass of the mirrors, which every look has alike.
  for (const { start: p, end: q, bottom, top, mirror } of scene.mirrors) add(`${mirror} glass`, [p, bottom, q, bottom, q, top, p, bottom, q, top, p, top].reduce((all, v, i, list) => (i % 2 ? [...all, list[i - 1].x / 1000, list[i - 1].y / 1000, v / 1000] : all), []));
  if (!style) {
    scene.solids.forEach((solid, index) => {
      if (solid.kind !== "furniture") return;
      const sinks = new Map();
      drawSolid(solid, index, (material) => sinks.get(material) ?? sinks.set(material, { positions: [], normals: [], material }).get(material));
      for (const [material, { positions }] of sinks) {
        add(`${solid.id} ${material}`, positions);
        if (moves(solid)) add(`${solid.id} ${material}, open`, opened(solid, positions));
      }
    });
    return pieces;
  }
  const solids = model.solids.filter(({ kind }) => kind === "furniture");
  // A wall cabinet's fronts as they stand open.
  for (const [index, solid] of solids.entries()) {
    if (moves(solid) || !solid.parts) continue;
    for (const part of furnitureParts(solid, style)) {
      if (!part.cabinetDoor) continue;
      for (const [material, { positions }] of partSinks([part], index, 0, 0, 0)) add(`${solid.id} ${material}, open`, turned(positions, part.cabinetDoor.hinge, part.cabinetDoor.angle));
    }
  }
  for (const batch of batches({ ...model, solids }, style, new Set())) {
    batch.pieces.forEach(({ solid, start }, i) => add(`${solid.id} ${batch.material}`, batch.positions.slice(start, batch.pieces[i + 1]?.start)));
  }
  for (const [index, solid] of solids.entries()) {
    if (!moves(solid)) continue;
    const parts = furnitureParts(solid, style);
    for (const [material, { positions }] of partSinks(parts, index, 0, 0, 0)) {
      add(`${solid.id} ${material}`, positions);
      add(`${solid.id} ${material}, open`, opened(solid, positions));
    }
  }
  blankCanvas();
  const lighting = lightingUniforms();
  const group = (name, root) => {
    if (!root) return;
    root.updateMatrixWorld(true);
    root.traverse((mesh) => {
      if (!mesh.isMesh || mesh.isInstancedMesh || !mesh.material.colorWrite) return;
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      add(`${name} ${mesh.name || mesh.parent?.name}`, Array.from(geometry.applyMatrix4(mesh.matrixWorld).getAttribute("position").array));
    });
  };
  group("decor", diningDecor(style, lighting, model.decor ?? [], model.artwork ?? []));
  const life = inhabited(site, model, lighting);
  life.style(style);
  group("life", life.group);
  return pieces;
}

/** Where each kind is stood: along the slope, and with its back to the room's lower and its higher wall. */
const WALLS = { flight: { left: 2500, bottom: 3050, top: 3050 }, landing: { left: 1900, bottom: 4050, top: 4050 }, attic: { left: 5900, bottom: 4400, top: 4400 } };
/** The plan does not hold some pieces: one wider than the wall, or as deep as the room. */
const TOO_BIG = /OUTSIDE/;
const LOOKS = [undefined, "modern", "art-deco", "country"];
/** What may reach over what is over it, mm: less than a rounding. */
const LEAST = 0.5;
/** And a leaf that stands open: a wardrobe's is cut to the slope as it is shut, and its thickness turns a little higher. */
const OPEN = 5;

/** Tests, for share `part` of `parts` of them, that no piece of furniture reaches through what is over it or flickers where it is cut to it. */
export function sweep(over, part = 1, parts = 1) {
  const all = pieces().flatMap(([kind, way, type]) => Object.entries(WALLS[over]).filter(([, long]) => way.width <= long).map(([wall, long]) => {
    const start = wall === "left" && over === "attic" ? 200 : 100;
    const offset = way.corner === "start" ? 0 : way.corner === "end" ? long - way.width : Math.min(start, long - way.width);
    return { kind, type, wall, room: { [kind]: { wall, offset, ...way } } };
  })).filter((_, i) => i % parts === part - 1);
  const kinds = Map.groupBy(all, ({ kind }) => kind);
  for (const [kind, ways] of kinds) {
    test(`${kind}: under ${over === "attic" ? "an attic's roof" : `a stair's ${over}`} nothing of it reaches through, in any look`, () => {
      let stood = 0;
      for (const { type, wall, room } of ways) {
        const made = scenes(houseUnder(over, type, room));
        if (made.errors) {
          assert.match(made.errors[0].code, TOO_BIG, made.errors[0].message);
          continue;
        }
        stood += 1;
        const planes = ceilings(made.plan, made.scene);
        for (const style of LOOKS) {
          const where = `${JSON.stringify(room)}, ${style ?? "off"}`;
          for (const { name, positions } of drawn(made, style)) {
            const { over: by, at } = reach(positions, planes);
            assert.ok(by < (name.endsWith("open") ? OPEN : LEAST), `${where}: ${name} reaches ${Math.round(by)} mm through at ${Math.round(at?.x)},${Math.round(at?.y)},${Math.round(at?.z)}`);
          }
          const solids = (style ? made.model : made.scene).solids;
          if (!solids.some(({ whole, kind, id }) => whole && kind === "furniture" && !id.startsWith("wall:"))) continue;
          const faces = style ? styledPieces(solids, style) : plainFaces(made.scene, { ground: false });
          // The room's own door may open onto the piece: it stands where it is for the slope, not for the door.
          const found = flicker(faces).filter(({ a, b }) => [a, b].some(({ id }) => id.startsWith("furniture")) && ![a, b].some(({ id }) => id.startsWith("door")));
          assert.ok(found.length === 0, `${where}: ${found.length} pairs of faces flicker\n${found.slice(0, 8).map(describe).join("\n")}`);
        }
      }
      if (parts === 1) assert.ok(stood > 0, "none of it fits the room");
    });
  }
}
