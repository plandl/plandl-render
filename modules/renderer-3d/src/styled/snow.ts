import { BufferGeometry, Float32BufferAttribute, MathUtils, Mesh, MeshStandardMaterial, Vector3 } from "three";
import type { Point } from "@plandl/core";
import { coverGrid } from "../season.js";
import type { Cover, CoverGrid } from "../season.js";
import type { StyledLook } from "./look.js";

// The banks a winter storm leaves on the lawn, deepest a little way off the paths and walls.

/** The heights the lawn, and what keeps the snow off it, are drawn into the grid at, mm. */
const LAWN = 1000;
const COVERED = 2000;

/** How far each point of the lawn is from the nearest path, wall or fence, in cells of the grid; 0 off the lawn. */
function snowField({ model, plan, garden }: Field): CoverGrid {
  const { min, max } = model!.bounds;
  const plot = plan?.plot;
  const x0 = plot?.bounds.minX ?? min.x - 6500;
  const y0 = plot?.bounds.minY ?? min.y - 7100;
  const x1 = plot?.bounds.maxX ?? max.x + 6500;
  const y1 = plot?.bounds.maxY ?? max.y + 6500;
  const covers: Cover[] = [];
  const cover = (level: number, footprint: Point[], holes?: Cover["holes"]): void => {
    covers.push({ bottom: level, top: level, footprint, ...(holes ? { holes } : {}) });
  };
  if (!plot) {
    cover(LAWN, [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 }
    ]);
    garden?.group.updateWorldMatrix(true, false);
    for (const slab of garden?.paving ?? []) {
      // A little longer than the slab: no snow in the narrow joints.
      const corners = (
        [
          [-0.5, -0.5],
          [0.5, -0.5],
          [0.5, 0.5],
          [-0.5, 0.5]
        ] as const
      ).map(([x, y]) => {
        const at = new Vector3(x, y * 1.12, 0.5).applyMatrix4(slab).applyMatrix4(garden!.group.matrixWorld);
        return { x: at.x * 1000, y: at.y * 1000 };
      });
      cover(COVERED, corners);
    }
  }
  for (const solid of model!.solids) {
    if (solid.id.startsWith("plot:") && solid.material === "lawn") cover(LAWN, solid.footprint);
    else if (solid.kind === "slab" || solid.kind === "roof" || solid.kind === "carport-roof" || solid.kind === "wall" || solid.material === "water")
      cover(COVERED, solid.footprint, solid.holes);
  }
  const grid = coverGrid(covers, { min: { x: x0, y: y0 }, max: { x: x1, y: y1 } }, 288, 125);
  const { width: w, height: h, data } = grid;
  for (let i = 0; i < data.length; i++) data[i] = data[i] === LAWN / 1000 ? Infinity : 0;
  // A sweep each way measures the distance near enough.
  for (const sign of [1, -1]) {
    for (let row = 1; row < h - 1; row++) {
      const y = sign > 0 ? row : h - 1 - row;
      for (let column = 1; column < w - 1; column++) {
        const x = sign > 0 ? column : w - 1 - column;
        const i = y * w + x;
        const previous = i - sign * w;
        data[i] = Math.min(data[i]!, 1 + Math.min(data[i - sign]!, data[previous]!), Math.SQRT2 + Math.min(data[previous - 1]!, data[previous + 1]!));
      }
    }
  }
  return grid;
}

type Field = Pick<StyledLook, "model" | "plan" | "garden">;

/** The banks as one mesh, over the lawn it is walked on, or undefined where there is no lawn. */
export function snowBanks(look: Field): Mesh | undefined {
  const { minX, minY, width: w, sizeX, data } = snowField(look);
  const step = sizeX / w;
  const points: number[] = [];
  const colors: number[] = [];
  const triangles: number[] = [];
  const { smoothstep } = MathUtils;
  for (let i = 0; i < data.length; i++) {
    const x = minX + ((i % w) + 0.5) * step,
      y = minY + (Math.floor(i / w) + 0.5) * step;
    const distance = (data[i]! - 1) * step;
    const wave = 0.5 + 0.24 * Math.sin(1.7 * x + 0.86 * y) + 0.18 * Math.cos(2.1 * y - 0.58 * x) + 0.08 * Math.cos(5 * x + 3 * y);
    const lip = smoothstep(distance, 0, 0.38) * (1 - smoothstep(distance, 0.39, 1.35));
    const depth = (0.12 + 0.13 * wave) * smoothstep(distance, 0, 0.5) + (0.23 + 0.31 * wave) * lip;
    points.push(x, y, depth - 0.014);
    const shade = 0.79 + 0.18 * wave + 0.12 * lip;
    colors.push(0.85 * shade, 0.93 * shade, shade);
    if (i % w && i > w && data[i] && data[i - 1] && data[i - w] && data[i - w - 1]) triangles.push(i - w - 1, i - w, i, i - w - 1, i, i - 1);
  }
  if (triangles.length === 0) return undefined;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.94 }));
  mesh.position.z = look.plan?.plot ? 0 : look.model!.ground / 1000;
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}
