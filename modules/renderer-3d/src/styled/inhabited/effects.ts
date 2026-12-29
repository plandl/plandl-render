// Surfaces that light themselves and move, drawn in shaders: steam over a cup, the picture on a television, and the fire
// in a hearth with its glowing logs.
import { Box2, CylinderGeometry, DoubleSide, FrontSide, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3 } from "three";
import type { BufferGeometry } from "three";
import type { StyledPart, StyledSolid } from "../types.js";

// These surfaces are self-lit. Work in linear light for the renderer's exposure and
// bloom passes. The steam turns about its vertical axis to face the observer.
export class EffectMaterial extends ShaderMaterial {
  /** Whether it shows its picture, 1, or a dark screen, 0. Only a television has one. */
  readonly power: { value: number };

  /** `seconds` is the clock its picture moves by, which several materials may share. */
  constructor(
    fragment: string,
    readonly seconds: { value: number } = { value: 0 }
  ) {
    const transparent = fragment === steam || fragment === fire;
    const screen = fragment === seascape;
    const power = { value: screen ? 0 : 1 };
    super({
      uniforms: { seconds, power },
      transparent,
      depthWrite: !transparent,
      side: fragment === steam ? DoubleSide : FrontSide,
      vertexShader: `
      varying vec2 st;
      void main() {
        st=uv;
        vec4 p=modelViewMatrix*vec4(position,1.);
        ${
          fragment === steam
            ? `
        p=modelViewMatrix*vec4(0.,position.y,0.,1.);
        p.x+=position.x*length(modelViewMatrix[0].xyz);`
            : ""
        }
        gl_Position=projectionMatrix*p;
      }`,
      fragmentShader: `
      varying vec2 st;
      uniform float seconds, power;
      float hash(vec2 p) {
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      ${fragment}
      void main(){
        ${
          screen
            ? `
        // A dark pane still catches soft, oblique highlights. Skip the
        // animated scene altogether when the set is in standby.
        if (power < 0.5) {
          float x = st.x + 0.32 * (1.0-st.y);
          float glare = smoothstep(0.18,0.54,x)*(1.0-smoothstep(0.54,0.59,x))
            + 0.65*smoothstep(0.6,0.68,x)*(1.0-smoothstep(0.68,0.71,x));
          gl_FragColor=vec4(vec3(.005,.008,.013)*(.48+st.y+glare*(.2+st.y)),1.);
        } else `
            : ""
        }
        gl_FragColor=paint(st,seconds);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    });
    this.power = power;
  }
}

/** An upright surface that faces -y, drawn by one of the fragments below. */
export function surface(width: number, height: number, fragment: string): Mesh<PlaneGeometry, EffectMaterial> {
  const mesh = new Mesh(new PlaneGeometry(width, height), new EffectMaterial(fragment));
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}

export const steam = `
  vec4 paint(vec2 p, float t) {
    float y=p.y, x=p.x-.5;
    float fade=smoothstep(0.,.09,y)*(1.-smoothstep(.32,1.,y));
    float drift=(.02+.13*y)*sin(8.*y-t*1.6)+.09*y*sin(13.*y-t*2.4);
    float amount=0.;
    for (int i=0;i<3;i++) {
      float a=float(i)*2.1;
      float curl=sin(y*10.-t*2.2+a+sin(3.*y+t*.75));
      float dx=x-drift-.075*y*(noise(vec2(10.*y-t*1.8,a))-.5)-(.065+.072*y)*curl;
      float w=(.035+y*.064)*(.86+.26*sin(a+t-14.*y));
      float mist=noise(vec2(12.*x+a,8.*y-t*1.8));
      amount+=exp(-dx*dx/(w*w))*(.13+.27*mist);
    }
    return vec4(vec3(1.65,1.58,1.48),amount*fade*.39);
  }`;

// Layered ridges, ripples and a little boat crossing the lake.
// Reflect the same sky and boat in the water, displacing only the reflection.
export const seascape = `
  vec3 coast(vec2 p, float t) {
    float x=p.x, y=p.y;
    vec3 sky=mix(vec3(1.48,.48,.15),vec3(.055,.19,.4),smoothstep(.38,1.1,y));
    float cloud=noise(vec2(x*5.-t*.029,y*24.))+.34*noise(vec2(x*15.-t*.04,y*72.));
    sky+=vec3(.62,.24,.14)*smoothstep(.65,1.04,cloud);
    float d=length((p-vec2(.66,.62))*vec2(1.78,1.));
    sky+=vec3(2.4,1.44,.52)*(.36*exp(-d*10.)+1.-smoothstep(.082,.086,d));
    for(int i=0;i<4;i++) {
      float n=float(i);
      float u=x*6.+n*43.;
      float summit=.61-.077*n+.19*sin(5.*x+n*.69+1.5)*(.95-.19*n);
      summit+=.14*(noise(vec2(u,4.))-.5)+.05*noise(vec2(u*4.,7.))+.015*noise(vec2(u*19.,8.));
      if(i==3) summit+=.05*hash(vec2(floor(x*300.),5.));
      vec3 rock=mix(vec3(.38,.17,.2),vec3(.006,.033,.057),n*.33);
      if(i==0 && y>.69+.09*noise(p*24.)) rock+=vec3(.64,.38,.24);
      sky=mix(sky,rock,smoothstep(-.002,.002,summit-y));
    }
    return sky;
  }
  vec3 yacht(vec3 sky,vec2 p, float t) {
    vec2 b=p-vec2(.52+.31*sin(t*.093),.226+.003*sin(2.*t));
    if(b.y>0. && b.y<.142-abs(b.x)*3.7 && abs(b.x)>.002)
      sky=b.x<0.?vec3(1.32,.92,.59):vec3(.8,.43,.24);
    if(b.y<0. && b.y>-.016 && abs(b.x)<.044+b.y*.6) sky=vec3(.009,.016,.035);
    return sky;
  }
  vec4 paint(vec2 p,float t) {
    float h=.342-p.y, line=noise(vec2(p.x*16.+t*.3,p.y*180.-t*1.36))-.5;
    if(h>0.) {
      vec2 q=vec2(p.x+.13*h*line,.342+h+line*(.017+.18*h));
      vec3 sea=coast(q,t)*vec3(.48,.52,.63)+vec3(.01,.06,.09);
      sea+=vec3(1.25,.55,.17)*smoothstep(.14,.48,line)*exp(-11.*abs(q.x-.66));
      if(p.y<.21) sea=yacht(sea,vec2(q.x,.428-p.y+line*.021),t)*.74;
      return vec4(yacht(sea,p,t)*.76,1.);
    }
    vec3 c=coast(p,t);
    for(int i=0;i<3;i++){
      float a=float(i);
      vec2 v=p-vec2(.53+.28*sin(.145*t)+a*.045,.81+.04*sin(a*4.+.56*t));
      if(abs(v.x)<.017 && abs(v.y-abs(v.x)*(.55+.48*sin(3.6*t+a)))<.003)
        c=vec3(.025,.025,.06);
    }
    return vec4(yacht(c,p,t)*.76,1.);
  }`;

const fire = `
  vec4 paint(vec2 p,float t) {
    float x=p.x*2.-1., y=p.y;
    vec2 rise=vec2(4.*x,5.*y-2.7*t);
    float eddy=noise(rise)+.42*noise(rise*2.5)-.71;
    float flame=0.;
    for(int i=0;i<7;i++) {
      float a=float(i)-3.;
      float h=(.63-.065*abs(a))*(1.+.22*sin(t*5.+a*8.)+.17*sin(t*7.5+a*4.));
      float w=.17-.13*min(1.,y/h);
      float dx=x-a*.19+y*.23*sin(t*3.-8.*y+a*5.)+eddy*(.13+y*.28);
      flame=max(flame,1.-length(vec2(dx/w,(y-.09)/h))+.41*eddy);
    }
    float heat=clamp(flame+.32*exp(-16.*y-4.*x*x),0.,1.);
    vec3 c=mix(vec3(2.,.09,.003),vec3(4.,1.08,.018),smoothstep(.06,.47,heat));
    c+=vec3(1.6,2.,.52)*smoothstep(.48,.9,heat);
    float alpha=smoothstep(.01,.22,heat)+.32*exp(-4.*(x*x+y*y));
    for(int i=0;i<6;i++) {
      float a=float(i);
      float age=fract(.47*t+a*.413);
      vec2 spark=vec2(.5*sin(9.*a)+.14*sin(t*3.+a)*age,.1+.83*age);
      float glow=exp(-length((p-vec2(.5+spark.x*.5,spark.y))*vec2(235.,110.)))*(1.-age);
      alpha+=2.*glow;
      c+=vec3(3.,2.,.28)*glow;
    }
    alpha*=smoothstep(0.,.06,y)*(1.-smoothstep(.86,1.,max(abs(x),y)));
    return vec4(.76*c,min(alpha,1.));
  }`;

// A thin layer of char over the logs while lit. Longitudinal cracks glow
// with the same clock as the flames. Switching off reveals the original wood.
const char = `
  vec4 paint(vec2 p, float t) {
    vec2 q=p*vec2(17.,6.);
    float grain=noise(q)+.27*noise(q*3.)+.11*noise(q*9.);
    float ember=1.-smoothstep(.014,.074,abs(grain-.68));
    ember*=smoothstep(.28,.9,noise(q*.7+t*.12));
    vec3 coal=vec3(.088,.038,.023)*grain*grain;
    return vec4(coal+vec3(1.96,.31,.012)*ember,1.);
  }`;

function embers(mesh: Mesh<BufferGeometry, EffectMaterial>, parts: readonly StyledPart[]): void {
  for (const p of parts) {
    if (p.material !== "bark" || p.form?.shape !== "roller") continue;
    const [a, b, c] = p.footprint;
    if (!a || !b || !c) continue;
    const axis = new Vector3(b.x - a.x, b.y - a.y, 0);
    const radius = (p.top - p.bottom) / 2000 + 0.001;
    const log = new Mesh(new CylinderGeometry(radius, radius, axis.length() / 1000 + 0.002, 24), new EffectMaterial(char, mesh.material.seconds));
    log.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize());
    log.position.set(a.x + c.x, a.y + c.y, p.bottom + p.top).multiplyScalar(0.0005);
    mesh.attach(log);
  }
}

/**
 * The fire of a fireplace, in metres where it burns. It fills the scene's flames and faces the way their light does, in
 * freestanding stoves and corner hearths too.
 */
export function fireSurface(
  { flames, light }: NonNullable<StyledSolid["fire"]>,
  parts: readonly StyledPart[] = []
): Mesh<PlaneGeometry, EffectMaterial> {
  const points = flames.flatMap((p) => p.footprint);
  const bounds = new Box2().setFromPoints(points.map((p) => new Vector2(p.x, p.y)));
  const center = bounds.getCenter(new Vector2());
  const normal = new Vector2(light.x, light.y).sub(center).normalize();
  const span = points.map((p) => normal.y * p.x - normal.x * p.y);
  const base = Math.min(...flames.map((p) => p.bottom));
  const h = (Math.max(...flames.map((p) => p.top)) - base) * 1.38;
  const w = (Math.max(...span) - Math.min(...span)) * 1.43;
  const mesh = surface(w / 1000, h / 1000, fire);
  mesh.rotation.set(Math.PI / 2, 0, Math.atan2(normal.x, -normal.y), "ZXY");
  mesh.position.set(center.x, center.y, base + h / 2 - h * 0.065).multiplyScalar(0.001);
  embers(mesh, parts);
  return mesh;
}
