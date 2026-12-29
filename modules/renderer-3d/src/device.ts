/** A wide screen with a mouse or trackpad: a computer, not a phone or a tablet. */
export const COMPUTER_QUERY = "(min-width: 768px) and (pointer: fine)";

/**
 * Whether the device draws the costlier light: the styles' soft shade in corners (ambient occlusion), more lamps lit at
 * once and sharper mirrors. A computer does; a phone or a tablet, where they cost too much of the frame, does not. False
 * without a window.
 */
export function strongGraphics(): boolean {
  return typeof matchMedia === "function" && matchMedia(COMPUTER_QUERY).matches;
}
