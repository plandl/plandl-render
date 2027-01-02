import { Vector3 } from "three";
import type { Entrance, Scene3D } from "./scene.js";
import type { Walker, WalkWorld } from "./walk.js";

// The ways the camera takes: round the house from one view to another, and in through the front door on starting to walk.

/** How far inside a door the way in ends, mm. */
const INSIDE = 1050;

type Spot = Walker & { house?: string };

const past = ({ x, y, out }: Entrance): { x: number; y: number } => ({ x: x - out.x * INSIDE, y: y - out.y * INSIDE });

/** The point inside the entrance straight ahead of a spot outside, if there is one: some spots only look at a wall. */
export function threshold(model: Scene3D, spot: Walker): { x: number; y: number } | undefined {
  const ahead = { x: Math.cos(spot.heading), y: Math.sin(spot.heading) };
  const entrance = model.entrances.find((candidate) => {
    const dx = candidate.x - spot.x;
    const dy = candidate.y - spot.y;
    const distance = dx * ahead.x + dy * ahead.y;
    return distance >= (model.apartment ? 600 : 1400) && distance <= 5300 && Math.abs(dx * ahead.y - dy * ahead.x) <= 1;
  });
  return entrance && past(entrance);
}

/**
 * Where walking in from outside starts, and where it goes to: through the gate of a plot and on into the house where the
 * two are in line, else from a clear spot straight in front of the house's door. Undefined with nowhere outside to stand.
 */
export function walkEntry(model: Scene3D, world: WalkWorld): { spot: Spot; entry: { x: number; y: number } | undefined } | undefined {
  const spot = world.entrance();
  if (!spot) return undefined;
  const straight = { spot, entry: threshold(model, spot) };
  const door = model.entrances.some(({ id }) => id.startsWith("gate@")) ? model.entrances.find(({ id }) => id.includes("/door@")) : undefined;
  if (!door) return straight;
  const { x, y, out } = door;
  const entry = past(door);
  const clear = (start: Walker): boolean => {
    const end = world.move(start, entry.x - start.x, entry.y - start.y);
    return Math.hypot(end.x - entry.x, end.y - entry.y) < 1 && !world.outdoors(end.x, end.y, end.z);
  };
  const dx = spot.x - x;
  const dy = spot.y - y;
  const facing = Math.cos(spot.heading) * out.x + Math.sin(spot.heading) * out.y < -0.999;
  if (Math.abs(dx * out.y - dy * out.x) < 1 && dx * out.x + dy * out.y > 0 && facing && clear(spot)) return { spot, entry };
  const house = door.id.split("/")[0]!;
  for (let distance = 5000; distance >= 1400; distance -= 150) {
    const at = { x: x + out.x * distance, y: y + out.y * distance };
    const z = world.standAt(at.x, at.y, model.groundStorey ?? 0);
    if (z === undefined || !world.outdoors(at.x, at.y, z)) continue;
    const start: Spot = { ...at, z, heading: Math.atan2(-out.y, -out.x), pitch: 0, house };
    if (clear(start)) return { spot: start, entry };
  }
  return straight;
}

/** The ways in, a gate as wide as a car's after the others, in their order otherwise. */
export function walkingEntrances(model: Scene3D): Entrance[] {
  const drive = ({ id, width }: Entrance): number => Number(id.startsWith("gate@") && width >= 3000);
  return [...model.entrances].sort((a, b) => drive(a) - drive(b));
}

/** A path from one camera to another round `focus`, over the `roof` (metres) where it turns far; at 0 to 1 along it. */
export function arc(from: Vector3, to: Vector3, focus: Vector3, roof: number): (t: number) => Vector3 {
  const a = from.clone().sub(focus);
  const b = to.clone().sub(focus);
  const angle = Math.atan2(a.y, a.x);
  const turn = Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
  const start = Math.hypot(a.x, a.y);
  const end = Math.hypot(b.x, b.y);
  const climb = Math.max(0, roof + 2 - (from.z + to.z) / 2) * Math.min(1, Math.abs(turn) / 1.65);
  return (t) => {
    const theta = angle + t * turn;
    const rise = Math.sin(Math.PI * t) ** 2;
    const radius = start + (end - start) * t;
    return new Vector3(
      focus.x + radius * Math.cos(theta),
      focus.y + radius * Math.sin(theta),
      from.z + (to.z - from.z) * t + rise * (climb + Math.min(3, radius * 0.09))
    );
  };
}
