// What hangs at a window whose head slopes with the roof: vertical blinds in the Modern style, tied curtains in the
// others. A click opens and closes them.
import {
  BoxGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Shape,
  ShapeGeometry,
  Vector3
} from "three";
import type { Material } from "three";
import type { Point } from "@plandl/core";
import type { StyledSolid, StyleName } from "../types.js";
import { tiedPanel } from "./tieback.js";
import type { Shutter, SlopedRod } from "./tieback.js";

/** A corner of the window's sloping head, metres: along the window from its first corner, and up from its sill. */
interface HeadPoint {
  x: number;
  z: number;
}

// Work in the window's own plane. The lower edge of the wall above the
// window gives the actual frame profile, including a possible off-centre peak.
function opening(win: StyledSolid): { frame: Group; outline: HeadPoint[]; width: number } | undefined {
  const points = win.surfaces?.find((face) => face.material === "outer-wall")?.positions;
  const [a, b, , d] = win.footprint;
  if (!points || !a || !b || !d) return undefined;
  const along = new Vector3(b.x - a.x, b.y - a.y, 0).normalize();
  const normal = new Vector3(d.x - a.x, d.y - a.y, 0).normalize();
  const origin = new Vector3((a.x + d.x) / 2, (a.y + d.y) / 2, win.bottom);
  const heights = new Map<number, number>();
  for (let i = 0; i < points.length; i += 3) {
    const x = Math.round((points[i]! - origin.x) * along.x + (points[i + 1]! - origin.y) * along.y);
    heights.set(x, Math.min(heights.get(x) ?? Infinity, points[i + 2]! - win.bottom));
  }
  const outline = Array.from(heights, ([x, z]) => ({ x: x / 1000, z: z / 1000 })).sort((p, q) => p.x - q.x);
  if (outline.length < 2) return undefined;
  const frame = new Group();
  frame.position.copy(origin).multiplyScalar(0.001).addScaledVector(normal, 0.098);
  frame.rotation.z = Math.atan2(along.y, along.x);
  frame.scale.y = Math.sign(along.x * normal.y - along.y * normal.x);
  const width = outline.at(-1)!.x;
  const profile = new Shape();
  profile.moveTo(0, 0);
  for (const { x, z } of outline) profile.lineTo(x, z);
  profile.lineTo(width, 0);
  profile.closePath();
  // Allow the gaps between open slats and the visible glass between drapes
  // to take a click. The normal scene occlusion test still applies.
  const hit = new Mesh(new ShapeGeometry(profile), new MeshBasicMaterial({ visible: false, side: DoubleSide }));
  hit.rotation.x = Math.PI / 2;
  hit.name = "Window control";
  frame.add(hit);
  return { frame, outline, width };
}

/** The lowest the slats reach, metres above the sill. */
const FOOT = 0.028;

function verticalBlinds(outline: readonly HeadPoint[], width: number): Shutter {
  const mesh = new Group();
  const metal = new MeshStandardMaterial({ color: 0x484643, roughness: 0.42, metalness: 0.48 });
  const textile = new MeshStandardMaterial({ color: 0x857f77, roughness: 0.8, vertexColors: true });
  // Narrower slats on a steeper head keep the hangers behind the frame.
  const slope = Math.max(...outline.slice(1).map((p, i) => Math.abs((p.z - outline[i]!.z) / (p.x - outline[i]!.x))));
  const pitch = slope > 0 ? Math.min(0.08, (0.06 * Math.hypot(1, slope) - 0.022) / slope - 0.008) : 0.08;
  const count = Math.max(2, Math.ceil(width / pitch));
  const step = (width - 0.016) / count;
  const breadth = step + 0.008;
  // A shallow bow and darker sewn edges give each closed vane a readable edge.
  const blade = new BoxGeometry(breadth, 0.0028, 1, 8, 1, 1);
  const pos = blade.getAttribute("position");
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const across = (2 * pos.getX(i)) / breadth;
    pos.setY(i, pos.getY(i) + 0.002 * (1 - across * across));
    const shade = 0.99 - 0.38 * Math.pow(across, 6);
    colors.push(shade, shade, shade);
  }
  blade.setAttribute("color", new Float32BufferAttribute(colors, 3));
  blade.computeVertexNormals();
  const vanes = new InstancedMesh(blade, textile, count);
  vanes.name = "Vertical slats";
  vanes.castShadow = vanes.receiveShadow = true;
  const hardware = new InstancedMesh(new BoxGeometry(1, 1, 1), metal, count + outline.length - 1);
  const matrix = new Matrix4();
  mesh.add(vanes, hardware);
  // The rail along the head, a length to each slope.
  for (let i = 1; i < outline.length; i++) {
    const a = outline[i - 1]!;
    const b = outline[i]!;
    matrix.makeRotationY(-Math.atan2(b.z - a.z, b.x - a.x));
    matrix.scale(new Vector3(Math.hypot(b.x - a.x, b.z - a.z), 0.032, 0.012));
    matrix.setPosition((a.x + b.x) / 2, 0, (a.z + b.z) / 2 - 0.011);
    hardware.setMatrixAt(count + i - 1, matrix);
  }
  const head = (x: number): number => {
    const found = outline.findIndex((p) => p.x >= x);
    const i = found < 0 ? outline.length - 1 : Math.max(1, found);
    const a = outline[i - 1]!;
    const b = outline[i]!;
    return MathUtils.lerp(a.z, b.z, (x - a.x) / (b.x - a.x));
  };
  const hangers = Array.from({ length: count }, (_, i) => {
    const x = 0.008 + step * (i + 0.5);
    // Keep both corners clear of the inclined rail through the entire turn.
    const top = Math.min(head(x - breadth / 2), head(x + breadth / 2)) - 0.021;
    const pin = head(x) - 0.011;
    hardware.setMatrixAt(i, matrix.makeScale(0.009, 0.012, pin - top).setPosition(x, 0, (top + pin) / 2));
    return { x, top };
  });
  const size = new Vector3(1, 1, 1);
  function update(closed: number): void {
    // Closed leaves overlap in projection at a shallow angle, keeping the
    // physical surfaces separated. Their carrier positions never change.
    const angle = MathUtils.lerp(Math.PI / 2, 0.115, closed);
    for (const [i, { x, top }] of hangers.entries()) {
      size.z = top - FOOT;
      matrix
        .makeRotationZ(angle)
        .scale(size)
        .setPosition(x, 0, (top + FOOT) / 2);
      vanes.setMatrixAt(i, matrix);
    }
    vanes.instanceMatrix.needsUpdate = true;
    vanes.boundingBox = vanes.boundingSphere = null;
  }
  update(0);
  return { mesh, update };
}

/** The blinds and the curtains of one window, of which a style shows one. */
export interface AngledWindow {
  mesh: Group;
  style(name: StyleName): void;
  update(time: number, closed: number): void;
  /** What a click does to them, `on` once they are closed. */
  label(on: boolean): string;
}

/** What hangs at a window with a sloping head, both panels worked as one. None for a window without a profile to hang it from. */
export function angledWindow(win: StyledSolid, rod: SlopedRod, bottom: number, fabric: Material): AngledWindow | undefined {
  const measured = opening(win);
  if (!measured) return undefined;
  const { frame, outline, width } = measured;
  const mesh = new Group();
  const blind = verticalBlinds(outline, width);
  frame.add(blind.mesh);
  mesh.add(frame);
  const panels = [true, false].map((left) => tiedPanel(rod, bottom, left, fabric));
  for (const panel of panels) mesh.add(panel.mesh);
  function style(name: StyleName): void {
    blind.mesh.visible = name === "modern";
    for (const panel of panels) {
      panel.mesh.visible = !blind.mesh.visible;
      panel.style(name);
    }
  }
  style("modern");
  return {
    mesh,
    style,
    label(on) {
      if (blind.mesh.visible) return on ? "Open blinds" : "Close blinds";
      return on ? "Open curtains" : "Draw curtains";
    },
    update(_time, closed) {
      if (blind.mesh.visible) blind.update(closed);
      else for (const panel of panels) panel.update(closed);
    }
  };
}
