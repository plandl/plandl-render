/** How long one look takes to fade into another, ms. */
const FADE = 300;

/**
 * Lays a still of what a canvas shows over it, drawn again by `draw` as a WebGL canvas forgets its picture once shown,
 * and returns what fades the still away. It is put in `over`, the canvas's own box unless given. Undefined where it
 * cannot be copied.
 */
export function still(
  canvas: HTMLCanvasElement,
  draw: () => void,
  over: HTMLElement | null = canvas.parentElement,
  duration = FADE
): (() => Promise<void>) | undefined {
  const copy = document.createElement("canvas");
  copy.width = canvas.width;
  copy.height = canvas.height;
  const context = copy.getContext("2d");
  if (!context || !over || copy.width === 0 || copy.height === 0) return undefined;
  draw();
  context.drawImage(canvas, 0, 0);
  copy.className = "plandl-3d-still";
  copy.setAttribute("aria-hidden", "true");
  const box = over.getBoundingClientRect();
  const at = canvas.getBoundingClientRect();
  Object.assign(copy.style, {
    position: "absolute",
    zIndex: "1",
    left: `${at.left - box.left - over.clientLeft}px`,
    top: `${at.top - box.top - over.clientTop}px`,
    width: `${at.width}px`,
    height: `${at.height}px`,
    pointerEvents: "none"
  });
  over.append(copy);
  return async () => {
    try {
      await copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: "ease-in-out" }).finished;
    } catch {
      // Taken off the page before it had faded.
    } finally {
      copy.remove();
    }
  };
}
