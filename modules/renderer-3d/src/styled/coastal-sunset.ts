// Sunrise and sunset over a beach: a sky of lit cloud, and the sun's path on the sea and the wet sand. Both shaders take
// `coastSun`, the direction towards the sun (Z up) and in `w` how much of the coast's light there is, and do nothing at 0.
import { MathUtils } from "three";
import type { Weather } from "../weather.js";

/** How much of the coast's light a clear sky has with the sun at `altitude` degrees: 1 round sunset, 0 by day and at night. */
export function coastLight(altitude: number, weather: Weather): number {
  if (weather !== "clear") return 0;
  return MathUtils.smoothstep(altitude, -10, -2) * (1 - MathUtils.smoothstep(altitude, 4, 15));
}

/** Drawn over the dome's sky (sky.ts), with its `toward`, `sunSide` and noise. The clouds stay in place as the camera turns. */
export const SUNSET_SKY = `
  if (coastSun.w > 0.) {
    float h = max(0., toward.z);
    float arc = length(toward - coastSun.xyz);
    float west = pow(sunSide, 4.);
    float light = smoothstep(-.135,.045,coastSun.z);
    float flare = exp(-arc*5.);
    float warm = (.24+.76*west)*(.28+.72*light);
    vec3 high = mix(vec3(.058,.049,.14),vec3(.073,.158,.37),light);
    vec3 rose = mix(vec3(.24,.11,.25),vec3(1.24,.191,.104),warm);
    vec3 amber = mix(vec3(.45,.18,.31),vec3(2.72,.68,.09),warm);
    vec3 sunset = mix(amber,rose,smoothstep(.0,.19,h));
    sunset = mix(sunset,high,smoothstep(.12,.39,h));
    sunset += vec3(1.16,.63,.25)*flare*light;

    vec2 cloud = toward.xy/(.095+h);
    float veil = fbm(cloud*1.27+7.3, .24);
    float plume = fbm(cloud*2.55 + .38*veil, .8);
    float depth = veil + .5*plume + .19*noise(cloud*14.) + .075*noise(cloud*33.);
    float cover = smoothstep(-.025,.46,depth)*smoothstep(.01,.075,h);
    float edge = 1.-smoothstep(.11,.74,depth+.2*plume);
    vec3 shadow = mix(vec3(.086,.052,.136),vec3(.33,.111,.146),warm);
    vec3 rim = mix(vec3(.86,.25,.295),vec3(2.95,.92,.24),warm);
    vec3 vapor = mix(shadow,rim,edge*(1.-.74*smoothstep(.09,.44,h)));
    sunset = mix(sunset,vapor,cover*.88);
    sunset *= .32+.68*light;

    float disk = 1.-smoothstep(.016,.0185,arc);
    sunset += (vec3(3.5,1.65,.42)*exp(-arc*22.) +
      vec3(9.,6.7,2.4)*disk)*light*(1.-cover*.8);
    gl_FragColor.rgb = mix(gl_FragColor.rgb,sunset,coastSun.w);
  }
`;

/** Narrow flashes on single waves in a wider band of the sky's light, over the shore's own colours (beach.ts). */
export const SUNSET_WATER = `
  if (coastSun.w > 0. && wet > 0.) {
    vec3 ray = inverseTransformDirection(-normalize(vViewPosition),viewMatrix);
    vec3 facet = inverseTransformDirection(normal,viewMatrix);
    vec3 bounce = reflect(ray,facet);
    vec2 viewBearing = ray.xy / max(.0001,length(ray.xy));
    vec2 sunBearing = normalize(coastSun.xy);
    float offAxis = length(viewBearing-sunBearing);
    float facing = exp(-offAxis*3.);
    float light = smoothstep(-.125,.04,coastSun.z);
    float horizon = 1.-smoothstep(.005,.34,abs(ray.z));
    float glimmer = length(bounce-coastSun.xyz);
    float glitter = exp(-glimmer*glimmer*180.);
    float spread = exp(-offAxis*offAxis*34.);
    float band = fleck(vec2(dot(p,vec2(sunBearing.y,-sunBearing.x))*.87,
                             dot(p,sunBearing)*4.1+t*.69));
    float crest = smoothstep(.48,.78,band + .22*(ripple-.5));
    float sparks = spread*crest*(.085+horizon*.68) + glitter*.82;
    vec3 twilight = mix(vec3(.025,.064,.16),vec3(.265,.104,.207),horizon);
    twilight += vec3(1.18,.35,.07)*facing*(.25+.75*horizon);
    twilight *= (.28+.72*light)*(.66+.56*ripple+.32*(band-.5));
    twilight += vec3(5.,2.25,.45)*sparks*smoothstep(-.024,.009,coastSun.z);
    float sheen = wet*mix(.48,.94,sea)*(1.-.84*clamp(foam,0.,1.));
    outgoingLight = mix(outgoingLight,twilight,sheen*coastSun.w);
  }
`;
