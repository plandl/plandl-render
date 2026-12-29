import { Vector2 } from "three";
import { StyledFrame, rounded } from "./frame.js";
import type { Furnished, Point, StyledForm, StyledMaterial, StyledPart, StyleName } from "./types.js";

// Draws a washing machine in each style, its round door, drawer and controls on the side that faces the room.

// Model in the machine's own coordinates, left to right as seen from the room. The first edge of PlanDL's rectangle is
// always against the wall.
export function washerParts(s: Furnished, style: StyleName): StyledPart[] {
  const [a, b, , d] = s.footprint as [Point, Point, Point, Point];
  const mirrored = (b.x - a.x) * (d.y - a.y) > (b.y - a.y) * (d.x - a.x);
  const f = StyledFrame.of(s.footprint, s.bottom, mirrored);
  const { width: w, depth } = f,
    h = s.top - s.bottom;
  const deco = style === "art-deco",
    country = style === "country";
  const trim = deco ? "metal" : "trim";
  const shell = country || deco ? "lacquer" : "sanitary";
  const edge = country ? 19 : deco ? 10 : 6;
  const parts: StyledPart[] = [];
  const k = Math.min(w / 600, h / 850),
    dz = h / 850;
  // Reserve the final 48 mm of the footprint for the seal, rim and lens.
  const front = depth * 0.92,
    step = (depth - front) / 48;
  // Boxes and buttons are placed on a machine of 600 by 850 mm and scaled to this one, their depths counted from the
  // front.
  function box(material: StyledMaterial, x0: number, x1: number, back: number, face: number, z0: number, z1: number, radius?: number): void {
    const form = radius ? rounded(radius * k) : undefined;
    parts.push(f.box(material, (x0 * w) / 600, front + back * step, (x1 * w) / 600, front + face * step, z0 * dz, z1 * dz, form));
  }
  function button(material: StyledMaterial, x: number, z: number, radius: number, back: number, face: number): void {
    const r = radius * k,
      cx = (x * w) / 600;
    const form: StyledForm = { shape: "roller", segments: radius < 5 ? 6 : 32 };
    parts.push(f.box(material, cx - r, front + back * step, cx + r, front + face * step, z * dz - r, z * dz + r, form, true));
  }
  // Profiles run from the outside lip inward. Their depths can turn back towards the machine, leaving a real recess
  // behind the door glass.
  function spin(material: StyledMaterial, profile: ReadonlyArray<readonly [number, number]>): void {
    const radius = Math.max(...profile.map(([r]) => r)) * k;
    const depths = profile.map(([, y]) => y);
    const start = Math.min(...depths),
      end = Math.max(...depths);
    const turned = profile.map(([r, y]) => new Vector2(r * k, (y - (start + end) / 2) * step));
    parts.push(
      f.box(material, w / 2 - radius, front + start * step, w / 2 + radius, front + end * step, 398 * dz - radius, 398 * dz + radius, {
        shape: "lathe",
        profile: turned
      })
    );
  }
  box("dark", 19, 581, -535, -16, 0, 42, 5);
  box(shell, 0, 600, -552, 0, 24, 727, edge);
  box(shell, 10, 590, -542, -2, 720, 832, 5);
  box(shell, 0, 600, -552, 1, 729, 824, edge);
  box(shell, 0, 600, -552, 6, 826, 850, Math.min(9, edge));
  // Low drain-filter cover.
  button("dark", 506, 98, 41, -2, 1);
  button(shell, 506, 98, 39, 0, 3);
  box("dark", 496, 516, 2, 4, 125, 129);

  const rim = country ? 202 : deco ? 221 : 233;
  spin("dark", [
    [rim, -2],
    [rim, 16],
    [rim - 3, 22],
    [rim - 11, 24],
    [rim - 18, 0]
  ]);
  spin(trim, [
    [rim - 2, 19],
    [rim - 3, 28],
    [rim - 8, 36],
    [rim - 14, 38],
    [rim - 18, 33]
  ]);
  if (country) {
    spin("appliance", [
      [189, 34],
      [184, 43],
      [171, 46],
      [158, 42],
      [151, 33],
      [149, 23]
    ]);
  } else {
    spin("tint", [
      [rim - 14, 35],
      [rim - 19, 42],
      [rim - 25, 44],
      [170, 44],
      [160, 40],
      [155, 26]
    ]);
    if (deco)
      spin(trim, [
        [184, 43],
        [183, 46],
        [178, 46],
        [177, 43]
      ]);
  }
  // Flexible door gasket, pressed stainless drum and convex smoked window.
  spin("dark", [
    [161, 34],
    [155, 37],
    [149, 36],
    [143, 25],
    [139, 12],
    [132, 6],
    [130, 1]
  ]);
  spin("trim", [
    [140, 12],
    [135, 9],
    [129, 5],
    [117, 4],
    [113, 8],
    [109, 8],
    [105, 4],
    [50, 4],
    [42, 10],
    [32, 11],
    [0, 10]
  ]);
  for (const radius of [68, 89]) {
    const count = radius === 68 ? 12 : 16;
    for (let i = 0; i < count; i++) {
      const angle = (2 * Math.PI * i) / count;
      button("dark", 300 + (radius * Math.cos(angle) * k * 600) / w, 398 + (radius * Math.sin(angle) * k) / dz, 2.6, 3, 5);
    }
  }
  spin("smoked", [
    [149, 30],
    [138, 37],
    [109, 43],
    [60, 46],
    [0, 47]
  ]);

  // Detergent drawer and recessed pull. Country has a raised curved lip, Deco has a two-step brass rail, Modern a flush
  // finger slot.
  box("dark", 22, 202, 0, 3, 740, 814, 1);
  box(shell, 25, 199, 2, 7, 743, 811, 2);
  box("dark", 53, 171, 6, 9, 754, 769, 1);
  if (country || deco) box(trim, 47, 177, 7, 22, 765, 777, country ? 6 : 2);
  if (deco) box(trim, 53, 171, 7, 16, 779, 783, 1);

  const knob = (x: number, r: number): void => {
    button("dark", x, 777, r + 4, 0, 6);
    button(trim, x, 777, r, 5, 24);
    button(country ? "sanitary" : "tint", x, 777, r - 5, 24, 27);
    box(country ? "dark" : "sanitary", x - 1.8, x + 1.8, 27, 29, 777 + r * 0.46, 777 + r * 0.78);
    for (let i = -5; i <= 5; i++) {
      const angle = (i * Math.PI) / 8;
      button(deco ? "metal" : "dark", x + (r + 11) * Math.sin(angle), 777 + (r + 11) * Math.cos(angle), 1.8, 0, 3);
    }
  };
  knob(296, 32);
  if (country) {
    knob(422, 26);
    for (const x of [506, 549]) {
      button("dark", x, 777, 16, 0, 6);
      button("sanitary", x, 777, 13, 5, 15);
    }
  } else {
    box("dark", 373, 575, 0, 6, 740, 814, 3);
    // Seven-segment timer and the controls below its readout.
    const segments = [
      [0, 26, 15, 29],
      [13, 15, 16, 27],
      [13, 1, 16, 13],
      [0, 0, 15, 3],
      [0, 1, 3, 13],
      [0, 15, 3, 27],
      [0, 13, 15, 16]
    ] as const;
    for (const [x, lit] of [
      [422, [1, 2]],
      [459, [0, 1, 6, 4, 3]],
      [483, [0, 5, 6, 2, 3]]
    ] as const) {
      for (const index of lit) {
        const [u, v, U, V] = segments[index];
        box(deco ? "metal" : "sanitary", x + u, x + U, 6, 7, 773 + v, 773 + V);
      }
    }
    for (const z of [782, 793]) button("sanitary", 448, z, 1.8, 6, 7);
    for (const x of [397, 441, 485, 529]) box(trim, x, x + 23, 6, 9, 752, 756, 1);
    button(trim, 540, 787, 12, 5, 9);
    button("dark", 540, 787, 9, 9, 10);
  }
  return parts;
}
