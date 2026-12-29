// Two people walking their dogs along the pavement, one each way, with umbrellas in the rain.
import { BufferGeometry, DoubleSide, Float32BufferAttribute, MeshStandardMaterial, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Weather } from "../../weather.js";
import type { Actor, Joint, Rig, SoftPatch, Triple } from "./figures.js";
import { grade, passage } from "./street.js";
import type { Street } from "./street.js";

const tau = 2 * Math.PI;
const { sin, cos } = Math;
const dark = 0x27252a;
const cream = 0xf7ead1;

// While planted the foot moves backwards by exactly the distance the hip
// travels. The return stroke rolls onto the toe and clears the pavement.
function step(cycles: number, stride: number, lift: number): [x: number, z: number, roll: number] {
  const t = cycles - Math.floor(cycles);
  const swing = Math.max(0, (t - 0.55) / 0.45);
  const roll = swing * tau;
  return [stride * (0.275 - t + swing - sin(roll) / tau), lift * sin(roll * 0.5) ** 2, 0.42 * sin(roll)];
}

// Intersection of two equal-length leg segments in the plane of travel.
function knee(hip: Triple, heel: Triple, length: number, bend: number): Triple {
  const dx = heel[0] - hip[0];
  const dz = heel[2] - hip[2];
  const f = bend * Math.sqrt(Math.max(0, length ** 2 / (dx * dx + dz * dz) - 0.25));
  return [hip[0] + dx / 2 - dz * f, hip[1], hip[2] + dz / 2 + dx * f];
}

/** A dog on a lead ahead of its owner; what it returns moves it and gives where the lead is tied to its collar. */
function dog(rig: Rig, parent: Joint, shadow: SoftPatch, golden: boolean): (t: number, distance: number) => Triple {
  const { joint, oval, rod, bone } = rig;
  const coat = golden ? 0xc67b35 : 0x453633;
  const ear = golden ? 0x874725 : 0x211c1d;
  const dog = joint(parent, 1.15, -0.45);
  const trunk = joint(dog, 0, 0, 0.44);
  shadow.add(dog, 0x000000, 0, 0, 0.007, 1.46, 0.56, 1);
  oval(trunk, coat, 0, 0, 0, 0.73, 0.26, 0.32);
  oval(trunk, cream, 0.225, 0, 0, 0.31, 0.25, 0.33);
  const neck = joint(trunk, 0.235, 0, 0.01);
  oval(neck, coat, 0.045, 0, 0.09, 0.226, 0.236, 0.34).rotation.y = 0.44;
  rod(neck, 0xb63428, 0.078, 0, 0.165, 0.246, 0.246, 0.055).rotation.y = 0.48;
  oval(neck, 0xe1af51, 0.187, 0, 0.108, 0.024, 0.05, 0.061);
  oval(neck, coat, 0.138, 0, 0.273, 0.295, 0.247, 0.255);
  oval(neck, cream, 0.276, 0, 0.24, 0.227, 0.144, 0.129);
  oval(neck, dark, 0.374, 0, 0.259, 0.064, 0.098, 0.072);
  const tail = joint(trunk, -0.29, 0, 0.055);
  bone(tail, coat, 0.082, oval)([0, 0, 0], [-0.195, 0, 0.103]);
  bone(tail, coat, 0.074, oval)([-0.19, 0, 0.103], [-0.315, 0, 0.24]);
  bone(tail, cream, 0.066, oval)([-0.31, 0, 0.24], [-0.374, 0, 0.34]);

  const legs: ((cycles: number) => void)[] = [];
  const ears: Joint[] = [];
  for (const side of [-1, 1]) {
    ears.push(oval(neck, ear, 0.07, 0.106 * side, 0.232, 0.138, 0.075, 0.235));
    oval(neck, dark, 0.239, 0.078 * side, 0.298, 0.039, 0.034, 0.039);
    oval(neck, cream, 0.255, side * 0.081, 0.305, 0.013, 0.012, 0.012);
    oval(neck, ear, 0.21, side * 0.074, 0.34, 0.049, 0.072, 0.026);
    for (const end of [-1, 1]) {
      const thigh = bone(dog, coat, end < 0 ? 0.132 : 0.098, oval);
      const shin = bone(dog, coat, 0.06);
      const paw = oval(dog, cream, 0, 0, 0, 0.126, 0.075, 0.081);
      legs.push((cycles) => {
        const [x, z] = step(cycles + side * end * 0.25, 0.81, 0.076);
        const hip: Triple = [end * 0.205, side * 0.078, trunk.position.z];
        const heel: Triple = [hip[0] + x, hip[1], z + 0.049];
        const bend = knee(hip, heel, 0.226, -end);
        thigh(hip, bend);
        shin(bend, heel);
        paw.position.set(heel[0] + 0.023, heel[1], z + 0.042);
      });
    }
  }
  const collar = new Vector3();
  return (t, distance) => {
    const lead = 1.04 + 0.23 * sin(1.47 * t) + 0.1 * sin(2.6 * t);
    const trot = (distance + lead) / 0.81;
    const lift = cos(tau * 2 * trot);
    const sniff = Math.max(0, sin(t * 1.47 + 1.4)) ** 8;
    dog.position.set(lead, -0.427 + 0.065 * sin(1.25 * t), 0);
    trunk.position.z = 0.439 + lift * 0.019;
    neck.rotation.set(0, 0.12 + 1.7 * sniff + 0.04 * lift, 0.24 * sin(t * 1.86), "ZYX");
    tail.rotation.set(0, 0.12 * sin(t * 4), 0.57 * sin(t * 10.7));
    for (const leg of legs) leg(trot);
    for (const ear of ears) ear.rotation.y = 0.32 + 0.2 * lift;
    // Lead attaches just behind the collar, even with the nose down.
    return collar.set(-0.015, 0, 0.215).applyQuaternion(neck.quaternion).add(neck.position).add(trunk.position).add(dog.position).toArray();
  };
}

// Eight arched fabric panels meet at the ferrule. The outer edge dips at
// each rib. Build this once per street and instance it in both colours.
function canopy(): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const sectors = 8;
  const slices = 4;
  const rings = 4;
  function point(i: number, j: number): Triple {
    const angle = (tau * i) / (sectors * slices);
    const r = j / rings;
    const seam = Math.sin((Math.PI * (i % slices)) / slices);
    const radius = 0.545 * r * (1 - 0.044 * seam * r);
    return [radius * cos(angle), radius * sin(angle), -0.25 * r * r + 0.032 * seam * r];
  }
  for (let i = 0; i < sectors * slices; i++)
    for (let j = 0; j < rings; j++) {
      const a = point(i, j);
      const b = point(i, j + 1);
      const c = point(i + 1, j + 1);
      const d = point(i + 1, j);
      const value = Math.floor(i / slices) % 2 ? 0.73 : 1;
      for (const p of j ? [a, b, c, a, c, d] : [a, b, c]) {
        positions.push(...p);
        colors.push(value, value, value);
      }
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const wet = (weather: Weather): boolean => weather === "rain" || weather === "storm";

/** An umbrella, held open in the hand while it rains and put away otherwise. */
function umbrella(rig: Rig, person: Joint, first: boolean): (hand: Triple, weather: Weather, t: number) => void {
  const { joint, rod, bone } = rig;
  const grip = joint(person);
  grip.name = "Umbrella";
  const cloth = (rig.canopy ??= rig.shape(canopy(), new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.62 })));
  cloth(grip, first ? 0x204e96 : 0xc63929, 0, 0, 0.91, 1, 1, 1);
  rod(grip, 0x454650, 0, 0, 0.49, 0.014, 0.014, 0.94);
  rod(grip, dark, 0, 0, 0, 0.034, 0.034, 0.21);
  rod(grip, dark, 0, 0, 0.931, 0.03, 0.03, 0.06);
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8;
    bone(grip, dark, 0.009)([0, 0, 0.61], [0.36 * cos(a), 0.36 * sin(a), 0.802]);
  }
  return (hand, weather, t) => {
    grip.position.set(...hand);
    grip.scale.setScalar(wet(weather) ? 1 : 0);
    grip.rotation.set(0.16, (weather === "storm" ? -0.26 : -0.16) + 0.025 * sin(2 * t), 0);
  };
}

/** Somebody walking the way `direction` says, 1 or -1 along the kerb, with a dog. */
export function walker(rig: Rig, shadow: SoftPatch, street: Pick<Street, "left" | "right" | "half">, direction: number): Actor {
  const { root, joint, oval, box, rod, bone } = rig;
  const first = direction > 0;
  const jacket = first ? 0xe19a27 : 0x247873;
  const jeans = first ? 0x30455b : 0x433544;
  const skin = first ? 0xa8603d : 0xe7a978;
  const hair = first ? 0x372627 : 0x673a28;
  const person = joint(root, 0, first ? -0.415 : -1.96, grade);
  person.rotation.z = first ? 0 : Math.PI;
  const torso = joint(person);
  oval(torso, jacket, 0, 0, 0.24, 0.322, 0.44, 0.628);
  rod(torso, jacket, 0, 0, 0.116, 0.305, 0.419, 0.279);
  oval(torso, jacket, -0.097, 0, 0.446, 0.26, 0.35, 0.203);
  const scarf = first ? cream : 0xb54332;
  const trim = first ? 0x965023 : 0x164e51;
  const brass = 0xd9b266;
  rod(torso, scarf, 0, 0, 0.523, 0.259, 0.284, 0.09);
  rod(torso, first ? 0xe1ccac : 0x902f27, 0, 0, 0.499, 0.269, 0.296, 0.028);
  oval(torso, scarf, 0.104, -0.065, 0.439, 0.08, 0.099, 0.261).rotation.y = -0.31;
  // Zip, pull tab, ribbed hem and contrast welt pockets.
  box(torso, trim, 0.152, 0, 0.174, 0.021, 0.015, 0.371);
  box(torso, brass, 0.164, 0, 0.316, 0.012, 0.018, 0.041);
  rod(torso, trim, 0, 0, -0.014, 0.312, 0.423, 0.035);
  for (const side of [-1, 1]) {
    const a: Triple = [0.098, side * 0.167, 0.075];
    const b: Triple = [0.146, side * 0.09, 0.174];
    bone(torso, trim, 0.022, box)(a, b);
    oval(torso, brass, ...b, 0.017, 0.019, 0.02);
    bone(torso, trim, 0.017, box)([0.118, side * 0.047, 0.444], [0.02, side * 0.157, 0.477]);
  }
  rod(torso, skin, 0.028, 0, 0.567, 0.126, 0.126, 0.113);
  const head = joint(torso, 0.032, 0, 0.661);
  oval(head, skin, 0, 0, 0, 0.205, 0.185, 0.259);
  oval(head, hair, -0.043, 0, 0.047, 0.201, 0.207, 0.219);
  oval(head, skin, 0.095, 0, -0.002, 0.049, 0.047, 0.047);
  // The smile follows the curve of the cheeks. The two sides meet just
  // under the nose without extending beyond the face in profile.
  for (const side of [-1, 1]) bone(head, 0x753932, 0.007)([0.097, 0, -0.045], [0.091, side * 0.026, -0.04]);
  if (first) {
    // A woolly hat with a bobble, and a short beard round the chin.
    oval(head, 0x34465a, -0.011, 0, 0.113, 0.232, 0.221, 0.171);
    rod(head, 0x253246, 0, 0, 0.077, 0.235, 0.223, 0.062);
    rod(head, 0x4e6680, 0, 0, 0.068, 0.237, 0.225, 0.011);
    box(head, 0xd89b50, 0.118, 0, 0.079, 0.01, 0.047, 0.041);
    oval(head, 0x253246, -0.034, 0, 0.193, 0.085, 0.084, 0.074);
    oval(head, hair, 0.035, 0, -0.084, 0.126, 0.143, 0.103);
  } else {
    // A bun with a band, hair over the ears, earrings and a backpack.
    oval(head, hair, -0.114, 0, 0.115, 0.137, 0.118, 0.144);
    oval(head, 0x9d5540, -0.07, 0, 0.102, 0.104, 0.177, 0.079);
    for (const side of [-1, 1]) {
      oval(head, hair, 0.022, side * 0.064, 0.088, 0.141, 0.083, 0.081).rotation.z = side * -0.28;
      oval(head, hair, -0.023, side * 0.088, 0.046, 0.083, 0.045, 0.119);
      oval(head, brass, -0.013, side * 0.103, -0.034, 0.018, 0.02, 0.026);
    }
    const bag = rig.shape(new RoundedBoxGeometry(1, 1, 1, 2, 0.21));
    bag(torso, 0x82412c, -0.177, 0, 0.266, 0.158, 0.304, 0.37);
    bag(torso, 0xb45d38, -0.242, 0, 0.334, 0.058, 0.292, 0.164);
    bag(torso, 0x994c31, -0.249, 0, 0.179, 0.069, 0.23, 0.124);
    box(torso, 0x512e22, -0.284, 0, 0.194, 0.008, 0.197, 0.011);
    box(torso, brass, -0.292, -0.074, 0.185, 0.009, 0.014, 0.027);
    box(torso, 0x482e29, -0.184, 0, 0.458, 0.033, 0.113, 0.025);
    for (const side of [-1, 1]) {
      const strap = (p: Triple, q: Triple): void => bone(torso, 0x482e29, 0.036, box)(p, q);
      strap([-0.17, side * 0.113, 0.389], [0, side * 0.137, 0.51]);
      strap([0, side * 0.137, 0.51], [0.14, side * 0.121, 0.24]);
      box(torso, 0x482e29, -0.271, side * 0.078, 0.304, 0.013, 0.032, 0.135);
      box(torso, 0xd3a75e, -0.281, side * 0.078, 0.273, 0.01, 0.047, 0.032);
    }
  }
  shadow.add(person, 0x000000, 0, 0, 0.006, 1.06, 0.63, 1);
  const shelter = umbrella(rig, person, first);
  /** The leg and arm of one side; what it returns moves them and gives where the hand is. */
  function limb(side: number): (cycles: number, weather: Weather) => Triple {
    oval(head, cream, 0.089, side * 0.04, 0.022, 0.013, 0.029, 0.021);
    oval(head, dark, 0.094, side * 0.04, 0.022, 0.012, 0.015, 0.02);
    bone(head, hair, 0.009)([0.091, side * 0.022, 0.041], [0.076, side * 0.057, 0.038]);
    oval(head, skin, -0.021, side * 0.091, -0.003, 0.054, 0.037, 0.073);
    const thigh = bone(person, jeans, 0.16, oval);
    const shin = bone(person, jeans, 0.12);
    const foot = joint(person);
    const leather = first ? 0x673322 : dark;
    oval(foot, leather, 0.04, 0, 0, 0.26, 0.137, 0.144);
    rod(foot, leather, -0.012, 0, 0.033, 0.149, 0.133, 0.091);
    rod(foot, trim, -0.012, 0, 0.076, 0.153, 0.137, 0.024);
    box(foot, cream, 0.046, 0, -0.05, 0.24, 0.125, 0.04);
    // Laces.
    for (let i = 0; i < 3; i++)
      box(foot, first ? 0xd9b37c : cream, 0.056 + i * 0.023, 0, 0.071 - i * 0.005, 0.009, 0.078, 0.009).rotation.z = i % 2 ? 0.18 : -0.18;
    oval(foot, leather, 0.127, 0, -0.012, 0.089, 0.127, 0.084);
    oval(torso, jacket, 0, side * 0.163, 0.427, 0.203, 0.17, 0.182);
    const arm = bone(person, jacket, 0.141, oval);
    const sleeve = bone(person, jacket, 0.103);
    const cuff = bone(person, trim, 0.113);
    const thumb = oval(person, skin, 0, 0, 0, 0.049, 0.051, 0.075);
    const palm = oval(person, skin, 0, 0, 0, 0.094, 0.082, 0.142);
    // One hand holds the lead, the other the umbrella.
    const holding = side < 0;
    return (cycles, weather) => {
      const c = cycles + (holding ? 0 : 0.5);
      const [x, z, roll] = step(c, 1.34, 0.138);
      const hip: Triple = [0, side * 0.102, torso.position.z];
      const ankle: Triple = [x, hip[1], 0.079 + z + Math.abs(roll) * 0.066];
      const bend = knee(hip, ankle, 0.459, 1);
      thigh(hip, bend);
      shin(bend, ankle);
      foot.position.set(...ankle);
      foot.rotation.y = roll;
      const a = sin(tau * (c - 0.24));
      const h = hip[2] + 0.452;
      const shoulder: Triple = [a * 0.027, side * 0.187, h];
      const elbow: Triple = [(holding ? 0.043 : -0.049) + a * (holding ? 0.04 : 0.114), side * 0.251, h - 0.27];
      const hand: Triple = [elbow[0] + (holding ? 0.251 : 0.105 + a * 0.139), side * 0.252, h - (holding ? 0.369 : 0.525 - a * 0.055)];
      if (!holding && wet(weather)) {
        elbow[0] = 0.057;
        elbow[2] = h - 0.26;
        hand[0] = 0.255;
        hand[1] = 0.172;
        hand[2] = h - 0.12;
      }
      arm(shoulder, elbow);
      sleeve(elbow, hand);
      // Follow the actual wrist joint, including when the umbrella comes up.
      const at = (t: number): Triple => [hand[0] + (elbow[0] - hand[0]) * t, hand[1] + (elbow[1] - hand[1]) * t, hand[2] + (elbow[2] - hand[2]) * t];
      cuff(at(0.31), at(0.16));
      thumb.position.set(hand[0] + 0.031, hand[1] - 0.027 * side, hand[2] + 0.021);
      palm.position.set(...hand);
      return hand;
    };
  }
  const leadHand = limb(-1);
  const freeHand = limb(1);
  const trot = dog(rig, person, shadow, first);
  const lead = Array.from({ length: 10 }, () => bone(person, 0x782b1c, 0.019));
  const { left, right, half } = street;
  const speed = first ? 1.26 : 1.42;
  const move = passage(person, Math.max(left + 2, -half - 10), Math.min(right - 2, half + 10), direction, first ? -3.2 : 18, first ? 1 : 4);
  return (t, _dusk, weather) => {
    const distance = speed * t + 0.135 * sin(1.2 * t);
    move(distance);
    const cycles = distance / 1.34;
    torso.position.set(0, 0.027 * sin(cycles * tau), 0.957 - 0.032 * cos(cycles * tau * 2));
    torso.rotation.set(0, 0.067, 0.115 * sin(cycles * tau));
    head.rotation.set(0, 0.074 + 0.18 * Math.max(0, sin(t * 1.45)), -0.18 + sin(t * 1.27) * 0.13);
    const hand = leadHand(cycles, weather);
    shelter(freeHand(cycles, weather), weather, t);
    const collar = trot(t, distance);
    // The lead sags between the hand and the collar, the more the nearer the dog.
    let from = hand;
    lead.forEach((piece, i) => {
      const f = (i + 1) / lead.length;
      const along = (axis: 0 | 1 | 2): number => hand[axis] + (collar[axis] - hand[axis]) * f;
      const to: Triple = [along(0), along(1), along(2) - (1.5 - collar[0]) * 1.36 * f * (1 - f)];
      piece(from, to);
      from = to;
    });
  };
}
