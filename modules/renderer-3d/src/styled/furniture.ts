import { fireplaceParts } from "./fireplace.js";
import { showerDoorParts } from "./shower.js";
import { wardrobeParts } from "./wardrobe.js";
import { benchParts } from "./bench.js";
import { deskParts } from "./desks.js";
import { washerParts } from "./washer.js";
import { kitchenParts } from "./kitchen.js";
import { vehicleParts } from "./vehicles.js";
import { houseplantParts } from "./houseplants.js";
import { entryMatParts } from "./entry-mat.js";
import { loungerParts } from "./lounger.js";
import { vanityParts } from "./vanity.js";
import { bathroomParts } from "./bathroom.js";
import { applianceParts, cabinetParts, cornerCabinet, cutCabinetParts } from "./casework.js";
import { accessories, fixtureTrim, mediaParts, mirrorParts } from "./fittings.js";
import { rounded } from "./frame.js";
import { bedding, bedside, cotParts, officeChair, seating, stool } from "./upholstery.js";
import { cutParts, FIT, fits, lowestUnder, type Overhead } from "../overhead.js";
import type { LoftSection } from "../scene.js";
import type { Furnished, Point, StyledForm, StyledPart, StyledSolid, StyleName } from "./types.js";

// Draws furniture and mats in a style: each kind in a file of its own, and here the dining chairs, tables, beds, sofas
// and armchairs.

// Recut the visible parts only. The solids' footprints, their clearances and what walkers bump into stay unchanged.
// Work along the long axis after rotation.
function slice(part: StyledPart, a: number, b: number): StyledPart {
  const points = part.footprint;
  const range = (k: "x" | "y"): number => Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k]));
  const key = range("x") > range("y") ? "x" : "y";
  const low = Math.min(...points.map((p) => p[key])),
    span = range(key);
  return { ...part, footprint: points.map((p) => ({ ...p, [key]: low + span * a + (p[key] - low) * (b - a) })) };
}

function round(part: StyledPart, radius: number): StyledPart {
  return { ...part, form: rounded(radius) };
}

/** The oval inside a part's box. */
function oval(part: StyledPart): StyledPart {
  const points = part.footprint;
  function axis(k: "x" | "y"): [middle: number, half: number] {
    const min = Math.min(...points.map((p) => p[k])),
      max = Math.max(...points.map((p) => p[k]));
    return [(min + max) / 2, (max - min) / 2];
  }
  const [x, w] = axis("x"),
    [y, h] = axis("y");
  return {
    ...part,
    form: { shape: "round" },
    footprint: Array.from({ length: 40 }, (_, i) => ({ x: x + w * Math.cos((i * Math.PI) / 20), y: y + h * Math.sin((i * Math.PI) / 20) }))
  };
}

/** A box `by` mm in from its sides, so that they lie in no plane of what it stands against. */
function inset(part: StyledPart, by: number): StyledPart {
  const middle = (k: "x" | "y"): number => part.footprint.reduce((sum, p) => sum + p[k], 0) / part.footprint.length;
  const x = middle("x"),
    y = middle("y");
  return { ...part, footprint: part.footprint.map((p) => ({ ...p, x: p.x + Math.sign(x - p.x) * by, y: p.y + Math.sign(y - p.y) * by })) };
}

/** A part cut into `n` rounded channels, each `step` mm taller than the last up to the middle. */
function flutes(part: StyledPart, n: number, step: number): StyledPart[] {
  return Array.from({ length: n }, (_, i) => {
    const height = step * Math.min(i, n - 1 - i);
    return round({ ...slice(part, i / n, (i + 1) / n), top: part.top + height }, 24);
  });
}

// The first edge faces the table. Loft across the width so each section can lean back and wrap forward at the shoulders
// without moving the chair.
function diningChair(s: Furnished, deco: boolean, country: boolean): StyledPart[] {
  const [frontLeft, frontRight, backRight, backLeft] = s.footprint as [Point, Point, Point, Point];
  // A tight bounding box also keeps the projected backrest shadow behind the seat.
  const halfway = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const floor = s.bottom;
  const seat = s.parts[0]!;
  // Stop the seat inside the backrest. Its rear face meets the rail below the seat and only starts wrapping forward
  // above the cushion.
  const cushion = seat.footprint.map((p, i) => {
    if (i < 2) return p;
    const front = seat.footprint[3 - i]!;
    return { x: p.x + (front.x - p.x) * 0.112, y: p.y + (front.y - p.y) * 0.112 };
  });
  const fabric = country ? "linen" : "soft";
  const frame = deco ? "metal" : country ? "wood" : "dark";
  const parts: StyledPart[] = [
    ...s.parts.slice(1, 5).map((leg): StyledPart => ({ ...oval(leg), material: frame, top: floor + 365, form: { shape: "round", taper: 1.26 } })),
    round({ ...seat, material: frame, bottom: floor + 348, top: floor + 386 }, 14),
    round({ ...seat, footprint: cushion, material: fabric, bottom: floor + 378, top: floor + 465 }, 39)
  ];
  // Normalised depth and height of a softly rounded, reclined cushion.
  const profile = [
    [0.23, 0],
    [0.73, 0],
    [0.94, 0.025],
    [1, 0.08],
    [1, 0.92],
    [0.94, 0.975],
    [0.73, 1],
    [0.26, 1],
    [0.06, 0.978],
    [0, 0.92],
    [0, 0.08],
    [0.06, 0.025]
  ] as const;
  const height = deco ? 410 : country ? 435 : 385;
  const steps = deco ? 60 : 24;
  const sections = Array.from({ length: steps + 1 }, (_, i): LoftSection => {
    const t = i / steps,
      v = (15 + 420 * t) / 450;
    const side = (2 * v - 1) ** 2;
    const curl = side * (country ? 0.033 : deco ? 0.025 : 0.068);
    const edge = Math.max(0, 1 - Math.min(t, 1 - t) * 18);
    // Shallow channels in one continuous upholstered back.
    const seam = deco ? 0.011 * Math.pow(Math.cos(5 * Math.PI * t), 12) : 0;
    const ring = profile.map(([u, w]): [number, number] => {
      const rise = Math.max(0, (w - 0.2) / 0.8);
      // Wrap the whole section, including its base. Varying the wrap with height reverses the recline at the shoulders.
      const frontLean = deco ? 0.103 : country ? 0.089 : 0.097;
      const lean = (frontLean * (1 - u) + 0.032 * u) * rise - curl;
      const depth = 0.8 + 0.166 * u + lean + ((deco ? 0.018 : 0.03) * edge + seam) * (1 - 2 * u);
      const crown = (deco ? 0.085 : country ? 0.07 : 0.12) * side;
      return [2 * depth - 1, 0.025 * edge + w * (1 - crown - 0.05 * edge)];
    });
    return { v, ring };
  });
  parts.push({
    material: fabric,
    bottom: floor + 377,
    top: floor + 434 + height,
    footprint: [halfway(frontLeft, backLeft), backLeft, backRight, halfway(frontRight, backRight)],
    form: { shape: "loft", sections }
  });
  if (country) {
    const back = s.parts[5]!;
    for (const start of [0, 0.915]) {
      parts.push(round({ ...slice(back, start, start + 0.085), bottom: floor + 378, top: floor + 869 }, 10));
    }
    parts.push(round({ ...back, bottom: floor + 844, top: floor + 890 }, 11));
  }
  return parts;
}

/** Bathroom fixtures, which can stand in other rooms too. */
const BATHROOM: ReadonlySet<string | undefined> = new Set(["BIDET", "TOILET", "BATHTUB", "SINK"]);

const furnished = (s: StyledSolid): s is Furnished => s.parts !== undefined;

/**
 * What a style draws for a solid that has parts: its own shapes for furniture and mats, the parts as they are for the rest.
 * Under a stair or an attic's roof it draws a piece whole, and that is cut to what is over it as the scene cuts its own.
 */
export function furnitureParts(s: StyledSolid, style: StyleName): StyledPart[] {
  const over = s.overhead;
  if (!over || s.kind !== "furniture" || !furnished(s)) return design(s, style);
  // The scene had no room for any of it.
  if (s.whole && s.parts.length === 0) return [];
  // A wardrobe's leaf has its design drawn to the slope itself.
  const leaf = s.wardrobe && s.id.includes(":door:");
  const { whole, ...rest } = s;
  const piece: Furnished = whole && !leaf ? { ...rest, ...whole } : s;
  const drawn = settled(design(piece, style), piece, over);
  return cutParts(drawn, piece.top, piece.bottom, over, s.wardrobe && !leaf ? FIT : undefined);
}

/** What stands on a basin, a desk or a table, such as a tap, made lower to fit under what is over it, down to this share of its height. */
const LOWEST_SHARE = 0.4;
const STANDS_ON: ReadonlySet<string | undefined> = new Set(["SINK", "DESK", "TABLE", "CABINET", "TOILET", "BIDET"]);

function settled(parts: StyledPart[], s: Furnished, over: readonly Overhead[]): StyledPart[] {
  if (!STANDS_ON.has(s.fitting)) return parts;
  const on = parts.filter((p) => p.bottom >= s.top - 1);
  if (on.every((p) => fits(p, over))) return parts;
  const high = Math.max(...on.map((p) => p.top)) - s.top;
  const share = (Math.min(...on.map((p) => lowestUnder(over, p.footprint))) - FIT - s.top) / high;
  if (share < LOWEST_SHARE || share >= 1) return parts;
  const at = (z: number): number => s.top + (z - s.top) * share;
  const lower = <P extends { z: number }>(p: P): P => ({ ...p, z: at(p.z) });
  return parts.map((p) => {
    if (!on.includes(p)) return p;
    const form: StyledForm | undefined =
      p.form?.shape === "hose" ? { ...p.form, knots: p.form.knots.map(lower) } : p.form?.shape === "skin" ? { ...p.form, rings: p.form.rings.map((ring) => ring.map(lower)) } : p.form;
    return { ...p, bottom: at(p.bottom), top: at(p.top), ...(form ? { form } : {}), ...(p.faces ? { faces: p.faces.map((v, k) => (k % 3 === 2 ? at(v) : v)) } : {}) };
  });
}

/** A piece as a style has it where there is room for all of it. */
function design(s: StyledSolid, style: StyleName): StyledPart[] {
  if (s.kind === "mat") return entryMatParts(s, style);
  if (!furnished(s)) return [];
  const parts = s.parts;
  if (s.kind !== "furniture") return parts;
  if (s.material === "car" && !s.open) return vehicleParts(s, style);
  if (s.material === "potted") return houseplantParts(s, style);
  if (s.fire) return fireplaceParts(s, style);
  if (s.desk) return deskParts(s, style);
  if (s.washer) return washerParts(s, style);
  const vanity = s.vanity && vanityParts(s, style);
  if (vanity) return vanity;
  if (s.kitchen) return kitchenParts(s, style);
  if (s.cornerUnit) return cornerCabinet(s, style);
  if (s.cutEnds && s.fitting === "CABINET") return cutCabinetParts(s, style);
  if (s.bench) return benchParts(s, style);
  if (s.wardrobe) return wardrobeParts(s, style);
  if (s.showerDoor) return showerDoorParts(s, style);
  if (s.lounger) return loungerParts(s, style);
  if (s.footprint.length === 4 && parts.length) {
    // The chairs, nightstands and benches that belong to another piece are named after it.
    if (s.material === "mirror") return mirrorParts(s, style);
    if (s.id.includes(":nightstand:")) return bedside(s, style);
    if (s.id.includes(":bench:")) return benchParts(s, style);
    // A dining chair is of six parts; it is below, with the tables.
    if (s.id.includes(":chair:") && parts.length === 5) return stool(s, style);
    if (s.id.includes(":chair:") && parts.length > 6) return officeChair(s, style);
    switch (s.fitting) {
      case "COT":
        return cotParts(s, style);
      case "TV_STAND":
        return mediaParts(s, style);
      case "SHOE_BENCH":
      case "HOOKS":
      case "HEATER":
      case "PLANTER":
        return accessories(s, style);
      case "CABINET":
      case "WALL_CABINET":
      case "ISLAND":
        return cabinetParts(s, style);
      case "DISHWASHER":
      case "FRIDGE":
        return applianceParts(s, style);
    }
  }
  const fixture = s.bathFixture ?? (BATHROOM.has(s.fitting) ? s.fitting : undefined);
  if (fixture) {
    const drawn = bathroomParts({ ...s, bathFixture: fixture }, style);
    return drawn === parts ? fixtureTrim(s, style) : drawn;
  }
  const deco = style === "art-deco",
    country = style === "country";
  if (s.id.includes(":chair:") && parts.length === 6 && s.footprint.length === 4) return diningChair(s, deco, country);
  const bed = s.material === "soft" && parts.some((p) => p.material === "linen");
  // The outline, apron and supports all stay as the scene has them.
  if (s.table) return parts.map((p) => (p.bottom >= s.top - 32 ? p : { ...p, material: deco ? "metal" : country ? "wood" : "dark" }));
  const drawn = parts.flatMap((p): StyledPart | StyledPart[] => {
    if (bed && p.material === "wood" && p.top - p.bottom > 600) {
      if (deco) return flutes({ ...inset(p, 1.5), material: "soft" }, 9, 65);
      if (country) {
        const planks = Array.from({ length: 8 }, (_, j) => round(slice(p, j / 8, (j + 1) / 8), 6));
        return [...planks, { ...p, bottom: p.top, top: p.top + 65 }];
      }
      return round({ ...p, top: p.top - 110 }, 20);
    }
    if (s.material === "soft" && p.material === "soft" && !bed) {
      const h = p.top - p.bottom;
      if (deco && h > 340 && h < 500) return flutes(p, 4, 12);
      if (country && h > 500) return round({ ...p, top: p.top + 75 }, 85);
      if (!country && !deco && h > 340) return round({ ...p, top: p.top - 70 }, 16);
      return round(p, deco ? 55 : country ? 44 : 14);
    }
    return p;
  });
  if (s.fitting === "BED" && s.footprint.length === 4) return bedding(s, style, drawn);
  if (s.fitting === "SOFA" || s.fitting === "ARMCHAIR" || s.id.includes(":wing:")) return seating(s, style, drawn);
  return drawn;
}
