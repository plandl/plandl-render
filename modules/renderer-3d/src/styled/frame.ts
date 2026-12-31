import type { LocalPoint } from "@plandl/core/geometry";
import { LocalFrame, type LocalRing } from "../furniture.js";
import type { Point, StyledForm, StyledMaterial, StyledPart } from "./types.js";

// A piece's own frame, as LocalFrame is, for the furniture of the styles: it takes their materials and forms besides
// the scene's, and tells where the frame stands and which way it runs.
export class StyledFrame {
  readonly start: Point;
  /** Unit vectors along the footprint's first edge and in from it. */
  readonly along: Point;
  readonly inward: Point;
  private readonly frame: LocalFrame;

  constructor(
    footprint: readonly Point[],
    readonly width: number,
    readonly depth: number,
    readonly floor: number,
    mirrored = false
  ) {
    const [start, end, , last] = footprint as [Point, Point, Point, Point];
    this.start = start;
    this.along = { x: (end.x - start.x) / width, y: (end.y - start.y) / width };
    this.inward = { x: (last.x - start.x) / depth, y: (last.y - start.y) / depth };
    this.frame = new LocalFrame(footprint, width, depth, floor, mirrored);
  }

  /** The frame of a rectangle, as wide as its first edge and as deep as its last. */
  static of(footprint: readonly Point[], floor: number, mirrored = false): StyledFrame {
    const [start, end, , last] = footprint as [Point, Point, Point, Point];
    return new StyledFrame(footprint, distance(start, end), distance(start, last), floor, mirrored);
  }

  at(a: number, d: number): Point {
    return this.frame.at(a, d);
  }

  /** A point of the plan in the frame. */
  local({ x, y }: Point): LocalPoint {
    const [dx, dy] = [x - this.start.x, y - this.start.y];
    return { a: dx * this.along.x + dy * this.along.y, d: dx * this.inward.x + dy * this.inward.y };
  }

  /** A box from (a0, d0) to (a1, d1), z0 to z1 above the floor. A roller lies along a; `alongD` turns it to lie along d. */
  box(
    material: StyledMaterial,
    a0: number,
    d0: number,
    a1: number,
    d1: number,
    z0: number,
    z1: number,
    form?: StyledForm,
    alongD = false
  ): StyledPart {
    return { ...this.frame.box("floor", a0, d0, a1, d1, z0, z1, undefined, alongD), material, ...(form ? { form } : {}) };
  }

  /** An outline of points across and into the piece, z0 to z1 above the floor. */
  polygon(material: StyledMaterial, points: readonly LocalPoint[], z0: number, z1: number, form?: StyledForm): StyledPart {
    return { ...this.frame.polygon("floor", points, z0, z1), material, ...(form ? { form } : {}) };
  }

  /** A loft through cross-sections across the piece, each a ring at its `d`. */
  loft(material: StyledMaterial, sections: ReadonlyArray<{ d: number; ring: LocalRing }>): StyledPart {
    return { ...this.frame.loft("floor", sections), material };
  }

  /** A skin through outlines of points across, into and above the piece (skin.ts), each anticlockwise in its own axes. */
  skin(material: StyledMaterial, rings: ReadonlyArray<ReadonlyArray<LocalPoint & { z: number }>>): StyledPart {
    // In a mirrored piece they run the other way round in the plan.
    const mirrored = this.along.x * this.inward.y < this.along.y * this.inward.x;
    const placed = rings.map((ring) => {
      const points = ring.map(({ a, d, z }) => ({ ...this.at(a, d), z: this.floor + z }));
      return mirrored ? points.reverse() : points;
    });
    const all = rings.flat();
    const [a0, d0, z0] = [Math.min(...all.map((p) => p.a)), Math.min(...all.map((p) => p.d)), Math.min(...all.map((p) => p.z))];
    const [a1, d1, z1] = [Math.max(...all.map((p) => p.a)), Math.max(...all.map((p) => p.d)), Math.max(...all.map((p) => p.z))];
    return { ...this.box(material, a0, d0, a1, d1, z0, z1), form: { shape: "skin", rings: placed } };
  }

  /** An ellipse round (a, d), in `segments` straight pieces. */
  ellipse(
    material: StyledMaterial,
    a: number,
    d: number,
    ra: number,
    rd: number,
    z0: number,
    z1: number,
    form: StyledForm = { shape: "round" },
    segments = 32
  ): StyledPart {
    return { ...this.frame.ellipse("floor", a, d, ra, rd, z0, z1, undefined, segments), material, form };
  }
}

export const distance = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);

/** A part with its edges rounded off. */
export const rounded = (radius: number): StyledForm => ({ shape: "rounded", radius });
