// What lies past the edges of a plot: the neighbours' houses, a field's furrows, the trees (plot-trees.ts) and the paved
// streets; for a plan without a plot, the street in front of it.
import { BoxGeometry, Color, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, Shape, Vector3 } from "three";
import type { ColorRepresentation } from "three";
import type { Point } from "@plandl/core";
import { frontage, streets, surface } from "./neighbourhood/street.js";
import { plotTrees } from "./plot-trees.js";
import type { PlotSide } from "./plot-trees.js";
import { disposeScenery, grove } from "./trees.js";
import type { Grove, SeasonalScenery } from "./trees.js";
import type { SitePlan, StyledModel, StyleName } from "./types.js";

export interface Surroundings extends SeasonalScenery {
  /** Lights the neighbours' windows, `dusk` from 0 by day to 1 at night. */
  evening(dusk: number): void;
  /** Covers the roads in fresh snow with tyre tracks, or clears them. */
  snowstorm(active: boolean): void;
  /**
   * Shows the trees a camera at `position` (metres) should see: those that would stand between a low camera outside and
   * the plot are left out. `exterior` is whether the building is shown whole, `shadows` whether the trees may cast them.
   */
  update(position: { x: number; y: number; z: number }, exterior: boolean, shadows: boolean): void;
}

/** The boxes along one edge: neighbours' walls, roofs and windows, or a field's furrows. */
interface Boxes {
  entries: [Matrix4, Color][];
  /** Which of them are roofs, that snow lies on, and which panes, that light up. */
  roofs: number[];
  panes: number[];
}

interface Screen {
  foliage: Group;
  outside: Grove;
  inside: Grove;
  start: Point;
  inward: Point;
}

const FURROWS = [0xb8ae5b, 0xafa551, 0xd2be67];

export function surroundings(plan: SitePlan, style: StyleName, model: StyledModel): Surroundings {
  const group = new Group();
  const screens: Screen[] = [];
  const built: { mesh: InstancedMesh; boxes: Boxes }[] = [];
  const roads = streets(frontage(plan, model)).map(surface);
  for (const { mesh } of roads) group.add(mesh);
  for (const side of plotTrees(plan, model)) {
    // Only foliage can be cut away for a low orbit. Houses and their
    // gables stay in the scene on both sides of the plot boundary.
    const foliage = new Group();
    const outside = grove(side.trees, style, "plot");
    const inside = grove(side.garden, style, "plot");
    foliage.add(outside.group, inside.group);
    group.add(foliage);
    screens.push({ foliage, outside, inside, start: side.edge.start, inward: side.edge.inward });
    const boxes = edgeBoxes(side, style, group);
    if (!boxes.entries.length) continue;
    const mesh = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial({ roughness: 0.94 }), boxes.entries.length);
    boxes.entries.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.receiveShadow = true;
    group.add(mesh);
    if (boxes.roofs.length) built.push({ mesh, boxes });
  }
  const snow = new Color(0xe8eced);
  const warm = new Color(0xffd590);
  const tint = ({ mesh, boxes }: (typeof built)[number], indices: readonly number[], towards: Color, amount: number): void => {
    for (const i of indices) mesh.setColorAt(i, boxes.entries[i]![1].clone().lerp(towards, amount));
    mesh.instanceColor!.needsUpdate = true;
  };
  return {
    group,
    season(season) {
      for (const { outside, inside } of screens) {
        outside.season(season);
        inside.season(season);
      }
      for (const houses of built) tint(houses, houses.boxes.roofs, snow, season.snow);
    },
    evening(dusk) {
      // Nobody is in behind a window here and there, which stays dark.
      for (const houses of built)
        tint(
          houses,
          houses.boxes.panes.filter((i) => i % 4),
          warm,
          dusk
        );
    },
    snowstorm(active) {
      for (const road of roads) road.snowstorm(active);
    },
    update(position, exterior, shadows) {
      for (const { foliage, outside, inside, start, inward } of screens) {
        const front = (position.x - start.x / 1000) * inward.x + (position.y - start.y / 1000) * inward.y;
        // Keep the side gardens in steep overviews. Open the foreground
        // when orbiting low over the boundary, and keep cutaways literal.
        foliage.visible = front >= -1 || position.z < 3 || (exterior && position.z > -front * 2);
        inside.group.visible = exterior;
        for (const mesh of [...outside.group.children, ...inside.group.children]) mesh.castShadow = exterior && shadows;
      }
    },
    dispose: () => disposeScenery(group)
  };
}

/** The houses or furrows past an edge, as boxes; the houses' gables, which are not boxes, go straight into the group. */
function edgeBoxes({ edge, l, dx, dy, at, houses }: PlotSide, style: StyleName, group: Group): Boxes {
  const { inward, beyond } = edge;
  const angle = Math.atan2(dy, dx);
  const boxes: Boxes = { entries: [], roofs: [], panes: [] };
  const { entries, roofs, panes } = boxes;
  const obj = new Object3D();
  // Work in the edge's tangent and outward frame, independent of winding.
  function box(u: number, d: number, z: number, w: number, b: number, h: number, color: ColorRepresentation, pitch = 0): void {
    const { x, y } = at(u, d);
    obj.position.set(x, y, z);
    obj.rotation.set(pitch, 0, angle, "ZYX");
    obj.scale.set(w, b, h);
    obj.updateMatrix();
    entries.push([obj.matrix.clone(), new Color(color)]);
  }
  if (beyond === "FIELD") for (let i = 0; i < 18; i++) box(l / 2, 0.3 + i * 0.53, -0.097, l, 0.44, 0.24, FURROWS[i % 3]!);
  if (beyond !== "NEIGHBOUR") return boxes;
  const country = style === "country";
  const walls = country ? 0xb48263 : 0xe2d9be;
  const d = 8;
  // The lawn is the extended PlanDL slab. Drawing a second lawn
  // here at the same elevation caused flickering along the fence.
  for (const a of houses) {
    box(a, d, 1.43, 7, 5.4, 3.34, walls);
    const roofStart = entries.length;
    if (style === "modern") box(a, d, 3.2, 7.45, 5.9, 0.24, 0x455050);
    else {
      // Fill the gable up to the pitched roof, including the two ends.
      const section = new Shape();
      section.moveTo(-2.7, 3.075);
      section.lineTo(2.7, 3.075);
      section.lineTo(0, 4.43);
      section.closePath();
      const attic = new Mesh(new ExtrudeGeometry(section, { depth: 6.99, bevelEnabled: false }), new MeshStandardMaterial({ color: walls }));
      const corner = at(a - 3.495, d);
      attic.position.set(corner.x, corner.y, 0);
      attic.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(-dy, dx, 0), new Vector3(0, 0, 1), new Vector3(dx, dy, 0)));
      group.add(attic);
      const pitch = Math.sign(dx * inward.y - dy * inward.x) * 0.46;
      for (const side of [-1, 1]) box(a, d + side * 1.48, 3.75, 7.6, 3.36, 0.17, country ? 0x944f34 : 0x315054, side * pitch);
    }
    for (let i = roofStart; i < entries.length; i++) roofs.push(i);
    for (const u of [-2.25, 0, 2.25]) {
      box(a + u, d - 2.72, 1.54, 1.48, 0.1, 1.66, 0xfff6de);
      panes.push(entries.length);
      box(a + u, d - 2.79, 1.54, 1.29, 0.06, 1.46, 0x466068);
      box(a + u, d - 2.84, 1.54, 0.05, 0.04, 1.46, 0xe6d5be);
    }
  }
  return boxes;
}
