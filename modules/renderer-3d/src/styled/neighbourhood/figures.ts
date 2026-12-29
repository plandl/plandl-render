// The moving figures of a street, built from boxes, ovals and rods on jointed poses, and the soft shadows and headlight
// beams on the ground.
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshStandardMaterial,
  NormalBlending,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Vector3
} from "three";
import type { BufferGeometry, ColorRepresentation, Material } from "three";
import type { Weather } from "../../weather.js";

export type Triple = [x: number, y: number, z: number];

/** A joint of a figure. On the figure's own first joint, `presence` fades all of it, from 1 to 0 for out of sight. */
export class Joint extends Object3D {
  presence = 1;
}

/** Adds a part of one shape and colour to a joint: its middle, then its size. */
export type Primitive = (parent: Joint, color: ColorRepresentation, x: number, y: number, z: number, w: number, d: number, h: number) => Joint;

/** Moves a limb to run from one point to another. */
export type Limb = (from: Readonly<Triple>, to: Readonly<Triple>) => void;

export interface Rig {
  root: Group;
  joint(parent: Object3D, x?: number, y?: number, z?: number): Joint;
  /** A new shape, one draw for all the parts of it. */
  shape(geometry: BufferGeometry, material?: Material): Primitive;
  box: Primitive;
  oval: Primitive;
  rod: Primitive;
  bone(parent: Joint, color: ColorRepresentation, width: number, primitive?: Primitive): Limb;
  /** The umbrellas' cloth, once somebody in the street has one. */
  canopy?: Primitive;
  /** Builds the meshes; what it returns draws them as the joints stand. With the sun out, they cast no shadow. */
  finish(): (sun: boolean) => void;
}

/** Moves a figure to where it is at a time, seconds. */
export type Actor = (time: number, dusk: number, weather: Weather) => void;

interface Batch {
  nodes: { node: Joint; actor: Joint; color: Color }[];
  geometry: BufferGeometry;
  material: Material;
}

// Keep joints in a lightweight pose graph. Each primitive, including all
// articulated limbs, costs one instanced draw per shape per street.
export function figures(group: Group): Rig {
  const root = new Group();
  const batches: Batch[] = [];
  function joint(parent: Object3D, x = 0, y = 0, z = 0): Joint {
    const node = new Joint();
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  }
  function shape(geometry: BufferGeometry, material: Material = new MeshStandardMaterial({ roughness: 0.78 })): Primitive {
    const batch: Batch = { nodes: [], geometry, material };
    batches.push(batch);
    return (parent, color, x, y, z, w, d, h) => {
      const node = joint(parent, x, y, z);
      node.scale.set(w, d, h);
      let actor = node;
      while (actor.parent instanceof Joint) actor = actor.parent;
      batch.nodes.push({ node, actor, color: new Color(color) });
      return node;
    };
  }
  const box = shape(new BoxGeometry());
  const oval = shape(new IcosahedronGeometry(0.5, 1));
  const rod = shape(new CylinderGeometry(0.5, 0.5, 1, 10).rotateX(Math.PI / 2));
  const zAxis = new Vector3(0, 0, 1);
  const delta = new Vector3();
  function bone(parent: Joint, color: ColorRepresentation, width: number, primitive: Primitive = rod): Limb {
    const part = primitive(parent, color, 0, 0, 0, width, width, 1);
    return (a, b) => {
      delta.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      part.scale.z = delta.length() + (primitive === oval ? width * 0.75 : 0);
      part.position.set(...a).addScaledVector(delta, 0.5);
      part.quaternion.setFromUnitVectors(zAxis, delta.normalize());
    };
  }
  function finish(): (sun: boolean) => void {
    const drawn: { mesh: InstancedMesh; fade: InstancedBufferAttribute; nodes: Batch["nodes"]; solid: boolean }[] = [];
    for (const { nodes, geometry, material } of batches) {
      if (!nodes.length) {
        geometry.dispose();
        material.dispose();
        continue;
      }
      const mesh = new InstancedMesh(geometry, material, nodes.length);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false; // The entire street is culled together.
      nodes.forEach(({ color }, i) => mesh.setColorAt(i, color));
      mesh.receiveShadow = !material.transparent;
      group.add(mesh);
      const fade = new InstancedBufferAttribute(new Float32Array(nodes.length), 1);
      fade.setUsage(DynamicDrawUsage);
      geometry.setAttribute("presence", fade);
      dither(material);
      drawn.push({ mesh, fade, nodes, solid: !material.transparent });
    }
    return (sun) => {
      root.updateMatrixWorld();
      for (const { mesh, fade, nodes, solid } of drawn) {
        mesh.castShadow = !sun && solid;
        nodes.forEach(({ actor, node }, i) => {
          fade.setX(i, actor.presence);
          mesh.setMatrixAt(i, node.matrixWorld);
        });
        fade.needsUpdate = true;
        mesh.instanceMatrix.needsUpdate = true;
      }
    };
  }
  return { root, joint, shape, box, oval, rod, bone, finish };
}

// Screen-door fade avoids sorting hundreds of overlapping transparent
// parts and keeps the physical size constant as a route wraps.
function dither(material: Material): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute float presence; varying float coverage;\n" + shader.vertexShader.replace(/void main\(\)\s*\{/, "$& coverage = presence;");
    shader.fragmentShader =
      "varying float coverage;\n" +
      shader.fragmentShader.replace(
        /void main\(\)\s*\{/,
        `$&
            if (coverage < 1. && coverage <= fract(52.982 *
              fract(dot(gl_FragCoord.xy, vec2(.06711,.005837))))) discard;`
      );
  };
}

/** A soft round patch on the ground, and how strong all those of its kind are. */
export interface SoftPatch {
  add: Primitive;
  amount: { value: number };
}

// A soft footprint keeps tyres and paws grounded even in diffuse light.
export function softPatch(rig: Rig, opacity: number, light = false): SoftPatch {
  const amount = { value: opacity };
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: light ? AdditiveBlending : NormalBlending,
    uniforms: { amount },
    vertexShader: `
      varying vec2 p;
      varying vec3 tint;
      void main() {
        p = uv * 2. - 1.;
        tint = instanceColor;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      varying vec3 tint;
      uniform float amount;
      void main() {
        gl_FragColor = vec4(tint, amount * pow(max(0.,1.-dot(p,p)), 1.65));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  return { add: rig.shape(new PlaneGeometry(), material), amount };
}
