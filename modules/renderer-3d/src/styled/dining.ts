// Dining tables dressed for a style: a rug under each, flowers in a vase of the style's own, and prints on the wall
// nearby, all drawn in code.
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3
} from "three";
import type { BufferGeometry, MeshStandardMaterialParameters } from "three";
import { tableFlowers } from "@plandl/core/geometry";
import { wallRuns } from "./interior.js";
import type { WallRun } from "./interior.js";
import { lightMaterials } from "./lighting.js";
import type { LightingUniforms } from "./lighting.js";
import type { Artwork, Decor, DisposableGroup, PlacedRoom, Point, SitePlan, StyledModel, StyleName } from "./types.js";

/** Each style's cream, green, clay, gold and ink. */
const PALETTES: Record<StyleName, readonly [cream: string, green: string, clay: string, gold: string, ink: string]> = {
  modern: ["#e9deca", "#386066", "#bc5735", "#c99c5d", "#213d44"],
  "art-deco": ["#eddbac", "#153e42", "#be7547", "#dda957", "#12232f"],
  country: ["#f0dfbd", "#637961", "#a44431", "#d9a353", "#543b38"]
};
const TAU = Math.PI * 2;

type Spot = readonly [number, number];

/** A canvas and the few shapes the prints and rugs are made of. */
class Painting {
  readonly canvas: HTMLCanvasElement;
  readonly c: CanvasRenderingContext2D;

  constructor(width: number, height: number) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = width;
    this.canvas.height = height;
    this.c = this.canvas.getContext("2d")!;
  }

  rect(color: string, x: number, y: number, w: number, h: number): void {
    this.c.fillStyle = color;
    this.c.fillRect(x, y, w, h);
  }

  disc(color: string, x: number, y: number, r: number): void {
    this.c.beginPath();
    this.c.arc(x, y, r, 0, TAU);
    this.c.fillStyle = color;
    this.c.fill();
  }

  shape(color: string, points: readonly Spot[]): void {
    this.trace(points);
    this.c.fillStyle = color;
    this.c.fill();
  }

  line(color: string, points: readonly Spot[], weight: number): void {
    this.trace(points);
    this.stroke(color, weight);
  }

  /** Strokes the path drawn on `c`. */
  stroke(color: string, weight: number): void {
    this.c.strokeStyle = color;
    this.c.lineWidth = weight;
    this.c.stroke();
  }

  texture(): CanvasTexture {
    const texture = new CanvasTexture(this.canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  }

  private trace(points: readonly Spot[]): void {
    this.c.beginPath();
    for (const [x, y] of points) this.c.lineTo(x, y);
  }
}

/** Sunbursts: over waves of scales, behind a stepped skyline, and over bold slopes. */
function decoPrint(p: Painting, index: number): void {
  const [, green, clay, gold, ink] = PALETTES["art-deco"];
  const { c } = p;
  p.rect(index === 1 ? green : ink, 0, 0, 512, 704);
  const x = [330, 256, 170][index]!;
  for (let i = 0; i < 48; i += 1) {
    const a = (i * TAU) / 48;
    p.line(
      gold,
      [
        [x, 280],
        [x + 700 * Math.cos(a), 280 + 700 * Math.sin(a)]
      ],
      2
    );
  }
  p.disc(gold, x, 280, 91);
  if (index === 1) {
    for (const [left, top, w] of [
      [32, 430, 80],
      [92, 360, 95],
      [316, 308, 82],
      [377, 466, 122],
      [173, 228, 148]
    ] as const) {
      p.rect(ink, left, top, w, 480);
      p.rect(ink, left + w * 0.2, top - 44, w * 0.6, 48);
      p.rect(gold, left + w * 0.5, top - 90, 4, 90);
      for (let i = 1; i < 6; i += 1) p.rect(i === 3 ? gold : clay, left + (i * w) / 6, top + 14, 4, 421);
    }
  } else if (index === 2) {
    p.shape(clay, [
      [20, 545],
      [314, 227],
      [478, 518],
      [478, 669],
      [20, 669]
    ]);
    p.shape(green, [
      [20, 315],
      [312, 660],
      [20, 662]
    ]);
    p.shape(ink, [
      [0, 662],
      [470, 416],
      [470, 662]
    ]);
    for (let i = 0; i < 8; i += 1)
      p.line(
        gold,
        [
          [0, 660 + i * 21],
          [470, 414 + i * 21]
        ],
        4
      );
  } else {
    for (const [j, color] of [clay, green, ink].entries()) {
      const y = 360 + j * 130;
      for (let i = -1; i < 4; i += 1) {
        const cx = i * 220 + 110 * (j % 2);
        p.disc(color, cx, y + 118, 145);
        for (let r = 140; r > 30; r -= 19) {
          c.beginPath();
          c.arc(cx, y + 118, r, Math.PI, TAU);
          p.stroke(gold, 3);
        }
      }
    }
  }
}

/** Hills and cypresses: with a farmhouse, with a stream, and a row of trees alone. */
function countryPrint(p: Painting, index: number): void {
  const [cream, green, clay, gold, ink] = PALETTES.country;
  const { c } = p;
  p.rect("#bed2cc", 0, 0, 512, 340);
  p.disc("#fff4cc", index === 1 ? 164 : 345, 185, 68);
  for (const [j, color] of ["#8daba2", "#788e76", "#d9b86b", "#b48548", green, "#385947"].entries()) {
    const ridge = Array.from(
      { length: 80 },
      (_, k): Spot => [k * 7, 285 + j * 63 + Math.sin(k * 0.08 + index + j * 2) * 38 + Math.cos(k * 0.17 + j) * 9]
    );
    p.shape(color, [...ridge, [550, 710], [0, 710]]);
  }
  const x = 170 + index * 80;
  if (index === 0) {
    p.rect(cream, x, 380, 93, 69);
    p.shape(clay, [
      [x - 12, 383],
      [x + 42, 340],
      [x + 104, 383]
    ]);
    p.rect(ink, x + 36, 411, 18, 38);
  } else if (index === 1) {
    p.shape("#adc9c4", [
      [45, 414],
      [334, 438],
      [115, 526],
      [470, 575],
      [470, 662],
      [321, 662],
      [45, 552],
      [232, 449]
    ]);
  }
  for (const dx of index === 2 ? [-220, -118, -69, -19, 65, 90] : [-67, -37, 134]) {
    p.rect(ink, x + dx, 355, 5, 100);
    c.beginPath();
    c.ellipse(x + dx, 366, 15, 66 + dx * 0.12, 0, 0, TAU);
    c.fillStyle = "#294e43";
    c.fill();
  }
  for (let i = 0; i < 100; i += 1) p.disc(i % 3 ? cream : gold, 256 + 225 * Math.sin(i * 7.1), 600 + 60 * Math.cos(i * 2.8), 2 + (i % 4));
}

/** Plain discs, arches and stripes. */
function modernPrint(p: Painting, index: number): void {
  const [cream, green, clay, gold, ink] = PALETTES.modern;
  const { c } = p;
  p.rect("#dcd1bb", 0, 0, 512, 704);
  if (index === 1) {
    p.rect(green, 42, 42, 428, 620);
    p.disc(gold, 272, 229, 115);
    p.shape(clay, [
      [42, 438],
      [470, 212],
      [470, 662],
      [42, 662]
    ]);
    for (let i = 0; i < 10; i += 1)
      p.line(
        cream,
        [
          [42, 278 + i * 18],
          [470, 520 + i * 18]
        ],
        5
      );
    return;
  }
  p.disc(index === 0 ? clay : green, index === 0 ? 168 : 229, 217, 114);
  p.disc(green, 416, 632, 264);
  p.disc(gold, 56, 648, 206);
  for (let i = 0; i < 9; i += 1) {
    const r = 66 + i * 12;
    c.beginPath();
    c.arc(256, 400, r, Math.PI, TAU);
    c.lineTo(256 + r, 700);
    p.stroke(ink, 5);
  }
}

const PRINTS: Record<StyleName, (p: Painting, index: number) => void> = { modern: modernPrint, "art-deco": decoPrint, country: countryPrint };

/** One of a style's three prints, with a cream margin. */
function print(style: StyleName, index: number): CanvasTexture {
  const p = new Painting(512, 704);
  p.rect(PALETTES[style][0], 0, 0, 512, 704);
  p.c.save();
  p.c.beginPath();
  p.c.rect(42, 42, 428, 620);
  p.c.clip();
  PRINTS[style](p, index);
  p.c.restore();
  return p.texture();
}

/** A style's rug. */
function textile(style: StyleName): CanvasTexture {
  const [cream, green, clay, gold, ink] = PALETTES[style];
  const p = new Painting(1024, 768);
  const { c } = p;
  const border = (color: string, d: number, w: number): void => {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.strokeRect(d, d, 1024 - 2 * d, 768 - 2 * d);
  };
  const diamond = (color: string, x: number, y: number, r: number): void =>
    p.shape(color, [
      [x - r, y],
      [x, y - r],
      [x + r, y],
      [x, y + r]
    ]);
  if (style === "art-deco") {
    p.rect(green, 0, 0, 1024, 768);
    for (let y = 0; y < 11; y += 1) {
      for (let x = 0; x < 11; x += 1) {
        for (let r = 12; r <= 66; r += 12) {
          c.beginPath();
          c.arc(x * 104 + (y % 2) * 52, y * 78, r, Math.PI * 1.18, Math.PI * 1.82);
          p.stroke("#477165", 3);
        }
      }
    }
    border(ink, 27, 52);
    border(gold, 10, 5);
    border(gold, 44, 4);
    border(gold, 59, 2);
    for (const x of [46, 978]) {
      for (const y of [46, 722]) {
        diamond(gold, x, y, 30);
        p.disc(ink, x, y, 10);
      }
    }
  } else if (style === "country") {
    p.rect(clay, 0, 0, 1024, 768);
    border(cream, 38, 64);
    border(green, 40, 38);
    border(gold, 80, 6);
    for (let y = 0; y < 12; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        const a = 32 + x * 64,
          b = 32 + y * 64;
        const edge = x === 0 || x === 15 || y === 0 || y === 11;
        const r = edge ? 13 : 24;
        diamond(edge ? clay : (x + y) % 2 ? gold : cream, a, b, r);
        p.disc(edge ? cream : green, a, b, r * 0.5);
      }
    }
  } else {
    p.rect(cream, 0, 0, 1024, 768);
    p.disc("#c2c8b6", 110, 96, 331);
    p.disc("#d59369", 940, 678, 299);
    for (let i = 0; i < 10; i += 1) {
      c.beginPath();
      c.arc(386, 430, 265 + i * 14, 0, Math.PI * 1.5);
      c.lineTo(1100, 165 - i * 14);
      p.stroke(green, 5);
    }
    border(cream, 12, 17);
    border(ink, 24, 3);
  }
  // Warp and weft.
  for (let i = 0; i < 1024; i += 3) {
    p.rect("#ffffff22", i, 0, 1, 768);
    p.rect("#24150733", 0, i, 1024, 1);
  }
  return p.texture();
}

/** The middle of a footprint's corners, metres. */
const middle = (points: readonly Point[]): Vector3 =>
  points.reduce<Vector3>((sum, p) => sum.add(new Vector3(p.x, p.y, 0)), new Vector3()).multiplyScalar(0.001 / points.length);

const rugsMeet = (a: Extract<Decor, { type: "rug" }>, x: number, y: number, position: Vector3): boolean =>
  Math.abs(position.x - a.position.x) < (x + (a.angle ? a.depth : a.width)) / 2 &&
  Math.abs(position.y - a.position.y) < (y + (a.angle ? a.width : a.depth)) / 2;

/**
 * Marks the tables, and lists what dresses them: flowers where the plan has a vase, in place of the scene's own, and a
 * rug and pictures by each dining table.
 */
export function diningModel(model: StyledModel, plan: SitePlan): StyledModel {
  const tables = new Map(plan.furniture.filter((f) => f.type === "TABLE").map((f) => [`${f.prefix ?? ""}furniture@${f.location.line}`, f]));
  const decor: Decor[] = [];
  const diningRooms = new Set<PlacedRoom>();
  const solids = model.solids.map((s) => {
    const table = tables.get(s.id);
    if (!table || !s.parts) return s;
    // The vase and its flowers come after the table's own parts, from the pot that stands on the top.
    const start = table.flowers ? s.parts.findIndex((p) => p.material === "pot" && p.bottom === s.top) : -1;
    const vase = s.parts[start];
    if (vase) {
      const position = middle(vase.footprint);
      position.z = vase.bottom / 1000;
      decor.push({ type: "bouquet", position, storey: s.storey, scale: tableFlowers(table.width, table.depth) / 300 });
    }
    const room = plan.rooms.find((r) => r.name === table.room && r.storey === table.storey);
    const dining = room?.type === "ROOM" && !room.half && (room.roomType === "LIVING" || room.roomType === "DINING");
    if (dining && table.tableType !== "COFFEE" && table.depth >= 700) {
      diningRooms.add(room);
      const position = middle(s.footprint);
      const { minX, maxX, minY, maxY } = room.bounds;
      // The rug's length along an axis, moved off the table's middle where a wall is near; 0 where there is no room for one.
      const size = (key: "x" | "y", min: number, max: number): number => {
        const mid = position[key] * 1000;
        const span = 2 * Math.max(...s.footprint.map((p) => Math.abs(p[key] - mid)));
        const low = Math.max(min + 85, mid - span / 2 - 810),
          high = Math.min(max - 85, mid + span / 2 + 810);
        position[key] = (low + high) / 2000;
        return high - low >= span + 220 && mid >= low && mid <= high ? (high - low) / 1000 : 0;
      };
      const x = size("x", minX, maxX),
        y = size("y", minY, maxY);
      position.z = s.bottom / 1000 + 0.006;
      if (x && y && !decor.some((d) => d.type === "rug" && d.storey === s.storey && rugsMeet(d, x, y, position))) {
        decor.push({ type: "rug", position, storey: s.storey, angle: y > x ? Math.PI / 2 : 0, width: Math.max(x, y), depth: Math.min(x, y) });
      }
    }
    return { ...s, table: true, parts: vase ? s.parts.slice(0, start) : s.parts };
  });
  return { ...model, solids, decor, artwork: galleryLayout(plan, model, diningRooms) };
}

/** Up to three pictures in a row in each room, on its longest wall clear of openings and tall furniture. */
function galleryLayout(plan: SitePlan, model: StyledModel, rooms: ReadonlySet<PlacedRoom>): Artwork[] {
  const art: Artwork[] = [];
  if (!rooms.size) return art;
  const runs = wallRuns(plan, model);
  for (const room of rooms) {
    let best: { run: WallRun; span: number; mid: number } | undefined;
    for (const run of runs.filter((r) => r.room === room)) {
      const { vertical, sign, face, storey, floor, start, end } = run;
      if ((room.roomHeight ?? model.storeys[storey]!.height) < 2250) continue;
      const taken: Array<{ a: number; b: number }> = [...run.holes];
      for (const s of model.solids) {
        if (s.storey !== storey || !s.id.includes("furniture@") || s.bottom > floor + 2150) continue;
        if (s.top < floor + 970 && !s.parts?.some((p) => p.top >= floor + 970)) continue;
        const d = s.footprint.map((p) => sign * ((vertical ? p.x : p.y) - face));
        if (Math.min(...d) > 200 || Math.max(...d) < 0) continue;
        const u = s.footprint.map((p) => (vertical ? p.y : p.x));
        taken.push({ a: Math.min(...u), b: Math.max(...u) });
      }
      let cursor = start;
      for (const h of [...taken.sort((a, b) => a.a - b.a), { a: end, b: end }]) {
        const span = Math.min(end, h.a) - cursor;
        if (span >= 1000 && (!best || span > best.span)) best = { run, span, mid: cursor + span / 2 };
        cursor = Math.max(cursor, h.b);
      }
    }
    if (!best) continue;
    const {
      span,
      mid,
      run: { vertical, sign, face, storey, floor }
    } = best;
    const count = Math.min(3, Math.floor((span - 100) / 900));
    for (let i = 0; i < count; i += 1) {
      const u = mid + (i - (count - 1) / 2) * 900,
        v = face + sign * 22;
      art.push({
        x: (vertical ? v : u) / 1000,
        y: (vertical ? u : v) / 1000,
        z: (floor + 1560) / 1000,
        w: 0.68,
        angle: vertical ? (sign * Math.PI) / 2 : sign === 1 ? Math.PI : 0,
        storey
      });
    }
  }
  return art;
}

/** Each style's vase, turned about its middle: radius and height, metres. */
const VASES: Record<StyleName, readonly Spot[]> = {
  modern: [
    [0, 0],
    [0.062, 0],
    [0.094, 0.046],
    [0.096, 0.116],
    [0.078, 0.172],
    [0.04, 0.2],
    [0.04, 0.245]
  ],
  "art-deco": [
    [0, 0],
    [0.085, 0],
    [0.085, 0.02],
    [0.06, 0.026],
    [0.1, 0.16],
    [0.1, 0.18],
    [0.056, 0.207],
    [0.056, 0.235]
  ],
  country: [
    [0, 0],
    [0.069, 0],
    [0.104, 0.064],
    [0.102, 0.118],
    [0.066, 0.174],
    [0.047, 0.18],
    [0.05, 0.202],
    [0.058, 0.207]
  ]
};

/** A bunch's stems, leaves and petals, from a vase `height` high: ellipsoids to scale a unit ball to, and their colours. */
function bunchOf(style: StyleName, height: number): Array<[Matrix4, Color]> {
  const deco = style === "art-deco",
    country = style === "country";
  const [cream, , , gold] = PALETTES[style];
  const buds: Array<[Matrix4, Color]> = [];
  const up = new Vector3(0, 0, 1);
  const bud = (p: Vector3, axis: Vector3, r: number, length: number, color: string): void => {
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), axis.clone().normalize());
    buds.push([new Matrix4().compose(p, turn, new Vector3(r, r * 0.72, length)), new Color(color)]);
  };
  const count = deco ? 11 : country ? 17 : 7;
  for (let i = 0; i < count; i += 1) {
    const a = i * 2.4,
      f = Math.sqrt(i / count);
    const radial = new Vector3(Math.cos(a), Math.sin(a), 0);
    const center = radial.clone().multiplyScalar(f * (country ? 0.215 : 0.165));
    center.z = height + 0.29 - f * 0.148 + 0.044 * Math.sin(i * 7);
    const base = new Vector3(0, 0, height - 0.055);
    const stem = center.clone().sub(base);
    bud(base.clone().lerp(center, 0.5), stem, 0.004, stem.length() * 0.54, "#36613b");
    const leaf = radial.clone().multiplyScalar(0.077).addScaledVector(up, 0.058);
    bud(base.clone().lerp(center, 0.47).add(leaf), leaf, 0.026, 0.104, i % 2 ? "#466f3b" : "#72904a");
    const axis = radial.clone().multiplyScalar(f).addScaledVector(up, 0.58).normalize();
    const tangent = new Vector3(-radial.y, radial.x, 0);
    const bitangent = new Vector3().crossVectors(axis, tangent);
    const colors = country ? [cream, "#edb342", "#e57247"] : deco ? [cream, "#e88c83", "#c65056"] : ["#fc9057", "#fff2d6"];
    const petals = deco ? 15 : country ? 9 : 6;
    for (let j = 0; j < petals; j += 1) {
      const theta = (j * TAU) / petals;
      const dir = tangent.clone().multiplyScalar(Math.cos(theta)).addScaledVector(bitangent, Math.sin(theta));
      const p = center
        .clone()
        .addScaledVector(dir, country ? 0.023 : 0.019)
        .addScaledVector(axis, 0.012);
      dir.addScaledVector(axis, country ? 0.16 : deco ? 0.55 : 1.6);
      bud(p, dir, country ? 0.012 : 0.021, country ? 0.024 : 0.032, colors[i % colors.length]!);
    }
    bud(center.clone().addScaledVector(axis, 0.021), axis, 0.014, 0.013, gold);
  }
  return buds;
}

/** The rugs, pictures and flowers of a model, each with its storey in `userData`. */
export function diningDecor(style: StyleName, lighting: LightingUniforms, decor: readonly Decor[], artwork: readonly Artwork[]): DisposableGroup {
  const group = new Group();
  const materials = new Map<string, MeshStandardMaterial>();
  const deco = style === "art-deco",
    country = style === "country";
  const [cream, green, clay, gold, ink] = PALETTES[style];
  // The options are asked for only when the material is first made, as some draw a picture.
  function mat(key: string, color: string, options: () => MeshStandardMaterialParameters = () => ({})): MeshStandardMaterial {
    let material = materials.get(key);
    if (!material) materials.set(key, (material = new MeshStandardMaterial({ color, roughness: 0.76, ...options() })));
    return material;
  }
  function put(parent: Group, geometry: BufferGeometry, material: MeshStandardMaterial, x: number, y: number, z: number): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  for (const item of decor) {
    if (item.type !== "rug") continue;
    const material = mat("floor", "white", () => ({ map: textile(style), roughness: 1 }));
    const rug = put(group, new BoxGeometry(item.width, item.depth, 0.012), material, ...item.position.toArray());
    rug.rotation.z = item.angle;
    rug.userData["storey"] = item.storey;
    rug.castShadow = false;
  }
  const trim = mat("trim", deco ? gold : country ? "#845335" : ink, () => ({ metalness: deco ? 0.52 : 0.06, roughness: 0.38 }));
  const mount = mat("mat", cream);
  for (const [index, { x, y, z, w, angle, storey }] of artwork.entries()) {
    const i = index % 3;
    const frame = new Group();
    frame.position.set(x, y, z);
    frame.rotation.z = angle;
    frame.userData["storey"] = storey;
    group.add(frame);
    const h = w * 1.375;
    put(frame, new BoxGeometry(w + 0.06, 0.043, h + 0.06), trim, 0, -0.023, 0);
    put(frame, new BoxGeometry(w + 0.018, 0.01, h + 0.018), mount, 0, -0.046, 0);
    const picture = put(
      frame,
      new PlaneGeometry(w, h),
      mat(`art${i}`, "white", () => ({ map: print(style, i) })),
      0,
      -0.052,
      0
    );
    picture.rotation.x = Math.PI / 2;
  }
  for (const item of decor) {
    if (item.type !== "bouquet") continue;
    const bunch = new Group();
    group.add(bunch);
    bunch.position.copy(item.position);
    bunch.scale.setScalar(item.scale);
    bunch.userData["storey"] = item.storey;
    const profile = VASES[style];
    const vase = new LatheGeometry(
      profile.map(([x, y]) => new Vector2(x, y)),
      deco ? 12 : 40
    );
    vase.rotateX(Math.PI / 2);
    put(
      bunch,
      vase,
      mat("ceramic", deco ? green : country ? cream : clay, () => ({ roughness: 0.29, flatShading: deco, side: DoubleSide })),
      0,
      0,
      0
    );
    const [radius, height] = profile.at(-1)!;
    put(bunch, new TorusGeometry(radius, 0.005, 8, 40), trim, 0, 0, height);
    const buds = bunchOf(style, height);
    const flowers = new InstancedMesh(new SphereGeometry(1, 10, 7), mat("petals", "white"), buds.length);
    buds.forEach(([matrix, color], i) => {
      flowers.setMatrixAt(i, matrix);
      flowers.setColorAt(i, color);
    });
    flowers.castShadow = true;
    flowers.receiveShadow = true;
    bunch.add(flowers);
  }
  lightMaterials(materials, lighting);
  return Object.assign(group, {
    dispose(): void {
      group.removeFromParent();
      group.traverse((o) => {
        if (o instanceof InstancedMesh) o.dispose();
        if (o instanceof Mesh) o.geometry.dispose();
      });
      for (const material of materials.values()) {
        material.map?.dispose();
        material.dispose();
      }
    }
  });
}
