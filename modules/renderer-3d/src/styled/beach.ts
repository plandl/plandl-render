// The shore past a plot's edges with a beach beyond them: dunes, sand and a sea with moving surf, in one mesh round all of
// them, with stones and tufts of grass. Metres, but for the layout.
import {
  Box3,
  BufferGeometry,
  Color,
  DodecahedronGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Frustum,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Vector3,
  Vector4
} from "three";
import type { Camera } from "three";
import type { Point } from "@plandl/core";
import type { Season } from "../season.js";
import { SUNSET_WATER } from "./coastal-sunset.js";
import { grassTuft } from "./groundcover.js";
import { neighbourhoodLayout } from "./neighbourhood/layout.js";
import type { Land } from "./neighbourhood/layout.js";

/** How far out from the shoreline of the land a point is, negative on land. */
export type CoastField = (x: number, y: number) => number;

export interface Beach {
  mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  /** Lights the sea and the wet sand by a low sun (coastal-sunset.ts). */
  sunset(sun: Vector4): void;
  season(season: Pick<Season, "snow">): void;
  /** Whether the surf near the plot is in the camera's view, and so worth another frame. */
  seen(camera: Camera): boolean;
}

const { smoothstep, lerp } = MathUtils;
const fields = new WeakMap<Land, CoastField>();

/** How far outside a convex, anticlockwise ring (mm) a point is, by the furthest of its sides; negative inside. */
function clearance(ring: readonly Point[]): CoastField {
  const planes = ring.map((a, i): [number, number, number] => {
    const b = ring[(i + 1) % ring.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    return [dy / length, -dx / length, (dx * a.y - dy * a.x) / (1000 * length)];
  });
  return (x, y) => {
    let d = -Infinity;
    for (const [a, b, c] of planes) d = Math.max(d, a * x + b * y + c);
    return d;
  };
}

/**
 * One field for the whole coast of a plot, if it has a beach. An open edge's sea reaches the horizon; that of an edge set
 * back in the plot ends at whatever stands in its way.
 */
export function coastField(plot: Land | undefined): CoastField | undefined {
  if (!plot?.edges.some((edge) => edge.beyond === "BEACH")) return undefined;
  const known = fields.get(plot);
  if (known) return known;
  const shores: CoastField[] = [];
  const land: CoastField[] = [];
  const zones = neighbourhoodLayout(plot);
  for (const zone of zones.values()) {
    const { edge, pieces, next } = zone;
    if (edge.beyond !== "BEACH") {
      land.push(...pieces.map(clearance));
      if (zone.hole) land.push(clearance(zone.hole));
      if (zone.cornerBounds && next.beyond !== "BEACH") land.push(clearance(zone.cornerBounds));
      continue;
    }
    if (!zone.exposed) {
      for (const outside of pieces.map(clearance)) shores.push((x, y) => -outside(x, y));
      continue;
    }
    const { inward, start, end } = edge;
    const dx = (end.x - start.x) / edge.length;
    const dy = (end.y - start.y) / edge.length;
    const wraps = next.beyond === "BEACH" && zones.get(next.index)!.exposed;
    shores.push((x, y) => {
      // Two beaches share a round headland at their corner, so the waves curl round the tip of the plot.
      if (wraps) {
        const a = x - end.x / 1000;
        const b = y - end.y / 1000;
        if (
          a * dx + b * dy > 0 &&
          a * (next.end.x - end.x) + b * (next.end.y - end.y) < 0 &&
          (a * inward.x + b * inward.y < 0 || a * next.inward.x + b * next.inward.y < 0)
        )
          return Math.hypot(a, b);
      }
      const px = x - start.x / 1000;
      const py = y - start.y / 1000;
      const u = px * dx + py * dy;
      const beyond = Math.max(0, -u, u - edge.length / 1000);
      return -inward.x * px - inward.y * py - 0.18 * beyond;
    });
  }
  const field: CoastField = (x, y) => {
    let d = -Infinity;
    for (const shore of shores) d = Math.max(d, shore(x, y));
    for (const outside of land) {
      if (d <= 0) return d;
      d = Math.min(d, outside(x, y));
    }
    return d;
  };
  fields.set(plot, field);
  return field;
}

/** The lines of the mesh along an axis: close together at the waterline, and only a few more out over the sea. */
function axis(low: number, high: number, pitch: number): number[] {
  const values: number[] = [];
  const count = Math.ceil((high - low) / pitch);
  for (let i = 0; i <= count; i++) values.push(lerp(low, high, i / count));
  for (let d = pitch; d < 480; d *= 1.38) {
    values.unshift(low - d);
    values.push(high + d);
  }
  return values;
}

/** The dunes `d` metres out: how far out the sea takes the point to be, and its height over the land. */
function profile(x: number, y: number, d: number): [reach: number, z: number] {
  const swell = Math.sin(0.27 * x + 0.19 * y) + 0.5 * Math.sin(0.57 * y - 0.44 * x);
  const dune = Math.sin(x * 1.1 - y * 0.6) * Math.cos(y * 0.84 + x * 0.93);
  const reach = d + smoothstep(d, 0, 5) * (swell + 0.16 * dune) * (1 - smoothstep(d, 15, 32));
  const ridge = 0.36 + 0.14 * swell + 0.11 * dune;
  const z = lerp(-0.06, 0.15 + ridge, smoothstep(d, 0.25, 2.3));
  return [reach, lerp(z, 0.13, smoothstep(reach, 2.3, 8))];
}

/** Sand, wet where the waves have been, and the sea with its foam, which move with `clock` (seconds). */
function shoreMaterial(clock: { value: number }, snow: { value: number }, sun: { value: Vector4 }): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.89 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms["surfTime"] = clock;
    shader.uniforms["shoreSnow"] = snow;
    shader.uniforms["coastSun"] = sun;
    shader.vertexShader =
      `
      attribute float coast;
      varying vec3 shore;
      uniform float surfTime;
    ` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      shore = vec3(position.xy, coast);
      transformed.z += smoothstep(7.,12.,coast) * (.034*sin(coast*1.25 + surfTime*1.6)
                        + .018*cos(dot(position.xy,vec2(.64,.81)) - surfTime));
    `
      );
    shader.fragmentShader =
      `
      varying vec3 shore;
      uniform float surfTime;
      uniform float shoreSnow;
      uniform vec4 coastSun;
      float grain(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
        q += dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float fleck(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(grain(i),grain(i+vec2(1,0)),f.x),
                   mix(grain(i+vec2(0,1)),grain(i+1.),f.x),f.y);
      }
    ` +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
      vec2 p = shore.xy;
      float t = surfTime;
      float d = shore.z;
      float patchiness = fleck(p*.45);
      float detail = 1. - smoothstep(.06,.4,length(fwidth(p)));
      float lace = fleck(p*2.2+vec2(t*.27,-t*.22));
      float froth = mix(.5, fleck(p*8.5+lace*1.5), detail);
      float wave = d - 8. + .55*sin(t*1.17+patchiness*2.1) + .42*(lace-.5) + .16*(froth-.5);
      float sea = smoothstep(-.12,.14,wave);
      float wet = smoothstep(6.15,7.9,d+patchiness*.55);
      vec3 sand = mix(vec3(.83,.64,.36),vec3(.49,.343,.19),wet);
      sand *= .92 + .15*patchiness + .14*(fleck(p*32.)-.5)*detail;
      sand = mix(sand,vec3(.87,.92,.95),shoreSnow*(1.-wet));
      float grass = 1.-smoothstep(.8,3.8,d+patchiness*1.3);
      sand = mix(sand,vec3(.29,.34,.14),grass*(1.-shoreSnow));
      float ripple = fleck(p*vec2(.55,1.78)+vec2(-t*.18,t*.32));
      vec3 shallows = mix(vec3(.12,.64,.57),vec3(.012,.35,.41),smoothstep(7.,16.,d+patchiness*2.));
      vec3 ocean = mix(shallows,vec3(.007,.105,.23),smoothstep(14.,42.,d));
      ocean *= .83+.3*ripple+.09*lace;
      float foam = 1.-smoothstep(.02,.42,abs(wave-.09));
      foam += (1.-smoothstep(.08,1.65,wave))*sea*smoothstep(.53,.89,lace*.65+froth*.45);
      float breaker = sin(d*1.32+t*1.55 + patchiness*1.45+.54*lace);
      foam += smoothstep(.89,1.,breaker)*smoothstep(.31,.78,lace+.18*froth)
              *smoothstep(8.,10.,d)*(1.-smoothstep(10.,23.,d));
      vec3 surf = mix(sand,ocean,sea);
      diffuseColor.rgb = mix(surf,vec3(.91,1.,.98),clamp(foam*(.7+.4*froth),0.,1.));
    `
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor,.24,wet);
    `
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
      #include <normal_fragment_maps>
      vec2 chop = vec2(ripple-.5,lace-.5);
      normal = normalize(normal + mat3(viewMatrix)*vec3(chop*.36*sea,0.));
      float fresnel = pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
      diffuseColor.rgb += sea*fresnel*vec3(.19,.24,.31);
    `
        )
        .replace("#include <opaque_fragment>", `${SUNSET_WATER}\n#include <opaque_fragment>`)
        .replace(
          "#include <fog_fragment>",
          `
      vec3 seaColour = gl_FragColor.rgb;
      #include <fog_fragment>
      gl_FragColor.rgb = mix(gl_FragColor.rgb,seaColour,.91*coastSun.w*sea);
    `
        );
  };
  return material;
}

/** A stone or a tuft: where it stands, how large it is, and how it is turned. */
type Item = [x: number, y: number, z: number, r: number, angle: number];

/** The stones and the tufts, one mesh of each. */
function scatter(mesh: Mesh, stones: readonly Item[], tufts: readonly Item[]): void {
  for (const [items, stone] of [
    [stones, true],
    [tufts, false]
  ] as const) {
    if (!items.length) continue;
    const batch = new InstancedMesh(
      stone ? new DodecahedronGeometry(1) : grassTuft(),
      new MeshStandardMaterial({ vertexColors: !stone, side: DoubleSide }),
      items.length
    );
    batch.name = stone ? "Shore stones" : "Dune grass";
    const dummy = new Object3D();
    items.forEach(([x, y, z, r, a], i) => {
      dummy.position.set(x, y, z + (stone ? 0 : r * 0.36));
      dummy.rotation.set(0.09, stone ? 0.17 : 0.24, a);
      if (stone) dummy.scale.set(r, r * 0.72, r * 0.62);
      else dummy.scale.set(r * 0.16, r * 0.16, r);
      dummy.updateMatrix();
      batch.setMatrixAt(i, dummy.matrix);
      batch.setColorAt(i, new Color(stone ? 0x978878 : 0xb4b367).multiplyScalar(0.66 + 0.32 * Math.cos(a)));
    });
    batch.castShadow = batch.receiveShadow = true;
    mesh.add(batch);
  }
}

/** The shore round a plot with a beach. `ground` is the height of the land round the model, mm. */
export function beach(plot: Land | undefined, ground: number, clock = { value: 0 }): Beach | undefined {
  const field = coastField(plot);
  if (!plot || !field) return undefined;
  const [xsOf, ysOf] = [plot.points.map((p) => p.x), plot.points.map((p) => p.y)];
  const [minX, minY, maxX, maxY] = [Math.min(...xsOf), Math.min(...ysOf), Math.max(...xsOf), Math.max(...ysOf)];
  const [left, right, low, high] = [minX / 1000 - 32, maxX / 1000 + 32, minY / 1000 - 32, maxY / 1000 + 32];
  const pitch = Math.max(0.65, (maxX - minX) / 100000, (maxY - minY) / 100000);
  const xs = axis(left, right, pitch);
  const ys = axis(low, high, pitch);
  const indices: number[] = [];
  const positions: number[] = [];
  const coast: number[] = [];
  const stones: Item[] = [];
  const tufts: Item[] = [];
  const nearWater = new Box3();
  const point = new Vector3();
  const base = ground / 1000;
  let seed = 43;
  const rand = (): number => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const samples = new Float32Array(xs.length * ys.length);
  const ids = new Int32Array(samples.length).fill(-1);
  function vertex(index: number): number {
    if (ids[index] === -1) {
      const x = xs[index % xs.length]!;
      const y = ys[Math.floor(index / xs.length)]!;
      const [reach, z] = profile(x, y, samples[index]!);
      ids[index] = coast.length;
      positions.push(x, y, base + z);
      coast.push(Math.max(-1, reach));
    }
    return ids[index]!;
  }
  for (const [j, y] of ys.entries()) {
    for (const [i, x] of xs.entries()) {
      const d = field(x, y);
      const k = j * xs.length + i;
      samples[k] = d;
      if (i && j) {
        const a = k - xs.length - 1;
        if (Math.max(samples[a]!, samples[a + 1]!, samples[k]!, samples[k - 1]!) > 0)
          indices.push(vertex(a), vertex(a + 1), vertex(k), vertex(a), vertex(k), vertex(k - 1));
      }
      if (x < left || y < low || x > right || y > high) continue;
      if (d > 6 && d < 30) nearWater.expandByPoint(point.set(x, y, base + 0.13));
      if (d < 1.15 || d > 6.2) continue;
      const [, z] = profile(x, y, d);
      if (d < 3.3 && rand() < 0.16 && tufts.length < 1200) {
        for (let n = 0; n < 7; n++)
          tufts.push([x + rand() * 0.38 - 0.19, y + rand() * 0.38 - 0.19, base + z - 0.03, 0.21 + rand() * 0.38, rand() * 6.28]);
      } else if (rand() < 0.028 && stones.length < 260) stones.push([x, y, base + z - 0.05, 0.07 + rand() ** 3 * 0.4, rand() * 6.28]);
    }
  }
  if (!indices.length) return undefined;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("coast", new Float32BufferAttribute(coast, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const snow = { value: 0 };
  const sun = { value: new Vector4(0, 0, 1, 0) };
  const mesh = new Mesh(geometry, shoreMaterial(clock, snow, sun));
  mesh.name = "Beach";
  mesh.receiveShadow = true;
  scatter(mesh, stones, tufts);
  const frustum = new Frustum();
  const projection = new Matrix4();
  return {
    mesh,
    sunset({ x, y, z, w }) {
      sun.value.set(x, y, z, w);
    },
    season(season) {
      snow.value = season.snow;
    },
    // The far sea is all round the camera, so only the water near the plot counts.
    seen(camera) {
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      return !nearWater.isEmpty() && frustum.setFromProjectionMatrix(projection).intersectsBox(nearWater);
    }
  };
}
