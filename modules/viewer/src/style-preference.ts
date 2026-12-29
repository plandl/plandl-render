import { DEFAULT_STYLE, parseStyle } from "@plandl/3d";
import type { Style } from "@plandl/3d";
import { viewerStorage } from "./storage.js";

// How the 3D views are furnished and lit: Modern, Art Deco or Country, or Off, the plain model; from More's Style switch.
// Shared by the plan viewers and the playground, remembered between visits, and kept in step across bundles on one page
// (the front page has both) and across open tabs, as the units are (units-preference.ts). A reader who has chosen none
// gets the page's style (mountViewer's `style`) or DEFAULT_STYLE, so nothing is stored until they choose.

const STORAGE_KEY = "plandl-style";
const EVENT = "plandl-style-change";
/** What the Shading switch, which Style took the place of, left on a reader's device. */
const OLD_KEY = "plandl-shading";

/** The style the reader chose, or undefined. */
export function chosenStyle(): Style | undefined {
  try {
    viewerStorage().removeItem(OLD_KEY);
    return parseStyle(viewerStorage().getItem(STORAGE_KEY));
  } catch {
    return undefined;
  }
}

/** The style to show: the reader's, else the page's, else DEFAULT_STYLE. */
export function stylePreference(page: Style = DEFAULT_STYLE): Style {
  return chosenStyle() ?? page;
}

/** Remembers the choice and tells every 3D view on the page, the other bundle's included. */
export function setStylePreference(style: Style): void {
  try {
    viewerStorage().setItem(STORAGE_KEY, style);
  } catch {
    // Storage can be unavailable (private mode, blocked cookies); the switch still works for this page.
  }
  window.dispatchEvent(new CustomEvent<Style>(EVENT, { detail: style }));
}

/** Calls back with the style chosen when it changes on this page or in another tab; undefined when it is forgotten there. */
export function onStyleChange(callback: (style: Style | undefined) => void): void {
  window.addEventListener(EVENT, (event) => callback((event as CustomEvent<Style>).detail));
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY || event.key === null) callback(parseStyle(event.newValue));
  });
}
