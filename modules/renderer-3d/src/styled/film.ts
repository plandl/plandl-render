import { HalfFloatType, Mesh, Vector2, WebGLRenderTarget } from "three";
import type { Camera, MeshStandardMaterial, Object3D, Scene, WebGLRenderer } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

// What the styles add to a drawn frame on a device that keeps up with it (shading.ts): contact shade where things meet,
// a glow round the lamps at night and on wet paving, and a grade, warm in the light and cool in the shade.

/** GTAO that leaves out what cannot shade a room: glass, cut-away storeys, which only cast shadows, mirrors and the sky. */
class Contact extends GTAOPass {
  constructor(
    private readonly root: Scene,
    camera: Camera,
    width: number,
    height: number
  ) {
    super(root, camera, width, height);
  }

  override render(...args: Parameters<GTAOPass["render"]>): void {
    const hidden: Object3D[] = [];
    this.root.traverseVisible((object) => {
      if (!(object instanceof Mesh)) return;
      const material = object.material as MeshStandardMaterial;
      if (material.transparent || !material.colorWrite || object.userData.reflection || object.userData.noAO) hidden.push(object);
    });
    for (const object of hidden) object.visible = false;
    try {
      super.render(...args);
    } finally {
      for (const object of hidden) object.visible = true;
    }
  }
}

const GRADE = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: "varying vec2 xy;void main(){xy=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 xy;
      void main(){
        vec3 rgb=texture2D(tDiffuse,xy).rgb;
        float y=dot(rgb,vec3(.2126,.7152,.0722));
        vec3 bias=mix(vec3(.95,1.,1.06),vec3(1.045,1.,.94),smoothstep(.04,1.25,y));
        vec2 p=xy-.5;
        gl_FragColor=vec4(max(vec3(0.),mix(vec3(y),rgb,1.09)*bias*(1.-.34*dot(p,p))),1.);
      }`
};

export class Film {
  private readonly composer: EffectComposer;
  private readonly glow: UnrealBloomPass;

  constructor(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    const size = renderer.getSize(new Vector2());
    this.composer = new EffectComposer(renderer, new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: 2 }));
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.addPass(new RenderPass(scene, camera));
    const contact = new Contact(scene, camera, size.x, size.y);
    contact.updateGtaoMaterial({ radius: 0.48, thickness: 0.18, samples: 12, distanceExponent: 1, scale: 1.5 });
    contact.updatePdMaterial({ radius: 10, rings: 3, samples: 16, normalPhi: 1 });
    this.composer.addPass(contact);
    this.glow = new UnrealBloomPass(size, 0.19, 0.3, 0.83);
    this.composer.addPass(this.glow);
    this.composer.addPass(new ShaderPass(GRADE));
    this.composer.addPass(new OutputPass());
    this.composer.setSize(size.x, size.y);
  }

  /** Draws a frame, with the glow round what is bright when `glow`. */
  render(glow: boolean): void {
    this.glow.enabled = glow;
    this.composer.render();
  }

  setSize(width: number, height: number): void {
    this.composer.setSize(width, height);
  }

  dispose(): void {
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
  }
}
