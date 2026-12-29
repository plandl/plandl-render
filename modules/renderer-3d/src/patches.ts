import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, SRGBColorSpace } from "three";
import type { Material as ThreeMaterial } from "three";
import type { Point } from "@plandl/core";

/**
 * Patches of light on the ground, as one mesh, hidden until night: each patch's first edge is where the light comes from
 * (v = 0), and it fades towards the opposite edge. Undefined when there are none.
 */
export function lightPatches(patches: ReadonlyArray<{ footprint: Point[]; z: number }>, material: ThreeMaterial): Mesh | undefined {
  if (patches.length === 0) return undefined;
  const positions: number[] = [];
  const uvs: number[] = [];
  for (const patch of patches) {
    const [a, b, c, d] = patch.footprint as [Point, Point, Point, Point];
    const z = patch.z / 1000 + 0.004;
    const corner = (point: Point, u: number, v: number): void => {
      positions.push(point.x / 1000, point.y / 1000, z);
      uvs.push(u, v);
    };
    corner(a, 0, 0);
    corner(b, 1, 0);
    corner(c, 1, 1);
    corner(a, 0, 0);
    corner(c, 1, 1);
    corner(d, 0, 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.computeBoundingSphere();
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 1;
  mesh.visible = false;
  return mesh;
}

/**
 * Window light on the ground: brightest at the middle of its edge by the wall (v = 0), fading out to the far side and
 * the ends. Drawn once on a canvas; white, so the material's colour gives it its warmth.
 */
export function glowTexture(): CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d");
  if (!g) return undefined;
  // The canvas's bottom row is v = 0: the wall.
  g.translate(size / 2, size);
  g.scale(1, 1.6);
  const gradient = g.createRadialGradient(0, 0, 0, 0, 0, size * 0.55);
  gradient.addColorStop(0, "rgba(255,255,255,0.9)");
  gradient.addColorStop(0.4, "rgba(255,255,255,0.45)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gradient;
  g.fillRect(-size / 2, -size, size, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
