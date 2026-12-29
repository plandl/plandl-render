import {
  CatmullRomCurve3,
  Color,
  ExtrudeGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector3
} from "three";
import type { BufferAttribute, Group, Material as ThreeMaterial, Points } from "three";
import { FestiveLights } from "../festive.js";
import type { FestiveString } from "../scene.js";
import type { StyleName } from "../styles.js";

// The Christmas lights in the styles: the plain look's (festive.ts), with a tree's strung with tinsel and baubles under
// a five-pointed star, in the style's colours, and its lights twinkling.

const PALETTES: Readonly<Record<StyleName, readonly number[]>> = {
  modern: [0xffedb0, 0x89d9ff, 0xf6fbff, 0x4181d0],
  "art-deco": [0xffcf52, 0x17ce9b, 0xffedb7, 0xe39a26],
  country: [0xffd378, 0xe62028, 0xffedb4, 0x39bc64]
};

function star(): ExtrudeGeometry {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5;
    const r = i % 2 ? 0.164 : 0.396;
    if (i === 0) shape.moveTo(r * Math.sin(angle), r * Math.cos(angle));
    else shape.lineTo(r * Math.sin(angle), r * Math.cos(angle));
  }
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: 0.078, bevelSegments: 2, bevelSize: 0.014, bevelThickness: 0.03 });
  geometry.translate(0, 0, -0.039).rotateX(Math.PI / 2);
  return geometry;
}

interface Spruce {
  group: Group;
  halo: Points;
  /** The lights' colours, which they twinkle about. */
  colours: Float32Array;
}

export class SpruceLights extends FestiveLights {
  private readonly bauble = new SphereGeometry(1, 14, 10);
  private readonly enamel = new MeshStandardMaterial({ metalness: 0.42, roughness: 0.19 });
  private readonly tinsel = new MeshStandardMaterial({ color: 0xffcd72, roughness: 0.28, metalness: 0.46 });
  private spruces: Spruce[] = [];
  private palette = PALETTES.modern;

  constructor(garland: ThreeMaterial) {
    super(garland, star());
  }

  /** Builds the decorations of a model in a style. */
  dress(festive: FestiveString[], style: StyleName): void {
    this.palette = PALETTES[style];
    this.build(festive);
  }

  protected override decorate(string: FestiveString, group: Group, halos: readonly Points[]): void {
    if (string.kind !== "tree" || !string.star || string.bulbs.length < 6) return;
    const top = group.children.find((child) => child instanceof Mesh && child.geometry === this.starGeometry);
    const bulbs = group.children.find((child) => child instanceof InstancedMesh && child.geometry === this.bulbGeometry) as InstancedMesh | undefined;
    const halo = halos.find((points) => points.material === this.haloMaterial);
    if (!top || !bulbs || !halo) return;
    top.scale.setScalar(1);
    const curve: Vector3[] = [];
    for (let i = 0; i < string.bulbs.length; i += 3) curve.push(new Vector3().fromArray(string.bulbs, i).multiplyScalar(0.001));
    group.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(curve), curve.length * 2, 0.014, 6), this.tinsel));
    const colours = this.palette.map((colour) => new Color(colour));
    const count = Math.floor(curve.length / 5);
    const baubles = new InstancedMesh(this.bauble, this.enamel, count);
    const matrix = new Matrix4();
    for (let i = 0; i < count; i++) {
      const at = curve[5 * i + 2]!.clone();
      const size = (i % 3 === 0 ? 0.122 : 0.094) * (1 - (0.34 * i) / count);
      at.z -= size;
      baubles.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(at));
      baubles.setColorAt(i, colours[(i * 3 + 1) % 4]!);
    }
    group.add(baubles);
    for (let i = 0; i < bulbs.count; i++) bulbs.setColorAt(i, colours[i % 4]!);
    const lit = new Float32Array(bulbs.instanceColor!.array);
    const light = halo.geometry.getAttribute("color") as BufferAttribute;
    light.set(lit);
    this.spruces.push({ group, halo, colours: lit });
  }

  /** Twinkles the lights at a moment, or holds them still; whether the next frame would look different. */
  frame(seconds: number, animate: boolean): boolean {
    let active = false;
    for (const { group, halo, colours } of this.spruces) {
      if (!group.visible || !halo.visible || !this.group.visible) continue;
      active = true;
      const light = halo.geometry.getAttribute("color") as BufferAttribute;
      for (let i = 0; i < light.count; i++) {
        const phase = seconds * (1.75 + (i % 5) * 0.18) + i * 2.4;
        const glow = animate ? 1.1 + 0.58 * Math.sin(phase) : 1.1;
        light.setXYZ(i, colours[3 * i]! * glow, colours[3 * i + 1]! * glow, colours[3 * i + 2]! * glow);
      }
      light.needsUpdate = true;
    }
    return active && animate;
  }

  protected override clear(): void {
    this.spruces = [];
    super.clear();
  }

  override dispose(): void {
    super.dispose();
    this.bauble.dispose();
    this.enamel.dispose();
    this.tinsel.dispose();
  }
}
