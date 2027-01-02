import { CircleGeometry, Color, Group, Mesh, MeshStandardMaterial } from "three";
import type { SceneApartment } from "./apartment.js";
import { copies, cube, disposeAll, far } from "./city-mesh.js";
import { cityPlan, STREET } from "./city-plan.js";

// The city outside an apartment's windows in the plain look: grey blocks on a grey ground with its streets, where the
// Modern style has its buildings (styled/city.ts).

const GREYS = ["#eef0f1", "#e0e4e6", "#f6f7f7", "#d6dbde", "#e8eaea"] as const;

/** What every block comes to at night. */
const NIGHT = new Color("#5f74a8");

export function cityBlocks(apartment: SceneApartment): { group: Group; evening(dusk: number): void; dispose(): void } {
  const plan = cityPlan(apartment, "modern");
  const group = new Group();
  group.position.set(plan.at.x, plan.at.y, plan.base);
  group.rotation.z = -plan.turn;
  const matts: Array<{ material: MeshStandardMaterial; day: Color }> = [];
  const matt = (colour: string): MeshStandardMaterial => {
    const material = new MeshStandardMaterial({ color: colour, roughness: 1 });
    matts.push({ material, day: new Color(colour) });
    return material;
  };
  const blocks = plan.buildings.map(({ x, y, z, w, d, h, hue, tone }) => ({
    at: [x, y, z + h / 2] as const,
    size: [w, d, h] as const,
    colour: new Color(GREYS[Math.floor(hue * GREYS.length)]!).offsetHSL(0, 0, (tone - 0.5) * 0.06)
  }));
  group.add(copies(cube(), matt("#ffffff"), blocks));
  const ground = far(new Mesh(new CircleGeometry(plan.reach * 2, 48), matt("#cfd4d2")));
  group.add(ground);
  // The streets, those along the apartment's front and those across them.
  const streets = [];
  const length = plan.reach * 3;
  for (let k = -Math.ceil(plan.reach / plan.pitch.y); k * plan.pitch.y < plan.reach; k += 1) {
    streets.push({ at: [0, plan.street.y - STREET.wide / 2 - k * plan.pitch.y, 0] as const, size: [length, STREET.to - STREET.from, 0.04] as const });
  }
  for (let k = -Math.ceil(plan.reach / plan.pitch.x); k * plan.pitch.x < plan.reach; k += 1) {
    streets.push({ at: [plan.street.x + k * plan.pitch.x, 0, 0.01] as const, size: [STREET.crossRoad * 2, length, 0.04] as const });
  }
  group.add(copies(cube(), matt("#a9b0b4"), streets));
  return {
    group,
    // The rooms' lamps light everything in the plain look (viewer.ts LAMP_FILL), but not the city.
    evening: (dusk) => matts.forEach(({ material, day }) => void material.color.copy(day).lerp(NIGHT, dusk)),
    dispose: () => disposeAll(group)
  };
}

