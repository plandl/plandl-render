// The land past a plot's edges where nobody lives: a field, a wood's floor, and a cliff's ravine with the mountains behind
// it; and the ground of the corners between two edges. Each is one mesh coloured by its vertices, metres.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MathUtils, Mesh, MeshStandardMaterial } from "three";
import type { Point } from "@plandl/core";
import { anticlockwise, clipConvex, rectangle } from "@plandl/core/geometry";
import type { Season } from "../season.js";
import { alpine, rockMaterial } from "./alpine.js";
import type { Grid } from "./alpine.js";
import { fits, neighbourhoodLayout } from "./neighbourhood/layout.js";
import type { Land, LandEdge, Zone } from "./neighbourhood/layout.js";
import { edgeFrame } from "./plot-trees.js";
import type { TreeRoot } from "./types.js";

/** A piece of land, and its colours in a season. */
export interface Terrain {
  mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  season(season: Pick<Season, "snow" | "turn">): void;
}

/** The planted ground of a corner. */
export interface Corner extends Terrain {
  trees: TreeRoot[];
}

const { smoothstep, lerp } = MathUtils;

/** Smooth noise from 0 to 1, a unit from bump to bump, always the same at a point. */
function noise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const at = (i: number, j: number): number => {
    const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const row = (j: number): number => lerp(at(ix, j), at(ix + 1, j), smoothstep(x - ix, 0, 1));
  return lerp(row(iy), row(iy + 1), smoothstep(y - iy, 0, 1));
}

/** How much wider a ravine is `d` metres out than at the fence, at the end or the start of its edge, metres. */
function spread(d: number, zone: Zone, end: boolean): number {
  return ((Math.max(0, d - 3) / 36) * (end ? zone.right : zone.left)) / 1000;
}

/** The holes the ground needs for the ravines round a plot, mm. */
export function ravines(plot: Land | undefined): Point[][] {
  if (!plot) return [];
  return [...neighbourhoodLayout(plot).values()].flatMap((zone) => (zone.hole ? [zone.hole] : []));
}

// Blend the grass into the actual textured ground, including in autumn.
// The opaque ground still takes depth and shadows underneath the fringe.
function feather(mesh: Terrain["mesh"], alpha: readonly number[]): void {
  const color = mesh.geometry.getAttribute("color");
  const rgba = new BufferAttribute(new Float32Array(color.count * 4), 4);
  for (let i = 0; i < color.count; i++) rgba.setXYZW(i, color.getX(i), color.getY(i), color.getZ(i), alpha[i]!);
  mesh.geometry.setAttribute("color", rgba);
  mesh.material.transparent = true;
  mesh.material.depthWrite = false;
  mesh.material.forceSinglePass = true;
  mesh.renderOrder = -1;
}

/** A mesh as it is built: its vertices, their colours, how far they show where it is feathered, and its triangles. */
interface Sheet {
  positions: number[];
  colours: number[];
  alpha: number[];
  indices: number[];
}

function meshOf({ positions, colours, indices }: Sheet, doubled: boolean): Terrain["mesh"] {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 1, ...(doubled ? { side: DoubleSide } : {}) }));
  mesh.receiveShadow = true;
  return mesh;
}

/** Which way an edge runs, seen looking out over it: 1 to the right, -1 to the left. */
const towards = ({ inward, start, end }: LandEdge): number => Math.sign(inward.x * (end.y - start.y) - inward.y * (end.x - start.x));

/** Adds sheets to a mesh in an edge's own axes. */
function gridOn(edge: LandEdge, { positions, colours, indices }: Sheet): Grid {
  const { at } = edgeFrame(edge);
  const reversed = towards(edge) < 0;
  return (cols, rows, vertex) => {
    // A sheet of one row comes to a point: its top has a triangle to a cell, and no first vertex.
    const tip = rows === 1;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        if (tip && j === 1 && i === 0) continue;
        const [u, d, z, c] = vertex(i / cols, j / rows, i, j);
        const { x, y } = at(u, d);
        positions.push(x, y, z);
        colours.push(c.r, c.g, c.b);
        if (!i || !j) continue;
        const k = positions.length / 3 - 1;
        const a = k - cols - 2 + (tip ? 1 : 0);
        if (reversed) {
          indices.push(a, k, a + 1);
          if (!tip) indices.push(a, k - 1, k);
        } else {
          indices.push(a, a + 1, k);
          if (!tip) indices.push(a, k, k - 1);
        }
      }
    }
  };
}

/**
 * The land past an edge with a field, a forest or a cliff beyond it. `ground` is the height of the land round the model,
 * mm, and `trees` are those of a wood, whose leaves lie under them.
 */
export function terrain(edge: LandEdge, ground: number, plot: Land, trees: readonly TreeRoot[] = []): Terrain {
  const forest = edge.beyond === "FOREST";
  const cliff = edge.beyond === "CLIFF";
  const sheet: Sheet = { positions: [], colours: [], alpha: [], indices: [] };
  const zone = neighbourhoodLayout(plot).get(edge.index)!;
  const grid = gridOn(edge, sheet);
  const lawn = ground / 1000;
  if (forest || zone.clipped || (cliff && !zone.hole)) patchwork(edge, zone, lawn, trees, sheet);
  else if (cliff) ravine(edge, zone, lawn, grid);
  else meadow(edge, lawn, grid, sheet.alpha);
  if (zone.ridgeOffset !== undefined) alpine(grid, edge.length / 1000, noise, zone.ridgeOffset, towards(edge));
  const mesh = meshOf(sheet, true);
  if (!cliff) feather(mesh, sheet.alpha);
  mesh.name = cliff ? "alpine valley" : forest ? "woodland floor" : "meadow";
  const winter = cliff ? rockMaterial(mesh.material, edge, zone.ridgeOffset) : undefined;
  const { positions, colours } = sheet;
  const snowy = new Color(0xe5eaf3);
  const autumn = new Color(0xd9a452);
  let last: Pick<Season, "snow" | "turn"> | undefined;
  return {
    mesh,
    season(season) {
      if (last?.snow === season.snow && last.turn === season.turn) return;
      last = { snow: season.snow, turn: season.turn };
      if (winter) winter.value = season.snow;
      const attribute = mesh.geometry.getAttribute("color");
      const c = new Color();
      for (let i = 0; i < attribute.count; i++) {
        const z = positions[i * 3 + 2]!;
        c.fromArray(colours, i * 3);
        // The rock and the firs high up do not turn.
        if (z < 7) c.lerp(autumn, season.turn * (cliff ? 0.1 : 0.48));
        c.lerp(snowy, season.snow * (cliff ? 0.38 + 0.5 * smoothstep(z, 0, 16) : 0.92));
        attribute.setXYZ(i, c.r, c.g, c.b);
      }
      attribute.needsUpdate = true;
    }
  };
}

// Sample a regular grid only where this strip survives. A narrow
// recess gets exposed rock at grade, never a hole under another wing.
function patchwork(edge: LandEdge, zone: Zone, lawn: number, trees: readonly TreeRoot[], { positions, colours, alpha, indices }: Sheet): void {
  const { start, end, inward, length } = edge;
  const forest = edge.beyond === "FOREST";
  const cliff = edge.beyond === "CLIFF";
  const pitch = Math.max(100, Math.min(720, length / 3), Math.sqrt((length * zone.reach) / 4000));
  function vertex(p: Point): void {
    const x = p.x / 1000;
    const y = p.y / 1000;
    const n = noise(x * 0.28, y * 0.28);
    const tuft = noise(x * 1.7, y * 1.7);
    // How far out it is, from 0 to 1, and how far along the edge.
    const d = ((start.x - p.x) * inward.x + (start.y - p.y) * inward.y) / zone.reach;
    const along = ((p.x - start.x) * (end.x - start.x) + (p.y - start.y) * (end.y - start.y)) / length;
    const edgeFade = smoothstep(Math.min(along, length - along), 0, Math.min(2400, length * 0.24));
    if (forest) {
      // Use the planted crowns as a mask for the leaf litter. Glades
      // between groups of trees keep the underlying grass and its texture.
      let canopy = 0;
      for (const tree of trees) {
        const r2 = ((x - tree.x) ** 2 + (y - tree.y) ** 2) / tree.r ** 2;
        canopy = Math.max(canopy, 1 - smoothstep(r2, 0.13, 4.8 + n * 5));
      }
      const cover = canopy * (edgeFade * (1 - smoothstep(d, 0.54 + n * 0.22, 1)));
      const bank = (1 - smoothstep(d * zone.reach, 300, 4400)) * edgeFade;
      const moss = new Color(0x364d2b).lerp(new Color(0x84954d), n * 0.55 + tuft * 0.45);
      moss.lerp(new Color(0x60462c), canopy * smoothstep(tuft, 0.45, 1));
      positions.push(x, y, lerp(lawn + 0.012, -0.02, bank) + cover * (0.05 + n * 0.25 + tuft * 0.045));
      colours.push(moss.r, moss.g, moss.b);
      alpha.push(cover * (0.55 + 0.33 * tuft));
      return;
    }
    const weight = (1 - smoothstep(d, 0.45, 1)) * edgeFade;
    const color = new Color(cliff ? 0x666965 : 0x91a762).lerp(new Color(cliff ? 0xb3a591 : 0xd8c471), n * 0.65 + tuft * 0.31);
    positions.push(x, y, lerp(lawn - 0.08, -0.016 + (cliff ? 0.29 : 0.085) * n * tuft, weight));
    colours.push(color.r, color.g, color.b);
    alpha.push(weight * 0.78);
  }
  for (const piece of zone.pieces) {
    const xs = piece.map((p) => p.x);
    const ys = piece.map((p) => p.y);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    for (let x = Math.floor(Math.min(...xs) / pitch) * pitch; x < maxX; x += pitch) {
      for (let y = Math.floor(Math.min(...ys) / pitch) * pitch; y < maxY; y += pitch) {
        const ring = anticlockwise(clipConvex(piece, rectangle(x, y, x + pitch, y + pitch)));
        const k = positions.length / 3;
        for (const point of ring) vertex(point);
        for (let i = 2; i < ring.length; i++) indices.push(k, k + i - 1, k + i);
      }
    }
  }
}

/** A field's rows, which taper off into the ground at the sides and 25 m out. */
function meadow(edge: LandEdge, lawn: number, grid: Grid, alpha: number[]): void {
  const l = edge.length / 1000;
  grid(90, 112, (t, v) => {
    const u = t * l;
    const d = 25 * v;
    const f = noise(u * 0.23, d * 0.16);
    const fade = smoothstep(v, 0.27 + f * 0.19, 1);
    const crop = 0.5 + 0.5 * Math.sin(d * 9 + Math.sin(u * 0.32) * 0.92 + f * 1.6);
    const side = smoothstep(Math.min(t, 1 - t), 0, 0.12);
    alpha.push((0.66 + 0.25 * f) * smoothstep(Math.min(t, 1 - t), 0, 0.19) * (1 - smoothstep(fade, 0.04, 0.75)));
    const c = new Color(0x97a34f).lerp(new Color(0xdac46b), 0.24 + crop * 0.27 + f * 0.45).lerp(new Color(0x92a864), 1 - side * (1 - fade));
    // Bury the irregular far edge into the textured ground plane.
    return [u, d, lerp(-0.014, lawn - 0.115, fade) + side * (0.022 * crop + 0.12 * f * (1 - fade)), c];
  });
}

/** A cliff's ravine: a rocky lip past the fence, a shallow wooded valley, and a bank up to the foothills. */
function ravine(edge: LandEdge, zone: Zone, lawn: number, grid: Grid): void {
  const l = edge.length / 1000;
  // Scatter conifers from terrain vertices, with the roots below grade.
  const pines: [u: number, d: number, z: number, h: number][] = [];
  grid(125, 68, (t, v, i, j) => {
    const d = j < 8 ? (j * 3) / 8 : 3 + (j - 8) * 0.6;
    const u = lerp(-spread(d, zone, false), l + spread(d, zone, true), t);
    const detail = noise(u * 2, d * 0.7);
    const n = noise(u * 0.22, d * 0.22);
    const lip = 3 + 0.9 * n + 0.3 * detail;
    const side = Math.min(t, 1 - t);
    const depth = smoothstep(d, lip, lip + 6 + 3 * n) * (1 - smoothstep(d, 16, 39)) * smoothstep(side, 0, 0.26 + 0.15 * n);
    // Bring the rim back to the level of the shared ground before
    // the cut begins, even where the house stands on a raised slab.
    const rim = smoothstep(side, 0, 0.06);
    // Roll the far bank up into the foothills, keeping the outer
    // vertices at ground level so adjoining plots still meet.
    const bank = smoothstep(d, 30, 36) * (1 - smoothstep(d, 36, 39));
    const z =
      lerp(lawn - 0.018, -0.016, rim * (1 - smoothstep(d, 1, 3))) +
      bank * rim * (0.98 + 0.77 * n) +
      (0.08 + 0.24 * n) * detail * (1 - v) * rim -
      depth * (2.45 + 0.85 * n + 0.16 * detail);
    const rock = new Color(0x535967).lerp(new Color(0xcbb59b), 0.2 * n + 0.6 * detail);
    rock.lerp(new Color(0x87984c), (1 - smoothstep(d, lip, lip + 3)) * (0.6 + 0.4 * n));
    rock.lerp(new Color(0x495a2f), smoothstep(d, 5, 10) * (0.76 + 0.24 * n));
    // A broad grassy shoulder softens the seam with the common ground.
    // Let the pines end in irregular clumps instead of a straight row.
    const shoulder = smoothstep(side, 0, 0.07 + 0.14 * n);
    rock.lerp(new Color(0x96aa6d), 1 - shoulder);
    // Blend the far bank into the first belt of firs.
    rock.lerp(new Color(0x274236), shoulder * smoothstep(d, 25 + 6 * n, 39));
    const density = (0.036 + 0.094 * smoothstep(d, 22, 37)) * (0.25 + 0.75 * shoulder);
    if (d > 7 && d < 38 && t > 0.03 && t < 0.97 && noise(i * 17, j * 9) < density && (depth < 0.75 || d > 13)) {
      pines.push([u, d, z - 0.48, 1.5 + 3.2 * noise(i, j)]);
    }
    return [u, d, z, rock];
  });
  for (const [u, d, z, h] of pines) pine(grid, u, d, z, h);
}

/** A conifer of a ravine: a thin trunk and rings of boughs, fewer on those far off. */
function pine(grid: Grid, u: number, d: number, z: number, h: number): void {
  const c = new Color(0x122d27).lerp(new Color(0x45582a), noise(u, d));
  // The trunk is buried far enough to meet the slope on the downhill side.
  grid(5, 1, (t, v) => [u + 0.065 * Math.cos(t * 6.283) * (1 - v), d + 0.065 * Math.sin(t * 6.283) * (1 - v), z - 0.23 + v * h, new Color(0x4e3c2b)]);
  const bands = d > 25 ? 6 : 8;
  for (let j = 0; j < bands; j++) {
    const y = j / (bands - 1);
    const top = z + h * (0.43 + y * 0.68);
    const r = h * (0.203 - 0.148 * y);
    // Stagger the boughs rather than repeating smooth, concentric cones.
    grid(14, 1, (t, v, i) => {
      const a = t * 2 * Math.PI + u + j * 2.7;
      const variation = noise((i % 14) + j, d);
      const branch = (1 - v) * r * (i % 2 ? 0.52 : 0.86 + 0.37 * variation);
      return [
        u + Math.cos(a) * branch,
        d + Math.sin(a) * branch,
        top - (1 - v) * h * (0.29 - 0.11 * y + 0.08 * variation + (i % 2 ? 0 : 0.047)),
        c.clone().multiplyScalar(0.59 + 0.53 * y + 0.39 * v + 0.3 * variation)
      ];
    });
  }
}

/**
 * The land outside the corner two edges share, which joins their strips, and the trees on it; nothing where a street runs
 * past, which has a verge of its own, or where there is no room.
 */
export function cornerLandscape(edge: LandEdge, next: LandEdge, plot: Land, ground: number): Corner | undefined {
  const zones = neighbourhoodLayout(plot);
  const zone = zones.get(edge.index)!;
  const following = zones.get(next.index)!;
  if (!zone.corner || !zone.cornerBounds) return undefined;
  const a = edge.inward;
  const b = next.inward;
  const cross = a.x * b.y - a.y * b.x;
  if (Math.abs(cross) < 0.01) return undefined;
  const types = [edge.beyond, next.beyond];
  // The shore goes round the corner itself (beach.ts).
  if (types.includes("BEACH")) return undefined;
  const cliff = types.includes("CLIFF");
  const wood = types.includes("FOREST");
  const field = types.includes("FIELD");
  const origin = edge.end;
  const extent = Math.min(zone.corner, wood ? 26 : 22);
  // `x` metres out past the first edge and `y` past the next.
  function point(x: number, y: number): { x: number; y: number; z: number; tuft: number; roll: number; fade: number; mound: number } {
    // Follow the splayed lip of a ravine as it leaves the fence.
    const da = x + (next.beyond === "CLIFF" ? spread(y, following, false) : 0);
    const db = y + (edge.beyond === "CLIFF" ? spread(x, zone, true) : 0);
    const u = origin.x / 1000 - a.x * da - b.x * db;
    const v = origin.y / 1000 - a.y * da - b.y * db;
    const tuft = noise(u * 0.45, v * 0.45);
    const roll = noise(u * 0.17, v * 0.17);
    const fade = smoothstep(Math.hypot(x, y), Math.min(extent * 0.6, 8 + roll * 3), extent);
    const mound = smoothstep(Math.min(x, y), 0, 4);
    const relief = cliff ? 1.9 : wood ? 1.15 : 0.42;
    const z = lerp(-0.021, ground / 1000 - 0.09, fade) + mound * relief * (roll * 0.82 + 0.18 * tuft) * (1 - fade);
    return { x: u, y: v, z, tuft, roll, fade, mound };
  }
  const sheet: Sheet = { positions: [], colours: [], alpha: [], indices: [] };
  const n = 32;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const p = point((extent * i) / n, (extent * j) / n);
      sheet.positions.push(p.x, p.y, p.z);
      sheet.alpha.push((1 - smoothstep(p.fade, 0, 0.7)) * smoothstep(Math.min(i, j), 0, 5));
      const c = new Color(wood ? 0x536a39 : 0x778a47).lerp(new Color(field ? 0xc9bf78 : 0xadc077), p.tuft * 0.57 + p.roll * 0.28);
      if (cliff) c.lerp(new Color(0x858379), smoothstep(p.roll, 0.5, 0.86) * p.mound);
      sheet.colours.push(c.r, c.g, c.b);
      if (!i || !j) continue;
      const k = i + j * (n + 1);
      if (cross > 0) sheet.indices.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1);
      else sheet.indices.push(k - n - 2, k, k - n - 1, k - n - 2, k - 1, k);
    }
  }
  // A staggered mix of species breaks the straight edge of the woodland.
  const trees: TreeRoot[] = [];
  const pair = types.every((type) => type === "CLIFF");
  const count = pair ? 20 : wood ? 17 : cliff ? 12 : field ? 5 : 7;
  const scatter = Math.min(pair ? 22 : 15, extent - 3.6);
  const bounds = { pieces: [zone.cornerBounds] };
  for (let i = 0; scatter > 0 && i < 100 && trees.length < count; i++) {
    const s = edge.index * 101 + i;
    const p = point(1.8 + noise(s, 5) * scatter, 1.8 + noise(7, s) * scatter);
    const h = (wood ? 3.5 : 2) + noise(21, s) * (field ? 3 : 5);
    const r = h * 0.21;
    const span = r * 1.2;
    if (!fits(bounds, rectangle((p.x - span) * 1000, (p.y - span) * 1000, (p.x + span) * 1000, (p.y + span) * 1000))) continue;
    if (trees.some((t) => Math.hypot(t.x - p.x, t.y - p.y) < (r + t.r) * 1.13)) continue;
    const z = Math.max(ground / 1000, p.z) - 0.11;
    trees.push({ x: p.x, y: p.y, z, r, h, base: 0.24 * h, setting: cliff || wood ? "forest" : "garden", draw: noise(s, 14) });
  }
  const mesh = meshOf(sheet, false);
  feather(mesh, sheet.alpha);
  mesh.name = types.join(" · ");
  const snowy = new Color(0xe8eced);
  const autumn = new Color(0xd1a24d);
  return {
    mesh,
    trees,
    season(season) {
      const attribute = mesh.geometry.getAttribute("color");
      const c = new Color();
      for (let i = 0; i < attribute.count; i++) {
        c.fromArray(sheet.colours, 3 * i)
          .lerp(autumn, season.turn * 0.38)
          .lerp(snowy, season.snow * 0.95);
        attribute.setXYZ(i, c.r, c.g, c.b);
      }
      attribute.needsUpdate = true;
    }
  };
}
