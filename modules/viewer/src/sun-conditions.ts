import { parseWeather } from "@plandl/3d";
import type { Weather } from "@plandl/3d";
import { viewerStorage } from "./storage.js";

// The day, the time and the weather a reader chose in the Sun strip (sun-panel.ts), remembered between visits and kept in
// step across the viewers of a page and open tabs. Only what they chose themselves: neither what Play runs through nor
// what a link shows is kept, and Reset forgets it.

export interface Conditions {
  /** 1 to 365. */
  dayOfYear: number;
  /** Minutes after midnight, under 1440, the place's standard time. */
  minutes: number;
  weather: Weather;
}

const STORAGE_KEY = "plandl-sun-conditions";
const EVENT = "plandl-sun-conditions-change";

/** Conditions as they were stored, or undefined for anything else. */
export function parseConditions(text: string | null): Conditions | undefined {
  try {
    const saved = JSON.parse(text ?? "null") as Partial<Record<keyof Conditions, unknown>> | null;
    const { dayOfYear, minutes } = saved ?? {};
    const weather = typeof saved?.weather === "string" ? parseWeather(saved.weather) : undefined;
    if (!Number.isInteger(dayOfYear) || !Number.isFinite(minutes) || weather === undefined) return undefined;
    const [day, time] = [dayOfYear as number, minutes as number];
    return day >= 1 && day <= 365 && time >= 0 && time < 1440 ? { dayOfYear: day, minutes: time, weather } : undefined;
  } catch {
    return undefined;
  }
}

/** What the reader chose, or undefined. */
export function rememberedConditions(): Conditions | undefined {
  try {
    return parseConditions(viewerStorage().getItem(STORAGE_KEY));
  } catch {
    return undefined;
  }
}

/** Remembers the reader's choice, or with undefined forgets it, and tells the other viewers on the page. */
export function rememberConditions(conditions: Conditions | undefined): void {
  try {
    if (conditions) viewerStorage().setItem(STORAGE_KEY, JSON.stringify(conditions));
    else viewerStorage().removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable; the choice still holds on this page.
  }
  window.dispatchEvent(new CustomEvent<Conditions | undefined>(EVENT, { detail: conditions }));
}

/** Calls back with the conditions chosen, or undefined after Reset, when they change on this page or in another tab. */
export function onConditionsChange(callback: (conditions: Conditions | undefined) => void): void {
  window.addEventListener(EVENT, (event) => callback((event as CustomEvent<Conditions | null>).detail ?? undefined));
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY || event.key === null) callback(parseConditions(event.newValue));
  });
}
