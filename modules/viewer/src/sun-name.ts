// What the Sun button and its strip are called: with the weather where the strip offers it, outside a styled model
// (stage.ts), and without it over the drawing and the plain model.

/** The longest name, whose width the button always has, so that the bar stands still as the name changes. */
export const SUN_AND_WEATHER = "Sun & weather";

export const sunName = (weather: boolean): string => (weather ? SUN_AND_WEATHER : "Sun");

/** The button's title: its name, and what it opens. */
export function sunTitle(mode: "2d" | "3d", weather: boolean): string {
  const does = mode === "2d" ? "where the sun reaches the floor, for a place, a day and a time" : "the light of a place, a day and a time";
  return `${sunName(weather)}: ${does}`;
}
