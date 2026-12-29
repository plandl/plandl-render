// A pool's water, with waves that move, and the mosaic, deck and coping round it.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import type { MeshStandardMaterial } from "three";
import type { StyleName } from "./types.js";

/** Ridges of light on the water, or the small tiles of the basin. It repeats, so a pool of several pieces shows no seam. */
export function poolMap(water: boolean): CanvasTexture {
  const n = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n;
  const g = canvas.getContext("2d")!;
  const image = g.createImageData(n, n);
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const x = (2 * Math.PI * i) / n,
        y = (2 * Math.PI * j) / n;
      const u = x + 0.11 * Math.sin(3 * y + x) + 0.044 * Math.sin(7 * y - 4 * x);
      const v = y + 0.12 * Math.cos(3 * x - y) + 0.047 * Math.cos(6 * x + 4 * y);
      const ripple =
        Math.sin(5 * u + 4 * v) +
        Math.cos(7 * v - 2 * u) +
        0.53 * Math.sin(11 * u - 3 * v) +
        0.34 * Math.cos(18 * u + 7 * v) +
        0.22 * Math.sin(23 * v - 9 * u);
      const light = Math.exp(-11 * ripple * ripple);
      const joint = i % 128 < 2 || j % 128 < 2;
      const shade = water ? 184 + light * 28 + 8 * ripple : joint ? 151 : 222 + 8 * Math.sin(3 * u + v) + 5 * Math.sin(83 * x + 77 * y);
      image.data.set([shade, shade, shade, 255], 4 * (j * n + i));
    }
  }
  g.putImageData(image, 0, 0);
  const map = new CanvasTexture(canvas);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.setScalar(water ? 1 / 1.76 : 1 / 2.4);
  map.colorSpace = SRGBColorSpace;
  return map;
}

const POOL_COLORS: Record<StyleName, { deck: string; coping: string; water: string }> = {
  modern: { deck: "#dddcd1", coping: "#f8f6ed", water: "#52d9ed" },
  "art-deco": { deck: "#e3d7ba", coping: "#215353", water: "#38ccbf" },
  country: { deck: "#d4ad83", coping: "#ffe0b3", water: "#66d1d3" }
};

export function poolColors(style: StyleName): { deck: string; coping: string; water: string } {
  return { ...POOL_COLORS[style] };
}

/**
 * Makes a water material's waves move with `material.userData.waveTime.value`, in seconds. Two waves shift the
 * highlights and the bumps together; the joints of the tiles under the water stay where they are.
 */
export function animateWater(material: MeshStandardMaterial): void {
  const previous = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}|pool-waves`;
  const time = { value: 0 };
  material.userData["waveTime"] = time;
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    shader.uniforms["waveTime"] = time;
    shader.vertexShader = `varying vec2 basinUV;\n${shader.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\nbasinUV=vMapUv;")}`;
    shader.fragmentShader = `varying vec2 basinUV; uniform float waveTime;\n${shader.fragmentShader
      .replace(
        "#include <map_fragment>",
        `
   vec2 drift = vec2(sin(dot(basinUV,vec2(9.,16.))+waveTime*1.18),
                     cos(dot(basinUV,vec2(-15.,7.))-waveTime*.86));
   vec2 swell = vec2(cos(27.*basinUV.y-waveTime*.64),sin(21.*basinUV.x+waveTime*.93));
   vec2 rippleUV=basinUV+.009*drift+.004*swell;
   vec2 gridDist=abs(fract(16.*basinUV+.5)-.5);
   float grout=(1.-smoothstep(.005,.042,min(gridDist.x,gridDist.y)))*(1.-smoothstep(.02,.28,length(fwidth(16.*basinUV))));
   vec3 waveSample=texture2D(map,rippleUV).rgb;
   diffuseColor.rgb *= waveSample+.065*grout;
  `
      )
      .replace(
        "#include <normal_fragment_maps>",
        `
   normal=perturbNormalArb(-vViewPosition,normal,bumpScale*vec2(dFdx(waveSample.r),dFdy(waveSample.r)),faceDirection);
   normal=normalize(normal+mat3(viewMatrix)*vec3(.023*drift+.014*swell,0.));
  `
      )}`;
  };
}
