import type { ResolvedOpening } from "@plandl/core";
import { GABLE_HEAD_CLEARANCE, openingInward, type GableHead } from "@plandl/core/geometry";
import type { Material, Surface } from "./scene.js";

/** Extrude strips in the elevation of an opening. All positions are world millimetres. */
function elevation(o: ResolvedOpening) {
  const { width, start, end } = o;
  const n = openingInward(o);
  const ux = (end.x-start.x)/width, uy = (end.y-start.y)/width;
  const flip = ux*n.y - uy*n.x < 0;
  const surfaces = new Map<Material, number[]>();
  type Vertex = [number, number, number];
  const point = (a: number, d: number, z: number): Vertex => [start.x + ux*a + n.x*d, start.y + uy*a + n.y*d, z];
  function quad(material: Material, a: Vertex, b: Vertex, c: Vertex, d: Vertex) {
    if (!surfaces.has(material)) surfaces.set(material, []);
    if (flip) [b,d] = [d,b];
    surfaces.get(material)!.push(...a,...b,...c, ...a,...c,...d);
  }
  // Extrude a strip of the elevation between two depth planes.
  function strip(material: Material, from: number, to: number, front: number, back: number,
    bottom: number, bottomEnd: number, top: number, topEnd: number) {
    const a = point(from,front,bottom), b = point(to,front,bottomEnd);
    const c = point(to,front,topEnd), d = point(from,front,top);
    const e = point(from,back,bottom), f = point(to,back,bottomEnd);
    const g = point(to,back,topEnd), h = point(from,back,top);
    quad(material,a,b,c,d);
    const inside = material === "outer-wall" ? "inner-wall" : material;
    quad(inside,e,h,g,f);
    quad(inside,a,e,f,b);
    quad(inside,d,c,g,h);
    quad(inside,a,d,h,e);
    quad(inside,b,f,g,c);
  }
  return { strip, faces: () => Array.from(surfaces, ([material, positions]): Surface => ({ material, positions })) };
}

/** Cut the wall, reveals, frame and panes from the same roof intersections. */
export function rakedWindow(o: ResolvedOpening, profile: GableHead, sill: number, middle: number) {
  const { width, faces } = o;
  const { strip, faces: surfaces } = elevation(o);
  const bar = Math.min(60, width/6);
  const frame = (a: number, b: number, z0: number, z1: number, z2: number, z3: number) =>
    strip("frame", a, b, middle-35, middle+35, z0, z1, z2, z3);
  frame(0, width, sill, sill, sill+bar, sill+bar);
  const lights = Math.max(1, Math.round(width/1050));
  const bars = Array.from({ length: lights+1 }, (_, i) => {
    const at = width*i/lights;
    return [i === 0 ? 0 : at - (i === lights ? bar : bar/2),
      i === lights ? width : at + (i === 0 ? bar : bar/2)] as const;
  });
  for (let i = 1; i < profile.length; i++) {
    const p = profile[i-1]!, q = profile[i]!;
    const left = p.at, right = q.at;
    const head = (x: number) => p.z + (q.z-p.z)*(x-left)/(right-left) - GABLE_HEAD_CLEARANCE;
    const thickness = bar*Math.hypot(1, (q.z-p.z)/(right-left));
    const glass = (x: number) => head(x)-thickness;
    strip("outer-wall", left, right, -faces.outside, faces.inside, head(left), head(right), p.z, q.z);
    frame(left, right, glass(left), glass(right), head(left), head(right));
    // Split at vertical bars, so the glazing never runs through a frame.
    for (const [j, [a,b]] of bars.entries()) {
      const lo = Math.max(a, left), hi = Math.min(b, right);
      if (hi-lo > 0.1) frame(lo, hi, sill+bar, sill+bar, glass(lo), glass(hi));
      if (j === lights) break;
      const x = Math.max(b, left), y = Math.min(bars[j+1]![0], right);
      if (y-x > 0.1) strip("pane", x, y, middle-4, middle+4, sill+bar, sill+bar, glass(x), glass(y));
    }
  }
  if (sill > 0) {
    strip("stone", -30, width+30, -faces.outside-45, middle-35, sill-30, sill-30, sill+5, sill+5);
    strip("frame", -20, width+20, middle+35, faces.inside+25, sill-20, sill-20, sill+15, sill+15);
  }
  return {
    top: Math.max(...profile.map(p => p.z)),
    surfaces: surfaces()
  };
}

/** Continue the track into the stack space beyond each jamb. The fabric
 * hangs vertically and meets the track even where it turns over the ridge. */
export function rakedCurtains(o: ResolvedOpening, profile: GableHead, low: number, high: number,
  line: number, rise: number, drop: number, radius: number, heightAt: (at: number) => number | undefined) {
  const rail = elevation(o);
  const railHeight = (z: number) => z - GABLE_HEAD_CLEARANCE + rise;
  const track = profile.map(({ at, z }) => ({ at, z: railHeight(z) }));
  if (low < 0) track.unshift({ at: low, z: railHeight(heightAt(low) ?? profile[0]!.z) });
  if (high > o.width) track.push({ at: high, z: railHeight(heightAt(high) ?? profile.at(-1)!.z) });
  for (let i = 1; i < track.length; i++) {
    const a = track[i-1]!, b = track[i]!;
    rail.strip("dark", a.at, b.at, line-radius, line+radius, a.z-radius, b.z-radius, a.z+radius, b.z+radius);
  }
  const zAt = (x: number) => {
    const i = track.findIndex(p => p.at >= x);
    if (i < 0) return track.at(-1)!.z;
    if (!i) return track[0]!.z;
    const a = track[i-1]!, b = track[i]!;
    return a.z + (b.z-a.z)*(x-a.at)/(b.at-a.at);
  };
  const count = Math.max(1, Math.ceil((high-low)/1500));
  for (let i = 0; i <= count; i++) {
    const x = low + 40 + (high-low-80)*i/count;
    const z = zAt(x);
    rail.strip("dark", x-6, x+6, o.faces.inside, line, z-6, z-6, z+6, z+6);
  }
  const top = Math.max(...track.map(p => p.z)) + radius;
  const rod = {
    surfaces: rail.faces(), top, bottom: Math.min(...track.map(p => p.z)) - radius,
    curtainTrack: track.map(p => ({ at: p.at-low, z: p.z-drop-top }))
  };
  function stack(wave: { x: number; y: number }[], bottom: number) {
    const positions: number[] = [];
    const ux = (o.end.x-o.start.x)/o.width, uy = (o.end.y-o.start.y)/o.width;
    const u = openingInward(o);
    const step = ux*u.y - uy*u.x > 0 ? -1 : 1; // curtainWave is clockwise in the opening's coordinates
    const tops = wave.map(p => zAt((p.x-o.start.x)*ux + (p.y-o.start.y)*uy)-drop);
    wave.forEach((a, i) => {
      const j = (i+step+wave.length)%wave.length, b = wave[j]!;
      positions.push(a.x,a.y,bottom, b.x,b.y,bottom, b.x,b.y,tops[j]!,
                     a.x,a.y,bottom, b.x,b.y,tops[j]!, a.x,a.y,tops[i]!);
    });
    return { bottom, top: Math.max(...tops), surfaces: [{ material: "linen" as const, positions }] };
  }
  return { rod, stack };
}
