import { MathUtils, Vector4 } from "three";
import { SkyDome } from "../sky.js";
import { SUNSET_SKY } from "./coastal-sunset.js";

/**
 * The styles' sky: the plain look's (sky.ts), a deeper blue by day so the light outside does not wash it out, stars at
 * night, and over a beach the colours of its sunsets.
 */
export class StarrySky extends SkyDome {
  private readonly midnight = { value: 0 };
  private readonly coastSun = { value: new Vector4(0, 0, 1, 0) };

  constructor() {
    super();
    this.mesh.userData.noAO = true;
    this.material.uniforms["midnightMix"] = this.midnight;
    this.material.uniforms["coastSun"] = this.coastSun;
    this.material.fragmentShader =
      "uniform float midnightMix; uniform vec4 coastSun;\n" +
      this.material.fragmentShader.replace(
        "gl_FragColor = vec4( sky, 1.0 );",
        `
      vec3 skyDay=sky/(1.0+sky)*vec3(.48,.79,1.22);
      vec2 cell=direction.xz/max(.01,direction.y+.35)*330.;
      vec2 id=floor(cell);
      float star=fract(sin(dot(id,vec2(41.13,73.72)))*43758.54);
      float spark=smoothstep(.993,1.,star)*(1.-smoothstep(.0,.32,length(fract(cell)-.5)));
      vec3 midnight=mix(vec3(.026,.055,.132),vec3(.002,.006,.032),smoothstep(.0,.55,direction.y));
      midnight+=spark*smoothstep(.02,.26,direction.y)*.85;
      sky=mix(sky,midnight,midnightMix);
      gl_FragColor=vec4(mix(skyDay,sky,nightFade),1.0);
      ${SUNSET_SKY}`
      );
  }

  /** Colours the sky as over the sea by a low sun (coastal-sunset.ts). */
  sunset({ x, y, z, w }: Vector4): void {
    this.coastSun.value.set(x, y, z, w);
  }

  override update(direction: { x: number; y: number; z: number }, altitude: number, night: string): void {
    super.update(direction, altitude, night);
    this.midnight.value = MathUtils.smoothstep(-altitude, 4, 12);
  }
}
