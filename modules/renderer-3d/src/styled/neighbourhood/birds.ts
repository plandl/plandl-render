// A bird that flies from post to post of the fence.
import { MathUtils } from "three";
import type { Vector3 } from "three";
import type { Actor, Rig } from "./figures.js";

const { sin, cos, PI } = Math;
const { smoothstep, lerp } = MathUtils;

interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  bank: number;
  /** How far the wings are open, 0 to 1, and where they are in a beat, -1 to 1. */
  spread: number;
  beat: number;
}

// A pair of short flights separated by a rest at each post. Travel, foot
// contact and wing folding have separate timing so the bird flares to land.
function flight(a: Vector3, b: Vector3, seconds: number, seed: number): Pose {
  const interval = 7.65 + seed * 1.75;
  const clock = seconds / interval + (seed ? 0.73 : 0.13);
  const back = Math.floor(clock) % 2;
  const from = back ? b : a;
  const to = back ? a : b;
  const t = Math.min(1, ((clock % 1) * interval) / 2.63);
  const u = smoothstep(t, 0, 1);
  const arc = t === 1 ? 0 : sin(t * PI);
  const spread = smoothstep(t, 0, 0.1) * (1 - smoothstep(t, 0.87, 1));
  const glide = smoothstep(t, 0.32, 0.5) * (1 - smoothstep(t, 0.58, 0.72));
  const beat = sin(t * PI * 23) * (1 - glide);
  const sign = Math.sign(to.x - from.x);
  const turn = smoothstep(clock % 1, 0.68, 0.81);
  return {
    x: lerp(from.x, to.x, u),
    y: lerp(from.y, to.y, u) - arc * (1.5 + seed * 0.8),
    z: lerp(from.z, to.z, u) + arc * (2.1 - seed * 0.51) + beat * spread * 0.041,
    yaw: (sign < 0 ? PI : 0) - sign * (0.77 * cos(PI * t) + turn * PI),
    pitch: spread * (0.45 * sin(t * PI * 1.75 - 0.95) - 0.44 * smoothstep(t, 0.7, 1)),
    bank: sign * 0.42 * arc,
    spread,
    beat
  };
}

/** A bird between two posts, the first of a street's (seed 0) black and white, the second (1) grey. */
export function bird({ joint, root, oval, bone }: Rig, a: Vector3, b: Vector3, seed: number): Actor {
  const feet = joint(root);
  const body = joint(feet, 0, 0, 0.126);
  const plumage = seed ? 0x43526a : 0x223841;
  const bib = seed ? 0x99a1af : 0xf3eee0;
  oval(body, plumage, -0.01, 0, 0, 0.346, 0.151, 0.167);
  oval(body, bib, 0.045, 0, -0.029, 0.23, 0.151, 0.139);
  oval(body, plumage, -0.207, 0, 0.014, 0.298, 0.107, 0.04).rotation.y = 0.15;
  const head = joint(body, 0.102, 0, 0.069);
  oval(head, plumage, 0.028, 0, 0.019, 0.138, 0.125, 0.137);
  oval(head, 0xd59539, 0.115, 0, 0.018, 0.102, 0.044, 0.043);
  const wings: ((pose: Pose) => void)[] = [];
  for (const side of [-1, 1]) {
    oval(head, 0x111419, 0.057, side * 0.056, 0.038, 0.026, 0.019, 0.025);
    bone(feet, 0x8b592b, 0.013)([0, side * 0.028, 0], [-0.023, side * 0.028, 0.092]);
    const wing = joint(body, 0.043, side * 0.054, 0.027);
    const tip = joint(wing, -0.019, side * 0.167, 0);
    oval(wing, plumage, -0.028, side * 0.094, 0, 0.177, 0.238, 0.059);
    oval(wing, bib, -0.03, side * 0.132, 0.016, 0.145, 0.055, 0.034);
    for (let i = 0; i < 4; i++) {
      oval(tip, i ? 0x29333e : plumage, -0.018 - i * 0.035, side * 0.073, 0, 0.058, 0.255 - i * 0.034, 0.029).rotation.z = side * 0.32;
    }
    wings.push(({ spread, beat }) => {
      wing.rotation.set(side * (0.19 + 0.94 * beat) * spread, -0.23 * (1 - spread), side * 1.44 * (1 - spread), "ZYX");
      wing.scale.y = 0.56 + 0.44 * spread;
      tip.rotation.x = side * spread * (0.32 * beat - 0.22);
    });
  }
  return (t) => {
    const pose = flight(a, b, t, seed);
    feet.position.set(pose.x, pose.y, pose.z);
    feet.rotation.z = pose.yaw;
    body.rotation.set(pose.bank, pose.pitch, 0);
    const peek = Math.max(0, sin(t * 3.7 + seed)) ** 12;
    head.rotation.z = (1 - pose.spread) * 0.81 * sin(3.2 * t + seed);
    head.rotation.y = (1 - pose.spread) * 0.56 * peek;
    for (const flap of wings) flap(pose);
  };
}
