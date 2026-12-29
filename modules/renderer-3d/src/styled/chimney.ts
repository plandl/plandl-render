import { SLAB_THICKNESS, area, clipConvex, subtractConvex } from "@plandl/core/geometry";
import type { StyledMaterial, StyledPart, StyledSolid, StyleName } from "./types.js";

// Chimneys and vents: their shafts inside the house, opened round a fireplace, and their stacks, caps and pots over the
// roof in each style.

/** A piece of a shaft between two heights. */
export type ShaftSection = Pick<StyledSolid, "footprint" | "bottom" | "top">;

// The scene stops each shaft at the ceiling. Where the next floor is open to below, the slab depth is visible. Carry
// the upper plaster down to the section below so a cutaway still ends at the lower ceiling.
export function shaftBases(solids: readonly StyledSolid[]): Map<StyledSolid, number> {
  const levels = new Map<string, number>(),
    sections: [StyledSolid, string][] = [];
  for (const s of solids) {
    if (s.kind !== "post" || s.sides !== "inner-wall") continue;
    const shaft = s.id.match(/^(?:.*\/)?(?:chimney|vent)@\d+:/)?.[0];
    if (!shaft) continue;
    levels.set(shaft + s.storey, s.top);
    sections.push([s, shaft]);
  }
  const bases = new Map<StyledSolid, number>();
  for (const [s, shaft] of sections) {
    const top = levels.get(shaft + (s.storey - 1));
    if (top !== undefined && Math.abs(s.bottom - top - SLAB_THICKNESS) < 1) bases.set(s, top);
  }
  return bases;
}

export function isChimneyBreast(s: StyledSolid): boolean {
  return s.kind === "post" && s.sides === "inner-wall" && /(^|\/)chimney@/.test(s.id);
}

// PlanDL allows a fireplace to be set into a projecting chimney breast. Its stone lintel outlines the whole body,
// including the open firebox. Leave any wider shoulders intact and keep the full shaft above the shelf.
export function chimneySections(shaft: StyledSolid, solids: readonly StyledSolid[]): ShaftSection[] {
  let sections: ShaftSection[] = [shaft];
  for (const solid of solids) {
    if (!solid.fire || solid.storey !== shaft.storey) continue;
    const shelf = solid.parts?.find((p) => p.material === "wood" && p.top === solid.top);
    if (!shelf) continue; // A freestanding stove connects with a pipe.
    const lintel = solid.parts?.find((p) => p.material === "stone" && p.top === shelf.bottom);
    if (!lintel) continue;
    for (const cut of [{ ...lintel, bottom: solid.bottom }, shelf]) {
      sections = sections.flatMap(({ footprint, bottom, top }) => {
        const low = Math.max(bottom, cut.bottom);
        const high = Math.min(top, cut.top);
        if (low >= high || area(clipConvex(footprint, cut.footprint)) < 1) return [{ footprint, bottom, top }];
        const pieces: ShaftSection[] = subtractConvex(footprint, cut.footprint).map((shape) => ({ footprint: shape, bottom: low, top: high }));
        if (bottom < low) pieces.push({ footprint, bottom, top: low });
        if (top > high) pieces.push({ footprint, bottom: high, top });
        return pieces;
      });
    }
  }
  return sections;
}

// Work within the scene's stack and cap heights. The flue centre and outlet stay fixed so smoke and roof penetrations
// follow the same plan.
export function isStack(s: StyledSolid): boolean {
  return s.kind === "post" && /(^|\/)(chimney|vent)@\d+:(stack|cap|pot|post:\d+)$/.test(s.id);
}

export function stackParts(s: StyledSolid, style: StyleName): StyledPart[] {
  const { bottom, top, footprint } = s;
  const modern = style === "modern",
    deco = style === "art-deco";
  const pieces: StyledPart[] = [];
  const xs = footprint.map((p) => p.x),
    ys = footprint.map((p) => p.y);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2,
    y = (Math.min(...ys) + Math.max(...ys)) / 2;
  const w = Math.max(...xs) - x,
    d = Math.max(...ys) - y;
  function band(material: StyledMaterial, a: number, b: number, extra = 0): void {
    if (b <= Math.max(a, bottom)) return;
    pieces.push({
      material,
      bottom: Math.max(a, bottom),
      top: b,
      footprint: footprint.map((p) => ({ x: p.x + Math.sign(p.x - x) * extra, y: p.y + Math.sign(p.y - y) * extra }))
    });
  }
  if (s.id.endsWith(":pot")) {
    const ring = (material: StyledMaterial, a: number, b: number, scale: number, sides = 24): void => {
      const points = Array.from({ length: sides }, (_, i) => {
        const angle = ((i + 0.5) * 2 * Math.PI) / sides;
        return { x: x + w * scale * Math.cos(angle), y: y + d * scale * Math.sin(angle) };
      });
      pieces.push({ material, bottom: bottom + (top - bottom) * a, top: bottom + (top - bottom) * b, footprint: points });
    };
    if (modern) {
      ring("flashing", 0, 0.12, 1);
      ring("flashing", 0.12, 0.67, 0.78);
      ring("flue", 0.67, 0.89, 0.7);
      ring("fascia", 0.89, 1, 1);
    } else if (deco) {
      ring("metal", 0, 0.15, 1, 8);
      ring("fascia", 0.15, 0.8, 0.82, 8);
      ring("metal", 0.8, 0.99, 0.97, 8);
      ring("flue", 0.99, 1, 0.66, 8);
    } else {
      ring("clay", 0, 0.15, 1);
      ring("clay", 0.15, 0.8, 0.78);
      ring("clay", 0.8, 0.94, 0.96);
      ring("clay", 0.94, 0.99, 0.84);
      ring("flue", 0.99, 1, 0.65);
    }
    return pieces;
  }
  if (s.id.endsWith(":cap")) {
    band(modern ? "flashing" : deco ? "metal" : "concrete", bottom, top);
  } else if (s.id.endsWith(":stack")) {
    if (modern) {
      band("fascia", bottom, top - 125);
      band("flue", top - 125, top - 85, -10);
      band("fascia", top - 85, top, 8);
    } else if (deco) {
      band("outer-wall", bottom, top - 315);
      band("fascia", top - 315, top - 231, 12);
      band("metal", top - 231, top - 207, 18);
      band("outer-wall", top - 207, top - 92);
      band("fascia", top - 92, top, 26);
    } else {
      band("outer-wall", bottom, top - 225);
      for (let i = 0; i < 3; i++) band("outer-wall", top - 225 + i * 75, top - 150 + i * 75, 10 * (i + 1));
    }
  } else band(modern ? "flashing" : deco ? "metal" : "concrete", bottom, top);
  return pieces;
}
