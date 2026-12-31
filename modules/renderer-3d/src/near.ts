// How near the camera's view begins. The depth buffer tells two faces apart by a distance that grows with the square of
// how far off they are and shrinks with how far off the view begins: beginning 50 mm from the eyes, as it must for a
// walker who stands against a wall, it could no longer tell a floor from the slab 1 mm under it 30 m away, where the
// camera that shows a whole house stands, and drew now the one and now the other. Outside the model there is nothing
// close to the eyes, so the view begins farther off the farther away it is seen from.

/** Where the view begins in and next to the model, and the farthest off it ever begins, m. */
export const NEAR = 0.05;
const FARTHEST = 1;
/** The view begins this share of the way to the model. */
const SHARE = 1 / 30;

type Place = { x: number; y: number; z: number };

/** Where the view of a model begins from `eye`, m, for the model's `bounds`, mm. */
export function nearFrom(eye: Place, { min, max }: { min: Place; max: Place }): number {
  const off = (axis: "x" | "y" | "z"): number => Math.max(min[axis] / 1000 - eye[axis], eye[axis] - max[axis] / 1000, 0);
  return Math.min(FARTHEST, Math.max(NEAR, SHARE * Math.hypot(off("x"), off("y"), off("z"))));
}
