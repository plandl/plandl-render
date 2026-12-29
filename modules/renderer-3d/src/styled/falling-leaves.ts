// The leaves that come down in autumn: from the garden's trees and those round it, each on a course of its own that is
// worked out from the time, so a paused or skipped frame changes nothing. Most lie where they fell; a few drift.
import { Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, MeshStandardMaterial, Object3D } from "three";
import { smoothstep, underCover } from "../season.js";
import type { CoverGrid, Season } from "../season.js";
import { autumnLeaf } from "./groundcover.js";
import { dropsLeaves } from "./tree-regions.js";
import type { TreeSpec } from "./types.js";

/** One leaf's fall, metres and seconds. */
interface Fall {
  x: number;
  y: number;
  z: number;
  angle: number;
  /** How high in the crown it hangs, and how long it takes to come down. */
  height: number;
  flight: number;
  /** When it goes, from 0 to 1 over the autumn. */
  phase: number;
  wind: number;
  size: number;
  colour: Color;
}

const LEAVES_PER_TREE = 125;
const MOST_LEAVES = 3200;
const COLOURS = [0xffbf36, 0xe86917, 0xc53613, 0xf59917];
/** One leaf in so many is still on its way down. */
const DRIFTING = 4;

/** Whether any leaf is down, or coming down. */
export function leavesFall(season: Season): boolean {
  return season.snow < 1 && (season.fallen > 0 || season.turn * season.leaves > 0);
}

function falls(trees: readonly TreeSpec[]): Fall[] {
  const crowns = trees.filter((tree) => dropsLeaves(tree.type));
  // Half of them under the small trees near the house, where they are seen from close by.
  const foreground = crowns.filter((tree) => tree.type === "FRUIT");
  let seed = 792;
  const random = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  return Array.from({ length: Math.min(MOST_LEAVES, crowns.length * LEAVES_PER_TREE) }, (_, i): Fall => {
    const pool = foreground.length && i % 2 ? foreground : crowns;
    const tree = pool[Math.floor(random() * pool.length)]!;
    const angle = random() * 2 * Math.PI;
    const r = tree.r * Math.sqrt(random());
    const height = tree.base + (tree.h - tree.base) * (0.2 + 0.7 * random());
    return {
      x: tree.x + Math.cos(angle) * r,
      y: tree.y + Math.sin(angle) * r,
      z: tree.z + 0.015 + random() * 0.018,
      angle,
      height,
      phase: random(),
      flight: Math.max(3.6, height / (0.68 + random() * 0.48)),
      wind: (random() - 0.24) * 4,
      size: 0.047 + 0.049 * random(),
      colour: new Color(COLOURS[i % COLOURS.length])
    };
  });
}

export class FallingLeaves {
  readonly group = new Group();
  private readonly falls: Fall[];
  private readonly mesh: InstancedMesh;
  private readonly pose = new Object3D();

  constructor(
    trees: readonly TreeSpec[],
    private readonly covers: CoverGrid
  ) {
    this.falls = falls(trees);
    const material = new MeshStandardMaterial({ roughness: 1, side: DoubleSide, vertexColors: true, emissive: 0x240900 });
    this.mesh = new InstancedMesh(autumnLeaf(), material, this.falls.length);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.group.add(this.mesh);
  }

  /** Puts the leaves where they are `seconds` on, and says whether any is moving. `still`: only those that lie. */
  update(season: Season, seconds: number, still: boolean): boolean {
    const { mesh, pose } = this;
    mesh.visible = this.falls.length > 0 && leavesFall(season);
    if (!mesh.visible) return false;
    const intensity = Math.min(1, season.turn * 3) * season.leaves;
    let count = 0;
    for (const [i, leaf] of this.falls.entries()) {
      // How far it is down: 1 on the ground, and gone a little after.
      let t = 2;
      if (i % DRIFTING === 0 && !still && intensity > 0) {
        // Each waits a while of its own before it goes again, so no two crowns empty together.
        const cycle = leaf.flight + 0.85 + 9 / (0.3 + intensity * 2);
        t = ((seconds + leaf.phase * cycle) % cycle) / leaf.flight;
        if (t <= 0 || t > 1.35) continue;
      } else if (leaf.phase >= season.fallen) continue;
      const fallen = Math.min(1, t);
      const swing = leaf.angle + 4.25 * fallen;
      const x = leaf.x + leaf.wind * fallen + Math.sin(swing * 2) * 0.32;
      const y = leaf.y - fallen * 2.2 + Math.cos(swing) * 0.42;
      const z = leaf.z + leaf.height * (1 - fallen) * (1 + 0.02 * Math.sin(swing * 3));
      if (underCover(this.covers, x, y, z)) continue;
      const fade = t < 2 ? smoothstep(1.35, 1, t) : 1;
      const spin = smoothstep(1, 0.88, fallen);
      pose.position.set(x, y, z);
      pose.rotation.set(spin * Math.sin(swing * 3), spin * Math.cos(swing * 2), swing);
      pose.scale.setScalar(leaf.size * fade * smoothstep(0, 0.1, t) * (1 - season.snow));
      pose.updateMatrix();
      mesh.setColorAt(count, leaf.colour);
      mesh.setMatrixAt(count++, pose.matrix);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (count && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return !still && season.leaves > 0 && season.turn > 0;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
  }
}
