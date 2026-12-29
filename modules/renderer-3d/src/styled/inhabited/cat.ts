// A cat asleep on the sofa: a grey one, a tuxedo or a ginger tabby, breathing and twitching its ears.
import { CatmullRomCurve3, Color, Float32BufferAttribute, Group, MathUtils, Mesh, SphereGeometry, TubeGeometry, Vector3 } from "three";
import type { BufferGeometry, Material, Object3D } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { StyleName } from "../types.js";
import type { Detail } from "./index.js";

// Base, highlights, markings and bib.
const coats: Record<StyleName, [string, string, string, string]> = {
  modern: ["#687789", "#a1afbc", "#475569", "#edf0ef"],
  "art-deco": ["#1b1d28", "#414251", "#181823", "#fff6e3"],
  country: ["#d57833", "#ef9b50", "#8c391d", "#fff0ce"]
};
const ink = new Color("#160f14");
const pink = new Color("#cc6860");
const { sin, cos, PI } = Math;
const smooth = MathUtils.smoothstep;

/** A colour, or one worked out at each vertex. */
type Paint = Color | ((x: number, y: number, z: number, index: number) => Color);
type Triple = [number, number, number];

// Work in millimetres around the seat. Bake the coat markings and small
// details into each moving part, so the entire cat takes four draw calls.
export function sleepingCat(material: Material, name: StyleName): Detail {
  const colours = coats[name];
  const base = new Color(colours[0]);
  const light = new Color(colours[1]);
  const mark = new Color(colours[2]);
  const milk = new Color(colours[3]);
  const tuxedo = name === "art-deco";
  const plush = name === "modern";
  const stripe = tuxedo ? 0 : plush ? 0.18 : 1;
  const cat = new Group();
  const pieces: BufferGeometry[] = [];
  function paint(geometry: BufferGeometry, color: Paint): BufferGeometry {
    const position = geometry.getAttribute("position");
    const colors: number[] = [];
    for (let i = 0; i < position.count; i++) {
      const c = typeof color === "function" ? color(position.getX(i), position.getY(i), position.getZ(i), i) : color;
      colors.push(c.r, c.g, c.b);
    }
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    geometry.deleteAttribute("uv");
    pieces.push(geometry);
    return geometry;
  }
  function part(parent: Object3D): Mesh {
    const mesh = new Mesh(mergeGeometries(pieces), material);
    for (const g of pieces) g.dispose();
    pieces.length = 0;
    mesh.receiveShadow = mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function oval(color: Paint, x: number, y: number, z: number, rx: number, ry: number, rz: number, n = 24): void {
    paint(new SphereGeometry(1, n, n / 2).rotateX(PI / 2), color)
      .scale(rx, ry, rz)
      .translate(x, y, z);
  }
  function curve(color: Paint, points: Triple[], radius: number | ((t: number) => number), steps = 14): void {
    const spine = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
    const sides = steps > 20 ? 24 : 10;
    const tube = new TubeGeometry(spine, steps, 1, sides, false);
    const v = tube.getAttribute("position");
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const c = spine.getPointAt(t);
      const r = typeof radius === "function" ? radius(t) : radius;
      for (let j = 0; j <= sides; j++) {
        const k = i * (sides + 1) + j;
        const p = new Vector3().fromBufferAttribute(v, k).sub(c).multiplyScalar(r).add(c);
        v.setXYZ(k, p.x, p.y, p.z);
      }
    }
    tube.computeVertexNormals();
    paint(tube, color);
  }

  // The spine curls from the rump around the far side to the tucked chin.
  const flank: Paint = (x, y, z) => {
    const band = cos(22 * (x + 0.28 * y * y + 0.11 * sin(4 * y)));
    return light
      .clone()
      .lerp(base, smooth(z, -0.5, 0.8))
      .lerp(mark, smooth(band, 0.24, 0.95) * smooth(z + y * 0.35, -0.3, 0.8) * stripe * 0.83)
      .lerp(milk, smooth(-z - y, 0.47, 1.1));
  };
  oval(flank, 12, 43, 82, 182, 115, plush ? 103 : 94, 88);
  oval(flank, 92, 1, 79, 111, 129, plush ? 99 : 91, 88);
  oval(milk, -16, -49, 48, 96, 68, 56, 36);
  oval(base, -111, 23, 76, 80, 97, 78, 48);
  const body = part(cat);

  // Tail sweeps across the near paw. The pale tip tapers into the cushion.
  curve(
    (_x, _y, _z, i) => {
      const t = Math.floor(i / 25) / 100;
      return base
        .clone()
        .lerp(mark, smooth(cos(t * 40), -0.3, 0.7) * stripe * 0.85)
        .lerp(milk, smooth(t, 0.79, 0.84));
    },
    [
      [160, 56, 67],
      [199, 3, 50],
      [191, -68, 35],
      [142, -117, 30],
      [65, -144, 27],
      [-11, -140, 24],
      [-57, -111, 20],
      [-59, -93, 19]
    ],
    (t) => (31 - t * 9 - 21 * smooth(t, 0.93, 1)) * (plush ? 1.16 : tuxedo ? 0.87 : 1),
    100
  );
  for (const x of [-143, -96]) {
    oval(milk, x, -103, 24, 28, 39, 25);
    for (const dx of [-9, 9])
      curve(
        milk.clone().lerp(mark, 0.48),
        [
          [x + dx, -140, 20],
          [x + dx, -139, 29],
          [x + dx, -134, 35]
        ],
        1.15
      );
  }
  part(cat);

  const coat: Paint = (x, y, z) => {
    const c = base.clone().lerp(light, smooth(-y, 0, 0.85));
    // The tuxedo's white bib narrows to a blaze between the eyes.
    if (tuxedo) return c.lerp(milk, smooth(0.16 - 0.46 * z - Math.abs(x) * (0.5 + smooth(z, -0.35, 0)), -0.03, 0.05));
    const brow = cos(24 * x + 1.8 * x * sin(8 * z));
    const cheeks = cos(25 * (z - 0.27 * y));
    const stripes =
      smooth(brow, 0.12, 0.9) * smooth(z, 0.23 + 0.12 * cos(12 * x), 0.7) +
      smooth(cheeks, 0.05, 0.85) * smooth(Math.abs(x), 0.55, 0.95) * (1 - smooth(z, 0.08, 0.32));
    return c.lerp(mark, stripes * stripe * 0.87).lerp(milk, smooth(-z - 0.2 * Math.abs(x), 0.03, 0.32));
  };
  oval(coat, 0, 0, 0, 79, 65, 66, 112);
  for (const s of [-1, 1]) {
    // Slightly upturned eyelid ends, following the cheek's curvature.
    curve(
      ink,
      [
        [s * 12, -64, 4],
        [s * 22, -63, 0],
        [s * 33, -59, 0],
        [s * 42, -55, 4],
        [s * 47, -52, 9]
      ],
      (t) => 0.45 + 2.4 * sin(PI * t) ** 0.6
    );
    oval(milk, s * 14, -58, -18, 23, 17, 19);
    for (let j = 0; j < 3; j++) {
      const z = -11 - j * 5;
      curve(
        milk,
        [
          [s * 28, -70, z],
          [s * 54, -78, z + 3 - j * 3],
          [s * 92, -81, z + 10 - j * 9]
        ],
        (t) => 0.92 - 0.8 * t
      );
      oval(mark, s * (22 + j * 2), -74 + j, z - 2, 1.12, 1.12, 1.12, 10);
    }
    curve(
      ink,
      [
        [0, -75, -12],
        [s * 4, -75, -19],
        [s * 10, -75, -20],
        [s * 14, -75, -18]
      ],
      1.05
    );
  }
  oval(pink, 0, -74, -9, 9, 5, 6);
  const head = part(cat);
  if (plush) head.scale.set(1.11, 1.04, 1.07);
  if (tuxedo) head.scale.x = 0.94;
  head.position.set(-101, -54, 93);
  head.rotation.set(0.05, -0.14, 0.22, "ZYX");

  for (const s of [-1, 1]) {
    // Round the outer edge and scoop a pink inner ear out of a tapered shell.
    const ear = new SphereGeometry(1, 40, 28).rotateX(PI / 2);
    paint(ear, (x, y, z) =>
      base
        .clone()
        .lerp(pink, smooth(-y, 0.43, 0.6))
        .lerp(milk, smooth(-y, 0.33, 0.44) * (1 - smooth(-y, 0.44, 0.57)))
    );
    const v = ear.getAttribute("position");
    for (let i = 0; i < v.count; i++) {
      const t = 0.5 + v.getZ(i) * 0.5;
      v.setXYZ(
        i,
        s * (44 + 21 * t) + v.getX(i) * (43 - 37 * t),
        6 * t + v.getY(i) * (30 - 23 * t) + 15 * smooth(-v.getY(i), 0.45, 1),
        t * (plush ? 67 : tuxedo ? 91 : 81)
      );
    }
    ear.computeVertexNormals();
  }
  const ears = part(head);
  ears.position.z = 22;
  return {
    mesh: cat,
    // Petted, it lifts its head and turns it to whoever is there.
    update(t, attention = 0) {
      const breath = Math.sin(t * 1.83 + 0.18 * Math.sin(0.74 * t));
      body.scale.z = 1 + 0.026 * breath;
      body.scale.y = 1 + 0.012 * breath;
      head.position.z = 93 + 1.4 * breath + 67 * attention;
      head.rotation.x = 0.05 - 0.32 * attention;
      head.rotation.z = 0.22 + 0.66 * attention;
      ears.rotation.x = 0.14 * Math.pow(0.5 + 0.5 * Math.cos(0.64 * t), 80) * Math.sin(17 * t);
    }
  };
}
