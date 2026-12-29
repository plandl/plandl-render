// The leaves and blossom of the trees through the year: the card a flowering spray is drawn on, and how a crown's cards
// grow, turn and fall.
import { CanvasTexture, Color, DynamicDrawUsage, SRGBColorSpace } from "three";
import type { InstancedMesh } from "three";
import { autumnColour, clumpGrowth, clumpTurn, PLANT_KINDS, plantSeed } from "../season.js";
import type { Season } from "../season.js";
import type { TreeSpec } from "./types.js";

/** A flowering spray, which grows along the same branch axis as the leaf card. */
export function blossomSpray(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d")!;
  const petals = ["#fff3f4", "#ffc6d9", "#ff9cbf", "#ffd6dd"];
  for (let i = 0; i < 46; i++) {
    const angle = 2.4 * i;
    const r = Math.sqrt((i + 0.5) / 46);
    c.save();
    c.translate(128 + Math.cos(angle) * r * 111, 128 + Math.sin(angle) * r * 111);
    c.rotate(angle);
    c.fillStyle = petals[i % 4]!;
    for (let j = 0; j < 5; j++) {
      c.rotate(Math.PI * 0.4);
      c.beginPath();
      c.ellipse(0, 7, 5.5, 8, 0, 0, 2 * Math.PI);
      c.fill();
    }
    c.fillStyle = "#d55272";
    c.beginPath();
    c.arc(0, 0, 4.2, 0, 2 * Math.PI);
    c.fill();
    c.restore();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}

/**
 * Shows a season on a mesh of leaves or blossoms, `types` being the tree each card is on. The full-sized transforms are
 * kept and reused for every date, whichever way the days go. The timing varies by branch, so a crown thins gradually
 * before it goes bare.
 */
export function canopy(mesh: InstancedMesh, types: readonly TreeSpec["type"][]): (season: Season) => void {
  const flowers = mesh.name === "blossoms";
  const colours = mesh.instanceColor!;
  const rest = mesh.instanceMatrix.array.slice();
  const greens = colours.array.slice();
  const fresh = new Color(0x9ac845);
  const color = new Color();
  const clumps = types.map((type, i) => {
    const seed = plantSeed(rest[i * 16 + 12]! * 1000, rest[i * 16 + 13]! * 1000, i);
    const kind = type === "BIRCH" ? PLANT_KINDS.birch : type === "FRUIT" ? PLANT_KINDS.fruit : PLANT_KINDS.tree;
    const fall = new Color().setRGB(...autumnColour(kind, seed), SRGBColorSpace);
    return { seed, fall, fruit: type === "FRUIT" };
  });
  mesh.computeBoundingSphere();
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  colours.setUsage(DynamicDrawUsage);
  mesh.userData.noAO = true;
  const keys = flowers ? (["blossom"] as const) : (["blossom", "leaves", "turn", "fresh"] as const);
  let last: Season | undefined;
  return (season) => {
    const before = last;
    if (before && keys.every((key) => season[key] === before[key])) return;
    last = season;
    mesh.visible = (flowers ? season.blossom : season.leaves) > 0;
    if (!mesh.visible) return;
    const matrices = mesh.instanceMatrix.array;
    clumps.forEach(({ seed, fall, fruit }, i) => {
      const fullness = flowers ? season.blossom : season.leaves * (fruit ? 1 - 0.7 * season.blossom : 1);
      const scale = clumpGrowth(fullness, seed);
      const start = i * 16;
      for (let j = start; j < start + 12; j++) matrices[j] = rest[j]! * scale;
      if (flowers) return;
      color
        .fromArray(greens, i * 3)
        .lerp(fresh, season.fresh * (0.4 + seed * 0.45))
        .lerp(fall, clumpTurn(season.turn, seed));
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (!flowers) colours.needsUpdate = true;
  };
}
