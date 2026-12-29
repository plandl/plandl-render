// A cup of coffee on its saucer, one design for each style, with steam over it. Millimetres.
import {
  CatmullRomCurve3,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  Shape,
  ShapeGeometry,
  TubeGeometry,
  Vector2,
  Vector3
} from "three";
import type { BufferGeometry, Material } from "three";
import type { StyleName } from "../types.js";
import { steam, surface } from "./effects.js";
import type { Detail } from "./index.js";

/** Points of a profile, millimetres: out from the middle, and up. */
type Profile = [number, number][];

// Glazed stoneware. The lip rolls back into the cup and the coffee sits
// inside that profile.
export function coffee(name: StyleName): Detail {
  const group = new Group();
  function add(geometry: BufferGeometry, material: Material): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  }
  function turn(material: Material, profile: Profile): void {
    add(
      new LatheGeometry(
        profile.map(([r, h]) => new Vector2(r, h)),
        64
      ).rotateX(Math.PI / 2),
      material
    );
  }
  const ceramic = (color: string, roughness = 0.26, metalness = 0): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness, metalness });
  function handle(material: Material, points: Profile, radius: number): void {
    const path = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)));
    add(new TubeGeometry(path, 40, radius, 12, false), material);
  }
  if (name === "art-deco") {
    // A flared porcelain bowl, stepped foot and gilt angular loop.
    const jade = ceramic("#09504b", 0.19);
    const brass = ceramic("#efbc63", 0.23, 0.56);
    turn(jade, [
      [0, 0],
      [45, 0],
      [77, 8],
      [86, 14],
      [86, 17],
      [82, 17],
      [74, 13],
      [40, 6],
      [0, 6]
    ]);
    turn(brass, [
      [86, 15],
      [86.3, 17],
      [85, 18],
      [82, 18],
      [81, 16.6]
    ]);
    turn(brass, [
      [75, 13.3],
      [75, 14],
      [73, 13.2],
      [73, 12.7]
    ]);
    turn(jade, [
      [0, 6],
      [34, 6],
      [34, 10],
      [27, 10],
      [27, 15],
      [36, 23],
      [43, 41],
      [49, 71],
      [53, 81],
      [50, 82],
      [47, 76],
      [45, 62],
      [0, 24]
    ]);
    turn(brass, [
      [34, 9],
      [34.3, 12],
      [27, 12],
      [27, 10]
    ]);
    turn(brass, [
      [51.8, 78],
      [54, 82],
      [53, 83],
      [50, 83],
      [48, 78]
    ]);
    handle(
      brass,
      [
        [47, 68],
        [61, 68],
        [76, 68],
        [77, 65],
        [77, 52],
        [76, 49],
        [59, 33],
        [55, 31],
        [38, 31]
      ],
      3.6
    );
  } else if (name === "country") {
    // Rounded, slip-banded earthenware on a cream saucer.
    const cream = ceramic("#ffefd2");
    const clay = ceramic("#ac4931", 0.38);
    turn(cream, [
      [0, 0],
      [37, 0],
      [55, 3],
      [77, 13],
      [82, 14],
      [82, 16],
      [81, 17],
      [75, 16],
      [54, 8],
      [39, 6],
      [0, 6]
    ]);
    turn(clay, [
      [0, 6],
      [29, 6],
      [29, 9],
      [36, 11],
      [47, 22],
      [53, 36],
      [54, 51],
      [51, 74],
      [51, 80],
      [50, 83],
      [48, 83],
      [47, 80],
      [46, 56],
      [38, 30],
      [0, 28]
    ]);
    turn(cream, [
      [51, 75],
      [51.4, 81],
      [50, 83.5],
      [48, 83.5],
      [46.8, 82],
      [46.7, 72]
    ]);
    turn(cream, [
      [52.2, 64],
      [52.5, 64.5],
      [52, 68],
      [51.5, 68.5]
    ]);
    handle(
      clay,
      [
        [49, 68],
        [69, 72],
        [80, 60],
        [78, 44],
        [65, 31],
        [48, 29]
      ],
      5.8
    );
  } else {
    // Matte cylindrical stoneware and a low, flat saucer.
    const slate = ceramic("#34444d", 0.54);
    const sand = ceramic("#eae5d9", 0.5);
    turn(sand, [
      [0, 0],
      [73, 0],
      [80, 4],
      [80, 9],
      [78, 10],
      [75, 10],
      [73, 6],
      [0, 6]
    ]);
    turn(slate, [
      [0, 6],
      [43, 6],
      [49, 9],
      [51, 14],
      [51, 81],
      [50, 83],
      [48, 83],
      [47, 81],
      [47, 22],
      [0, 21]
    ]);
    handle(
      slate,
      [
        [49, 68],
        [69, 68],
        [76, 65],
        [77, 59],
        [77, 34],
        [74, 28],
        [68, 27],
        [49, 27]
      ],
      4.8
    );
  }
  const brew = new MeshStandardMaterial({ color: "#814321", roughness: 0.48 });
  turn(brew, [
    [47, 75],
    [44, 74],
    [0, 74]
  ]);
  // A rosetta poured in milk foam, outlined by a ring of crema.
  const foam = new MeshStandardMaterial({ color: "#ffddaa", roughness: 0.55 });
  add(new RingGeometry(42, 46, 72), foam).position.z = 74.8;
  const heart = new Shape();
  heart.moveTo(0, 17);
  heart.bezierCurveTo(-19, 31, -5, 37, 0, 28);
  heart.bezierCurveTo(5, 37, 19, 31, 0, 17);
  const leaves = [heart];
  for (let i = 0; i < 6; i++) {
    const y = -31 + i * 8;
    const w = 35 - 0.023 * (y + 7) ** 2;
    for (const side of [-1, 1]) {
      const x = w * side;
      const leaf = new Shape();
      leaf.moveTo(0, y);
      leaf.quadraticCurveTo(x * 0.85, y + 1, x, y + 18);
      leaf.quadraticCurveTo(x * 0.65, y + 7, 0, y + 5);
      leaf.closePath();
      leaves.push(leaf);
    }
  }
  add(new ShapeGeometry(leaves), foam).position.z = 74.3;
  add(new PlaneGeometry(1.8, 53), foam).position.set(0, -6, 74.45);
  // Keep the saucer on the table as the handle turns to the other side.
  const cup = new Group();
  cup.add(...group.children.slice(name === "art-deco" ? 3 : 1));
  group.add(cup);
  const vapor = surface(160, 204, steam);
  vapor.position.z = 176;
  group.add(vapor);
  return {
    mesh: group,
    update(t, turned = 0) {
      cup.rotation.z = Math.PI * turned;
      vapor.material.seconds.value = t;
    }
  };
}
