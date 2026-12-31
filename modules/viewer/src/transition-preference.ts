import { viewerStorage } from "./storage.js";

// Whether one view moves into another: the drawing standing up into the model, the camera's flights, a storey or a style
// fading in, a plan turning. Off, each shows at once. From More's Transitions switch, shared by the plan viewers and the
// playground, remembered between visits, and kept in step across bundles on one page and across open tabs, as the style
// is (style-preference.ts). On is not stored: no entry means On. Where the reader's system asks for reduced motion there
// are none, whatever is chosen here.

const STORAGE_KEY = "plandl-transitions";
const EVENT = "plandl-transitions-change";
/** What the Walking switch, gone now that walking is always free, left on a reader's device. */
const OLD_KEY = "plandl-walking";

export const reducedMotion = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Whether the reader has the transitions on. */
export function transitionPreference(): boolean {
  try {
    viewerStorage().removeItem(OLD_KEY);
    return viewerStorage().getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Remembers the choice and tells every viewer on the page, the other bundle's included. */
export function setTransitionPreference(on: boolean): void {
  try {
    if (on) viewerStorage().removeItem(STORAGE_KEY);
    else viewerStorage().setItem(STORAGE_KEY, "off");
  } catch {
    // Storage can be unavailable (private mode, blocked cookies); the switch still works for this page.
  }
  window.dispatchEvent(new CustomEvent<boolean>(EVENT, { detail: on }));
}

/** Calls back with the choice when it changes on this page or in another tab. */
export function onTransitionChange(callback: (on: boolean) => void): void {
  window.addEventListener(EVENT, (event) => callback((event as CustomEvent<boolean>).detail));
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY || event.key === null) callback(event.newValue !== "off");
  });
}
