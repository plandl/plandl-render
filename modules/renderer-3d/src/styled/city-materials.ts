import type { IUniform, MeshStandardMaterial } from "three";

// The shaders of the city outside an apartment (city.ts): each draws on one plain shape what would otherwise be a mesh of
// its own, windows, road markings, roof tiles and snow, so that a whole city is a dozen draw calls.

/** What a shader adds to the standard material, in place of or after its own pieces. */
export interface CityShader {
  vertex: { declare: string; begin: string };
  fragment: { declare: string; colour: string; roughness?: string; emissive?: string };
}

/** Gives a material a city shader and the uniforms it reads. */
export function shaded<T extends MeshStandardMaterial>(material: T, uniforms: Record<string, IUniform>, { vertex, fragment }: CityShader): T {
  material.customProgramCacheKey = () => `city|${fragment.colour.length}|${fragment.declare.length}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${vertex.declare}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${vertex.begin}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${fragment.declare}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${fragment.colour}`);
    if (fragment.roughness) shader.fragmentShader = shader.fragmentShader.replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${fragment.roughness}`);
    if (fragment.emissive) shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${fragment.emissive}`);
  };
  return material;
}

/** 1 between two edges, softened over a pixel so that far windows and lines do not shimmer. */
const BAND = "float band(float x,float a,float b,float w){ return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x)); }";

/** A building's walls: its windows in the style's (`kind`), some with a blind down, some lit at night; snow on its roof. */
export const CITY_FACADE: CityShader = {
  vertex: {
    declare: "attribute float aSeed; varying float vSeed; varying vec3 vAt; varying vec3 vFace; varying vec3 vSize;",
    begin: `vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vAt = position * vSize; vFace = normal; vSeed = aSeed;`
  },
  fragment: {
    declare: `uniform float dusk, snow, kind, storey; uniform vec3 trimColour;
      varying float vSeed; varying vec3 vAt; varying vec3 vFace; varying vec3 vSize;
      float chance(vec2 p){ vec3 a=fract(vec3(p.xyx)*.1031); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
      ${BAND}
      float pane; vec3 lit;`,
    colour: `pane = 0.; lit = vec3(0.);
      if (abs(vFace.z) < .5) {
        bool side = abs(vFace.x) > .5;
        float u = side ? vAt.y : vAt.x, wide = side ? vSize.y : vSize.x, up = vAt.z + vSize.z*.5;
        if (vSeed > 0. && wide > 1.6) {
          // Some modern buildings are all glass.
          float glassy = kind < .5 ? step(.72, fract(vSeed*.37)) : 0.;
          float bay = kind < .5 ? mix(3.4, 1.6, glassy) : kind < 1.5 ? 2.2 : 2.7;
          float bays = max(1., floor((wide-.8)/bay)), cell = (wide-.8)/bays;
          float across = (u + wide*.5 - .4)/cell, id = floor(across), fu = fract(across);
          float floorNo = floor(up/storey), fv = fract(up/storey);
          float wu = fwidth(u)/cell*.7 + .004, wv = fwidth(up)/storey*.7 + .004;
          float has = step(0.,id)*step(id,bays-1.)*step(up, vSize.z - 1.3);
          vec4 hole = kind < .5 ? mix(vec4(.16,.84,.27,.84), vec4(.03,.97,.10,.97), glassy) : kind < 1.5 ? vec4(.24,.76,.16,.86) : vec4(.3,.7,.3,.8);
          float shop = step(floorNo,.5)*step(kind,1.5);
          hole = mix(hole, vec4(.07,.93,.08,.8), shop);
          float frame = band(fu,hole.x,hole.y,wu)*band(fv,hole.z,hole.w,wv)*has;
          float glass = band(fu,hole.x+.03,hole.y-.03,wu)*band(fv,hole.z+.025,hole.w-.025,wv)*(1.-band(fu,.488,.512,wu)*(1.-glassy))*has;
          vec2 key = vec2(id + (side?31.:0.) + (vFace.x+vFace.y>0.?57.:0.), floorNo) + vSeed*7.;
          float luck = chance(key);
          // Piers between an Art Deco building's windows, a modern one's floors, a country one's shutters.
          if (kind > .5 && kind < 1.5) diffuseColor.rgb *= 1. - .22*band(fu,.18,.82,wu)*(1.-frame)*has;
          if (kind < .5) diffuseColor.rgb *= 1. - .16*(1.-glassy)*band(fv,.0,.045,wv);
          if (kind > 1.5) {
            float shutter = (band(fu,.15,.3,wu)+band(fu,.7,.85,wu))*band(fv,.3,.8,wv)*has;
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.13,.24,.17),vec3(.2,.26,.34),step(.5,fract(vSeed*.71))), shutter*step(.35,fract(vSeed*.53)));
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, trimColour, frame*.9);
          float blind = step(.72, chance(key+3.)) * step(mix(.3,.8,chance(key+5.)), fv);
          vec3 tint = mix(vec3(.10,.15,.19), vec3(.26,.36,.44), smoothstep(.2,1.,fv)*.6 + .35*luck);
          tint = mix(tint, vec3(.72,.69,.62), blind*(1.-glassy)*.75);
          diffuseColor.rgb = mix(diffuseColor.rgb, tint, glass);
          pane = glass*(1.-blind);
          float on = max(step(luck, mix(.42, .28, glassy)), shop*.9);
          vec3 warm = mix(vec3(1.,.5,.17), mix(vec3(1.,.68,.34), vec3(.55,.72,1.), step(.86,chance(key+9.))), chance(key+11.));
          lit = warm * on * glass * dusk * (.55+.75*chance(key+2.)) * (blind>.5?.55:1.) * .62;
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.08, band(up, vSize.z-.5, vSize.z+1., .05));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9,.93,.96), snow*band(up, vSize.z-.22, vSize.z+1., .04));
      } else diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(.47,.48,.48), vSeed>0.?.8:.0), vec3(.9,.93,.97), snow*.96);`,
    roughness: "roughnessFactor = mix(roughnessFactor, .16, pane);",
    emissive: "totalEmissiveRadiance += lit;"
  }
};

/** A pitched roof's rows of tiles, and snow on its slopes. */
export const CITY_ROOF: CityShader = {
  vertex: {
    declare: "varying float vUp; varying float vHigh;",
    begin: "vUp = normal.z; vHigh = position.z*length(instanceMatrix[2].xyz);"
  },
  fragment: {
    declare: "uniform float snow; varying float vUp; varying float vHigh;",
    colour: `diffuseColor.rgb *= 1.-.14*smoothstep(.55,.95,fract(vHigh*2.4));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9,.93,.97), snow*.95*step(.1,vUp));`
  }
};

/** A tree's crown: green, turning in autumn, thinned to its twigs without its leaves, and snow on top of it. */
export const CITY_TREE: CityShader = {
  vertex: {
    declare: "varying float vUp; varying vec3 vBall; varying float vTree;",
    begin: "vUp = normal.z; vBall = position*7.; vTree = fract(sin(dot(instanceMatrix[3].xy, vec2(12.99,78.23)))*437.58);"
  },
  fragment: {
    declare: "uniform float snow, leafy, autumn; varying float vUp; varying vec3 vBall; varying float vTree;",
    colour: `float twig = sin(vBall.x*2.3+vBall.z)*sin(vBall.y*2.1-vBall.z*1.3)*sin(vBall.z*1.7+vBall.x);
      if (twig < .12 - leafy*1.2) discard;
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.55,.33,.05), vec3(.42,.12,.03), vTree), autumn*.85);
      diffuseColor.rgb = mix(vec3(.2,.17,.14), diffuseColor.rgb, smoothstep(.0,.6,leafy));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.88,.91,.95), snow*.75*smoothstep(.1,.7,vUp));`
  }
};

/** The ground: carriageways with their lines and crossings, pavements and yards, the lamps' light on them, and snow. */
export const CITY_LAND: CityShader = {
  vertex: { declare: "varying vec2 vLand;", begin: "vLand = position.xy;" },
  fragment: {
    declare: `varying vec2 vLand; uniform vec4 pitch, road; uniform vec3 lampRow; uniform float dusk, snow, streetWide; vec3 pools;
      float strip(float x,float a,float b){ float w=fwidth(x)*.7+.01; return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x)); }`,
    colour: `float sy = mod(pitch.w - vLand.y, pitch.y), sx = mod(vLand.x - pitch.z, pitch.x), ex = min(sx, pitch.x - sx);
      float along = strip(sy, road.x, road.y), across = strip(ex, -2., road.z);
      float tarred = max(along, across), middle = (road.x+road.y)*.5;
      vec3 land = mix(vec3(.25,.33,.17), vec3(.33,.32,.30), max(strip(sy, 0., streetWide), strip(ex, -2., road.w)));
      land = mix(land, vec3(.075,.08,.088), tarred);
      float line = strip(sy, middle-.1, middle+.1)*strip(mod(vLand.x,6.),0.,3.)*(1.-across) + strip(ex,-1.,.1)*strip(mod(vLand.y,6.),0.,3.)*(1.-along);
      float zebra = strip(ex, road.z+1., road.z+4.)*along*strip(mod(sy,1.1),0.,.55);
      land = mix(land, vec3(.8), clamp(line+zebra,0.,1.)*.85);
      float lane = mod(sy-road.x,3.25);
      float track = tarred*(.35+.5*max(strip(lane,.7,1.1)+strip(lane,2.2,2.6), 0.));
      land = mix(land, vec3(.86,.9,.95), snow*(1.-track*.9));
      diffuseColor.rgb = land;
      float half_ = lampRow.z*.5;
      vec2 a = vec2(mod(vLand.x - lampRow.x + half_, lampRow.z) - half_, min(abs(sy-road.x+.9), abs(sy-road.y-.9)));
      vec2 b = vec2(mod(vLand.y - lampRow.y + half_, lampRow.z) - half_, abs(ex-road.z-.9));
      pools = vec3(1.,.66,.32)*dusk*(exp(-dot(a,a)/26.)+exp(-dot(b,b)/26.))*land*1.1;`,
    emissive: "totalEmissiveRadiance += pools;"
  }
};
