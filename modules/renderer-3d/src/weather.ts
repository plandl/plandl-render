// The weather round the house in the 3D view's styles (styles.ts): clear, fog, rain or a storm, falling as snow in winter.
// No three.js here, so the controls can use it without loading it.

export type Weather = "clear" | "fog" | "rain" | "storm";

export const WEATHERS: readonly Weather[] = ["clear", "fog", "rain", "storm"];

/** A stored or written weather, or undefined for anything else (missing or misspelt). */
export function parseWeather(value: string | null | undefined): Weather | undefined {
  const text = value?.trim().toLowerCase();
  return WEATHERS.find((weather) => weather === text);
}
