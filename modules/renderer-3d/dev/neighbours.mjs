// Works out the neighbours' houses in the styles (src/styled/neighbour-homes.ts) from their plans in dev/neighbours:
// node modules/renderer-3d/dev/neighbours.mjs, after npm run build. Only what shows from the next garden is kept, so the
// viewer draws them without the PlanDL compiler. The plans are cut down to that too: they are not plans to live in.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolveSource } from "@plandl/core";
import { buildScene } from "../dist/index.js";
import { drawSolid } from "../dist/styled/neighbour-house.js";
import { vaultedRooms } from "../dist/styled/vaults.js";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const DRAWN = new Set(["slab", "roof", "post", "railing", "window", "wall"]);
/** To a hundredth of a millimetre. */
const round = (value) => Math.round(value * 100) / 100;
const flat = (footprint) => footprint.flatMap(({ x, y }) => [round(x), round(y)]);

/** The plans' text by the house's name, in the order the houses are ranked in. */
export function neighbourPlans() {
  return readdirSync(here("neighbours"))
    .filter((name) => name.endsWith(".plandl.json"))
    .sort()
    .map((name) => ({ name: name.replace(/^\d+-|\.plandl\.json$/g, ""), source: readFileSync(here(`neighbours/${name}`), "utf8") }));
}

/** How far apart the house is looked at, mm, from the bearings and the heights (degrees) below. */
const PIXEL = 30;
const BEARINGS = 12;
const HEIGHTS = [-3, 5, 20, 45, 80];

/** The solids that show from somewhere outside: each view is drawn into a depth buffer, and what is in front there is kept. */
function shown(solids) {
  const seen = new Set();
  const triangles = solids.map((solid) => {
    const drawn = [];
    const sink = { positions: drawn, normals: [] };
    drawSolid(solid, () => sink);
    return drawn.map((value) => value * 1000);
  });
  for (let b = 0; b < BEARINGS; b += 1)
    for (const height of HEIGHTS) {
      const [a, h] = [((b + 0.37) / BEARINGS) * 2 * Math.PI, (height * Math.PI) / 180];
      const right = [-Math.sin(a), Math.cos(a), 0];
      const up = [-Math.cos(a) * Math.sin(h), -Math.sin(a) * Math.sin(h), Math.cos(h)];
      const near = [Math.cos(a) * Math.cos(h), Math.sin(a) * Math.cos(h), Math.sin(h)];
      const along = (axis, t, i) => axis[0] * t[i] + axis[1] * t[i + 1] + axis[2] * t[i + 2];
      const depths = new Map();
      for (const [index, t] of triangles.entries())
        for (let i = 0; i < t.length; i += 9) {
          const [x0, x1, x2] = [i, i + 3, i + 6].map((k) => along(right, t, k) / PIXEL);
          const [y0, y1, y2] = [i, i + 3, i + 6].map((k) => along(up, t, k) / PIXEL);
          const [z0, z1, z2] = [i, i + 3, i + 6].map((k) => along(near, t, k));
          const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
          if (Math.abs(area) < 1e-9) continue;
          for (let y = Math.ceil(Math.min(y0, y1, y2)); y <= Math.max(y0, y1, y2); y += 1)
            for (let x = Math.ceil(Math.min(x0, x1, x2)); x <= Math.max(x0, x1, x2); x += 1) {
              const u = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / area;
              const v = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / area;
              if (u < 0 || v < 0 || u + v > 1) continue;
              const z = z0 + u * (z1 - z0) + v * (z2 - z0);
              const at = y * 8192 + x;
              const front = depths.get(at);
              // Of faces in one plane the first is enough.
              if (!front || z > front.z + 0.5) depths.set(at, { z, index });
            }
        }
      for (const { index } of depths.values()) seen.add(index);
    }
  return solids.filter((_, index) => seen.has(index));
}

/** One house's outside, as neighbour-homes.ts has it. */
export function neighbourHome({ name, source }) {
  const { plan } = resolveSource(source);
  const model = vaultedRooms(buildScene(plan), plan);
  const { min, max } = model.bounds;
  const { x, y, out } = model.entrances[0];
  const solids = [];
  for (const s of model.solids) {
    // Its front doors stay closed, as plain leaves without their handles.
    const door = s.kind === "door" && model.entrances.some((e) => s.id === e.id || s.id.startsWith(`${e.id}:`));
    if (!door && !DRAWN.has(s.kind)) continue;
    if (s.kind === "wall" && s.sides !== "outer-wall" && !s.surfaces) continue;
    if (s.parts && !door) {
      for (const { material, footprint, bottom, top, form } of s.parts)
        solids.push({ material, footprint: flat(footprint), bottom: round(bottom), top: round(top), ...(form ? { form } : {}) });
    } else if (s.surfaces) for (const face of s.surfaces) solids.push({ material: face.material, faces: face.positions.map(round) });
    else {
      const { material, sides, finish, under } = s;
      const other = Object.fromEntries(Object.entries({ sides, finish, under }).filter(([, value]) => value));
      solids.push({ material, footprint: flat(s.footprint), bottom: round(s.bottom), top: round(s.top), ...other });
    }
  }
  return {
    name,
    area: plan.grid.outerArea,
    door: { x: round(x), y: round(y), out: { x: out.x, y: out.y } },
    cx: (max.x + min.x) / 2000,
    cy: (max.y + min.y) / 2000,
    width: (max.x - min.x) / 1000,
    depth: (max.y - min.y) / 1000,
    solids: shown(solids)
  };
}

/** neighbour-homes.ts, a line a solid. */
function written(homes) {
  const line = ({ solids, ...home }) =>
    `  {\n${Object.entries(home)
      .map(([key, value]) => `    ${key}: ${JSON.stringify(value)},\n`)
      .join("")}    solids: [\n${solids.map((s) => `      ${JSON.stringify(s)}`).join(",\n")}\n    ]\n  }`;
  return `// The outsides of the houses the neighbours live in (neighbour-house.ts). Written by dev/neighbours.mjs from the plans in
// dev/neighbours: change those, not this.
import type { NeighbourHome } from "./neighbour-house.js";

export const NEIGHBOUR_HOMES: readonly NeighbourHome[] = [
${homes.map(line).join(",\n")}
];
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  writeFileSync(here("../src/styled/neighbour-homes.ts"), written(neighbourPlans().map(neighbourHome)));
}
