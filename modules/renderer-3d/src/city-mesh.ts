import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PointLight, Quaternion, Vector3 } from "three";
import type { Group, Material, PerspectiveCamera } from "three";
import type { SceneApartment } from "./apartment.js";

// What the styles' city (styled/city.ts) and the plain look's (city-blocks.ts) are made of: many copies of a few shapes
// in one mesh each, and the lamp of the corridor outside an apartment.

/** One copy of a shape: where its middle is, its size and which way it is turned. */
export interface Copy {
  at: readonly [number, number, number];
  size: readonly [number, number, number];
  /** Anticlockwise, radians. */
  turn?: number;
  colour?: Color;
}

const UP = new Vector3(0, 0, 1);
const turned = new Quaternion();
const position = new Vector3();
const scale = new Vector3();

export function place(matrix: Matrix4, { at, size, turn = 0 }: Copy): Matrix4 {
  return matrix.compose(position.set(...at), turned.setFromAxisAngle(UP, turn), scale.set(...size));
}

/**
 * Copies of a shape in one mesh. It is always drawn, for it is all round; casts and takes no shadow; and is left out of
 * the ambient occlusion, which is for the rooms.
 */
export function copies(geometry: BufferGeometry, material: Material, list: readonly Copy[]): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, Math.max(1, list.length));
  mesh.count = list.length;
  const matrix = new Matrix4();
  list.forEach((copy, index) => {
    mesh.setMatrixAt(index, place(matrix, copy));
    if (copy.colour) mesh.setColorAt(index, copy.colour);
  });
  return far(mesh);
}

/** Marks a mesh as part of the city. */
export function far<T extends Mesh>(mesh: T): T {
  mesh.frustumCulled = false;
  mesh.userData.noAO = true;
  return mesh;
}

/** A unit cube about its middle. */
export const cube = (): BufferGeometry => new BoxGeometry(1, 1, 1);

/** An upright pole one unit across its radius and high, about its middle; `top` its radius there. */
export const pole = (top = 1, sides = 6): BufferGeometry => new CylinderGeometry(top, 1, 1, sides).rotateX(Math.PI / 2);

/** A unit pitched roof, its eaves at 0 and its ridge at 1, along x. */
export function pitched(): BufferGeometry {
  const [front, back] = [-0.5, 0.5];
  const corners = [
    [-0.5, front, 0], [0.5, front, 0], [0.5, 0, 1], [-0.5, front, 0], [0.5, 0, 1], [-0.5, 0, 1],
    [0.5, back, 0], [-0.5, back, 0], [-0.5, 0, 1], [0.5, back, 0], [-0.5, 0, 1], [0.5, 0, 1],
    [-0.5, back, 0], [-0.5, front, 0], [-0.5, 0, 1], [0.5, front, 0], [0.5, back, 0], [0.5, 0, 1]
  ];
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(corners.flat(), 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Takes a city's or a corridor's meshes away for good. */
export function disposeAll(group: Group): void {
  group.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    if (object instanceof InstancedMesh) object.dispose();
    (object.geometry as BufferGeometry).dispose();
    (object.material as Material).dispose();
  });
  group.removeFromParent();
}

/** How thick the haze over the city is, for an apartment so many metres over the street: thinner from higher, to see down. */
export const cityHaze = (height: number): number => 1.3 / (500 + height);

/** Sets how far the camera sees, m. */
export function seeAsFar(camera: PerspectiveCamera, far: number): void {
  if (camera.far === far) return;
  camera.far = far;
  camera.updateProjectionMatrix();
}

/** How bright the corridor's lamp is, candela, how far it reaches, m, and the colour of its light. */
const LAMP = { strength: 2.1, reach: 6, colour: 0xffe6c4 } as const;

/** The corridor's lamps: each a light and the round fitting on the ceiling it comes from, always lit. */
export function corridorLamps({ lamps }: SceneApartment): Array<{ light: PointLight; fitting: Mesh }> {
  return lamps.map(({ x, y, z }) => {
    const light = new PointLight(LAMP.colour, LAMP.strength, LAMP.reach, 0.9);
    light.position.set(x / 1000, y / 1000, z / 1000 - 0.5);
    const fitting = new Mesh(new CylinderGeometry(0.16, 0.14, 0.06, 32).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: new Color(LAMP.colour) }));
    fitting.position.set(x / 1000, y / 1000, z / 1000 - 0.03);
    fitting.userData.noAO = true;
    return { light, fitting };
  });
}

export function dropLamps(lamps: ReturnType<typeof corridorLamps>): void {
  for (const { light, fitting } of lamps) {
    light.removeFromParent();
    light.dispose();
    fitting.removeFromParent();
    fitting.geometry.dispose();
    (fitting.material as Material).dispose();
  }
}

/** Shows the corridor's lamps to a walker, and from above lights the corridor with the rooms, its ceiling away. */
export function lightCorridor(lamps: ReturnType<typeof corridorLamps>, inside: boolean, dusk: number): void {
  for (const { light, fitting } of lamps) {
    fitting.visible = inside;
    light.intensity = LAMP.strength * (inside ? 1 : dusk);
  }
}
