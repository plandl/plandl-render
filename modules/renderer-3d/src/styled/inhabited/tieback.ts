// A curtain at a window whose head slopes with the roof: its top keeps to the slope, and it is gathered at the jamb by a
// band until it is drawn.
import { BufferAttribute, DoubleSide, Group, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3 } from "three";
import type { BufferGeometry, Material } from "three";
import type { Point } from "@plandl/core";
import type { StyledSolid, StyleName } from "../types.js";

/** A rod along a sloping head: its corners, and where the cloth's top is along it. */
export type SlopedRod = StyledSolid & { curtainTrack: NonNullable<StyledSolid["curtainTrack"]> };

/** Something a click moves between open (0) and closed (1). */
export interface Shutter {
  mesh: Group;
  update(closed: number): void;
}

const COLUMNS_A_PLEAT = 10;
/** The rows of the cloth's grid, and how many of them are above the band. */
const ROWS = 40;
const UPPER = 27;

// The top of each panel stays on its own slope. The gathered cloth is held
// just beyond the jamb by an angled band. Local +X runs from the outside in.
export function tiedPanel(rod: SlopedRod, bottom: number, left: boolean, fabric: Material): Shutter & { style(name: StyleName): void } {
  const track = rod.curtainTrack;
  const [a, b, , d] = rod.footprint as [Point, Point, Point, Point];
  const edge = left ? a : b;
  const width = Math.hypot(b.x - a.x, b.y - a.y);
  // The panels meet under the ridge, unless it is too far to one side.
  const ridge = track.reduce((p, q) => (q.z > p.z ? q : p)).at;
  const split = ridge > width * 0.25 && ridge < width * 0.75 ? ridge : width / 2;
  const span = (left ? split : width - split) / 1000;
  const depth = Math.hypot(d.x - a.x, d.y - a.y);
  const along = new Vector3(b.x - a.x, b.y - a.y, 0).normalize().multiplyScalar(left ? 1 : -1);
  const inward = new Vector3(d.x - a.x, d.y - a.y, 0).normalize();
  const root = new Group();
  root.position.set(edge.x / 1000, edge.y / 1000, bottom / 1000);
  root.position.addScaledVector(inward, depth / 2000);
  root.rotation.z = Math.atan2(along.y, along.x);
  root.scale.y = Math.sign(along.x * inward.y - along.y * inward.x);
  /** How high the rod holds the cloth, metres, `x` metres in from the panel's outer edge. */
  const height = (x: number): number => {
    const at = left ? x * 1000 : width - x * 1000;
    let i = 1;
    while (i < track.length - 1 && at > track[i]!.at) i++;
    const p = track[i - 1]!;
    const q = track[i]!;
    return (rod.top - bottom + MathUtils.lerp(p.z, q.z, (at - p.at) / (q.at - p.at))) / 1000;
  };
  const h = Math.min(height(0), height(span));
  /** Where the band is, and how wide it gathers the cloth. */
  const hold = Math.min(1.43, h * 0.57);
  const gather = Math.min(0.092, span * 0.17);
  const perch = Math.min(0.131, span * 0.33);
  const pleats = Math.max(4, Math.min(18, Math.round(span / 0.125)));
  const cols = pleats * COLUMNS_A_PLEAT;
  const cloth = new PlaneGeometry(1, 1, cols, ROWS);
  const pos = cloth.getAttribute("position");
  const tint = new BufferAttribute(new Float32Array(pos.count * 3), 3);
  cloth.setAttribute("color", tint);
  const add = <M extends Material>(name: string, geometry: BufferGeometry, material: M): Mesh<BufferGeometry, M> => {
    const part = new Mesh(geometry, material);
    part.name = name;
    part.castShadow = part.receiveShadow = true;
    root.add(part);
    return part;
  };
  add("Drapery", cloth, fabric);
  const wrap = new PlaneGeometry(1, 1, 40, 6);
  const sash = add("Tieback", wrap, new MeshStandardMaterial({ color: 0x918679, roughness: 0.94, side: DoubleSide }));
  const curve = wrap.getAttribute("position");
  for (let j = 0; j <= 6; j++)
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * 2 * Math.PI;
      const v = j / 6 - 0.5;
      const rim = Math.pow(Math.abs(v) * 2, 6);
      const x = (gather + 0.008 + 0.007 * rim) * Math.cos(t);
      curve.setXYZ(j * 41 + i, x, (0.056 + 0.005 * rim) * Math.sin(t), -0.52 * x + 0.103 * v);
    }
  sash.position.set(perch, 0, hold);
  wrap.computeVertexNormals();
  /** Each column of the cloth: where it hangs from, passes the band and ends, when tied. */
  const pins = Array.from({ length: cols + 1 }, (_, i) => {
    const u = i / cols;
    const phi = u * pleats * Math.PI * 2;
    const x = u * span;
    const waist = perch + gather * (2 * u - 1);
    for (let j = 0; j <= ROWS; j++) {
      // Two sewn hems are a little darker than the cloth between them.
      const hem = j === ROWS - 1 || j === 2 ? 0.9 : 1;
      const tone = (0.77 + 0.17 * Math.sin(phi) + 0.05 * Math.cos(phi * 2)) * hem;
      tint.setXYZ(j * (cols + 1) + i, tone * 0.74, tone * 0.73, tone * 0.78);
    }
    return {
      u,
      phi,
      x,
      head: height(x) + 0.018 * Math.cos(phi) ** 6,
      waist,
      zTie: hold - 0.52 * (waist - perch),
      foot: perch + Math.min(0.163, span * 0.24) * (2 * u - 1) + 0.045
    };
  });
  function style(name: StyleName): void {
    const deco = name === "art-deco";
    sash.material.color.set(deco ? 0x99682b : 0xac8971);
    sash.material.metalness = deco ? 0.65 : 0;
    sash.material.roughness = deco ? 0.35 : 0.94;
  }
  function update(closed: number): void {
    const tied = 1 - closed;
    sash.visible = tied > 0.89;
    sash.scale.z = Math.max(0.001, (tied - 0.89) / 0.11);
    for (const [i, { u, phi, x, head, waist, zTie, foot }] of pins.entries()) {
      for (let j = 0; j <= ROWS; j++) {
        const above = j <= UPPER;
        const v = above ? j / UPPER : (j - UPPER) / (ROWS - UPPER);
        const t = above ? v : 1 - v;
        const held = above ? v * (0.47 + v * (2.06 - 1.53 * v)) : 1 - v * v;
        const openX = MathUtils.lerp(above ? x : foot, waist, held);
        const ripple = Math.sin(phi + 0.14 * Math.sin(phi * 0.32 + v * 3) * Math.sin(v * Math.PI));
        const y = ripple * (0.024 + 0.018 * (1 - t)) + 0.015 * Math.sin(Math.PI * u) * Math.sin(t * Math.PI);
        const lift = 0.008 + 0.007 * Math.cos(phi) + tied * 0.086 * u * u;
        const z = above ? MathUtils.lerp(head, zTie, v) : MathUtils.lerp(zTie, lift, v);
        pos.setXYZ(j * (cols + 1) + i, MathUtils.lerp(x, openX, tied), y, z);
      }
    }
    pos.needsUpdate = true;
    cloth.boundingBox = null;
    cloth.computeVertexNormals();
  }
  update(0);
  cloth.computeBoundingSphere();
  // Room for the cloth to be drawn in.
  cloth.boundingSphere!.radius += span;
  return { mesh: root, update, style };
}
