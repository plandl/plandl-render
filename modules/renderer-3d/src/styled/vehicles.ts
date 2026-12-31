import { StyledFrame, distance } from "./frame.js";
import type { LocalRing } from "../furniture.js";
import type { LoftSection } from "../scene.js";
import type { Furnished, Point, StyledMaterial, StyledPart, StyledSolid, StyleName } from "./types.js";

// Draws a parked car in each style: a large family SUV in Modern, a squarer one with a floating roof in Art Deco and a
// pickup in Country.

/** A point of a loft's ring, or of a panel on an end of the car, as fractions of its box. */
type Pair = [number, number];
/** Adds a box given as fractions of the car: across it from its centreline, along it and up. */
type Box = (mat: StyledMaterial, x0: number, x1: number, d0: number, d1: number, z0: number, z1: number) => void;
/** Adds a plate with clipped corners to an end of the car, standing out by `reveal` mm. */
type Plate = (mat: StyledMaterial, reveal: number, x0: number, x1: number, z0: number, z1: number, r?: number) => void;
type Panel = (back: boolean, mat: StyledMaterial, reveal: number, ring: readonly Pair[]) => void;

/** The cross-sections of a part that is a loft, none for any other. */
const sectionsOf = (part: StyledPart): LoftSection[] => (part.form?.shape === "loft" ? part.form.sections! : []);
const lofted = (part: StyledPart, sections: LoftSection[]): StyledPart => ({ ...part, form: { shape: "loft", sections } });

// Work in the car's own frame. The first edge is its nose, even when a plan is rotated on a plot. Keep the door skins,
// hinges, interior, arches and rolling assemblies exactly where the scene has them.
export function vehicleParts(car: Furnished, style: StyleName): StyledPart[] {
  if (car.open || car.footprint.length !== 4) return car.parts;
  const origin = car.footprint[0]!,
    H = car.top - car.bottom;
  const frame = StyledFrame.of(car.footprint, car.bottom);
  const { width: W, depth: L } = frame;
  const depth = (p: Point): number => ((p.x - origin.x) * frame.inward.x + (p.y - origin.y) * frame.inward.y) / L;
  const parts: StyledPart[] = [];
  const pickup = style === "country",
    deco = style === "art-deco";
  for (const part of car.parts) {
    const from = depth(part.footprint[0]!),
      to = depth(part.footprint[2]!);
    const shape = part.form?.shape,
      profile = sectionsOf(part);
    if (shape === "roller" && part.bottom === car.bottom && !deco) parts.push(wheelArch(frame, part, pickup));
    if (shape === "loft" && part.material === "trim" && profile[0]!.ring.length === 40) {
      parts.push(alloy(part, pickup, deco));
      continue;
    }
    if (shape === "loft" && from < 0.01 && to > 0.2 && part.material === "car") {
      parts.push(bonnet(part, pickup, deco));
      continue;
    }
    // The original lamp wraps and plates stop short of the wheel arches.
    if (to < 0.04 || from > 0.96) continue;
    const high = part.top - car.bottom > 0.88 * H;
    // Straighten the floating roof and bring the rear window closer to vertical. Lift the glass, its posts and the cap as
    // one at the D pillar. `most`: how high a part may reach, the glass in the roof a little over it.
    const lifted = (most: number): StyledPart => {
      const sections = profile.map(({ v, ring }) => {
        const t = from + v * (to - from);
        const raise = Math.max(0, Math.min(1, (t - 0.58) / 0.36));
        return {
          v,
          ring: ring.map(([x, z]): Pair => {
            const height = (part.bottom - car.bottom + z * (part.top - part.bottom)) / H;
            const gain = Math.min(most - height, 0.044 * raise * Math.max(0, Math.min(1, (height - 0.65) / 0.25)));
            return [x, z + (gain * H) / (part.top - part.bottom)];
          })
        };
      });
      // Recompute the section envelope after raising the tail.
      const top = Math.max(...sections.flatMap((s) => s.ring.map((p) => p[1])));
      for (const section of sections) {
        for (const p of section.ring) p[1] /= top;
      }
      return { ...part, top: part.bottom + top * (part.top - part.bottom), form: { shape: "loft", sections } };
    };
    if (shape === "loft" && high && part.material === "tint" && profile[0]!.ring.length === 8) {
      // The scene already cuts each post to the curvature of the glazing.
      const post = deco ? lifted(0.997) : part;
      // The rear post covers both the glass lifted behind it and the door's, which stays: it stands out from either.
      const middle = (post.footprint[0]!.x + post.footprint[2]!.x) / 2 - origin.x, along = (post.footprint[0]!.y + post.footprint[2]!.y) / 2 - origin.y;
      const out = deco && from > 0.58 ? 8 * Math.sign(middle * frame.along.x + along * frame.along.y - W / 2) : 0;
      parts.push({ ...post, footprint: post.footprint.map((p) => ({ x: p.x + out * frame.along.x, y: p.y + out * frame.along.y })), material: pickup ? "car" : "dark" });
    } else if (shape === "loft" && high) {
      if (deco) {
        parts.push(part.material === "car" ? { ...lifted(0.995), material: "dark" } : lifted(0.997));
      } else if (pickup) {
        // Leave the glass and pillars at the hinged doors in place.
        const end = part.material === "car" ? 0.757 : 0.746;
        if (from >= end || (part.bottom - car.bottom) / H > 0.94) continue;
        parts.push(to <= end ? part : truncate(part, (end - from) / (to - from)));
      } else {
        // Rake the rear glass and shorten the spoiler over it together.
        const warp = (t: number): number => t - Math.max(0, Math.min((t - 0.75) * 0.23, (0.98 - t) * 0.78));
        if (to <= 0.75) parts.push(part);
        else {
          const end = warp(to);
          parts.push({
            ...part,
            footprint: cutBox(part.footprint, (end - from) / (to - from)),
            form: { shape: "loft", sections: profile.map(({ v, ring }) => ({ v: (warp(from + v * (to - from)) - from) / (end - from), ring })) }
          });
        }
      }
    } else if (!deco && shape === "loft" && from > 0.7 && to > 0.99 && part.material === "car") {
      parts.push(recessFenders(pickup ? truckBed(part, from, to, car) : part));
    } else if (!(pickup && part.material === "trim" && from > 0.7 && to > 0.94)) {
      parts.push(part);
    }
  }

  // Fractions of the car's box, x measured from its centreline.
  const box: Box = (mat, x0, x1, d0, d1, z0, z1) => {
    parts.push(frame.box(mat, W * (0.5 + x0), d0 * L, W * (0.5 + x1), d1 * L, z0 * H, z1 * H));
  };
  // Leave the original 10 mm recess at each end for flush lamps and grilles.
  const panel: Panel = (back, mat, reveal, ring) => {
    const ds = back ? [L - 11, L - 10 + reveal] : [10 - reveal, 11];
    parts.push(
      frame.loft(
        mat,
        ds.map((d) => ({ d, ring: ring.map(([x, z]) => ({ a: W * (0.5 + x), z: H * z })) }))
      )
    );
  };
  const plate =
    (back: boolean): Plate =>
    (mat, reveal, x0, x1, z0, z1, r = 0.004) =>
      panel(back, mat, reveal, [
        [x0 + r, z0],
        [x1 - r, z0],
        [x1, z0 + r],
        [x1, z1 - r],
        [x1 - r, z1],
        [x0 + r, z1],
        [x0, z1 - r],
        [x0, z0 + r]
      ]);
  const nose = plate(false),
    tail = plate(true);
  if (pickup) {
    truck(box, nose, tail);
    nose("dark", 6, -0.36, 0.36, 0.559, 0.603, 0.018);
    tail("dark", 4, -0.315, 0.315, 0.48, 0.614, 0.02);
  } else if (deco) {
    wagon(nose, tail);
    nose("trim", 3, -0.402, 0.402, 0.556, 0.564, 0.003);
  } else estate(box, nose, tail, panel);

  // Wrap the lamps round the taper of the body instead of hiding their edges inside the side panels. Connect to the
  // light on the end face.
  for (const side of [-1, 1]) {
    const wrap = (mat: StyledMaterial, profile: readonly Pair[], low: number, high: number): void => {
      const at = (x: number, z: number) => ({ a: (0.5 + side * x) * W, z: z * H });
      parts.push(
        frame.loft(
          mat,
          profile.map(([t, w]) => ({ d: t * L, ring: [at(0.4, low), at(w, low), at(w, high), at(0.4, high)] }))
        )
      );
    };
    wrap(
      "lens",
      [
        [4 / L, 0.424],
        [12 / L, 0.432],
        [0.012, 0.471],
        [0.026, 0.487],
        [0.046, 0.498]
      ],
      pickup ? 0.453 : 0.503,
      pickup ? 0.522 : 0.529
    );
    // The Art Deco car's vertical lights sit entirely in the dark tailgate frame. A side wrap here sticks through both
    // rounded corners of its body.
    if (deco) continue;
    const rear: Pair[] = [
      [pickup ? 0.954 : 0.933, 0.5],
      [0.985, 0.493],
      [1 - 13 / L, 0.439],
      [1 - (pickup ? 4 : 1) / L, 0.431]
    ];
    wrap("brake", rear, pickup ? 0.364 : 0.519, pickup ? 0.577 : 0.566);
  }
  tail("linen", 9, -0.127, 0.127, 0.4, 0.458);
  return parts;
}

// Door trim travels on the existing hinges. Keep the paired vertical inserts only on the Art Deco car.
export function vehicleDoorParts(door: Furnished, style: StyleName): StyledPart[] {
  if (style === "art-deco") return door.parts;
  const h = door.top - door.bottom;
  const kept = door.parts.filter((p) => p.material !== "trim" || distance(p.footprint[0]!, p.footprint[3]!) > 0.18 * h);
  return kept.map((p) => (style === "country" && p.material === "trim" ? { ...p, material: "dark" } : p));
}

// Inset the metal under the arch trim so there are no coincident faces.
function recessFenders(part: StyledPart): StyledPart {
  return lofted(
    part,
    sectionsOf(part).map(({ v, ring }) => ({ v, ring: ring.map(([x, z]) => [Math.min(0.995, Math.max(0.005, x)), z]) }))
  );
}

// Keep the cowl seam and wheel opening fixed. Raise the leading edge of the pickup and give the Art Deco car a broad,
// nearly horizontal clamshell bonnet.
function bonnet(part: StyledPart, pickup: boolean, deco: boolean): StyledPart {
  const profiles = sectionsOf(part);
  const cowl = profiles.at(-1)!.ring;
  const sections = profiles.map(({ v, ring }): LoftSection => {
    if ((deco || pickup) && ring.length === 23) {
      // The upper arc ends at 9 and 15. Follow a single rising shoulder from the rolled leading edge to the exact door
      // section. Adding a bump to the original profile left a trough above the front tyres.
      const front = pickup ? cowl[9]![1] - 0.013 : profiles[0]!.ring[9]![1] + 0.131;
      const shoulder = front + (cowl[9]![1] - front) * v - (pickup ? 0.022 : 0.035) * Math.max(0, 1 - v / 0.05) ** 2;
      const lift = shoulder - ring[9]![1];
      return {
        v,
        ring: ring.map(([x, z], i) => {
          const j = Math.min(i, 24 - i);
          // Stamp the pickup's central ridge into the same continuous sheet. The creases widen towards the windscreen
          // and meet the scene's cowl exactly, without an overlapping cap.
          if (pickup && j >= 10) {
            const rise = j === 10 ? v : 1 - (1 - v) ** 2.4;
            return [x + (0.5 - x) * 0.16 * (1 - v), shoulder + (cowl[i]![1] - cowl[9]![1]) * (0.16 + 0.84 * rise)];
          }
          if (j >= 10) return [x, shoulder + (cowl[i]![1] - cowl[9]![1]) * (0.12 + 0.88 * v)];
          return [x, z + lift * Math.max(0, Math.min(1, (j - 4) / 2))];
        })
      };
    }
    return {
      v,
      ring: ring.map(([x, z]) => {
        const shoulder = Math.abs(x - 0.5);
        const crease = !pickup && !deco && shoulder > 0.25 && shoulder < 0.33 ? 0.023 * Math.sin(Math.PI * v) : 0;
        const crown = Math.max(0, Math.min(1, (z - 0.53) / 0.19));
        return [x, Math.min(1, z + crease * crown)];
      })
    };
  });
  const body = lofted(part, sections);
  return deco ? body : recessFenders(body);
}

// The rim rotates with the scene's tyre. The spokes are one continuous profile extruded along its axle, so changing the
// design adds no draw calls.
function alloy(part: StyledPart, pickup: boolean, deco: boolean): StyledPart {
  const count = pickup ? 6 : deco ? 8 : 5;
  const ring: Pair[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (2 * Math.PI * i) / count;
    const point = (turn: number, r: number) => ring.push([0.5 + r * Math.sin(angle + turn), 0.5 + r * Math.cos(angle + turn)]);
    if (pickup) {
      point(-0.48, 0.22);
      point(-0.19, 0.49);
      point(0.19, 0.49);
      point(0.48, 0.22);
    } else if (deco) {
      point(-0.38, 0.2);
      point(-0.17, 0.49);
      point(0.14, 0.49);
      point(0.26, 0.23);
    } else {
      point(-0.42, 0.13);
      point(-0.26, 0.5);
      point(-0.13, 0.5);
      point(0, 0.24);
      point(0.13, 0.5);
      point(0.26, 0.5);
      point(0.42, 0.13);
    }
  }
  return lofted(part, [
    { v: 0, ring },
    { v: 1, ring }
  ]);
}

// The sill, fender and wheel arch are expressed in the same local frame as the car. Use the actual axle stations for
// cars of other lengths.
function wheelArch(frame: StyledFrame, tyre: StyledPart, pickup: boolean): StyledPart {
  const { width: w, depth: l, floor } = frame;
  const side = new StyledFrame([frame.at(0, 0), frame.at(0, l), frame.at(w, l), frame.at(w, 0)], l, w, floor);
  const a = tyre.footprint[0]!,
    b = tyre.footprint[2]!;
  const x = (a.x + b.x) / 2 - frame.start.x,
    y = (a.y + b.y) / 2 - frame.start.y;
  const outside = x * frame.along.x + y * frame.along.y > w / 2;
  const axle = x * frame.inward.x + y * frame.inward.y;
  const r = (tyre.top - floor) / 2;
  // End the rear trim at the door seam by clipping the arc there. Scaling a semicircle to fit would put its lower edge
  // across the rotating rim.
  const exponent = pickup ? 0.76 : 1;
  const profile = (n: number): number => Math.sign(n) * Math.pow(Math.abs(n), exponent);
  const arc = (radius: number): LocalRing => {
    const span = axle > l / 2 ? Math.max(0, axle - l * 0.731) : radius;
    const end = Math.acos(-Math.pow(Math.min(1, span / radius), 1 / exponent));
    return Array.from({ length: 21 }, (_, i) => {
      const t = (end * i) / 20;
      return { a: axle + radius * profile(Math.cos(t)), z: r + radius * profile(Math.sin(t)) };
    });
  };
  const ring = [...arc(r * 1.035), ...arc(r * (pickup ? 1.26 : 1.145)).reverse()];
  const offsets = outside ? [w * 0.955, w] : [0, w * 0.045];
  return side.loft(
    pickup ? "dark" : "car",
    offsets.map((d) => ({ d, ring }))
  );
}

// Cut a loft at a station, interpolating its last ring to keep the original slope. Its normalised ring coordinates
// remain relative to the same box.
function cutBox(footprint: readonly Point[], at: number): Point[] {
  const [p, q, r, s] = footprint as [Point, Point, Point, Point];
  const point = (p: Point, q: Point): Point => ({ x: p.x + (q.x - p.x) * at, y: p.y + (q.y - p.y) * at });
  return [p, q, point(q, r), point(p, s)];
}
function ringAt(sections: readonly LoftSection[], at: number): Pair[] {
  const end = sections.findIndex((s) => s.v >= at);
  const a = sections[end - 1]!,
    b = sections[end]!,
    f = (at - a.v) / (b.v - a.v);
  return a.ring.map(([x, z], i) => {
    const [x1, z1] = b.ring[i]!;
    return [x + f * (x1 - x), z + f * (z1 - z)];
  });
}
function truncate(part: StyledPart, at: number): StyledPart {
  const sections = sectionsOf(part);
  const kept = sections.filter((s) => s.v < at).map(({ v, ring }) => ({ v: v / at, ring }));
  return lofted({ ...part, footprint: cutBox(part.footprint, at) }, [...kept, { v: 1, ring: ringAt(sections, at) }]);
}

// Replace the crown between the two shoulders with a recessed cargo floor. Keep the side panels including the curved
// wheel wells below the bed.
function truckBed(part: StyledPart, from: number, to: number, car: StyledSolid): StyledPart {
  const floor = (car.bottom + 0.46 * (car.top - car.bottom) - part.bottom) / (part.top - part.bottom);
  const stations = [...sectionsOf(part)];
  for (const t of [0.753, 0.756, 0.964, 0.967]) {
    const v = (t - from) / (to - from);
    if (!stations.some((s) => Math.abs(s.v - v) < 0.0001)) stations.push({ v, ring: ringAt(sectionsOf(part), v) });
  }
  const sections = stations
    .sort((a, b) => a.v - b.v)
    .map(({ v, ring }): LoftSection => {
      const t = from + (to - from) * v;
      if (ring.length !== 23 || t < 0.755 || t > 0.965) return { v, ring };
      const lip = ring[9]![1];
      return { v, ring: [...ring.slice(0, 10), [0.88, lip], [0.88, floor], [0.5, floor], [0.12, floor], [0.12, lip], ...ring.slice(15)] };
    });
  return lofted(part, sections);
}

function truck(box: Box, nose: Plate, tail: Plate): void {
  // Crew cab, a sliding centre light and a high brake light under the lip.
  box("car", -0.403, 0.403, 0.739, 0.752, 0.638, 0.954);
  box("tint", -0.363, 0.363, 0.75, 0.753, 0.69, 0.925);
  for (const s of [-1, 1]) {
    box("dark", s * 0.112 - 0.009, s * 0.112 + 0.009, 0.752, 0.754, 0.688, 0.927);
    box("dark", s * 0.4185 - 0.0415, s * 0.4185 + 0.0415, 0.757, 0.968, 0.639, 0.661);
    box("trim", s * 0.47 - 0.03, s * 0.47 + 0.03, 0.26, 0.685, 0.128, 0.165);
  }
  box("brake", -0.095, 0.095, 0.752, 0.758, 0.935, 0.958);
  box("dark", -0.38, 0.38, 0.754, 0.757, 0.46, 0.65);
  box("dark", -0.38, 0.38, 0.755, 0.964, 0.459, 0.465);
  for (let i = -6; i <= 6; i++) box("dark", i * 0.056 - 0.012, i * 0.056 + 0.012, 0.76, 0.96, 0.464, 0.475);
  nose("trim", 3, -0.294, 0.294, 0.304, 0.547, 0.026);
  nose("dark", 6, -0.275, 0.275, 0.322, 0.529, 0.015);
  for (const z of [0.37, 0.42, 0.47]) nose("trim", 9, -0.272, 0.272, z, z + 0.015);
  nose("trim", 5, -0.405, 0.405, 0.222, 0.286, 0.018);
  for (const s of [-1, 1]) {
    const x = s * 0.36;
    nose("dark", 3, x - 0.06, x + 0.06, 0.354, 0.54, 0.012);
    for (const z of [0.37, 0.455]) nose("lens", 8, x - 0.049, x + 0.049, z, z + 0.067, 0.01);
    tail("brake", 6, x - 0.008, x + 0.008, 0.34, 0.61);
    tail("brake", 6, s * 0.401 - 0.03, s * 0.401 + 0.03, 0.34, 0.61, 0.012);
    tail("lens", 9, s * 0.401 - 0.025, s * 0.401 + 0.025, 0.386, 0.429);
  }
  tail("dark", 5, -0.09, 0.09, 0.537, 0.582);
  tail("trim", 3, -0.425, 0.425, 0.26, 0.316, 0.015);
}

function wagon(nose: Plate, tail: Plate): void {
  nose("dark", 3, -0.26, 0.26, 0.438, 0.538, 0.013);
  for (let i = -6; i <= 6; i++) nose("trim", 6, i * 0.037 - 0.003, i * 0.037 + 0.003, 0.445, 0.531, 0.001);
  for (const z of [0.453, 0.481, 0.509]) nose("trim", 9, -0.255, 0.255, z, z + 0.005, 0.001);
  nose("dark", 3, -0.371, 0.371, 0.236, 0.341, 0.018);
  nose("trim", 6, -0.355, 0.355, 0.239, 0.251);
  tail("tint", 3, -0.425, 0.425, 0.525, 0.607);
  tail("dark", 3, -0.395, 0.395, 0.257, 0.31, 0.018);
  tail("trim", 6, -0.368, 0.368, 0.263, 0.273);
  for (const s of [-1, 1]) {
    const x = s * 0.34;
    nose("tint", 3, x - 0.078, x + 0.078, 0.457, 0.538, 0.008);
    nose("lens", 6, x - 0.074, x + 0.074, 0.503, 0.532);
    nose("lens", 6, x - 0.051, x + 0.051, 0.47, 0.483);
    tail("tint", 3, s * 0.395 - 0.03, s * 0.395 + 0.03, 0.332, 0.525);
    tail("brake", 8, s * 0.395 - 0.011, s * 0.395 + 0.011, 0.35, 0.593, 0.009);
  }
}

function estate(box: Box, nose: Plate, tail: Plate, panel: Panel): void {
  nose("dark", 4, -0.244, 0.244, 0.222, 0.289, 0.028);
  tail("dark", 4, -0.409, 0.409, 0.254, 0.319, 0.02);
  tail("trim", 3, -0.393, 0.393, 0.523, 0.537);
  for (const s of [-1, 1]) {
    // Twin grilles, each with its own tapered surround and polished vanes.
    const grille: Pair[] = [
      [0.026, 0.311],
      [0.177, 0.311],
      [0.205, 0.325],
      [0.237, 0.484],
      [0.227, 0.521],
      [0.194, 0.54],
      [0.034, 0.54],
      [0.006, 0.517],
      [0.006, 0.334]
    ];
    if (s < 0) grille.reverse();
    for (const [mat, reveal, scale] of [
      ["trim", 3, 1],
      ["dark", 6, 0.88]
    ] as const) {
      panel(
        false,
        mat,
        reveal,
        grille.map(([x, z]) => [s * (0.115 + scale * (x - 0.115)), 0.426 + scale * (z - 0.426)])
      );
    }
    for (let i = 0; i < 6; i++) {
      const x = s * (0.038 + 0.028 * i);
      nose("trim", 9, x - 0.003, x + 0.003, 0.327, 0.524, 0.001);
    }
    // Split running lights above the recessed main beams, twin rear lamps.
    const x = s * 0.334;
    nose("dark", 3, x - 0.085, x + 0.085, 0.495, 0.54, 0.012);
    nose("dark", 3, x - 0.085, x + 0.085, 0.27, 0.444, 0.027);
    for (const offset of [-0.036, 0.036]) {
      nose("lens", 8, x + offset - 0.031, x + offset + 0.031, 0.505, 0.531);
      nose("lens", 8, x + offset - 0.029, x + offset + 0.029, 0.38, 0.421, 0.012);
    }
    tail("tint", 6, s * 0.29 - 0.144, s * 0.29 + 0.144, 0.474, 0.576, 0.022);
    for (const z of [0.495, 0.543]) tail("brake", 9, s * 0.29 - 0.131, s * 0.29 + 0.131, z, z + 0.019);
    tail("trim", 7, x - 0.046, x + 0.046, 0.266, 0.303, 0.01);
    const rail = s * 0.355;
    box("trim", rail - 0.011, rail + 0.011, 0.455, 0.83, 0.966, 0.999);
  }
}
