// The two cars of a road: a blue estate one way and a red saloon the other, with their lights on after dark.
import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, MeshStandardMaterial } from "three";
import type { Actor, Joint, Rig, SoftPatch, Triple } from "./figures.js";
import { asphalt, passage, pavement } from "./street.js";
import type { Street } from "./street.js";

const rubber = 0x1c2025;
const trim = 0x303740;
const alloy = 0xb9bfc5;

/** A cross section: where along the car, its underside and top, and half its width below and at the top. */
type Section = [x: number, base: number, top: number, w: number, crown: number];

// Cross sections from boot to bonnet, with rounded shoulders and a narrower
// top. The estate and the smaller saloon share a wheelbase.
function shell(sections: readonly Section[]): BufferGeometry {
  const faces: number[] = [];
  let previous: Triple[] | undefined;
  for (const [x, base, top, w, crown] of sections) {
    const ring: Triple[] = [
      [x, -w + 0.06, base],
      [x, w - 0.06, base],
      [x, w, base + 0.065],
      [x, crown + 0.035, top - 0.045],
      [x, crown, top],
      [x, -crown, top],
      [x, -crown - 0.035, top - 0.045],
      [x, -w, base + 0.065]
    ];
    if (previous) {
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        faces.push(...previous[i]!, ...previous[j]!, ...ring[j]!, ...previous[i]!, ...ring[j]!, ...ring[i]!);
      }
    } else for (let i = 1; i < ring.length - 1; i++) faces.push(...ring[0]!, ...ring[i + 1]!, ...ring[i]!);
    previous = ring;
  }
  if (previous) for (let i = 1; i < previous.length - 1; i++) faces.push(...previous[0]!, ...previous[i]!, ...previous[i + 1]!);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(faces, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A car that drives the way `direction` says, 1 or -1 along the kerb. */
export function traffic(rig: Rig, shadow: SoftPatch, beam: SoftPatch, street: Street, direction: number): Actor {
  const { root, joint, box, oval, bone, shape } = rig;
  const estate = direction < 0;
  const paint = estate ? 0x427389 : 0xc24c32;
  const car = joint(root, 0, -pavement - (estate ? 1.55 : 4.45), asphalt);
  car.rotation.z = estate ? Math.PI : 0;
  const body = joint(car);
  const boot = estate ? -2.28 : -2.08;
  shape(
    shell([
      [boot, 0.35, 0.89, 0.77, 0.74],
      [boot + 0.16, 0.24, 0.98, 0.89, 0.83],
      [1.44, 0.24, 0.92, 0.89, 0.83],
      [1.98, 0.26, 0.83, 0.86, 0.79],
      [2.16, 0.34, 0.73, 0.75, 0.71]
    ]),
    new MeshStandardMaterial({ metalness: 0.32, roughness: 0.32 })
  )(body, paint, 0, 0, 0, 1, 1, 1);
  const rear = estate ? -2.11 : -1.77;
  const back = estate ? -1.88 : -1.04;
  const height = estate ? 1.59 : 1.47;
  shape(
    shell([
      [rear, 0.925, 1.03, 0.82, 0.78],
      [back, 0.92, height, 0.83, 0.67],
      [0.52, 0.91, height - 0.025, 0.83, 0.67],
      [1.38, 0.9, 1.01, 0.8, 0.76]
    ]),
    new MeshStandardMaterial({ metalness: 0.42, roughness: 0.16 })
  )(body, 0x243846, 0, 0, 0, 1, 1, 1);
  box(body, paint, (back + 0.52) / 2, 0, height - 0.012, 0.59 - back, 1.37, 0.068).rotation.y = 0.014;
  shadow.add(car, 0x000000, 0, 0, 0.009, 6.6, 3.3, 1);
  const tyre = shape(new CylinderGeometry(0.5, 0.5, 1, 24));
  const wheels: Joint[] = [];
  const lights = new MeshStandardMaterial({ emissive: 0xfff2ce });
  const red = new MeshStandardMaterial({ emissive: 0xff1405 });
  const head = shape(new BoxGeometry(), lights);
  const tail = shape(new BoxGeometry(), red);
  const line = (a: Triple, b: Triple, color: number, width: number): void => bone(body, color, width, box)(a, b);
  // The estate gets a long roof rack and a lip over the rear window. The
  // saloon has a dark inset glass panel between the roof rails.
  if (estate) {
    for (const x of [-1.56, 0.16]) box(body, trim, x, 0, height + 0.106, 0.064, 1.27, 0.039);
    box(body, paint, back - 0.068, 0, height - 0.013, 0.214, 1.39, 0.06);
    tail(body, 0xb42720, back - 0.178, 0, height - 0.02, 0.018, 0.55, 0.023);
  } else {
    box(body, 0x263944, -0.18, 0, height + 0.027, 1.14, 1.05, 0.014).rotation.y = 0.014;
    box(body, paint, boot + 0.05, 0, 0.96, 0.143, 1.43, 0.044).rotation.y = -0.19;
  }
  for (const s of [-1, 1]) {
    line([1.36, s * 0.8, 0.94], [0.51, s * 0.68, height - 0.038], paint, 0.076);
    line([rear, s * 0.8, 0.95], [back, s * 0.67, height - 0.05], paint, 0.145);
    line([-0.17, s * 0.845, 0.94], [-0.24, s * 0.695, height - 0.046], rubber, 0.092);
    line([rear, s * 0.842, 0.98], [1.4, s * 0.841, 0.932], alloy, 0.029);
    line([back, s * 0.704, height - 0.014], [0.52, s * 0.704, height - 0.031], trim, 0.04);
    if (estate) {
      line([-1.235, s * 0.85, 0.95], [-1.32, s * 0.703, height - 0.05], paint, 0.083);
      for (const x of [-1.63, 0.18]) box(body, trim, x, s * 0.55, height + 0.036, 0.16, 0.069, 0.077);
      box(body, trim, -0.73, s * 0.55, height + 0.06, 2.05, 0.045, 0.058);
    }
    // Cowl, wipers and a pair of creases that follow the bonnet taper.
    line([1.331, s * 0.64, 1.043], [1.28, s * 0.025, 1.074], rubber, 0.021);
    line([1.34, s * 0.62, 0.93], [1.98, s * 0.49, 0.835], paint, 0.023);
    box(body, trim, 0, s * 0.87, 0.275, 2.18, 0.065, 0.086);
    // The gaps round the doors, and their handles.
    for (const x of [-1.16, -0.17, 0.98]) line([x, s * 0.873, 0.914], [x < -1 ? -0.91 : x, s * 0.897, 0.32], trim, 0.014);
    for (const x of [-0.92, -0.02]) {
      oval(body, trim, x, s * 0.869, 0.829, 0.216, 0.032, 0.066);
      box(body, alloy, x, s * 0.891, 0.83, 0.16, 0.024, 0.025);
    }
    // Mirror stalk, casing, glass facing the driver and signal strip.
    line([0.96, s * 0.811, 0.965], [0.92, s * 0.995, 1.023], rubber, 0.061);
    oval(body, paint, 0.935, s * 1.007, 1.043, 0.166, 0.236, 0.137);
    oval(body, 0x7798ab, 0.876, s * 1.007, 1.043, 0.043, 0.194, 0.105);
    box(body, 0xe9ac46, 0.998, s * 1.039, 1.043, 0.022, 0.128, 0.015);
    for (const x of [-1.36, 1.36]) {
      tyre(body, trim, x, s * 0.84, 0.355, 0.762, 0.124, 0.762);
      const hub = joint(car, x, s * 0.846, 0.329);
      wheels.push(hub);
      tyre(hub, rubber, 0, 0, 0, 0.657, 0.19, 0.657);
      tyre(hub, alloy, 0, s * 0.1, 0, 0.443, 0.022, 0.443);
      tyre(hub, trim, 0, s * 0.115, 0, 0.36, 0.016, 0.36);
      // The disc and spokes spin about the axle. A caliper stays fixed
      // to the suspension even while the body bobs over the road.
      tyre(hub, 0x62676e, 0, s * 0.125, 0, 0.278, 0.009, 0.278);
      box(car, estate ? 0x282a30 : 0xb52c18, x - 0.116, s * 0.98, 0.329, 0.057, 0.014, 0.12);
      const count = estate ? 6 : 5;
      for (let j = 0; j < count; j++) {
        const spoke = joint(hub);
        spoke.rotation.y = (j * Math.PI * 2) / count;
        box(spoke, alloy, 0.115, s * 0.147, 0, 0.159, 0.018, estate ? 0.04 : 0.027).rotation.y = estate ? 0 : 0.15;
        if (!estate) box(spoke, alloy, 0.144, s * 0.147, 0.026, 0.095, 0.019, 0.018).rotation.y = -0.44;
      }
      tyre(hub, alloy, 0, s * 0.151, 0, 0.113, 0.021, 0.113);
      tyre(hub, trim, 0, s * 0.164, 0, 0.057, 0.011, 0.057);
    }
    // Headlights with a daytime strip and two lenses, a signal and a fog light; tail lights and a reflector.
    box(body, trim, 2.118, s * 0.59, 0.645, 0.126, 0.345, 0.13);
    head(body, 0xfff4da, 2.182, s * 0.59, 0.685, 0.012, 0.313, 0.021);
    for (const y of [0.506, 0.625]) head(body, 0xd4e9fc, 2.18, s * y, 0.63, 0.021, 0.082, 0.051);
    box(body, 0xe6a23a, 2.166, s * 0.743, 0.624, 0.046, 0.023, 0.068);
    box(body, trim, 2.136, s * 0.59, 0.432, 0.061, 0.224, 0.087);
    box(body, alloy, 2.173, s * 0.59, 0.437, 0.016, 0.15, 0.029);
    box(body, 0x640f12, boot + 0.009, s * 0.61, 0.75, 0.105, 0.338, 0.143);
    for (const z of [0.708, 0.79]) tail(body, 0xbe1c10, boot - 0.045, s * 0.61, z, 0.014, 0.31, 0.032);
    box(body, 0xe3b593, boot - 0.045, s * 0.71, 0.75, 0.012, 0.085, 0.022);
    beam.add(car, 0xffe9b3, 3.95, s * 0.67, 0.011, 6.1, 1.94, 1).rotation.z = s * 0.075;
  }
  // The grille, the rear bumper with its strip and badge, and the number plates.
  box(body, rubber, 2.156, 0, 0.495, 0.038, 0.86, 0.248);
  for (let i = -2; i <= 2; i++) box(body, 0x62686b, 2.175, 0, 0.5 + i * 0.049, 0.009, 0.853, 0.012);
  box(body, trim, boot - 0.01, 0, 0.37, 0.095, 1.47, 0.076);
  box(body, alloy, boot - 0.01, 0, 0.731, 0.041, 0.89, 0.023);
  oval(body, trim, boot - 0.033, 0, 0.736, 0.036, 0.127, 0.081);
  const plates: [x: number, facing: number][] = [
    [2.195, 1],
    [boot - 0.018, -1]
  ];
  for (const [x, s] of plates) {
    box(body, 0xf3e7cc, x, 0, 0.481, 0.029, 0.47, 0.122);
    box(body, 0x2a5190, x + s * 0.016, s * 0.204, 0.481, 0.006, 0.059, 0.117);
    for (const [i, y] of [-0.183, -0.124, -0.046, 0.006, 0.064, 0.125].entries())
      box(body, trim, x + s * 0.016, y * s, 0.481, 0.006, i === 2 ? 0.014 : 0.03, 0.069);
  }
  const { left, right, half } = street;
  const speed = estate ? 6.55 : 7.38;
  const move = passage(car, left + 2.5, right - 2.5, direction, estate ? Math.min(5.2, half * 0.54) : -29, estate ? 5 : 13);
  return (t, dusk) => {
    const run = t * speed;
    move(run);
    body.position.z = 0.006 * Math.sin(t * 5.7);
    for (const hub of wheels) hub.rotation.y = run / 0.329;
    lights.emissiveIntensity = 0.12 + dusk * 5;
    red.emissiveIntensity = 0.08 + dusk * 2;
    beam.amount.value = dusk * 0.74;
  };
}
