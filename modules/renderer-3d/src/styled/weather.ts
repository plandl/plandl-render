import { Color, DoubleSide, Float32BufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardMaterial, ShaderMaterial } from "three";
import type { DataTexture, FogExp2, Material as ThreeMaterial, Vector4 } from "three";
import type { ViewSun } from "../viewer.js";
import type { Weather } from "../weather.js";
import type { StyledLook } from "./look.js";
import { snowBanks } from "./snow.js";
import { wetPaving } from "./weather-paving.js";
import type { WetPaving } from "./weather-paving.js";

// The weather round a styled house: fog, rain and storms, falling as snow in winter, with cloud over the sky, mist by
// the ground, paving and roof tiles that stay wet a while, and banks of snow in a storm. Day and night go on under it.
// It is only out of doors: a cutaway stays as clear as a drawing.

/** The light when no day and hour is set: a low afternoon sun, or an early one through fog. */
export function weatherSun(weather: Weather): ViewSun {
  return weather === "fog" ? { azimuth: 9, altitude: 12, north: 0 } : { azimuth: 230, altitude: 23, north: 0 };
}

/** How dark it is for the lamps, 0 to 1, given the dusk: rain and storms bring them on by day. */
export function weatherDusk(weather: Weather, dusk: number): number {
  return Math.max(dusk, weather === "storm" ? 0.84 : weather === "rain" ? 0.34 : 0);
}

/** What the weather's shaders share. A type, not an interface, so it can stand for a material's uniforms. */
export type WeatherUniforms = {
  /** The roofs and floors nothing falls through (season.ts CoverGrid), and where they are. */
  shelter: { value: DataTexture };
  extent: { value: Vector4 };
  rainGround: { value: number };
  seconds: { value: number };
  /** A storm's far lightning, coming and going. */
  sheetLight: { value: number };
  rainfall: { value: number };
  /** How wet the paving and the roof are. */
  moisture: { value: number };
  snowfall: { value: number };
  darkness: { value: number };
  mist: { value: number };
  horizon: { value: Color };
};

// Use the dome's existing fractal noise. The low cloud ceiling approaches
// precisely the scene fog colour at the horizon, even at night.
function cloudCover(dome: ShaderMaterial, uniforms: WeatherUniforms): void {
  Object.assign(dome.uniforms, uniforms);
  dome.fragmentShader =
    `uniform float rainfall, mist, seconds, sheetLight, darkness;
     uniform vec3 horizon;
    ` +
    dome.fragmentShader.replace(
      "#include <tonemapping_fragment>",
      `
      if (rainfall > 0.) {
        float height = max(0., direction.y);
        vec2 p = direction.xz / (.2 + height) * 1.94;
        p += vec2(seconds * .013, 0.);
        float clouds = fbm(p, seconds * .003) + .23*fbm(p*4.2, seconds*.006);
        float billow = smoothstep(-.9, .85, clouds);
        vec3 light = mix(vec3(.14,.21,.32), vec3(1.18,1.26,1.32), billow);
        light *= 1. - .46 * rainfall;
        light += vec3(.62,.75,1.) * sheetLight * pow(billow, 2.);
        gl_FragColor.rgb = horizon * mix(vec3(1.), light,
          smoothstep(0., .16, height) * .94);
      } else if (mist > 0.) {
        float angle = clamp(dot(direction,vSunDirection),0.,1.);
        float halo = pow(angle, 42.)*(1.-darkness);
        vec3 dawn = horizon * (1. + halo * vec3(1.6,1.04,.47));
        dawn += horizon * vec3(4.,3.1,1.7)*(1.-darkness)*smoothstep(.99976,.99985,angle);
        gl_FragColor.rgb = mix(dawn, gl_FragColor.rgb,
          smoothstep(.0,.72,direction.y) * .68);
      }
      #include <tonemapping_fragment>`
    );
}

// Add a shallow layer of uneven ground mist to the usual distance fog.
// vViewPosition also works for the instanced foliage and rotated plots.
function groundMist(material: ThreeMaterial, uniforms: WeatherUniforms): void {
  const previous = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}|mist`;
  material.onBeforeCompile = (s, renderer) => {
    previous(s, renderer);
    Object.assign(s.uniforms, uniforms);
    s.fragmentShader =
      "uniform float mist, rainGround;\n" +
      s.fragmentShader.replace(
        "#include <fog_fragment>",
        `#include <fog_fragment>
        #ifdef FOG_EXP2
          if (mist > 0.) {
            vec3 point = cameraPosition - (vec4(vViewPosition,0.) * viewMatrix).xyz;
            float bank = .65 * sin(dot(point.xy, vec2(.4,.17))) +
                         .35 * sin(dot(point.xy, vec2(-.13,.79)));
            float density = 1. - smoothstep(.0, 4.8 + bank*2., point.z - rainGround);
            float veil = smoothstep(.21,.95, vFogDepth*fogDensity);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor,
                                    density * veil * (.53 + .22 * bank));
          }
        #endif`
      );
  };
  material.needsUpdate = true;
}

// One instanced field for both flakes and rain, wrapped around the eye in
// world metres. Test each fragment against the same roofs and slabs that
// mask settled snow so the weather stays outside, even seen through glass.
function shower(uniforms: WeatherUniforms): Mesh<InstancedBufferGeometry, ShaderMaterial> {
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  geometry.setAttribute("position", new Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
  const material = new ShaderMaterial({
    uniforms: { ...uniforms },
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float seconds, rainfall, rainGround, snowfall;
      varying vec3 location;
      varying vec2 drop;
      varying float opacity;
      float randomDrop(float x) {
        vec3 p = fract(vec3(x) * vec3(.1031,.1030,.0973));
        p += dot(p,p.yzx + 33.33);
        return fract((p.x+p.y)*p.z);
      }
      void main() {
        float id = float(gl_InstanceID);
        float r = randomDrop(id + 9.);
        if (snowfall > 0.) {
          // World-anchored drift and a slower flutter for the larger flakes.
          // Wrap only at the invisible edges of the field, even in orbit.
          float phase = randomDrop(id + 13.) * 6.283;
          float blizzard = smoothstep(.6,1.,rainfall);
          float gust = blizzard * (1. + .42 * sin(seconds*1.17) + .17 * sin(seconds*2.8));
          float fall = .55 + .85 * randomDrop(id + 23.) + .4 * rainfall + .72*blizzard;
          // A denser near field keeps the gusts visible at eye level.
          float reach = blizzard > 0. && id > 61000. ? 9. : 28.;
          float base = max(rainGround, cameraPosition.z - reach);
          float z = mod(randomDrop(id+41.)*2.*reach - seconds*fall - base, 2.*reach) + base;
          float swing = phase + seconds * (2.1 - r);
          vec2 p = vec2(randomDrop(id+1.), randomDrop(id+3.)) * 2.*reach;
          p += vec2(.28 + 1.7*rainfall*rainfall, -.12) * seconds;
          p += blizzard * vec2((2.15+r)*seconds - 1.7*cos(seconds*1.17), .73*sin(seconds*.91 + phase));
          p += vec2(sin(swing), cos(.78*swing)) * (.09 + .18*r);
          p = mod(p - cameraPosition.xy + reach, 2.*reach) - reach;
          vec3 center = vec3(cameraPosition.xy + p, z);
          float d = distance(cameraPosition, center);
          float radius = (.006 + .019*r*r + .0011*min(d,24.)) * (1.+.16*blizzard);
          drop = vec2(position.x, position.y*2.-1.);
          // Orient the long axis along the projected velocity without
          // collapsing the flake when viewed across the wind.
          vec2 wind = (mat3(viewMatrix)*vec3(1.,-.1,-.52)).xy;
          float speed = length(wind);
          vec2 axis = speed < .001 ? vec2(0.,1.) : wind/speed;
          vec2 offset = vec2(axis.y,-axis.x)*drop.x + axis*drop.y*(1.+speed*gust*.78);
          location = center + vec3(offset*radius, 0.) * mat3(viewMatrix);
          opacity = snowfall * (.58 + .4*r) * smoothstep(.6, 3., d) *
                    (1.-smoothstep(reach*.5,reach,d));
          gl_Position = projectionMatrix * viewMatrix * vec4(location,1.);
          return;
        }
        float speed = 6.5 + 4.8 * r;
        float h = 20.;
        float base = max(rainGround,cameraPosition.z-12.);
        float z = mod(randomDrop(id+41.)*h - seconds*speed - base,h) + base;
        vec2 wind = vec2(.035+.23*rainfall*rainfall,-.055);
        vec2 p = vec2(randomDrop(id+1.),randomDrop(id+3.))*48. - wind * z;
        p = mod(p - cameraPosition.xy + 24.,48.) - 24.;
        vec3 tip = vec3(cameraPosition.xy + p,z);
        float d = distance(tip,cameraPosition);
        vec3 fall = vec3(wind,-1.);
        vec3 across = normalize(cross(fall,tip-cameraPosition));
        float width = (.0013 + min(d,18.)*.00062) * (.55 + .6*r);
        location = tip + across * position.x * width -
                   fall * position.y * speed * (.013+.011*rainfall);
        drop = position.xy;
        opacity = (.12+.34*r*r) * smoothstep(.45,2.8,d) *
                  (1.-smoothstep(9.,24.,d));
        gl_Position = projectionMatrix * viewMatrix * vec4(location,1.);
      }`,
    fragmentShader: `
      uniform sampler2D shelter;
      uniform vec4 extent;
      uniform float darkness, snowfall;
      varying vec3 location;
      varying vec2 drop;
      varying float opacity;
      void main() {
        vec2 uv = (location.xy-extent.xy)*extent.zw;
        if (all(equal(clamp(uv,0.,1.),uv)) && texture2D(shelter,uv).r > location.z)
          discard;
        if (snowfall > 0.) {
          float flake = 1. - smoothstep(.16, 1., length(drop));
          gl_FragColor = vec4(mix(vec3(1.4,1.5,1.6),vec3(.43,.59,.84),darkness),
                             flake * opacity);
        } else {
          float fade = (1.-abs(drop.x)) * (1.-drop.y) * smoothstep(0.,.09,drop.y);
          gl_FragColor = vec4(mix(vec3(.76,.89,1.),vec3(.27,.42,.62),darkness),
                             fade * opacity);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  material.forceSinglePass = true;
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 3;
  return mesh;
}

/**
 * How wet the ground is after `seconds` more, given how wet it was: rain soaks it at once, and it dries in the sun, slower
 * in fog. By the clock, not by frames, so it dries alike on every device.
 */
export function surfaceMoisture(previous: number, rain: number, seconds: number, sun: number, fog: number): number {
  if (rain > 0) return Math.max(previous, 0.48 + 0.52 * rain);
  const rate = fog ? 0.009 : 0.012 + 0.018 * Math.max(0, Math.min(1, sun));
  return Math.max(0, previous - seconds * rate);
}

// Rain darkens the roof and softens the roughness of its raised tiles.
// Preserve the relief, snow and lighting hooks when switching styles.
function wetRoof(material: ThreeMaterial, moisture: { value: number }): void {
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}|rain`;
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms["roofMoisture"] = moisture;
    shader.fragmentShader =
      "uniform float roofMoisture;\n" +
      shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
       diffuseColor.rgb *= 1. - .24 * roofMoisture;
       roughnessFactor *= 1. - .52 * roofMoisture;`
      );
  };
}

/** How thick the weather's fog is over the city, of what it is round a house: the houses across the street stay in it. */
const CITY_SHARE = 0.4;

export class WeatherEffects {
  readonly uniforms: WeatherUniforms;
  /** The falling rain or snow. */
  readonly drops: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private mode: Weather = "clear";
  private outdoors = false;
  private blizzard = false;
  private banks: Mesh | undefined;
  /** The film of water on the paving: undefined until it first rains, null where there is no paving. */
  private paving: WetPaving | null | undefined;
  private readonly misted = new WeakSet<ThreeMaterial>();
  private lastTime: number | undefined;
  /** The sun's strength before the lightning adds to it. */
  private keyLevel = 0;

  constructor(private readonly look: StyledLook) {
    this.uniforms = {
      shelter: look.masks.coverMap,
      extent: look.masks.coverBounds,
      rainGround: { value: 0 },
      seconds: { value: 0 },
      sheetLight: { value: 0 },
      rainfall: { value: 0 },
      moisture: { value: 0 },
      snowfall: { value: 0 },
      darkness: { value: 0 },
      mist: { value: 0 },
      horizon: { value: new Color() }
    };
    cloudCover(look.sky.material, this.uniforms);
    wetRoof(look.library.get("roof-tile"), this.uniforms.moisture);
    this.drops = shower(this.uniforms);
    look.scene.add(this.drops);
  }

  /** Whether rain is falling, which the wet ground glows in; snow is bright enough by itself. */
  get wet(): boolean {
    return this.drops.visible && this.uniforms.snowfall.value === 0;
  }

  /** Mists what is in the scene, the trees and scenery added since included. */
  private spreadMist(): void {
    this.look.scene.traverse((object) => {
      const material = (object as Mesh).material;
      if (material instanceof MeshStandardMaterial && !this.misted.has(material)) {
        this.misted.add(material);
        groundMist(material, this.uniforms);
      }
    });
  }

  /** Sets the light and the sky for the weather, over what the hour gave them (StyledLook.light). */
  light(weather: Weather, outdoors: boolean): void {
    const { scene, key, fill, dusk } = this.look;
    const u = this.uniforms;
    const mode = (this.mode = outdoors ? weather : "clear");
    const fog = mode === "fog";
    const storm = mode === "storm";
    this.outdoors = outdoors;
    if (this.paving) this.paving.stale = true;
    u.mist.value = Number(fog);
    u.rainfall.value = storm ? 1 : mode === "rain" ? 0.55 : 0;
    if (!storm) u.sheetLight.value = 0;
    // Winter's snow, which knows the latitude, is what falls then: flurries in clear weather, and more as it worsens.
    const snow = outdoors ? this.look.season.snow : 0;
    this.blizzard = storm && snow > 0;
    // An apartment has no ground outside for the snow to drift on, or the rain to lie on.
    const ground = this.look.city === undefined;
    if (this.blizzard && ground && !this.banks) {
      this.banks = snowBanks(this.look);
      if (this.banks) scene.add(this.banks);
    }
    if (this.banks) this.banks.scale.z = Math.max(0.001, Math.sqrt(snow));
    this.look.context?.snowstorm(this.blizzard);
    u.snowfall.value = snow > 0 ? Math.max(Math.sqrt(snow), u.rainfall.value) : 0;
    if (snow > 0) this.drops.geometry.instanceCount = storm ? 72000 : mode === "rain" ? 23000 : 14000;
    u.darkness.value = dusk;
    u.rainGround.value = ground ? this.look.model!.ground / 1000 : -this.look.city!.height;
    if (mode === "clear") return;
    const horizon = u.horizon.value.set(fog ? 0xf8e8d4 : storm ? 0x738da4 : 0xb3c5d3).lerp(new Color(fog ? 0x455878 : 0x2b405d), dusk);
    scene.fog?.color.copy(horizon);
    (scene.background as Color).copy(horizon);
    this.look.ground.material.setHaze(horizon);
    if (fog) {
      this.spreadMist();
      key.intensity *= 0.87;
      fill.color.lerp(new Color(0xffe7cf), 0.38 * (1 - dusk));
      fill.intensity *= 1.32;
    } else {
      key.color.set(storm ? 0xaccbff : 0xd4e6ff);
      key.intensity *= storm ? 0.16 : 0.28;
      fill.color.set(storm ? 0xa6caff : 0xd4e3f5);
      fill.groundColor.set(0x81939b);
      fill.intensity *= storm ? 1.12 : 1.54;
      scene.environmentIntensity *= storm ? 0.44 : 0.78;
      if (!snow) {
        this.drops.geometry.instanceCount = storm ? 48000 : 31000;
        if (ground && this.paving === undefined) {
          this.paving = wetPaving(this.look, u) ?? null;
          if (this.paving) scene.add(this.paving.film);
        }
      }
    }
    this.keyLevel = key.intensity;
  }

  /** Moves the weather on to `time` (seconds); whether it wants another frame. `moving`: a transition has the model. */
  frame(time: number, still: boolean, moving: boolean): boolean {
    const u = this.uniforms;
    const { key, scene, camera } = this.look;
    const overcast = u.rainfall.value > 0;
    const snow = u.snowfall.value > 0;
    const seconds = Math.max(0, time - (this.lastTime ?? time));
    this.lastTime = time;
    if (snow || (!overcast && still)) u.moisture.value = 0;
    else if (this.outdoors)
      u.moisture.value = surfaceMoisture(u.moisture.value, u.rainfall.value, seconds, key.intensity / (key.intensity + 1), u.mist.value);
    const active = !moving && (snow ? !still : overcast);
    this.drops.visible = active;
    if (this.banks) this.banks.visible = this.blizzard && !moving;
    if (this.paving) {
      const { film, spray } = this.paving;
      film.visible = this.outdoors && !moving && u.moisture.value > 0 && camera.position.z > film.position.z;
      spray.visible = this.wet;
    }
    if (overcast || u.mist.value) {
      // The house stays readable from far off, and on a large plot.
      const distance = Math.max(1, camera.position.distanceTo(key.target.position));
      const [most, share] = this.blizzard ? [0.042, 0.52] : u.mist.value ? [0.034, 0.42] : [0.019, 0.28];
      if (scene.fog) (scene.fog as FogExp2).density = this.look.city ? most * CITY_SHARE : Math.min(most, share / distance);
    }
    if (!overcast && !snow) {
      u.seconds.value = time;
      return this.outdoors && u.moisture.value > 0 && !still;
    }
    u.seconds.value = still ? 0 : time;
    if (!overcast) return active && !still;
    const lightning = this.mode === "storm" && !still ? Math.pow(0.5 + 0.5 * Math.sin(time * 0.46), 5) : 0;
    u.sheetLight.value = lightning;
    key.intensity = this.keyLevel * (1 + 0.62 * lightning);
    return active && !still;
  }

  /** Forgets the model: its paving, its snow banks and how wet it was. */
  clear(): void {
    this.uniforms.moisture.value = 0;
    this.lastTime = undefined;
    if (this.banks) {
      this.banks.removeFromParent();
      this.banks.geometry.dispose();
      (this.banks.material as ThreeMaterial).dispose();
      this.banks = undefined;
    }
    this.paving?.dispose();
    this.paving = undefined;
  }

  dispose(): void {
    this.clear();
    this.drops.removeFromParent();
    this.drops.geometry.dispose();
    this.drops.material.dispose();
  }
}
