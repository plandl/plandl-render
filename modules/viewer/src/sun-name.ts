import { english } from "./speech.js";
import type { Speech } from "./speech.js";

// What the Sun button and its strip are called: with the weather where the strip offers it, outside a styled model
// (stage.ts), and without it over the drawing and the plain model. The button is always as wide as the longer name, so
// that the bar stands still as the name changes.

export const sunName = (weather: boolean, speech: Speech = english): string => speech.t(weather ? "sunWeather" : "sun");

/** The button's title: its name, and what it opens. */
export function sunTitle(mode: "2d" | "3d", weather: boolean, speech: Speech = english): string {
  return speech.t(mode === "2d" ? "sunDrawingTitle" : "sunModelTitle", { name: sunName(weather, speech) });
}
