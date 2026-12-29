import { distance, rounded } from "./frame.js";
import { showerLayout, showerParts } from "./shower.js";
import type { Furnished, Point, SitePlan, StyledMaterial, StyledModel, StyledPart, StyledSolid, StyleName } from "./types.js";

// Draws a bathroom's bath, basin and toilet in each style (its shower is in shower.ts), and marks which solids they
// are.

/** The outline of a fixture: an oval, an octagon, or a rectangle with its corners rounded off. */
type Outline = "oval" | "facet" | "squared";
/** The parts of the fixtures drawn anew here. One with any other number has a shape of its own, which it keeps. */
const PART_COUNTS: Readonly<Record<string, number>> = { BATHTUB: 7, TOILET: 4, SINK: 17 };

// PlanDL assigns a furniture solid the line of its item in the plan. Annotate a copy so other uses of the same fixture
// (e.g. kitchen sinks) and the scene itself remain unchanged.
export function bathroomModel(model: StyledModel, plan: SitePlan): StyledModel {
  const fixtures = plan.furniture.filter(
    (f) => f.type === "SHOWER" || plan.rooms.some((r) => r.roomType === "BATHROOM" && r.name === f.room && r.storey === f.storey)
  );
  const ids = new Map(fixtures.map((f) => [`${f.prefix ?? ""}furniture@${f.location.line}`, f]));
  return {
    ...model,
    solids: model.solids.map((s) => {
      const f = ids.get(s.id);
      if (!f) return s;
      const fixture: StyledSolid = { ...s, bathFixture: f.type };
      if (f.type === "SHOWER") fixture.shower = showerLayout(s, f, model.solids);
      return fixture;
    })
  };
}

// Map normalized sections onto the fixture's own axes, including rotated rooms.
function point(rect: readonly Point[], u: number, v: number): Point {
  const [a, b, , d] = rect as [Point, Point, Point, Point];
  return { x: a.x + (b.x - a.x) * u + (d.x - a.x) * v, y: a.y + (b.y - a.y) * u + (d.y - a.y) * v };
}

function contour(rect: readonly Point[], shape: Outline, inset = 0): Point[] {
  const [a, b, , d] = rect as [Point, Point, Point, Point];
  const dx = inset / distance(a, b),
    dy = inset / distance(a, d);
  const at = (x: number, y: number): Point => point(rect, 0.5 + x * (0.5 - dx), 0.5 + y * (0.5 - dy));
  if (shape === "facet") {
    return [at(-0.8, -1), at(0.8, -1), at(1, -0.63), at(1, 0.63), at(0.8, 1), at(-0.8, 1), at(-1, 0.63), at(-1, -0.63)];
  }
  return Array.from({ length: 40 }, (_, i) => {
    const a = (i * Math.PI) / 20;
    const curve = (x: number): number => Math.sign(x) * Math.pow(Math.abs(x), shape === "oval" ? 1 : 0.47);
    return at(curve(Math.cos(a)), curve(Math.sin(a)));
  });
}

function boxAround(p: StyledPart): Point[] {
  const xs = p.footprint.map((q) => q.x),
    ys = p.footprint.map((q) => q.y);
  const x = Math.min(...xs),
    y = Math.min(...ys),
    X = Math.max(...xs),
    Y = Math.max(...ys);
  return [
    { x, y },
    { x: X, y },
    { x: X, y: Y },
    { x, y: Y }
  ];
}

/** A ring round the fixture, between its outline drawn in by `outer` and by `inner`, mm. */
function band(
  rect: readonly Point[],
  shape: Outline,
  outer: number,
  inner: number,
  bottom: number,
  top: number,
  material: StyledMaterial = "sanitary"
): StyledPart[] {
  const a = contour(rect, shape, outer),
    b = contour(rect, shape, inner);
  return a.map((p, i) => {
    const j = (i + 1) % a.length;
    return { material, bottom, top, footprint: [p, a[j]!, b[j]!, b[i]!] };
  });
}

function block(
  rect: readonly Point[],
  x: number,
  y: number,
  w: number,
  d: number,
  bottom: number,
  top: number,
  material: StyledMaterial
): StyledPart {
  const footprint = [point(rect, x, y), point(rect, x + w, y), point(rect, x + w, y + d), point(rect, x, y + d)];
  return { material, bottom, top, footprint };
}

export function bathroomParts(s: Furnished, style: StyleName): StyledPart[] {
  const deco = style === "art-deco",
    country = style === "country";
  const shape = country ? "oval" : deco ? "facet" : "squared";
  const p = s.parts,
    rect = s.footprint,
    z = s.bottom;
  if (s.bathFixture === "SHOWER") return showerParts(s, style);
  // Keep shaped baths and alternate basins as they are.
  if (p.length !== PART_COUNTS[s.bathFixture!] || rect.length !== 4) return p;
  switch (s.bathFixture) {
    case "BATHTUB": {
      const base = z + (country ? 105 : deco ? 75 : 0);
      const result: StyledPart[] = [
        { material: "sanitary", footprint: contour(rect, shape, 20), bottom: base, top: base + 95 },
        ...band(rect, shape, 20, 84, base + 95, z + 510),
        ...band(rect, shape, 0, 84, z + 510, z + 550),
        ...p.slice(5)
      ];
      if (country) {
        for (const x of [0.21, 0.79]) {
          for (const y of [0.23, 0.77]) {
            const foot = block(rect, x - 0.045, y - 0.08, 0.09, 0.16, z, base, "metal");
            result.push({ ...foot, footprint: contour(foot.footprint, "oval"), form: { shape: "round", taper: 0.78 } });
          }
        }
      } else if (deco) {
        result.push(
          { material: "dark", footprint: contour(rect, shape, 45), bottom: z, top: base },
          ...band(rect, shape, 9, 20, z + 460, z + 482, "metal")
        );
      }
      return result;
    }
    case "SINK": {
      const basin = boxAround(p[10]!);
      const result = [...p.slice(5, 9), ...p.slice(15)];
      if (country) {
        for (const x of [0.03, 0.88]) {
          for (const y of [0.045, 0.795]) {
            const leg = block(rect, x, y, 0.09, 0.16, z, z + 650, "wood");
            result.push({ ...leg, footprint: contour(leg.footprint, "oval"), form: { shape: "round", taper: 1.26 } });
          }
        }
        result.push(block(rect, 0.02, 0.025, 0.96, 0.95, z + 171, z + 205, "wood"), block(rect, 0.01, 0.01, 0.98, 0.98, z + 640, z + 860, "wood"));
      } else {
        const base = z + (deco ? 135 : 330);
        result.push({ ...block(rect, 0.015, 0.015, 0.97, 0.97, base, z + 860, "lacquer"), form: rounded(deco ? 38 : 9) });
        if (deco) {
          result.push(block(rect, 0.075, 0.07, 0.85, 0.86, z, base, "dark"));
          for (let i = 0; i < 13; i++) {
            result.push({ ...block(rect, 0.045 + 0.071 * i, 0.94, 0.058, 0.06, base + 24, z + 834, "wood"), form: rounded(12) });
          }
          result.push({ ...p[9]!, bottom: z + 700, top: z + 732 });
        } else {
          result.push(block(rect, 0.02, 0.982, 0.96, 0.012, z + 575, z + 590, "dark"));
        }
      }
      const rim = z + (country ? 999 : deco ? 980 : 944);
      result.push(
        { ...p[10]!, bottom: z + 858, top: z + 900, material: "stone" },
        { footprint: contour(basin, shape), bottom: z + 900, top: z + 907, material: "sanitary" },
        ...band(basin, shape, 0, 17, z + 907, rim),
        ...band(basin, shape, 0, 17, rim, rim + 8, deco ? "metal" : "sanitary")
      );
      return result;
    }
    case "TOILET": {
      const tank: StyledPart = { ...p[0]!, form: rounded(country ? 60 : deco ? 24 : 8) };
      const bowl = p
        .slice(2)
        .map(
          (a, i): StyledPart => ({
            ...a,
            footprint: contour(boxAround(a), shape),
            bottom: i === 0 && !country && !deco ? z + 145 : a.bottom,
            form: { shape: "round", taper: i === 0 ? 1.15 : 1 }
          })
        );
      if (!country && !deco) bowl.push(block(rect, 0.32, 0.18, 0.36, 0.29, z + 172, z + 352, "sanitary"));
      return [tank, p[1]!, ...bowl];
    }
    default:
      return p;
  }
}
